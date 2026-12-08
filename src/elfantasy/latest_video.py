"""The dashboard's Latest video card: ``latest-video.json``, written by ``elfantasy site-data``.

With ``YOUTUBE_API_KEY`` set, each build asks the YouTube Data API v3 for the first five items of the
channel's uploads list; the newest is the public item with the latest ``videoPublishedAt``. A second
request reads that video's details, which give its title, publish time, thumbnails and length. The
largest listed thumbnail is saved as ``images/latest-video/<id>.jpg`` beside the data files, so the
site serves the cover itself and visitors' browsers never contact YouTube or Google.

Every request here is sent exactly once (no retry, no rate-limit wait) through :func:`http.session`,
so it counts in the ``network:`` line, and nothing is read from or saved to the download folder: a
thumbnail keeps its address when the owner changes it. When this build gets no newest video, the
video of the previous ``latest-video.json`` (``--previous-video``) is kept, with its cover copied from
beside that file. No failure stops the build; :func:`build` returns ``{"video": null}`` instead.
"""

from __future__ import annotations

import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Mapping
from urllib.parse import urlsplit

import requests
from jsonschema import Draft202012Validator

from . import http, site_images
from .site_data import SCHEMAS

FILE = "latest-video.json"
KEY_SETTING = "YOUTUBE_API_KEY"
#: The uploads list of the channel UCoIAChN2itu1WyQm2JHqBPQ (@EFHoops).
UPLOADS = "UUoIAChN2itu1WyQm2JHqBPQ"
PLAYLIST_ITEMS = "https://www.googleapis.com/youtube/v3/playlistItems"
VIDEOS = "https://www.googleapis.com/youtube/v3/videos"
WATCH = "https://www.youtube.com/watch?v="
FOLDER = "images/latest-video"
#: Thumbnail sizes, largest first.
SIZES = ("maxres", "standard", "high", "medium", "default")
#: Seconds each YouTube or live-site request may take to answer.
TIMEOUT = 20

_SCHEMA = json.loads((SCHEMAS / "latest-video.schema.json").read_text(encoding="utf-8"))
_DURATION = re.compile(r"^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$")
_JPEG_START = b"\xff\xd8\xff"


class _NotFound(Exception):
    """YouTube gave no newest video this build; the message is the reason."""


class _NoCover(Exception):
    """A cover could not be saved; the message is the reason."""


def _time(value: object) -> str:
    """An API time (``2026-12-08T10:14:58Z``, fractions allowed) as whole-second UTC text; raises ValueError."""
    if not isinstance(value, str):
        raise ValueError("not text")
    when = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if when.tzinfo is None:
        raise ValueError("no time zone")
    return when.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def length_seconds(duration: object) -> int | None:
    """Whole seconds of an ISO 8601 duration as the API writes it (``PT1M2S``), or None when unreadable."""
    match = _DURATION.match(duration) if isinstance(duration, str) else None
    if match is None or duration in ("P", "PT"):
        return None
    days, hours, minutes, seconds = (int(part or 0) for part in match.groups())
    return ((days * 24 + hours) * 60 + minutes) * 60 + seconds


def _ask(url: str, params: dict, what: str) -> list:
    """The ``items`` of one API answer; raises :class:`_NotFound`. Error texts are not passed on:
    they can carry the address, and with it the key."""
    try:
        answer = http.session().get(url, params=params, timeout=TIMEOUT)
    except requests.RequestException as error:
        raise _NotFound(f"{what} could not be fetched ({type(error).__name__})") from None
    if answer.status_code != 200:
        raise _NotFound(f"{what} answered {answer.status_code}")
    try:
        items = answer.json()["items"]
    except (ValueError, KeyError, TypeError):
        raise _NotFound(f"{what} could not be read") from None
    if not isinstance(items, list):
        raise _NotFound(f"{what} could not be read")
    return items


def _newest(key: str) -> tuple[dict, dict] | None:
    """The newest public video and its thumbnails, or None when the five newest uploads hold no
    public video; raises :class:`_NotFound`."""
    if not key:
        raise _NotFound(f"{KEY_SETTING} is not set")
    items = _ask(PLAYLIST_ITEMS, {"part": "snippet,contentDetails,status", "playlistId": UPLOADS,
                                  "maxResults": 5, "key": key}, "the uploads list")
    public = []
    try:
        for entry in items:
            if entry.get("status", {}).get("privacyStatus") != "public":
                continue
            details = entry["contentDetails"]
            if not isinstance(details["videoId"], str):
                raise TypeError("no video id")
            public.append((_time(details["videoPublishedAt"]), details["videoId"]))
    except (AttributeError, KeyError, TypeError, ValueError):
        raise _NotFound("the uploads list could not be read") from None
    if not public:
        return None
    video_id = max(public)[1]
    found = _ask(VIDEOS, {"part": "contentDetails,snippet,status", "id": video_id, "key": key}, "the video details")
    if not found:
        raise _NotFound(f"the video details of {video_id} listed no video")
    try:
        entry = found[0]
        if entry["status"]["privacyStatus"] != "public":
            raise _NotFound(f"video {video_id} is not public")
        seconds = length_seconds(entry["contentDetails"].get("duration"))
        if not seconds:
            raise _NotFound(f"the length of video {video_id} is missing, unreadable or zero")
        title, published = entry["snippet"]["title"], _time(entry["snippet"]["publishedAt"])
        thumbnails = entry["snippet"].get("thumbnails") or {}
    except (AttributeError, IndexError, KeyError, TypeError, ValueError):
        raise _NotFound(f"the video details of {video_id} could not be read") from None
    video = {"id": video_id, "title": title, "published_at": published, "length_seconds": seconds,
             "url": f"{WATCH}{video_id}", "cover": f"{FOLDER}/{video_id}.jpg"}
    if not _valid(video):
        raise _NotFound(f"the video details of {video_id} could not be read")
    return video, thumbnails


