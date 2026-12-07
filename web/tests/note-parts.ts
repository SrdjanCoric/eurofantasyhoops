import type { InjuryStatus, NoteParts } from "@/lib/site-data";

/** An entry's note parts: `status` over `rounds`, with no reason and no return unless `more` gives them. */
export const noteParts = (status: InjuryStatus = "out", rounds = [15], more: Partial<NoteParts> = {}): NoteParts => ({
  written: null,
  reason: null,
  status,
  rounds,
  open_ended: false,
  squad_round: status === "not_in_squad" ? rounds[0] : null,
  commented: false,
  return: null,
  fantasy_out: false,
  ...more,
});

/** Note parts whose note is `note` as written (an owner's note), for tests that only need some text. */
export const writtenParts = (note: string, status: InjuryStatus = "out", rounds = [15]): NoteParts => noteParts(status, rounds, { written: note });
