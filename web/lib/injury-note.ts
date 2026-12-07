// An injury note written from its parts (`note_parts` in injuries.json and news.json) by the same
// sentence table the export uses, every word from the text list: in English it is word for word the
// export's note. The owner's note and the source's own wording stay as written, so they come out
// as `{ written }` pieces the page marks.
import { monthInSentence, sentenceDayText } from "./format-language.ts";
import { SITE_LANG } from "./language.ts";
import type { Applies, NoteLength, NoteMonth, NoteParts, NoteReturn } from "./site-data.ts";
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
    case "written":
      return textParts("note.reason.written", { text: { written: reason.text } });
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
      if (back.at_least) return t("note.back.notBefore", { period: month(from, true), after });
      if (from.part === "end") return t("note.back.atEnd", { month: month({ ...from, part: null }, true), after });
      if (from.part === null) return t("note.back.in", { period: month(from, true), after });
      // A part of a month takes its own words here: Serbian "početkom februara", not "oko početka februara".
      const part = t(`note.monthIn.${from.part}`, { month: monthInSentence(from.month - 1) });
      return t("note.back.inPart", { period: t("note.monthYear", { month: part, year: String(from.year) }), after });
    }
    const first = month(from, from.year !== to.year);
    const last = month(to, true);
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
    sentences.push([{ written: parts.written }]);
  } else {
    if (parts.reason) sentences.push(reasonSentence(parts.reason));
    seasonSaid = parts.status === "out" && parts.return?.season_over === true;
    sentences.push([statusSentence(parts, seasonSaid)]);
  }
  if (parts.return && !seasonSaid) {
    const back = returnSentence(parts.return);
    if (back) sentences.push([back]);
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

/**
 * The note of a news item: from its parts, or, for an item written before items carried them, its
 * stored English as written; null when it has neither.
 */
export const itemNote = (item: { note: string | null; note_parts: NoteParts | null }): NoteSentence[] | null =>
  item.note_parts ? noteSentences(item.note_parts) : item.note ? [[{ written: item.note }]] : null;

/** Which round an entry applies to: "Rest of the season", "Expected in round 16", "Applies to R16". */
export function appliesText(applies: Applies): string {
  if (applies.kind === "season_over") return t("applies.seasonOver");
  return applies.kind === "expected" ? t("applies.expected", { round: applies.round }) : t("applies.round", { round: applies.round });
}
