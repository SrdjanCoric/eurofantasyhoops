"""Position previews say where a club is stronger — and where nobody knows."""

from elfantasy.matchups import DEPTH, PlayerForm, PositionMatchup


def form(name, pir, *, club="AAA", position="Guard", games=3, available=True):
    return PlayerForm(
        name=name,
        club=club,
        position=position,
        games=games,
        minutes=20.0,
        pir=pir,
        status="available" if available else "out",
        available=available,
    )


def guards(home, away):
    return PositionMatchup(position="Guard", home=home, away=away)


def test_the_stronger_group_takes_the_edge():
    spot = guards(
        [form("A", 20), form("B", 15), form("C", 10)],
        [form("X", 10), form("Y", 8), form("Z", 6)],
    )

    assert spot.edge == "home"
    assert spot.gap == 21.0


def test_a_close_position_is_called_level_rather_than_won():
    spot = guards(
        [form("A", 12), form("B", 10), form("C", 8)],
        [form("X", 12), form("Y", 10), form("Z", 7)],
    )

    assert spot.edge == ""


def test_only_the_players_who_take_the_minutes_count():
    # A deep bench should not outweigh a better rotation.
    deep = [form(f"B{i}", 9) for i in range(8)]
    spot = guards([form("A", 20), form("B", 18), form("C", 16)], deep)

    assert spot.home_strength == 54.0
    assert spot.away_strength == 27.0
    assert spot.edge == "home"


def test_a_club_nobody_has_numbers_for_is_unmeasured_not_weak():
    # Scoring absent form as zero would invent an edge out of a gap in the data.
    spot = guards(
        [form("A", 20), form("B", 15), form("C", 10)],
        [form("X", 0, games=0), form("Y", 0, games=0), form("Z", 0, games=0)],
    )

    assert spot.complete is False
    assert spot.edge == ""
    assert spot.unanswered() is None


def test_one_missing_player_still_allows_a_verdict():
    spot = guards(
        [form("A", 20), form("B", 15), form("C", 0, games=0)],
        [form("X", 9), form("Y", 8), form("Z", 0, games=0)],
    )

    assert spot.complete is True
    assert spot.edge == "home"


def test_an_unavailable_player_does_not_hold_the_position():
    spot = guards(
        [form("Star", 30, available=False), form("B", 6), form("C", 5), form("D", 4)],
        [form("X", 9), form("Y", 8), form("Z", 7)],
    )

    assert spot.home_strength == 15.0
    assert spot.edge == "away"


def test_the_unanswered_player_is_the_one_with_no_rival_close():
    spot = guards(
        [form("Dominant", 24), form("B", 5), form("C", 4)],
        [form("X", 9), form("Y", 8), form("Z", 7)],
    )

    assert spot.unanswered().name == "Dominant"


def test_a_star_on_either_side_is_found():
    spot = guards(
        [form("B", 9), form("C", 8), form("D", 7)],
        [form("Dominant", 24), form("Y", 5), form("Z", 4)],
    )

    assert spot.unanswered().name == "Dominant"


def test_two_evenly_matched_stars_leave_nobody_unanswered():
    spot = guards(
        [form("A", 20), form("B", 9), form("C", 8)],
        [form("X", 19), form("Y", 9), form("Z", 8)],
    )

    assert spot.unanswered() is None


def test_centres_are_judged_on_a_shorter_rotation_than_guards():
    assert DEPTH["Center"] < DEPTH["Guard"]
