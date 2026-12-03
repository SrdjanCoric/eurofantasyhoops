"""Who gets a player's minutes when he is out.

For every rotation player (15+ minutes a game when he plays), compare each
teammate's minutes and PIR in the club's games without him against the games
with him. Only measured box scores; nothing is modelled.

Rules:

- "Out" means the player did not play: left out of the squad, or in it with
  0 minutes. Games before a new signing arrived also count as "out".
- A teammate is compared only over games he was in the squad for. A game he
  sat out of the squad entirely (usually his own injury) is dropped for him,
  but a 0-minute game in the squad counts as 0, so a bench player who only
  plays when the starter is out shows the full jump.
- Several players are often out at once, so a gain can belong to another
  absence in the same games. The "games" column says how thin each line is.

Run:
  .venv/bin/python scripts/minutes_shift.py                   # rewrite data/minutes-shift.md
  .venv/bin/python scripts/minutes_shift.py --player peters   # one player, both seasons
"""

from __future__ import annotations

import argparse
from collections import defaultdict
from pathlib import Path

from elfantasy import api, config, gamelog

OUT = Path(__file__).resolve().parents[1] / "data" / "minutes-shift.md"
ROTATION_MINUTES = 15.0   # only absences of players this big are listed
MIN_GAMES_PLAYED = 3      # games he must have played to count as a regular
TOP = 4                   # gainers shown per absence
MIN_GAIN = 2.0            # minutes; smaller shifts are noise


def shifts(lines: list[gamelog.Line]):
    """Yield (team, player, games out, games in, avg minutes, gainers)."""
    by_team: dict[str, list[gamelog.Line]] = defaultdict(list)
    for line in lines:
        by_team[line.team_code].append(line)
    for team, rows in sorted(by_team.items()):
        games = sorted({r.game_code for r in rows})
        box = {(r.player_code, r.game_code): r for r in rows}
        names = {r.player_code: r.player_name for r in rows}
        for code, name in names.items():
            played = [g for g in games if (code, g) in box and box[code, g].played]
            if len(played) < MIN_GAMES_PLAYED:
                continue
            avg = sum(box[code, g].minutes for g in played) / len(played)
            out = [g for g in games if g not in played]
            if avg < ROTATION_MINUTES or not out:
                continue
            gainers = []
            for mate, mate_name in names.items():
                if mate == code:
                    continue
                with_ = [box[mate, g] for g in played if (mate, g) in box]
                without = [box[mate, g] for g in out if (mate, g) in box]
                if not with_ or not without:
                    continue
                m_in = sum(r.minutes for r in with_) / len(with_)
                m_out = sum(r.minutes for r in without) / len(without)
                p_in = sum(r.pir for r in with_) / len(with_)
                p_out = sum(r.pir for r in without) / len(without)
                if m_out - m_in >= MIN_GAIN:
                    gainers.append((m_out - m_in, mate_name, m_in, m_out, p_in, p_out, len(without)))
            gainers.sort(reverse=True)
            yield team, name, out, played, avg, gainers[:TOP], {g: box_round(rows, g) for g in out}


def box_round(rows, game):
    return next(r.round_number for r in rows if r.game_code == game)


def render(season: str, lines) -> list[str]:
    md = [f"## {season}", ""]
    team_now = None
    for team, name, out, played, avg, gainers, rounds in shifts(lines):
        if team != team_now:
            md += [f"### {team}", ""]
            team_now = team
        missed = ", ".join(str(r) for r in sorted(rounds.values()))
        md.append(f"**{name}** ({team}) out ({avg:.0f} min when he plays; missed rounds {missed})")
        if not gainers:
            md += ["- nobody gained 2+ minutes", ""]
            continue
        for gain, mate, m_in, m_out, p_in, p_out, n in gainers:
            md.append(
                f"- {mate}: {m_in:.1f} → {m_out:.1f} min (+{gain:.1f}), "
                f"PIR {p_in:.1f} → {p_out:.1f}, {n} game{'s' if n > 1 else ''} without him"
            )
        md.append("")
    return md


def season_lines(season: str):
    games = api.get_games(season)
    return gamelog.fetch(season, [g for g in games if g.played])


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--player", help="part of a surname; print only that player's absences")
    args = parser.parse_args()
    seasons = [config.CURRENT_SEASON, config.BASELINE_SEASON]
    if args.player:
        key = args.player.upper()
        for season in seasons:
            for block in "\n".join(render(season, season_lines(season))).split("\n\n"):
                if block.startswith(f"**") and key in block.split(" (")[0]:
                    print(f"[{season}] {block}\n")
        return
    head = [
        "# Who gets the minutes when a player is out",
        "",
        "Generated by `scripts/minutes_shift.py`; rerun after each round.",
        "Measured box scores only. Each line: teammate's minutes and PIR with",
        "the player → without him. Few games without him means a thin sample,",
        "and other players were often out in the same games.",
        "",
    ]
    body = []
    for season in seasons:
        body += render(season, season_lines(season))
    OUT.write_text("\n".join(head + body) + "\n", encoding="utf-8")
    print(f"wrote {OUT}")


if __name__ == "__main__":
    main()
