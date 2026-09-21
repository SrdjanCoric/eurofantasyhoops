"""Box score parsing, including the PIR formula itself."""

from elfantasy.boxscores import (
    PlayerLine,
    _euroleague_live,
    _made_attempted,
    _minutes,
    _number,
    _supercup,
)


def test_pir_follows_the_official_formula():
    line = PlayerLine(
        name="x", points=14, rebounds=3, assists=3, steals=3, blocks=0,
        fouls_drawn=2, fouls_committed=3, turnovers=2, blocks_against=0,
        field_goals_made=6, field_goals_attempted=10,
        free_throws_made=0, free_throws_attempted=0,
    )
    # (14+3+3+3+0+2) - ((10-6) + 0 + 2 + 0 + 3) = 25 - 9
    assert line.pir == 16


def test_a_published_rating_is_used_instead_of_recomputing():
    line = PlayerLine(name="x", points=99, reported_pir=7.0)
    assert line.pir == 7.0


def test_a_published_rating_of_zero_is_still_honoured():
    # A player can genuinely finish on zero; that must not fall back to the
    # component formula.
    assert PlayerLine(name="x", points=5, reported_pir=0.0).pir == 0.0


def test_an_empty_line_rates_zero():
    assert PlayerLine(name="x").pir == 0


def test_a_wasteful_line_rates_negative():
    line = PlayerLine(
        name="x", points=2, field_goals_made=1, field_goals_attempted=9, turnovers=4
    )
    assert line.pir < 0


def test_minutes_are_read_from_either_notation():
    assert _minutes("20:27") == 20 + 27 / 60
    assert _minutes("21") == 21.0
    assert _minutes("") == 0.0
    assert _minutes("00:00") == 0.0


def test_made_and_attempted_survive_each_source_s_punctuation():
    assert _made_attempted("6/10") == (6.0, 10.0)
    assert _made_attempted("6-10") == (6.0, 10.0)
    assert _made_attempted("1 / 4") == (1.0, 4.0)
    assert _made_attempted("0-0 0%") == (0.0, 0.0)
    assert _made_attempted("-") == (0.0, 0.0)


def test_numbers_tolerate_stray_formatting():
    assert _number("28") == 28.0
    assert _number("-3") == -3.0
    assert _number("") == 0.0
    assert _number("n/a") == 0.0


def test_supercup_api_reads_both_sides_and_published_valuation(monkeypatch):
    payload = {
        "Stats": [
            {
                "Team": "DUBAI BASKETBALL",
                "PlayersStats": [
                    {
                        "Player": "OKOBO, ELIE", "Minutes": "35:16", "Points": 24,
                        "TotalRebounds": 1, "Assistances": 3, "Steals": 1,
                        "BlocksFavour": 0, "BlocksAgainst": 0, "Turnovers": 4,
                        "FoulsReceived": 4, "FoulsCommited": 3,
                        "FieldGoalsMade2": 7, "FieldGoalsAttempted2": 11,
                        "FieldGoalsMade3": 3, "FieldGoalsAttempted3": 5,
                        "FreeThrowsMade": 1, "FreeThrowsAttempted": 2, "Valuation": 19,
                    }
                ],
            },
            {
                "Team": "REAL MADRID",
                "PlayersStats": [
                    {
                        "Player": "CAMPAZZO, FACUNDO", "Minutes": "32:45", "Points": 5,
                        "TotalRebounds": 1, "Assistances": 4, "Steals": 0,
                        "BlocksFavour": 0, "BlocksAgainst": 0, "Turnovers": 3,
                        "FoulsReceived": 6, "FoulsCommited": 3,
                        "FieldGoalsMade2": 0, "FieldGoalsAttempted2": 1,
                        "FieldGoalsMade3": 0, "FieldGoalsAttempted3": 4,
                        "FreeThrowsMade": 2, "FreeThrowsAttempted": 2, "Valuation": 5,
                    }
                ],
            },
        ]
    }
    monkeypatch.setattr("elfantasy.boxscores.get_json", lambda *args, **kwargs: payload)

    box = _supercup(
        "https://statssupercup.euroleague.net/api/Boxscore?gamecode=2&seasoncode=SC2026"
    )

    assert set(box.teams) == {"DUBAI BASKETBALL", "REAL MADRID"}
    assert box.teams["DUBAI BASKETBALL"][0].minutes == 35 + 16 / 60
    assert box.teams["DUBAI BASKETBALL"][0].pir == 19
    assert box.teams["REAL MADRID"][0].field_goals_attempted == 5


