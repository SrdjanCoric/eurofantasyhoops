// An injury note written from its parts (`note_parts` in injuries.json and news.json) by the same
// sentence table the export uses, every word from the text list: in English it is word for word the
// export's note. The owner's note and the source's own wording come out in the page's language when
// the reviewed phrase list has them (lib/injury-phrases-sr), else as written: `{ written }` pieces
// the page marks.
import { monthInSentence, sentenceDayText } from "./format-language.ts";
import { sentenceStart, translatedPhrase } from "./injury-phrases-sr.ts";
import { SITE_LANG } from "./language.ts";
import type { Applies, BodyPart, InjuryReason, NewsStatus, NoteLength, NoteMonth, NoteParts, NoteReturn } from "./site-data.ts";
import { t, textParts, type TextKey } from "./text.ts";

/** Text shown as the source or the owner wrote it. */
export type Written = { written: string };
/** A sentence of a note: text from the list, and any written text where it stands. */
export type NoteSentence = (string | Written)[];

const rounds = (list: number[]) => {
  if (list.length === 1) return t("note.round", { round: list[0] });
  const runs: number[][] = [];
  for (const r of list) {
    const last = runs.at(-1);
    if (last && r === last[last.length - 1] + 1) last.push(r);
    else runs.push([r]);
  }
  // One run alone ("rounds 16–18", "od 16. do 18. kola") and single rounds only ("rounds 16 and 18",
  // "u 16. i 18. kolu") have their own words; a list that mixes them reads "rounds 16–18 and 20"
  // ("od 16. do 18. kola i u 20. kolu").
  if (runs.length === 1) return t("note.roundSpan", { first: runs[0][0], last: runs[0][runs[0].length - 1] });
  const each = runs.every((run) => run.length === 1);
  const shown = runs.map((run) =>
    run.length > 1 ? t("note.roundRun", { first: run[0], last: run[run.length - 1] }) : t(each ? "note.roundEach" : "note.roundOne", { round: run[0] }),
  );
  const head = shown.slice(0, -1).reduce((list, next) => t("note.listComma", { list, next }));
  return t(each ? "note.roundsEach" : "note.rounds", { rounds: t("note.listAnd", { list: head, last: shown[shown.length - 1] }) });
};

function reasonSentence(reason: NonNullable<NoteParts["reason"]>): NoteSentence {
  switch (reason.kind) {
    case "part":
      return [t(`note.part.${reason.part}` as TextKey & `note.part.${string}`)];
    case "injury":
      return [reason.part === null ? t("note.reason.injury") : t(`note.injury.${reason.part}` as TextKey & `note.injury.${string}`)];
    case "named":
      return [t(`note.named.${reason.injury}` as TextKey & `note.named.${string}`)];
    case "written": {
      const phrase = translatedPhrase(reason.text, SITE_LANG);
      if (phrase !== null) return [t("note.reason.written", { text: sentenceStart(phrase) })];
      return textParts("note.reason.written", { text: { written: reason.text } });
    }
    case "illness":
    case "coach":
    case "personal":
    case "family":
    case "rest":
    case "suspension":
      return [t(`note.reason.${reason.kind}`)];
  }
}

function statusSentence(parts: NoteParts, seasonSaid: boolean): string {
  const r = parts.rounds.length > 0 ? rounds(parts.rounds) : "";
  switch (parts.status) {
    case "out":
      if (seasonSaid) return t("note.outSeason");
      return parts.open_ended && parts.return === null ? t("note.outOpen") : t("note.out", { rounds: r });
    case "doubtful":
      return t("note.doubtful", { rounds: r });
    case "gtd":
      return t("note.gtd", { rounds: r });
    case "expected":
      return t("note.expected", { rounds: r });
    case "unknown":
      return parts.commented ? t("note.unknown", { rounds: r }) : `${t("note.unknown", { rounds: r })} ${t("note.noDetails")}`;
    case "not_in_squad":
      return t("note.notInSquad", { round: parts.squad_round ?? 0 });
  }
}