def _valid(video: dict | None) -> bool:
    return Draft202012Validator(_SCHEMA).is_valid({"video": video})


def _is_jpeg(path: Path) -> bool:
    with path.open("rb") as file:
        return file.read(len(_JPEG_START)) == _JPEG_START


def _download_jpeg(url: str, out: Path, cover: str) -> None:
    """Save ``url`` at ``out/cover`` under the site's image rules (https, no redirect, 10 MB), JPEG only."""
    target = out / cover
    try:
        saved = site_images._download(url, target.parent, target.stem)
    except site_images._Failed as reason:
        raise _NoCover(str(reason)) from None
    if saved.suffix != ".jpg" or not _is_jpeg(saved):
        saved.unlink()
        raise _NoCover("the file is not a JPEG")


def _save_cover(thumbnails: dict, out: Path, cover: str) -> None:
    url = next((thumbnails[size].get("url") for size in SIZES
                if isinstance(thumbnails.get(size), dict) and thumbnails[size].get("url")), None)
    if not isinstance(url, str):
        raise _NoCover("no thumbnail is listed")
    _download_jpeg(url, out, cover)


def _read_previous(where: str | None) -> tuple[dict | None, str]:
    """The previous ``latest-video.json``, or None and why it could not be read."""
    if where is None:
        return None, "no previous latest-video.json was given"
    if where.startswith("https://"):
        try:
            response = http.session().get(where, timeout=TIMEOUT)
            response.raise_for_status()
            text = response.text
        except requests.RequestException as error:
            return None, f"the previous latest-video.json could not be fetched ({type(error).__name__})"
    else:
        try:
            text = Path(where).read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError) as error:
            return None, f"the previous latest-video.json could not be read ({type(error).__name__})"
    try:
        doc = json.loads(text)
    except ValueError:
        return None, "the previous latest-video.json is not valid JSON"
    if not Draft202012Validator(_SCHEMA).is_valid(doc):
        return None, "the previous latest-video.json does not match its schema"
    return doc, ""


def _copy_kept_cover(where: str, cover: str, out: Path) -> None:
    """Copy the kept video's cover from beside the previous file into ``out``."""
    if where.startswith("https://"):
        parts = urlsplit(where)
        _download_jpeg(f"{parts.scheme}://{parts.netloc}/{cover}", out, cover)
        return
    source = Path(where).parent / cover
    if not source.is_file():
        raise _NoCover(f"{cover} is not beside the previous file")
    if source.stat().st_size > site_images.MAX_BYTES:
        raise _NoCover("the file is larger than 10 MB")
    if not _is_jpeg(source):
        raise _NoCover("the file is not a JPEG")
    target = out / cover
    site_images._copy(source, target.parent, target.name)


def _keep(out: Path, previous: str | None, images: bool, why: str, same: str | None = None) -> tuple[dict, str]:
    """The previous file's video with its cover, or no card; ``same`` asks for that video id only."""
    if not images:
        return {"video": None}, f"Latest video: none ({why}; images are off, so no video is kept)"
    doc, problem = _read_previous(previous)
    if doc is None:
        return {"video": None}, f"Latest video: none ({why}; {problem})"
    video = doc["video"]
    if video is None:
        return {"video": None}, f"Latest video: none ({why}; the previous file shows no video)"
    if same is not None and video["id"] != same:
        return {"video": None}, f"Latest video: none ({why}; the previous file shows another video, {video['id']})"
    try:
        _copy_kept_cover(previous, video["cover"], out)
    except _NoCover as reason:
        return {"video": None}, f"Latest video: none ({why}; the kept cover could not be copied: {reason})"
    return {"video": video}, f"Latest video: kept {video['id']} ({why})"


def build(out: Path, previous: str | None, *, images: bool,
          environ: Mapping[str, str] = os.environ) -> tuple[dict, str]:
    """``latest-video.json`` for this build, its cover saved under ``out``, and the one result line
    (found, kept or none, and why), which never holds the key. ``previous`` is the last published
    file: an https address or a local path; ``images`` is the ``EFH_IMAGES`` setting."""
    key = environ.get(KEY_SETTING) or ""
    doc, line = _build(out, previous, images, key)
    return doc, line.replace(key, "[key]") if key else line


def _build(out: Path, previous: str | None, images: bool, key: str) -> tuple[dict, str]:
    try:
        newest = _newest(key)
    except _NotFound as reason:
        return _keep(out, previous, images, str(reason))
    if newest is None:
        return {"video": None}, "Latest video: none (no public video among the channel's 5 newest uploads)"
    video, thumbnails = newest
    if not images:
        return {"video": None}, f"Latest video: none ({video['id']} found, but images are off, so no cover is saved)"
    try:
        _save_cover(thumbnails, out, video["cover"])
    except _NoCover as reason:
        return _keep(out, previous, images, f"the cover of {video['id']} was not saved: {reason}", same=video["id"])
    return {"video": video}, f"Latest video: found {video['id']} ({video['title']})"