def test_euroleague_live_api_uses_the_same_official_box_format(monkeypatch):
    calls = []
    monkeypatch.setattr(
        "elfantasy.boxscores.get_json",
        lambda endpoint, params: calls.append((endpoint, params))
        or {"Stats": [{"Team": "PARTIZAN", "PlayersStats": []}]},
    )

    box = _euroleague_live(
        "https://live.euroleague.net/boxscore?gamecode=666&seasoncode=E2026"
    )

    assert calls == [
        (
            "https://live.euroleague.net/api/Boxscore",
            {"gamecode": "666", "seasoncode": "E2026"},
        )
    ]
    assert box.source == "euroleague-live"


def test_supercup_reads_the_tracker_s_human_link_shape(monkeypatch):
    calls = []
    monkeypatch.setattr(
        "elfantasy.boxscores.get_json",
        lambda endpoint, params: calls.append(params) or {"Stats": []},
    )

    _supercup("https://statssupercup.euroleague.net/?game=4")

    # Asking the API for no game at all silently returns game 1, so the
    # ``?game=`` form has to be translated rather than passed through.
    assert calls == [{"gamecode": "4", "seasoncode": ""}]


def test_supercup_refuses_a_link_that_names_no_game(monkeypatch):
    import pytest

    monkeypatch.setattr("elfantasy.boxscores.get_json", lambda *a, **k: {"Stats": []})
    with pytest.raises(ValueError):
        _supercup("https://statssupercup.euroleague.net/")


_ACB_ROW = (
    "<tr><td>{n}</td><td>{m}</td><td>{p}</td><td>5/10</td><td>50%</td>"
    "<td>1/1</td><td>100%</td><td>4/6</td><td>67%</td><td>0</td><td>6</td>"
    "<td>6</td><td>7</td><td>0</td><td>1</td><td>0</td><td>0</td><td>0</td>"
    "<td>2</td><td>7</td><td>3</td><td>{v}</td></tr>"
)
_ACB_HEADER = (
    "<tr><th>Player</th><th>Min</th><th>Pts</th><th>T2</th><th>T2%</th><th>T3</th>"
    "<th>T3%</th><th>TL</th><th>TL%</th><th>DR</th><th>OR</th><th>TR</th><th>As</th>"
    "<th>TO</th><th>Stl</th><th>B</th><th>BR</th><th>Dunk</th><th>PF</th><th>FD</th>"
    "<th>+/-</th><th>Val</th></tr>"
)


def _acb_table(*rows):
    return "<table>" + _ACB_HEADER + "".join(rows) + "</table>"


def test_acb_live_drops_the_repeated_home_table_and_the_shirt_numbers(monkeypatch):
    from elfantasy.boxscores import _acb_live

    home = _acb_table(
        _ACB_ROW.format(n="0&nbsp;&nbsp;TJ Shorts", m="22:19", p=17, v=29),
        "<tr><td></td><td>200:00</td><td>86</td></tr>",
    )
    away = _acb_table(_ACB_ROW.format(n="0&nbsp;&nbsp;K. Punter", m="20:08", p=7, v=3))
    skeleton = "<table><tr><td></td><td></td></tr></table>"
    monkeypatch.setattr(
        "elfantasy.boxscores.get_text",
        lambda *a, **k: skeleton + skeleton + home + away + home,
    )

    box = _acb_live("https://live.acb.com/en/partidos/valencia-basket-vs-barca-105682/estadisticas")

    assert [len(lines) for lines in box.teams.values()] == [1, 1]
    shorts, punter = (lines[0] for lines in box.teams.values())
    assert shorts.name == "TJ Shorts"
    assert shorts.points == 17 and shorts.pir == 29
    assert shorts.minutes == 22 + 19 / 60
    assert punter.name == "K. Punter" and punter.pir == 3


def test_legabasket_reads_both_sides_from_the_two_json_calls(monkeypatch):
    from elfantasy.boxscores import _lba

    row = {
        "player_surname": "COLE", "player_name": "R.J.", "pun": 5, "sec": 900,
        "falli_c": 2, "falli_sf": 3, "t2_r": 1, "t2_t": 1, "t3_r": 1, "t3_t": 3,
        "tl_r": 0, "tl_t": 0, "rimbalzi_t": 2, "stoppate_dat": 0, "stoppate_sub": 0,
        "palle_p": 4, "palle_r": 1, "ass": 1, "val_lega": 4,
    }
    bench = dict(row, player_surname="NOBODY", sec=0)
    payloads = {
        "get-championships-matches-by-id": {
            "match": {"h_team_name": "Armani Olimpia Milano", "v_team_name": "Virtus Costa Bologna"}
        },
        "get-championships-matches-scores-by-id": {
            "scores": {"ht": {"rows": [row, bench]}, "vt": {"rows": [dict(row, player_surname="BELLO")]}}
        },
    }
    monkeypatch.setattr(
        "elfantasy.boxscores.get_json",
        lambda endpoint, params: payloads[endpoint.rsplit("/", 1)[1]],
    )

    box = _lba("https://www.legabasket.it/game/25358/armani-olimpia-milano-virtus-costa-bologna")

    assert set(box.teams) == {"Armani Olimpia Milano", "Virtus Costa Bologna"}
    milan = box.teams["Armani Olimpia Milano"]
    assert [line.name for line in milan] == ["R.J. Cole"]  # the bench player never entered
    assert milan[0].minutes == 15 and milan[0].pir == 4
    assert milan[0].field_goals_attempted == 4