const month = (m: NoteMonth, withYear: boolean) => {
  const name = monthInSentence(m.month - 1);
  const named = m.part === null ? name : t(`note.month.${m.part}`, { month: name });
  return withYear ? t("note.monthYear", { month: named, year: String(m.year) }) : named;
};

/** A part of a month as "Not expected back before …" names it: Greek "τα μέσα Φεβρουαρίου", not the genitive. */
const partBefore = (m: NoteMonth & { part: NonNullable<NoteMonth["part"]> }, withYear: boolean) => {
  const named = t(`note.monthBefore.${m.part}`, { month: monthInSentence(m.month - 1) });
  return withYear ? t("note.monthYear", { month: named, year: String(m.year) }) : named;
};

function lengthText(length: NoteLength): string {
  if (length.kind === "several") return t(({ day: "note.length.severalDays", week: "note.length.severalWeeks", month: "note.length.severalMonths" } as const)[length.unit]);
  const low = length.low ?? 0;
  const amount =
    length.high !== null && length.high !== low
      ? // The words agree with the larger number: "2–4 nedelje", "3–5 nedelja".
        t(`note.length.${length.unit}Range`, { low, high: length.high, count: length.high })
      : t(`note.length.${length.unit}`, { count: low });
  if (length.kind === "about") return t("note.length.about", { length: amount });
  if (length.kind === "up_to") return t("note.length.upTo", { length: amount });
  return amount;
}

/** The return's sentence, as the export's `return_sentence`; null when it says nothing to write. */
export function returnSentence(back: NoteReturn): string | null {
  const day = (iso: string) => sentenceDayText(iso, back.season_year !== null && Number(iso.slice(0, 4)) !== back.season_year);
  const after = back.after_last_game ? t("note.back.afterLastGame") : "";
  if (back.season_over) return t("note.outSeason");
  if (back.length && back.since && (back.date || back.date_to)) {
    const since = day(back.since);
    const length = lengthText(back.length);
    if (back.date && back.date_to) {
      // Other languages name a year both days share once, after the last ("između 22. februara i 22.
      // marta 2027"); English keeps the export's note word for word.
      const sameYear = SITE_LANG !== "en" && back.date.slice(0, 4) === back.date_to.slice(0, 4);
      const first = sameYear ? sentenceDayText(back.date, false) : day(back.date);
      return t("note.back.lengthBetween", { length, since, first, last: day(back.date_to), after });
    }
    if (back.date) return t("note.back.lengthAround", { length, since, first: day(back.date), after });
    return t("note.back.lengthBy", { length, since, last: day(back.date_to!) });
  }
  if (back.period) {
    const { from, to } = back.period;
    if (to === null) {
      if (back.at_least && from.part !== null) return t("note.back.notBeforePart", { period: partBefore({ ...from, part: from.part }, true), after });
      if (back.at_least) return t("note.back.notBefore", { period: month(from, true), after });
      if (from.part === "end") return t("note.back.atEnd", { month: month({ ...from, part: null }, true), after });
      if (from.part === null) return t("note.back.in", { period: month(from, true), after });
      // A part of a month takes its own words here: Serbian "početkom februara", not "oko početka februara".
      const part = t(`note.monthIn.${from.part}`, { month: monthInSentence(from.month - 1) });
      return t("note.back.inPart", { period: t("note.monthYear", { month: part, year: String(from.year) }), after });
    }
    const first = month(from, from.year !== to.year);
    const last = month(to, true);
    if (back.at_least && from.part !== null && to.part !== null) {
      const span = t("note.monthSpan", { first: partBefore({ ...from, part: from.part }, from.year !== to.year), last: partBefore({ ...to, part: to.part }, true) });
      return t("note.back.notBeforePart", { period: span, after });
    }
    if (back.at_least) return t("note.back.notBefore", { period: t("note.monthSpan", { first, last }), after });
    return t("note.back.between", { first, last, after });
  }
  if (back.round !== null && back.date === null) {
    if (back.at_least) return t("note.back.roundEarliest", { round: back.round });
    if (back.round_to !== null) return t("note.back.rounds", { first: back.round, last: back.round_to });
    return t("note.back.round", { round: back.round });
  }
  if (back.date) return t("note.back.on", { day: day(back.date), after });
  if (back.length) return t("note.back.length", { length: lengthText(back.length) });
  return null;
}

