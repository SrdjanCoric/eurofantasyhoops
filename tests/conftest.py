"""Shared test setup: no test signs in to the fantasy game unless it sets a token itself, and no
test waits between requests to a fake site."""

import pytest

from elfantasy import config, news_feed, prices


@pytest.fixture(autouse=True)
def no_news_backfill(monkeypatch, tmp_path_factory):
    """Leave out the committed ``data/news-backfill.json``, so a news feed holds only what the test
    gives it; ``test_news_feed`` reads the committed file itself."""
    monkeypatch.setattr(news_feed, "BACKFILL", tmp_path_factory.mktemp("no-backfill") / "news-backfill.json")


@pytest.fixture(autouse=True)
def no_fantasy_game_token(monkeypatch, tmp_path_factory):
    """Hide the machine's real token, so a full league load never asks the fantasy game.

    A test that needs a token sets ``ELFANTASY_DUNKEST_TOKEN`` or patches ``prices.token``.
    """
    monkeypatch.delenv("ELFANTASY_DUNKEST_TOKEN", raising=False)
    monkeypatch.setattr(prices, "TOKEN_FILE", tmp_path_factory.mktemp("no-token") / "dunkest-token")


@pytest.fixture(autouse=True)
def no_youtube_key(monkeypatch):
    """Hide a real ``YOUTUBE_API_KEY``, so no export asks YouTube unless the test sets a key itself."""
    monkeypatch.delenv("YOUTUBE_API_KEY", raising=False)


@pytest.fixture(autouse=True)
def no_request_spacing(monkeypatch):
    """Requests to a fake site go out at once; ``test_http`` sets the spacing it checks."""
    monkeypatch.setattr(config, "REQUEST_SPACING", 0)
