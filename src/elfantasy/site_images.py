"""Player photos and club crests for the public site, saved next to its data files.

``elfantasy site-data`` calls :func:`save` after every refusal check has passed. Each image
is tried once. A failed image is a warning and a ``null`` field, never an error: a missing
photo must not block a site update. The files come from another party and are served from
our site, so only ``https://`` addresses and PNG, JPEG or WebP files up to 10 MB are kept
(SVG can carry scripts). The site build reads the same ``EFH_IMAGES`` setting.

Each downloaded image is also kept in the package's download folder (``ELFANTASY_CACHE``) under
its address. A later run copies the kept file instead of downloading it again: a kept image is never
refreshed while its address stays the same. A failed download keeps nothing, so it is tried again.

Each saved player photo also gets a 128 x 128 WebP thumbnail of the head and shoulders for the
site's small pictures (:func:`make_thumbnail`). A photo that cannot be read or cropped gets none:
a warning and a ``null`` ``thumb_file``, and the full photo stands in.
"""

from __future__ import annotations

import hashlib
import os
import shutil
import tempfile
from pathlib import Path
from typing import Callable, Mapping

import requests
from PIL import Image

from . import config, http
from .analyze import LeagueState

SETTING = "EFH_IMAGES"

#: Allowed answer types and the file extension each is saved with.
TYPES = {"image/png": "png", "image/jpeg": "jpg", "image/webp": "webp"}
MAX_BYTES = 10 * 1024 * 1024
_CHUNK = 64 * 1024
THUMB_SIZE = 128


class SettingError(ValueError):
    """``EFH_IMAGES`` holds a value other than ``on`` or ``off``."""


class _Failed(Exception):
    """One image could not be saved; the message is the reason."""


def enabled(environ: Mapping[str, str] = os.environ) -> bool:
    """Whether images are on: ``EFH_IMAGES`` not set or ``on``. ``off`` turns them off."""
    value = environ.get(SETTING)
    if value is None or value == "on":
        return True
    if value == "off":
        return False
    raise SettingError(f"{SETTING} must be 'on' or 'off' (or not set, which means on), not {value!r}")


def _download(url: str, folder: Path, stem: str) -> Path:
    """Save ``url`` as ``folder/<stem>.<ext>``; raise :class:`_Failed` with the reason."""
    if not url.startswith("https://"):
        raise _Failed(f"the address does not start with https:// ({url})")
    try:
        # Redirects are not followed: the https and "200 OK" rules must hold for the address the
        # file really comes from, so a redirect answer counts as a failed download.
        answer = http.session().get(
            url, stream=True, timeout=config.REQUEST_TIMEOUT, allow_redirects=False
        )
    except requests.RequestException as error:
        raise _Failed(f"download failed ({error})") from error
    try:
        if answer.status_code != 200:
            raise _Failed(f"the server answered {answer.status_code} {answer.reason or ''}".rstrip())
        kind = (answer.headers.get("Content-Type") or "").split(";")[0].strip().lower()
        if not kind:
            raise _Failed("the server gave no file type")
        if kind not in TYPES:
            raise _Failed(f"the file is {kind}, not PNG, JPEG or WebP")
        folder.mkdir(parents=True, exist_ok=True)
        # A temporary name in the same folder, so the rename is atomic and a failure never
        # leaves a partial file or replaces a good one from an earlier run.
        handle, temporary = tempfile.mkstemp(prefix=f".{stem}.", suffix=".part", dir=folder)
        try:
            size = 0
            with os.fdopen(handle, "wb") as file:
                for chunk in answer.iter_content(_CHUNK):
                    size += len(chunk)
                    if size > MAX_BYTES:
                        raise _Failed("the file is larger than 10 MB")
                    file.write(chunk)
            if size == 0:
                raise _Failed("the file is empty")
            target = folder / f"{stem}.{TYPES[kind]}"
            os.replace(temporary, target)
            return target
        except requests.RequestException as error:
            raise _Failed(f"download failed ({error})") from error
        finally:
            if os.path.exists(temporary):
                os.unlink(temporary)
    finally:
        answer.close()


def _kept_stem(url: str) -> str:
    return hashlib.sha256(url.encode()).hexdigest()[:32]


