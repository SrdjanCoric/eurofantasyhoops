"""HTTP access with a disk cache and retries.

Every network read in this package goes through :func:`get_json` or
:func:`get_text` so that repeated analysis runs stay cheap and so that a
scraped page can be replayed offline from the cache while parsers are adjusted.
"""

from __future__ import annotations

import hashlib
import json
import logging
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Mapping

import requests

from . import config

log = logging.getLogger(__name__)

_session: requests.Session | None = None


def session() -> requests.Session:
    global _session
    if _session is None:
        s = requests.Session()
        s.headers.update(
            {
                "User-Agent": config.USER_AGENT,
                "Accept": "application/json, text/html;q=0.9, */*;q=0.8",
                "Accept-Language": "en-US,en;q=0.9",
            }
        )
        _session = s
    return _session


def _cache_path(url: str, params: Mapping[str, Any] | None, suffix: str) -> Path:
    key = url + "?" + json.dumps(dict(params or {}), sort_keys=True)
    digest = hashlib.sha256(key.encode()).hexdigest()[:32]
    return config.CACHE_DIR / f"{digest}{suffix}"


def _read_cache(path: Path, ttl: int) -> str | None:
    if ttl <= 0 or not path.exists():
        return None
    if time.time() - path.stat().st_mtime > ttl:
        return None
    return path.read_text(encoding="utf-8")


def _write_cache(path: Path, body: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(body, encoding="utf-8")


def get_text(
    url: str,
    params: Mapping[str, Any] | None = None,
    *,
    ttl: int | None = None,
    suffix: str = ".txt",
    allow_stale: bool = True,
    attempts: int | None = None,
) -> str:
    """Fetch ``url`` as text, serving from and populating the disk cache.

    When every attempt fails, an old cached copy is served unless ``allow_stale`` is false.
    ``attempts`` defaults to ``config.MAX_RETRIES``; 1 asks the site exactly once.
    """
    attempts = config.MAX_RETRIES if attempts is None else attempts
    ttl = config.CACHE_TTL if ttl is None else ttl
    path = _cache_path(url, params, suffix)
    cached = _read_cache(path, ttl)
    if cached is not None:
        log.debug("cache hit %s", url)
        return cached

    last_error: Exception | None = None
    for attempt in range(attempts):
        try:
            response = session().get(
                url, params=params, timeout=config.REQUEST_TIMEOUT
            )
            response.raise_for_status()
            _write_cache(path, response.text)
            return response.text
        except requests.RequestException as exc:  # pragma: no cover - network
            last_error = exc
            if attempt + 1 < attempts:
                wait = 2**attempt
                log.warning("request failed (%s), retrying in %ss: %s", exc, wait, url)
                time.sleep(wait)
            else:
                log.warning("request failed (%s): %s", exc, url)

    # A stale cache entry beats no data at all when the source is down.
    if allow_stale and path.exists():
        log.warning("serving stale cache for %s after failure", url)
        return path.read_text(encoding="utf-8")
    raise RuntimeError(f"GET {url} failed after {attempts} attempts") from last_error


def saved_at(url: str, params: Mapping[str, Any] | None = None, *, suffix: str = ".txt") -> datetime | None:
    """When the cached copy of ``url`` was saved: the download :func:`get_text` last served or kept.

    A run that serves the cached copy does not rewrite it, so this stays the time of the download.
    """
    path = _cache_path(url, params, suffix)
    if not path.exists():
        return None
    return datetime.fromtimestamp(path.stat().st_mtime, tz=timezone.utc).replace(microsecond=0)


def get_json(
    url: str, params: Mapping[str, Any] | None = None, *, ttl: int | None = None
) -> Any:
    """Fetch ``url`` and decode it as JSON."""
    return json.loads(get_text(url, params, ttl=ttl, suffix=".json"))