/**
 * The note's sentences in order: the owner's note (or the reason and the status), the expected
 * return, and the fantasy game's Out. "Out for the rest of the season." is said once.
 */
export function noteSentences(parts: NoteParts): NoteSentence[] {
  const sentences: NoteSentence[] = [];
  let seasonSaid = false;
  if (parts.written) {
    const phrase = translatedPhrase(parts.written, SITE_LANG);
    sentences.push(phrase === null ? [{ written: parts.written }] : [t("note.reason.written", { text: sentenceStart(phrase) })]);
  } else {
    if (parts.reason) sentences.push(reasonSentence(parts.reason));
    seasonSaid = parts.status === "out" && parts.return?.season_over === true;
    sentences.push([statusSentence(parts, seasonSaid)]);
  }
  if (parts.return && !seasonSaid) {
    const back = returnSentence(parts.return);
    // "Doubtful for round 16. Expected back in round 16." says the round twice: the status names it.
    const repeats =
      !parts.written && parts.status !== "not_in_squad" && parts.rounds.length === 1 && back === t("note.back.round", { round: parts.rounds[0] });
    if (back && !repeats) sentences.push([back]);
  }
  if (parts.fantasy_out) sentences.push([t("note.fantasyOut")]);
  return sentences;
}

const plain = (sentence: NoteSentence) => sentence.map((piece) => (typeof piece === "string" ? piece : piece.written)).join("");

/** Sentences as one text, written pieces as they are. */
export const sentencesText = (sentences: NoteSentence[]) => sentences.map(plain).join(" ");

/** The whole note as text. */
export const noteText = (parts: NoteParts) => sentencesText(noteSentences(parts));

/**
 * The note's first sentence as text, without its full stop: the reason when there is one. Sentences
 * come from the parts, not from splitting the text, because a Serbian ordinal ("u 16. kolu") ends
 * in a dot mid-sentence; only an owner's note, one written piece, is split at its first full stop.
 */
export function firstSentence(parts: NoteParts): string {
  const [first = []] = noteSentences(parts);
  const text = plain(first);
  const written = first.length === 1 && typeof first[0] !== "string";
  return (written ? text.split(/(?<=\.)\s/)[0] : text).replace(/\.$/, "").trim();
}

/** The fields of a news item its note is written from. */
export type NoteItem = {
  note: string | null;
  note_parts: NoteParts | null;
  to: NewsStatus;
  reason: InjuryReason | null;
  injury_type: string | null;
  seen_at: string;
};

/**
 * The note of a news item: from its parts; for an item written before items carried them, its stored
 * English, which English shows as it is and other languages write again (`legacyNote`); null when
 * it has neither.
 */
export function itemNote(item: NoteItem): NoteSentence[] | null {
  if (item.note_parts) return noteSentences(item.note_parts);
  if (!item.note) return null;
  return SITE_LANG === "en" ? [[{ written: item.note }]] : legacyNote(item);
}

