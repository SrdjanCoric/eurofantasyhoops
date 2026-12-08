// The sources' own injury wording ("Knee discomfort", "Left ankle sprain") in Greek, reviewed by hand:
// the same phrases as the Serbian list (lib/injury-phrases-sr), so a phrase a Greek page would show as
// the source wrote it is written in Greek instead. Keys are the English phrase as `phraseKey` writes
// it; values are lower case, and the caller capitalises one that starts a sentence.

export const INJURY_PHRASES_EL: Readonly<Record<string, string>> = {
  "achilles injury": "τραυματισμός στον αχίλλειο τένοντα",
  "ankle injury": "τραυματισμός στον αστράγαλο",
  "calf strain": "θλάση στη γάμπα",
  "elbow injury": "τραυματισμός στον αγκώνα",
  "groin injury": "τραυματισμός στη βουβωνική χώρα",
  "hamstring injury": "τραυματισμός στους οπίσθιους μηριαίους",
  "knee discomfort": "ενόχληση στο γόνατο",
  "knee injury": "τραυματισμός στο γόνατο",
  "left ankle sprain": "διάστρεμμα στον αριστερό αστράγαλο",
  "left hand injury": "τραυματισμός στο αριστερό χέρι",
  "left shoulder contusion": "κάκωση στον αριστερό ώμο",
  "left thigh injury": "τραυματισμός στον αριστερό μηρό",
  "little finger fracture": "κάταγμα στο μικρό δάχτυλο",
  "minor calf tear": "μικρή ρήξη στη γάμπα",
  "neck injury": "τραυματισμός στον αυχένα",
  "psoas injury": "τραυματισμός στον ψοΐτη",
  "rib injury": "τραυματισμός σε πλευρό",
  "right thigh tendon tear": "ρήξη τένοντα δεξιού μηρού",
  "thigh injury": "τραυματισμός στον μηρό",
};
