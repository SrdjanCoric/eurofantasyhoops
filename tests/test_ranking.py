"""The shared rule of every ranked list: exact values, level entries share a rank, a top-N cut keeps
every entry level with the last one shown."""

from elfantasy import ranking


def test_float_noise_does_not_separate_values_the_data_makes_equal():
    assert ranking.exact(1.5 * 8.8) == ranking.exact(13.2)
    assert ranking.exact(-0.0) == 0.0 and str(ranking.exact(-1e-12)) == "0.0"
    # Values the data makes different stay different, however close.
    assert ranking.exact(21.283333) > ranking.exact(21.28)


def test_level_entries_share_a_rank_and_the_next_one_skips():
    rows = [("a", 10.0), ("b", 9.0), ("c", 9.0), ("d", 8.0)]
    assert [(r, code) for r, (code, _) in ranking.ranked(rows, lambda r: r[1])] == [
        (1, "a"), (2, "b"), (2, "c"), (4, "d")]
    assert ranking.rank(9.0, [v for _, v in rows]) == 2
    assert ranking.rank(8.0, [v for _, v in rows]) == 4


def test_a_top_cut_keeps_every_entry_level_with_the_last_one_shown():
    rows = [("a", 10.0), ("b", 9.0), ("c", 9.0), ("d", 9.0), ("e", 8.0)]
    assert [code for _, (code, _) in ranking.ranked(rows, lambda r: r[1], top=2)] == ["a", "b", "c", "d"]
    assert [code for _, (code, _) in ranking.ranked(rows, lambda r: r[1], top=4)] == ["a", "b", "c", "d"]
    assert [code for _, (code, _) in ranking.ranked(rows, lambda r: r[1], top=5)] == ["a", "b", "c", "d", "e"]


def test_the_order_inside_a_shared_rank_follows_then_and_lower_can_be_better():
    rows = [("b", 3.0), ("a", 3.0), ("c", 1.0)]
    assert ranking.ranked(rows, lambda r: r[1], then=lambda r: (r[0],), higher_first=False) == [
        (1, ("c", 1.0)), (2, ("a", 3.0)), (2, ("b", 3.0))]