const BODY_PARTS: readonly BodyPart[] = [
  "ankle", "knee", "foot", "toe", "heel", "achilles", "calf", "shin", "hamstring", "thigh", "quadriceps", "groin", "hip", "back",
  "rib", "abdominal", "oblique", "shoulder", "elbow", "wrist", "hand", "finger", "thumb", "neck", "head", "nose", "eye", "jaw",
];
/** The export's injury types for the named injuries, lower case. */
const NAMED = { "torn acl": "torn_acl", "meniscus injury": "meniscus", "bone bruise": "bone_bruise", "rehab after surgery": "rehab_after_surgery", tendinitis: "tendinitis" } as const;
const OTHER_REASONS = ["illness", "coach", "personal", "family", "rest", "suspension"] as const;
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/** The reason sentence from an item's reason and injury type; null when the source's words are neither listed nor known. */
function legacyReason(reason: InjuryReason, type: string | null): NoteSentence | null {
  if ((OTHER_REASONS as readonly string[]).includes(reason)) return [t(`note.reason.${reason as (typeof OTHER_REASONS)[number]}`)];
  if (type === null) return [t("note.reason.injury")];
  const words = type.toLowerCase().trim();
  const part = BODY_PARTS.find((p) => words === p || words === `${p} injury`);
  if (part) return [t(`note.injury.${part}`)];
  const named = NAMED[words as keyof typeof NAMED];
  if (named) return [t(`note.named.${named}`)];
  const phrase = translatedPhrase(type, SITE_LANG);
  return phrase === null ? null : [t("note.reason.written", { text: sentenceStart(phrase) })];
}

/** Round numbers in "round 16", "rounds 16–18", "rounds 16, 18 and 20", "rounds 16–18 and 20". */
function roundList(text: string): number[] {
  return [...text.matchAll(/(\d+)(?:–(\d+))?/g)].flatMap(([, a, b]) => {
    const first = Number(a);
    const last = b === undefined ? first : Number(b);
    return Array.from({ length: Math.max(last - first + 1, 1) }, (_, i) => first + i);
  });
}

/** "2–3 weeks", "about 2 weeks", "up to 1 month", "several days" in the page's words; null for other wording. */
function legacyLength(text: string): string | null {
  const several = /^several (day|week|month)s$/.exec(text);
  if (several) return t(({ day: "note.length.severalDays", week: "note.length.severalWeeks", month: "note.length.severalMonths" } as const)[several[1] as "day"]);
  const m = /^(about |up to )?(\d+)(?:–(\d+))? (day|week|month)s?$/.exec(text);
  if (!m) return null;
  const unit = m[4] as "day" | "week" | "month";
  const low = Number(m[2]);
  const amount = m[3] ? t(`note.length.${unit}Range`, { low, high: Number(m[3]), count: Number(m[3]) }) : t(`note.length.${unit}`, { count: low });
  if (m[1] === "about ") return t("note.length.about", { length: amount });
  if (m[1] === "up to ") return t("note.length.upTo", { length: amount });
  return amount;
}