def _kept(url: str) -> Path | None:
    """The image kept for ``url`` in the download folder, or None."""
    folder = config.CACHE_DIR / "images"
    for extension in TYPES.values():
        path = folder / f"{_kept_stem(url)}.{extension}"
        if path.is_file():
            return path
    return None


def _copy(source: Path, folder: Path, name: str) -> Path:
    """Copy ``source`` to ``folder/name`` through a temporary name, so the copy is whole or absent."""
    folder.mkdir(parents=True, exist_ok=True)
    handle, temporary = tempfile.mkstemp(prefix=f".{name}.", suffix=".part", dir=folder)
    os.close(handle)
    try:
        shutil.copyfile(source, temporary)
        target = folder / name
        os.replace(temporary, target)
        return target
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


def _fetch(url: str, folder: Path, stem: str) -> Path:
    """Save ``url`` as ``folder/<stem>.<ext>`` from the kept copy when there is one; otherwise
    download it and keep it. Raise :class:`_Failed` with the reason."""
    kept = _kept(url)
    if kept is not None:
        target = _copy(kept, folder, f"{stem}{kept.suffix}")
        http.counts.kept += 1
        return target
    target = _download(url, folder, stem)
    _copy(target, config.CACHE_DIR / "images", f"{_kept_stem(url)}{target.suffix}")
    return target


def crop_box(width: int, height: int) -> tuple[int, int, int, int]:
    """The head-and-shoulders square of a photo: 26 %-74 % of the width, from 1 % of the height
    down by the same length (48 % of the width). Every league photo has the same framing."""
    left, right, top = round(width * 0.26), round(width * 0.74), round(height * 0.01)
    return left, top, right, top + (right - left)


def make_thumbnail(photo: Path, folder: Path, stem: str) -> Path:
    """Save the crop of ``photo`` as ``folder/<stem>.webp``; raise :class:`_Failed` with the reason."""
    try:
        with Image.open(photo, formats=["PNG", "JPEG", "WEBP"]) as image:
            image.load()
            box = crop_box(*image.size)
            if box[3] > image.height:
                raise _Failed(f"the photo ({image.width} x {image.height}) is too wide for a square crop")
            thumb = image.convert("RGBA").crop(box).resize((THUMB_SIZE, THUMB_SIZE), Image.Resampling.LANCZOS)
    except _Failed:
        raise
    # Pillow raises several unrelated types for a damaged or hostile file (OSError, ValueError,
    # SyntaxError, DecompressionBombError); none of them may stop the export.
    except Exception as error:  # noqa: BLE001
        raise _Failed(f"the photo could not be read ({error})") from error
    folder.mkdir(parents=True, exist_ok=True)
    handle, temporary = tempfile.mkstemp(prefix=f".{stem}.", suffix=".part", dir=folder)
    try:
        with os.fdopen(handle, "wb") as file:
            thumb.save(file, "WEBP", quality=85, method=6)
        target = folder / f"{stem}.webp"
        os.replace(temporary, target)
        return target
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


def save(
    files: dict[str, dict], state: LeagueState, out: Path, warn: Callable[[str], None]
) -> tuple[int, int]:
    """Download every photo and crest into ``out/images/`` and name each saved one in ``files``;
    give each saved photo its thumbnail in ``out/images/players/thumbs/``.

    Returns (saved, failed). An image with no address counts as neither; thumbnails are not counted.
    """
    photos = {p.code: p.photo for p in state.players}
    crests = {t.code: t.crest for t in state.teams}
    jobs = [
        ("player", row, "photo_file", photos.get(row["code"]), "players", row["code"])
        for row in files["players.json"]["players"]
    ] + [
        ("club", row, "crest_file", crests.get(row["code"]), "clubs", row["code"].lower())
        for row in files["clubs.json"]["clubs"]
    ]
    saved = failed = 0
    for kind, row, field, url, folder, stem in jobs:
        if not url:
            continue
        try:
            target = _fetch(url, out / "images" / folder, stem)
        except _Failed as reason:
            failed += 1
            warn(f"Image not saved for {kind} {row['code']}: {reason}")
            continue
        row[field] = target.relative_to(out).as_posix()
        saved += 1
        if kind == "player":
            try:
                thumb = make_thumbnail(target, out / "images" / folder / "thumbs", stem)
            except _Failed as reason:
                warn(f"Thumbnail not made for player {row['code']}: {reason}")
                continue
            row["thumb_file"] = thumb.relative_to(out).as_posix()
    return saved, failed
