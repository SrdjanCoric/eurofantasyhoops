"""Player photos and club crests for the public site, saved next to its data files.

``elfantasy site-data`` calls :func:`save` after every refusal check has passed. Each image
is tried once. A failed image is a warning and a ``null`` field, never an error: a missing
photo must not block a site update. The files come from another party and are served from
our site, so only ``https://`` addresses and PNG, JPEG or WebP files up to 10 MB are kept
(SVG can carry scripts). The site build reads the same ``EFH_IMAGES`` setting.
"""

from __future__ import annotations

import os
import tempfile
from pathlib import Path
from typing import Callable, Mapping

import requests

from . import config, http
from .analyze import LeagueState

SETTING = "EFH_IMAGES"

#: Allowed answer types and the file extension each is saved with.
TYPES = {"image/png": "png", "image/jpeg": "jpg", "image/webp": "webp"}
MAX_BYTES = 10 * 1024 * 1024
_CHUNK = 64 * 1024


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


def save(
    files: dict[str, dict], state: LeagueState, out: Path, warn: Callable[[str], None]
) -> tuple[int, int]:
    """Download every photo and crest into ``out/images/`` and name each saved one in ``files``.

    Returns (saved, failed). An image with no address counts as neither.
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
            target = _download(url, out / "images" / folder, stem)
        except _Failed as reason:
            failed += 1
            warn(f"Image not saved for {kind} {row['code']}: {reason}")
            continue
        row[field] = target.relative_to(out).as_posix()
        saved += 1
    return saved, failed