/** One sentence of a stored English note in the page's words; null for wording this does not know. */
function legacySentence(sentence: string, seenAt: string): string | null {
  const after = (tail: string | undefined) => (tail ? t("note.back.afterLastGame") : "");
  const fixed: Record<string, string> = {
    "Out with no return date.": t("note.outOpen"),
    "Out for the rest of the season.": t("note.outSeason"),
    "No details given.": t("note.noDetails"),
    "The fantasy game lists him as out.": t("note.fantasyOut"),
    "Injury.": t("note.reason.injury"),
  };
  if (sentence in fixed) return fixed[sentence];
  const statuses: [RegExp, (rounds: string) => string][] = [
    [/^Out of (rounds? [\d–, and]+)\.$/, (rounds) => t("note.out", { rounds })],
    [/^Doubtful for (rounds? [\d–, and]+)\.$/, (rounds) => t("note.doubtful", { rounds })],
    [/^Game-time decision for (rounds? [\d–, and]+)\.$/, (rounds) => t("note.gtd", { rounds })],
    [/^Expected to play in (rounds? [\d–, and]+)\.$/, (rounds) => t("note.expected", { rounds })],
    [/^On the injury report for (rounds? [\d–, and]+)\.$/, (rounds) => t("note.unknown", { rounds })],
  ];
  for (const [pattern, write] of statuses) {
    const m = pattern.exec(sentence);
    if (m) return write(rounds(roundList(m[1])));
  }
  let m = /^Not in the round (\d+) squad\. No reason given\.$/.exec(sentence);
  if (m) return t("note.notInSquad", { round: Number(m[1]) });
  m = /^Expected back in round (\d+)( at the earliest)?\.$/.exec(sentence);
  if (m) return t(m[2] ? "note.back.roundEarliest" : "note.back.round", { round: Number(m[1]) });
  m = /^Expected back in rounds (\d+)–(\d+)\.$/.exec(sentence);
  if (m) return t("note.back.rounds", { first: Number(m[1]), last: Number(m[2]) });
  m = /^Out for (.+)\.$/.exec(sentence);
  if (m) {
    const length = legacyLength(m[1]);
    return length === null ? null : t("note.back.length", { length });
  }
  m = /^Expected back (in|at the end of) (?:(early|mid-|late) ?)?([A-Z][a-z]+) (\d{4})(, after the club's last game)?\.$/.exec(sentence);
  const month = m ? MONTHS.indexOf(m[3].toLowerCase()) : -1;
  if (m && month >= 0) {
    const name = monthInSentence(month);
    if (m[1] === "at the end of") return m[2] ? null : t("note.back.atEnd", { month: t("note.monthYear", { month: name, year: m[4] }), after: after(m[5]) });
    if (!m[2]) return t("note.back.in", { period: t("note.monthYear", { month: name, year: m[4] }), after: after(m[5]) });
    const part = ({ early: "early", "mid-": "mid", late: "late" } as const)[m[2] as "early"];
    return t("note.back.inPart", { period: t("note.monthYear", { month: t(`note.monthIn.${part}`, { month: name }), year: m[4] }), after: after(m[5]) });
  }
  m = /^Expected back on ([A-Z][a-z]+) (\d{1,2})(?:, (\d{4}))?(, after the club's last game)?\.$/.exec(sentence);
  const day = m ? MONTHS.indexOf(m[1].toLowerCase()) : -1;
  if (m && day >= 0) {
    // English names the year only when it is not the season's; a date with none is in the season,
    // which a date months before the item was seen has rolled into.
    const seen = new Date(seenAt);
    const year = m[3] ? Number(m[3]) : seen.getUTCFullYear() + (day < seen.getUTCMonth() - 5 ? 1 : 0);
    const iso = `${year}-${String(day + 1).padStart(2, "0")}-${m[2].padStart(2, "0")}`;
    return t("note.back.on", { day: sentenceDayText(iso, m[3] !== undefined), after: after(m[4]) });
  }
  return null;
}

/** The note's English sentences: split after a full stop, keeping "Not in the round 16 squad. No reason given." whole. */
const englishSentences = (note: string) => note.match(/Not in the round \d+ squad\. No reason given\.|[^.]+\.(?=\s|$)|[^.]+$/g)?.map((s) => s.trim()) ?? [];

/**
 * A stored English note written again in the page's language: the reason from the item's reason and
 * injury type, each other sentence matched to the sentence it was written from. A sentence neither
 * known nor in the reviewed phrase list stays as written.
 */
export function legacyNote(item: NoteItem): NoteSentence[] {
  const sentences = englishSentences(item.note ?? "");
  const out: NoteSentence[] = [];
  const hasReason = item.reason !== null && item.reason !== "none" && item.to !== "fit";
  sentences.forEach((sentence, i) => {
    if (i === 0 && hasReason) {
      const reason = legacyReason(item.reason!, item.injury_type);
      if (reason) return void out.push(reason);
    }
    const known = legacySentence(sentence, item.seen_at);
    if (known !== null) return void out.push([known]);
    const phrase = translatedPhrase(sentence, SITE_LANG);
    out.push(phrase === null ? [{ written: sentence }] : [t("note.reason.written", { text: sentenceStart(phrase) })]);
  });
  return out;
}

/** Which round an entry applies to: "Rest of the season", "Expected in round 16", "Applies to R16". */
export function appliesText(applies: Applies): string {
  if (applies.kind === "season_over") return t("applies.seasonOver");
  return applies.kind === "expected" ? t("applies.expected", { round: applies.round }) : t("applies.round", { round: applies.round });
}