def test_bbl_computes_pir_because_the_league_s_efficiency_ignores_fouls(monkeypatch):
    import json

    from elfantasy.boxscores import _bbl

    player = {
        "secondsPlayed": 900, "points": 10, "totalRebounds": 4, "assists": 2,
        "steals": "1", "blocks": 0, "turnovers": "2", "foulsReceived": 3,
        "foulsCommitted": "1", "fieldGoalsMade": 4, "fieldGoalsAttempted": 7,
        "freeThrowsMade": 2, "freeThrowsAttempted": 3, "efficiency": 14,
        "seasonPlayer": {"firstName": "Andreas", "lastName": "Obst"},
    }
    stats = {
        "homeTeam": {
            "gameStat": {"seasonTeam": {"name": "FC Bayern München Basketball"}},
            "playerStats": [player, dict(player, secondsPlayed=0)],
        },
        "guestTeam": {
            "gameStat": {"seasonTeam": {"name": "BMA365 Bamberg Baskets"}},
            "playerStats": [dict(player, seasonPlayer={"firstName": "A", "lastName": "B"})],
        },
    }
    page = '<html><script id="__NEXT_DATA__" type="application/json">' + json.dumps(
        {"props": {"pageProps": {"initialGameStats": stats}}}
    ) + "</script></html>"
    monkeypatch.setattr("elfantasy.boxscores.get_text", lambda *a, **k: page)

    box = _bbl("https://www.easycredit-bbl.de/spiele/2006926#boxscore")

    bayern = box.teams["FC Bayern München Basketball"]
    assert [line.name for line in bayern] == ["Andreas Obst"]
    # (10+4+2+1+0+3) - ((7-4) + (3-2) + 2 + 0 + 1) = 20 - 7, not the feed's 14
    assert bayern[0].pir == 13
    assert set(box.teams) == {"FC Bayern München Basketball", "BMA365 Bamberg Baskets"}


def test_basketnews_com_game_pages_are_read_through_the_lithuanian_site(monkeypatch):
    from elfantasy import boxscores

    seen = []
    monkeypatch.setattr(
        "elfantasy.boxscores._basketnews_lt",
        lambda url: seen.append(url) or boxscores.BoxScore("basketnews.lt", url),
    )

    boxscores.fetch("https://basketnews.com/games/view/126413-neptunas-klaipeda-zalgiris-kaunas.html")

    assert seen == ["https://www.basketnews.lt/rungtynes/ziureti/126413-rungtynes.html"]


def test_lnb_match_center_reads_the_sportradar_embed(monkeypatch):
    from elfantasy.boxscores import _iso_minutes, _lnb_match_center

    assert _iso_minutes("PT24M50S") == 24 + 50 / 60
    assert _iso_minutes("PT200M") == 200.0
    assert _iso_minutes("") == 0.0

    def row(name, entity, played=True, **stats):
        return {
            "personName": name, "entityId": entity, "participated": played,
            "statistics": {"minutes": "PT10M", "points": 4, "efficiency": 9, **stats},
        }

    calls = []
    payload = {"data": {
        "fixture": {"competitors": [
            {"entityId": "p", "name": "Paris"}, {"entityId": "n", "name": "Nanterre"},
        ]},
        "statistics": {"data": {"base": {
            "home": {"persons": [{"rows": [row("Nadir Hifi", "p"), row("Nobody", "p", played=False)]}]},
            "away": {"persons": [{"rows": [row("Donta Scott", "n", pointsTwoAttempted=6, pointsThreeAttempted=6, pointsTwoMade=3, pointsThreeMade=1)]}]},
        }}},
    }}
    monkeypatch.setattr(
        "elfantasy.boxscores.get_json",
        lambda endpoint, params: calls.append((endpoint, params)) or payload,
    )

    box = _lnb_match_center("https://lnb.fr/fr/match-center/a0764a0e-a540-11f1-a70c-d59e3ec9c042")

    assert calls == [(
        "https://embed-api.eui.connect.sportradar.com/v1/embed/12/fixture_detail",
        {"fixtureId": "a0764a0e-a540-11f1-a70c-d59e3ec9c042"},
    )]
    assert [line.name for line in box.teams["Paris"]] == ["Nadir Hifi"]  # the bench player never entered
    assert box.teams["Paris"][0].pir == 9 and box.teams["Paris"][0].minutes == 10
    assert box.teams["Nanterre"][0].field_goals_attempted == 12
