import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { savedPhraseLists } from "@/lib/injury-phrases-saved";
import { savedPhrasesText } from "@/lib/site-data";
import type { NoteParts } from "@/lib/site-data";

type NoteModule = typeof import("@/lib/injury-note");

/** injury-phrases.json as `elfantasy translate-phrases` writes it. */
const SAVED = {
  phrases: [
    { key: "plantar fasciitis", es: "Fascitis plantar", sr: null, el: "Πελματιαία απονευρωσίτιδα" },
    { key: "rested after a long trip", es: "Descansó tras un largo viaje", sr: "Odmarao se posle dugog puta", el: null },
    // The reviewed Serbian list already has this one: the list wins.
    { key: "knee injury", es: null, sr: "pogrešno", el: null },
  ],
};

const load = async (lang: "en" | "es" | "sr" | "el", saved: string) => {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_SITE_LANG", lang);
  vi.stubEnv("INJURY_PHRASES_SAVED", saved);
  return (await import("@/lib/injury-note")) as NoteModule;
};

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

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("the approved versions the scheduled build saved", () => {
  it("are read per language, leaving out a language with none", () => {
    const lists = savedPhraseLists(JSON.stringify(SAVED));
    expect(lists.es).toEqual({ "plantar fasciitis": "Fascitis plantar", "rested after a long trip": "Descansó tras un largo viaje" });
    expect(lists.sr).toEqual({ "rested after a long trip": "Odmarao se posle dugog puta", "knee injury": "pogrešno" });
    expect(lists.el).toEqual({ "plantar fasciitis": "Πελματιαία απονευρωσίτιδα" });
    expect(savedPhraseLists("")).toEqual({});
    expect(savedPhraseLists(undefined)).toEqual({});
  });

  it("come from the data folder's injury-phrases.json, as next.config.ts passes them on", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "phrases-"));
    expect(savedPhrasesText(dir)).toBe("");
    writeFileSync(path.join(dir, "injury-phrases.json"), JSON.stringify(SAVED));
    expect(JSON.parse(savedPhrasesText(dir))).toEqual(SAVED);
    expect(JSON.parse(savedPhrasesText(path.resolve("sample-data")))).toEqual({ phrases: [] });
  });

  it("show on each language's page, each language falling back to the phrase as written on its own", async () => {
    const saved = JSON.stringify(SAVED);
    const fasciitis = parts({ kind: "written", text: "Plantar fasciitis" });
    expect((await load("es", saved)).noteSentences(fasciitis)[0]).toEqual(["Fascitis plantar."]);
    expect((await load("el", saved)).noteSentences(fasciitis)[0]).toEqual(["Πελματιαία απονευρωσίτιδα."]);
    expect((await load("sr", saved)).noteSentences(fasciitis)[0]).toEqual([{ written: "Plantar fasciitis" }, "."]);
    expect((await load("en", saved)).noteSentences(fasciitis)[0]).toEqual([{ written: "Plantar fasciitis" }, "."]);
  });

  it("write the owner's note in the page's language, and as written where none is approved", async () => {
    const saved = JSON.stringify(SAVED);
    const note = parts(null, "Rested after a long trip.");
    expect((await load("sr", saved)).noteSentences(note)[0]).toEqual(["Odmarao se posle dugog puta."]);
    expect((await load("el", saved)).noteSentences(note)[0]).toEqual([{ written: "Rested after a long trip." }]);
  });

  it("never replace the reviewed list's version, and change nothing when the build saved none", async () => {
    const knee = parts({ kind: "written", text: "Knee injury" });
    expect((await load("sr", JSON.stringify(SAVED))).noteSentences(knee)[0]).toEqual(["Povreda kolena."]);
    const fasciitis = parts({ kind: "written", text: "Plantar fasciitis" });
    expect((await load("es", "")).noteSentences(fasciitis)[0]).toEqual([{ written: "Plantar fasciitis" }, "."]);
  });
});
