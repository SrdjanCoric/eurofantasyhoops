// The short labels every language shows in English, as the owner asked: every table and column
// header (and the glossary's names for them, which are the same labels), and the Buy me a coffee
// button. Sentences, explanations, buttons, headings and menus are translated. Imported by modules
// the build scripts run under Node, so it imports only types.
import type { TextKey } from "./text.ts";

/** Keys whose text stays exactly as English writes it in every language. */
export const ENGLISH_LABELS: readonly TextKey[] = [
  "site.coffee", "standings.team", "standings.form", "standings.homeCol", "standings.awayCol",
  "standings.streak", "defence.club", "defence.rank", "defence.scored", "defence.allowed", "defence.guards",
  "defence.forwards", "defence.centers", "players.crShort", "col.name", "col.club", "col.cr", "col.fpt",
  "col.f3", "col.f5", "col.val", "col.v5", "col.f30", "col.own", "col.next", "col.sched", "col.odb",
  "col.pts", "col.diff", "col.x1", "col.x15", "col.maxp", "col.spr", "col.abv", "gloss.cr", "gloss.fpt",
  "gloss.f3", "gloss.f5", "gloss.val", "gloss.v5", "gloss.f30", "gloss.own", "gloss.next", "gloss.pts",
  "gloss.sched", "gloss.odb", "gloss.diff", "gloss.x1", "gloss.x15", "gloss.maxp", "gloss.spr", "gloss.abv",
  "injuries.col.player", "injuries.col.club", "injuries.col.price", "injuries.col.injury",
  "injuries.col.return", "injuries.col.misses", "injuries.col.next", "prices.col.credits",
  "prices.col.season", "prices.col.last", "prices.col.expected", "prices.col.last4", "prices.col.breakEven",
  "coaches.col.coach", "coaches.col.credits", "coaches.col.points", "coaches.col.perCredit", "stat.credits",
  "stat.pickedBy", "stat.steals", "stat.blocks", "stat.turnovers", "compare.nextOpponent",
  "compare.row.fantasyPerGame", "compare.row.fantasyPerCredit", "compare.row.minutes", "compare.row.points",
  "compare.row.rebounds", "compare.row.assists", "compare.row.consistency", "compare.row.round",
  "compare.group.perGame", "compare.group.nextRound", "compare.perGameSeason", "roundPreview.col.team",
  "roundPreview.col.opponent", "roundPreview.col.level", "roundPreview.col.winChance",
  "roundPreview.col.margin", "teamStat.col.oppOreb", "teamStat.col.oppOrebPct", "teamStat.col.fouls",
  "teamStat.col.foulsDrawn", "teamStat.col.ftRate", "teamStat.col.oppFtRate", "teamStat.col.oppTovPct",
  "club.col.pts", "club.col.last5", "club.col.perCredit", "club.col.own", "club.col.off", "club.col.def",
  "club.col.net", "club.col.pace", "club.col.teamDefence", "club.col.vsGuards", "club.col.vsForwards",
  "club.col.vsCenters", "box.team", "match.fan.last5", "match.fan.season", "match.fan.dvp",
  "match.fan.difficulty", "match.total", "player.col.round", "career.col.season", "career.col.max",
  "records.col.stat", "records.col.last5", "records.col.change", "splits.col.split", "splits.col.games",
  "shots.col.situation", "shots.col.baskets", "shots.col.points", "mates.col.mate", "mates.col.change",
  "mates.together", "mates.without",
];
