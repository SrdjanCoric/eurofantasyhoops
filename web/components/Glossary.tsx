import { GLOSSARY, GLOSSARY_INTRO, GLOSSARY_OWN } from "@/lib/glossary";
import { t } from "@/lib/text";

/**
 * The "Glossary" block under the all-players table, as in the mock-up. A native details element,
 * so it opens and closes from its title line with the mouse, the keyboard or no JavaScript at all.
 */
export default function Glossary() {
  return (
    <details className="card gloss">
      <summary>
        <h2 className="ct">{t("glossary.title")}</h2>
        <span className="cs">{t("glossary.sub")}</span>
      </summary>
      <p className="small muted gloss-intro">{GLOSSARY_INTRO}</p>
      {GLOSSARY.flatMap((group) => [
        <h3 key={`h-${group.heading}`}>{group.heading}</h3>,
        <dl key={`l-${group.heading}`}>
          {group.entries.map((e) => (
            <div key={e.name}>
              <dt>{e.name}</dt>
              <dd>
                {e.text}
                {e.formula && <code>{e.formula}</code>}
              </dd>
            </div>
          ))}
        </dl>,
      ])}
      <p className="small muted gloss-own">{GLOSSARY_OWN}</p>
    </details>
  );
}
