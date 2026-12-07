import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { INJURY_PHRASES_SR, phraseKey, translatedPhrase } from "@/lib/injury-phrases-sr";
import type { NoteParts } from "@/lib/site-data";

type NoteModule = typeof import("@/lib/injury-note");
type MetaModule = typeof import("@/lib/page-meta");

const load = async (lang: "en" | "sr") => {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_SITE_LANG", lang);
  const note: NoteModule = await import("@/lib/injury-note");
  const meta: MetaModule = await import("@/lib/page-meta");
  return { ...note, ...meta };
};

/** A news item written before items carried note parts: only the English note and the structured fields. */
const item = (note: string, fields: Partial<{ to: string; reason: string | null; injury_type: string | null }> = {}) =>
  ({ note, note_parts: null, to: "doubtful", reason: "none", injury_type: null, seen_at: "2026-12-07T07:52:30Z", ...fields }) as Parameters<NoteModule["itemNote"]>[0];

const parts = (reason: NoteParts["reason"], written: string | null = null): NoteParts => ({
  written,
  reason,
  status: "doubtful",
  rounds: [16],
  open_ended: false,
  squad_round: null,
  commented: true,
  return: null,
  fantasy_out: false,
});

describe("the reviewed Serbian phrase list", () => {
  it("keys every phrase lower case, single-spaced, without a full stop, and gives Serbian in Latin script", () => {
    for (const [key, sr] of Object.entries(INJURY_PHRASES_SR)) {
      expect(phraseKey(key)).toBe(key);
      expect(sr).toBe(sr.trim());
      expect(sr).not.toMatch(/\p{Script=Cyrillic}|\.$/u);
      expect(sr).not.toMatch(/\b(injury|left|right|strain|sprain|tear|fracture|discomfort)\b/i);
    }
  });

  it("finds a phrase whatever its case, spacing and full stop, only in Serbian", () => {
    expect(translatedPhrase("  Knee   DISCOMFORT. ", "sr")).toBe("tegobe sa kolenom");
    expect(translatedPhrase("Left ankle sprain", "sr")).toBe("uganuće levog skočnog zgloba");
    expect(translatedPhrase("Left ankle sprain", "en")).toBeNull();
    expect(translatedPhrase("Sore toe after a dunk", "sr")).toBeNull();
  });
});

describe("the source's wording on a Serbian page", () => {
  let sr: Awaited<ReturnType<typeof load>>;
  beforeAll(async () => {
    sr = await load("sr");
  });
  afterAll(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("writes a listed phrase in Serbian, unmarked, and keeps an unlisted one as written", () => {
    expect(sr.noteSentences(parts({ kind: "written", text: "Knee discomfort" }))[0]).toEqual(["Tegobe sa kolenom."]);
    expect(sr.noteSentences(parts({ kind: "written", text: "Groin injury" }))[0]).toEqual(["Povreda prepona."]);
    expect(sr.noteSentences(parts({ kind: "written", text: "Sore toe after a dunk" }))[0]).toEqual([{ written: "Sore toe after a dunk" }, "."]);
    expect(sr.noteSentences(parts(null, "Left hand injury"))[0]).toEqual(["Povreda leve šake."]);
    expect(sr.noteSentences(parts(null, "Back after the break, says the coach"))[0]).toEqual([{ written: "Back after the break, says the coach" }]);
  });

  it("names a listed phrase in the player's description, lower case, and none for an unlisted one", () => {
    const entry = (text: string) => ({ injury_type: text, note_parts: parts({ kind: "written", text }) }) as Parameters<MetaModule["injuryWords"]>[0];
    expect(sr.injuryWords(entry("Left ankle sprain"))).toBe("uganuće levog skočnog zgloba");
    expect(sr.injuryWords(entry("Sore toe after a dunk"))).toBeNull();
  });

  it("writes the five news cards of the owner's screenshot from their fields, never the English note", () => {
    const text = (i: ReturnType<typeof item>) => sr.sentencesText(sr.itemNote(i)!);
    expect(text(item("Doubtful for round 16. Expected back in round 16."))).toBe("Upitan u 16. kolu. Očekuje se povratak u 16. kolu.");
    expect(text(item("Hamstring injury. Doubtful for round 16.", { reason: "injury", injury_type: "Hamstring injury" }))).toBe(
      "Povreda zadnje lože. Upitan u 16. kolu.",
    );
    expect(text(item("Coach's decision. Doubtful for round 16.", { reason: "coach" }))).toBe("Odluka trenera. Upitan u 16. kolu.");
    expect(text(item("Thigh injury. Expected to play in round 16.", { to: "expected", reason: "injury", injury_type: "Thigh" }))).toBe(
      "Povreda butine. Očekuje se da igra u 16. kolu.",
    );
    expect(text(item("Ankle injury. Doubtful for round 16.", { reason: "injury", injury_type: "Ankle" }))).toBe("Povreda skočnog zgloba. Upitan u 16. kolu.");
  });

  it("writes the other stored notes of the live feed in Serbian too", () => {
    const text = (i: ReturnType<typeof item>) => sr.sentencesText(sr.itemNote(i)!);
    expect(text(item("Knee discomfort. Doubtful for round 16.", { reason: "injury", injury_type: "Knee discomfort" }))).toBe("Tegobe sa kolenom. Upitan u 16. kolu.");
    expect(text(item("Groin injury. Out of round 16. Out for 2–3 weeks.", { to: "out", reason: "injury", injury_type: "Groin injury" }))).toBe(
      "Povreda prepona. Ne igra u 16. kolu. Van terena 2–3 nedelje.",
    );
    expect(text(item("Little finger fracture. Out of rounds 16–22. Expected back in late January 2027.", { to: "out", reason: "injury", injury_type: "Little finger fracture" }))).toBe(
      "Prelom malog prsta. Ne igra od 16. do 22. kola. Očekuje se povratak krajem januara 2027.",
    );
    expect(text(item("Calf strain. Out with no return date.", { to: "out", reason: "injury", injury_type: "Calf strain" }))).toBe("Istegnuće lista. Ne igra, datum povratka nije poznat.");
    expect(text(item("Injury. Expected to play in round 16.", { to: "expected", reason: "injury" }))).toBe("Povreda. Očekuje se da igra u 16. kolu.");
    expect(text(item("Illness. Game-time decision for round 16.", { to: "gtd", reason: "illness" }))).toBe("Bolest. Odluka pred utakmicu u 16. kolu.");
  });

  it("keeps as written only what it can neither write nor find in the list", () => {
    const note = sr.itemNote(item("Sore toe after a dunk. Doubtful for round 16.", { reason: "injury", injury_type: "Sore toe after a dunk" }))!;
    expect(note).toEqual([[{ written: "Sore toe after a dunk." }], ["Upitan u 16. kolu."]]);
  });
});

describe("the source's wording on an English page", () => {
  afterAll(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("is unchanged: the stored note as written, the phrase as the source wrote it", async () => {
    const en = await load("en");
    expect(en.itemNote(item("Hamstring injury. Doubtful for round 16.", { reason: "injury", injury_type: "Hamstring injury" }))).toEqual([
      [{ written: "Hamstring injury. Doubtful for round 16." }],
    ]);
    expect(en.noteSentences(parts({ kind: "written", text: "Knee discomfort" }))[0]).toEqual([{ written: "Knee discomfort" }, "."]);
  });
});
