"""Box score parsing, including the PIR formula itself."""

from elfantasy.boxscores import PlayerLine, _made_attempted, _minutes, _number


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
