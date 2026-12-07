import type { Metadata } from "next";
import type { ReactNode } from "react";
import TextParts from "@/components/TextParts";
import { ABOUT_NOTES } from "@/lib/about-notes";
import { ABOUT, pageMetadata } from "@/lib/page-meta";
import { SHOW_PREDICTIONS } from "@/lib/predictions";
import { t, textParts } from "@/lib/text";

export const metadata: Metadata = pageMetadata(ABOUT);

function Formula({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="formula" data-formula="">
      <div className="ch">
        <h3 className="h3">{title}</h3>
        <span className="tag-small">{t("about.ourFormula")}</span>
      </div>
      {children}
    </div>
  );
}

/**
 * /about/: where the data comes from and, in plain English, each rule of ours. Every threshold and
 * scale named here is the one the package uses; a change to a rule changes its paragraph here too.
 * The sections on difficulty, expected points, expected price changes and the game projection show
 * only while predictions are shown; otherwise the price rule is explained for the break-even alone.
 */
export default function AboutRoute() {
  return (
    <main id="main" className="stack textpage">
      <div className="pagehead">
        <div className="eyebrow">{t("page.site")}</div>
        <h1 className="h1">{t("meta.about.title")}</h1>
        <p className="small muted">{t("about.lead")}</p>
      </div>

      <section className="card">
        <h2 className="h2">{t("about.data")}</h2>
        <p>{t("about.data.sources")}</p>
        <p>{t("about.data.updates")}</p>
      </section>

      <section className="card">
        <h2 className="h2">{t("about.fantasy")}</h2>
        <p>{t("about.fantasy.text")}</p>
      </section>

      <section className="card">
        <h2 className="h2">{t("about.own")}</h2>
        <p>{t("about.own.text")}</p>

        {SHOW_PREDICTIONS && (
          <>
            <Formula title={t("about.clubDifficulty")}>
              <p>{t("about.clubDifficulty.text")}</p>
            </Formula>
            <Formula title={t("about.positionDifficulty")}>
              <p>{t("about.positionDifficulty.text")}</p>
            </Formula>
            <Formula title={t("about.playerDifficulty")}>
              <p>{t("about.playerDifficulty.text")}</p>
            </Formula>
          </>
        )}

        <Formula title={t("about.dvp")}>
          <p>{t("about.dvp.text")}</p>
          <p>{t("about.dvp.pir")}</p>
        </Formula>

        <Formula title={t("about.consistency")}>
          <p>
            <TextParts
              parts={textParts("about.consistency.text", {
                min: <b>{t("about.consistency.min")}</b>,
                max: <b>{t("about.consistency.max")}</b>,
                spread: <b>{t("about.consistency.spread")}</b>,
                above: <b>{t("about.consistency.above")}</b>,
              })}
            />
          </p>
        </Formula>

        <Formula title={t("about.awards")}>
          <p>
            <TextParts
              parts={textParts("about.awards.text", {
                mvp: <b>{t("award.mvp")}</b>,
                fire: <b>{t("award.onFire")}</b>,
                guardian: <b>{t("award.guardian")}</b>,
                conductor: <b>{t("award.conductor")}</b>,
                rebounder: <b>{t("award.rebounder")}</b>,
                value: <b>{t("award.bestValue")}</b>,
              })}
            />
          </p>
        </Formula>

        {SHOW_PREDICTIONS ? (
          <>
            <Formula title={t("about.expectedPoints")}>
              <p>{t("about.expectedPoints.text")}</p>
              <p>{t("about.expectedPoints.injuries")}</p>
            </Formula>
            <Formula title={t("about.priceChanges")}>
              <p>{t("about.priceChanges.text")}</p>
            </Formula>
          </>
        ) : (
          <Formula title={t("about.breakEven")}>
            <p>{t("about.breakEven.text")}</p>
          </Formula>
        )}

        <Formula title={t("about.teamAdvanced")}>
          <p>{t("about.teamAdvanced.text")}</p>
        </Formula>

        {SHOW_PREDICTIONS && (
          <Formula title={t("about.projection")}>
            <p>{t("about.projection.text")}</p>
          </Formula>
        )}
      </section>

      <section className="card" id="page-notes">
        <h2 className="h2">{t("about.notes")}</h2>
        <p>{t("about.notes.lead")}</p>
        {ABOUT_NOTES.map((note) => (
          <div className="formula" id={note.id} key={note.id}>
            <div className="ch">
              <h3 className="h3">{note.title}</h3>
            </div>
            <p>{note.sentences.join(" ")}</p>
          </div>
        ))}
      </section>

      <section className="card">
        <h2 className="h2">{t("about.not")}</h2>
        <p>{SHOW_PREDICTIONS ? t("about.not.predicted") : t("about.not.text")}</p>
      </section>
    </main>
  );
}
