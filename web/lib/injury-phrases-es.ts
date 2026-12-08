// The sources' own injury wording ("Knee discomfort", "Left ankle sprain") in the Spanish of Spain,
// reviewed by hand: the same phrases as the Serbian list (lib/injury-phrases-sr), so a phrase a
// Spanish page would show as the source wrote it is written in Spanish instead. Keys are the English
// phrase as `phraseKey` writes it; values are lower case, and the caller capitalises one that starts a
// sentence.

export const INJURY_PHRASES_ES: Readonly<Record<string, string>> = {
  "achilles injury": "lesión en el tendón de Aquiles",
  "ankle injury": "lesión en el tobillo",
  "calf strain": "distensión en el gemelo",
  "elbow injury": "lesión en el codo",
  "groin injury": "lesión en la ingle",
  "hamstring injury": "lesión en los isquiotibiales",
  "knee discomfort": "molestias en la rodilla",
  "knee injury": "lesión en la rodilla",
  "left ankle sprain": "esguince en el tobillo izquierdo",
  "left hand injury": "lesión en la mano izquierda",
  "left shoulder contusion": "contusión en el hombro izquierdo",
  "left thigh injury": "lesión en el muslo izquierdo",
  "little finger fracture": "fractura en el dedo meñique",
  "minor calf tear": "pequeña rotura en el gemelo",
  "neck injury": "lesión en el cuello",
  "psoas injury": "lesión en el psoas",
  "rib injury": "lesión en una costilla",
  "right thigh tendon tear": "rotura del tendón del muslo derecho",
  "thigh injury": "lesión en el muslo",
};
