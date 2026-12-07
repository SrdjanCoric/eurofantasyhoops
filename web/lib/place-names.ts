// Country and city names as each language writes them. The data gives them in English ("France",
// "Belgrade"); a language with its own names for them shows those, and a name not listed here stays
// as the data writes it. Arenas and clubs are names, never translated.
import { SITE_LANG, type Lang } from "./language.ts";

/** Serbian (Latin script) names for every country and city the data holds today. */
const SR_PLACES: Record<string, string> = {
  // Countries
  Angola: "Angola",
  Australia: "Australija",
  Bahamas: "Bahami",
  "Bosnia and Herzegovina": "Bosna i Hercegovina",
  Brazil: "Brazil",
  Bulgaria: "Bugarska",
  "Cabo Verde": "Zelenortska Ostrva",
  Cameroon: "Kamerun",
  Canada: "Kanada",
  Chile: "Čile",
  Croatia: "Hrvatska",
  "Czech Republic": "Češka",
  Denmark: "Danska",
  "Dominican Republic": "Dominikanska Republika",
  Finland: "Finska",
  France: "Francuska",
  Gabon: "Gabon",
  Georgia: "Gruzija",
  Germany: "Nemačka",
  Greece: "Grčka",
  Guinea: "Gvineja",
  Hungary: "Mađarska",
  Ireland: "Irska",
  Israel: "Izrael",
  Italy: "Italija",
  Latvia: "Letonija",
  Lithuania: "Litvanija",
  Mali: "Mali",
  Montenegro: "Crna Gora",
  Nigeria: "Nigerija",
  "North Macedonia": "Severna Makedonija",
  Poland: "Poljska",
  Senegal: "Senegal",
  Serbia: "Srbija",
  Slovakia: "Slovačka",
  Slovenia: "Slovenija",
  "South Sudan": "Južni Sudan",
  Spain: "Španija",
  Sweden: "Švedska",
  Turkiye: "Turska",
  Ukraine: "Ukrajina",
  "United Arab Emirates": "Ujedinjeni Arapski Emirati",
  "United Kingdom": "Ujedinjeno Kraljevstvo",
  "United States of America": "SAD",
  // Cities
  Barcelona: "Barselona",
  Belgrade: "Beograd",
  Bologna: "Bolonja",
  Dubai: "Dubai",
  Istanbul: "Istanbul",
  Kaunas: "Kaunas",
  Madrid: "Madrid",
  Munich: "Minhen",
  Paris: "Pariz",
  Piraeus: "Pirej",
  Valencia: "Valensija",
};

const PLACES: Partial<Record<Lang, Record<string, string>>> = { sr: SR_PLACES };

/** A country or city from the data in `lang`: "Francuska" for "France" in Serbian; the data's own name otherwise. */
export const placeName = (name: string, lang: Lang = SITE_LANG): string => PLACES[lang]?.[name] ?? name;
