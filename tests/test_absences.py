"""Which missed rounds an injury-report entry explains, as ``data/absences.json`` records them.

The notes are BasketNews comments as the report gave them.
"""

from __future__ import annotations

import pytest

from elfantasy import absences
from elfantasy.models import Injury, InjuryStatus


def entry(note: str, label: str) -> Injury:
    return Injury("Player", "MUN", InjuryStatus.OUT, note=note, round_label=label)


@pytest.mark.parametrize(
    "note, label, rounds",
    [
        # An open label with a note that names its rounds covers those rounds on, not the season.
        ("DNP in Round 15 (thumb injury), underwent surgery 12.03", "Indefinitely", set(range(15, 16))),
        ("DNP in Rounds 11-13 (calf tear)", "Indefinitely", set(range(11, 16))),
        # An open label with no round named still covers every round so far.
        ("Out with a knee injury", "Indefinitely", set(range(1, 16))),
        # A label with a round, and the rounds the note names.
        ("DNP in Rounds 1-2 (ankle)", "Round 3", {1, 2, 3}),
    ],
)
def test_the_rounds_an_entry_covers(note, label, rounds):
    assert absences.rounds_covered(entry(note, label), 15) == rounds


def test_an_open_label_does_not_explain_a_round_before_the_one_its_note_names():
    # Bayern's Beauchamp missed rounds 3, 9 and 15; only round 15 is the thumb injury's.
    known = absences.update({}, {("B", 3), ("B", 9), ("B", 15)},
                            {"B": entry("DNP in Round 15 (thumb injury), underwent surgery 12.03", "Indefinitely")}, 15)

    assert sorted(known) == [("B", 15)]
