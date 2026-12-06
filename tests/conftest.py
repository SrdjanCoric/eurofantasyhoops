"""Shared test setup: no test signs in to the fantasy game unless it sets a token itself."""

import pytest

from elfantasy import prices


@pytest.fixture(autouse=True)
def no_fantasy_game_token(monkeypatch, tmp_path_factory):
    """Hide the machine's real token, so a full league load never asks the fantasy game.

    A test that needs a token sets ``ELFANTASY_DUNKEST_TOKEN`` or patches ``prices.token``.
    """
    monkeypatch.delenv("ELFANTASY_DUNKEST_TOKEN", raising=False)
    monkeypatch.setattr(prices, "TOKEN_FILE", tmp_path_factory.mktemp("no-token") / "dunkest-token")
