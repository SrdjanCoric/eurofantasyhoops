# Collected preseason box scores

One JSON file per game, named `<CLUB>-<YYYY-MM-DD>-<opponent-slug>.json`
(e.g. `MAD-2026-08-29-rio-breogan.json`). `CLUB` is the EuroLeague club code of the side we
care about; the file holds **only that side's players**, never the opponent's.

The date is part of the filename so a later run can tell at a glance which games are already
covered and skip them — two meetings with the same opponent stay distinct.

```json
{
  "club": "MAD",
  "opponent": "Rio Breogan",
  "date": "2026-08-29",
  "score": [102, 110],
  "source": "https://...",
  "source_kind": "html|pdf|image|article|federation",
  "found_via": "acb.com game page, reached from the ACB preseason results index",
  "collected_at": "2026-09-12",
  "verified": true,
  "lines": [
    {
      "name": "Facundo Campazzo",
      "minutes": 21.5,
      "points": 12,
      "rebounds": 3,
      "assists": 5,
      "steals": 1,
      "blocks": 0,
      "fouls_drawn": 2,
      "fg_made": 4, "fg_attempted": 8,
      "ft_made": 2, "ft_attempted": 2,
      "turnovers": 1,
      "blocks_against": 0,
      "fouls_committed": 2,
      "pir": 15
    }
  ]
}
```

Rules:

- `date` is ISO `YYYY-MM-DD`. The fixtures are all in 2026.
- `minutes` is decimal minutes (`21:30` becomes `21.5`).
- `pir` is only set when the source publishes a rating column (PIR / EFF / VAL / Eval /
  Index / Valorazione). Otherwise omit it and the tool computes it from the components.
- If the source has neither a rating column nor the full component set, **do not write the
  file**. A half-filled line produces a wrong PIR, which is worse than no PIR.
- `score` is the final score as `[club, opponent]`.
- `verified` must be `true` only when the club's own player points add up to its score
  (within 1). If they do not add up, write `false` and the tool will reject the file.
- Never invent a line. A player who did not dress simply has no entry.
- `source` is the exact URL the numbers came from; `found_via` says in one sentence how you
  reached it, so the same route can be walked again for the next game.

## sources-<CLUB>.json

Alongside the games, each club gets a reusable source registry at
`data/preseason/sources-<CLUB>.json`: which sites actually carry a full box score for this
club, and the URL shape to follow next time. Add an entry for every working source you find
— including ones you found too late to use, and ones that only cover some opponents. Note
the dead ends too, with `"works": false`, so nobody walks them again.

```json
{
  "club": "MAD",
  "sources": [
    {
      "site": "acb.com",
      "pattern": "https://www.acb.com/partido/estadisticas/id/<gameId>",
      "works": true,
      "has_minutes": true,
      "rating_column": "VAL",
      "covers": "ACB league and most Spanish preseason fixtures",
      "notes": "find the game id from the club's results page"
    }
  ]
}
```

A route that is not a club's — resolving an X post to its full-size image works for whoever
posted it — goes in `sources-<technique>.json` instead, with no club code and no fixed
shape beyond being an object. Record what worked precisely enough to repeat.

`works` has three states, not two: `true` for a source that produced a box score, `false`
for one that was tried and cannot (so nobody walks it twice), and `null` for a lead nobody
has tried yet. Leave it `null` rather than guessing either way.

Write your own club's file only. Never edit another club's file — many collectors run at
the same time.

## Fixture overrides

`data/fixture-overrides.json` is separate from the per-club box-score files. It
holds a small dated correction when the BasketNews tracker still says `TBD`
but an official federation or tournament source has already published the
final score and a usable stats URL. The normal tracker remains authoritative
for ordinary fixtures; overrides are only for this stale-source gap.
