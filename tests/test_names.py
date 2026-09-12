from elfantasy.names import best_match, normalise, similarity


def test_normalise_strips_accents_punctuation_and_order():
    assert normalise("CORDINIER, ISAIA") == normalise("Isaia  Cordinier")
    assert normalise("HEZONJA, MARIO") == normalise("Mario Hezonjá")


def test_normalise_drops_generational_suffixes():
    assert normalise("BALDWIN IV, WADE") == {"baldwin", "wade"}


def test_similarity_is_one_for_the_same_person_written_differently():
    assert similarity("NUNN, KENDRICK", "Kendrick Nunn") == 1.0


def test_similarity_is_zero_for_different_people():
    assert similarity("NUNN, KENDRICK", "Sasha Vezenkov") == 0.0


def test_best_match_prefers_the_closest_candidate():
    names = ["JONES, DAMIAN", "JONES, TYRIQUE", "LARKIN, SHANE"]
    assert best_match("Tyrique Jones", names, key=lambda n: n) == "JONES, TYRIQUE"


def test_best_match_returns_none_rather_than_a_weak_guess():
    # A shared surname alone must not be enough to attach an injury.
    assert best_match("Marcus Smart", ["LARKIN, SHANE"], key=lambda n: n) is None


def test_a_shared_surname_alone_is_not_a_match_by_default():
    assert best_match("Joao Pereira", ["MAOZINHA, PEREIRA"], key=lambda n: n) is None


def test_a_player_recorded_under_another_given_name_is_recovered_when_unambiguous():
    # Box scores list Maozinha Pereira as "Joao PEREIRA".
    squad = ["MAOZINHA, PEREIRA", "HIFI, NADIR", "RHODEN, JARED"]
    assert (
        best_match("Joao Pereira", squad, key=lambda n: n, on_unique_part=True)
        == "MAOZINHA, PEREIRA"
    )


def test_the_fallback_refuses_when_more_than_one_squad_member_could_fit():
    # Two brothers, neither of them the Joao in the box score.
    squad = ["PEREIRA, MAOZINHA", "PEREIRA, CARLOS"]
    assert best_match("Joao Pereira", squad, key=lambda n: n, on_unique_part=True) is None


def test_the_fallback_ignores_parts_too_short_to_identify_anyone():
    assert best_match("Ivo Xyz", ["IVO, SOMEONE"], key=lambda n: n, on_unique_part=True) is None
