import { Fragment, type ReactNode } from "react";
import { useT } from "../../lib/i18n";
import { useMode } from "../../lib/modes";
import { TappableTerm, TappableText } from "../../ui/TappableText";
import styles from "./AiAnalysis.module.css";
import { AI } from "./strings";
import type { Chart, ChartMode } from "./tasks";

export function ChartView({ chart, mode }: { chart: Chart; mode: ChartMode }) {
  const t = useT(AI);
  const learning = useMode().learning;
  return (
    <div className={styles.chart}>
      <ol className={styles.senses}>
        {chart.senses.map((sense, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: intentional
          <li key={i} className={styles.sense}>
            <div className={styles.meaning}>
              <span className={`label-medium ${styles.pos}`}>{sense.pos}</span>
              <span className="title-medium serif selectable">{sense.meaning}</span>
            </div>
            <p className="body-large serif selectable">
              <TappableText text={sense.example} />
            </p>
            {sense.exampleTr && <p className="body-medium muted selectable">{sense.exampleTr}</p>}
            {sense.synonyms.length > 0 && (
              <p className={`body-medium ${styles.synonyms}`}>
                <span className="label-medium muted">{t.synonyms}</span>
                <span className="serif">
                  <Terms terms={sense.synonyms} lang={learning} />
                </span>
              </p>
            )}
          </li>
        ))}
      </ol>
      {chart.collocations.length > 0 && (
        <Group title={t.patterns}>
          <ul className={styles.lines}>
            {chart.collocations.map((c) => (
              <li key={c} className="body-large serif selectable">
                <TappableText text={c} />
              </li>
            ))}
          </ul>
        </Group>
      )}
      {chart.family.length > 0 && (
        <Group title={t.family}>
          <ul className={styles.lines}>
            {chart.family.map((f) => (
              <li key={f} className="body-large serif selectable">
                <FamilyWord text={f} lang={learning} />
              </li>
            ))}
          </ul>
        </Group>
      )}
      {chart.confusables.length > 0 && (
        <Group title={t.confused}>
          <ul className={styles.lines}>
            {chart.confusables.map((c) => (
              <li key={c.word} className={styles.confusable}>
                <span className="body-large serif">
                  <TappableTerm text={c.word} lang={learning} />
                </span>
                <span className="body-medium muted selectable">{c.note}</span>
              </li>
            ))}
          </ul>
        </Group>
      )}
      {chart.notes.length > 0 && (
        <Group title={mode === "sinav" ? t.examNotes : t.notes}>
          <ul className={styles.notes}>
            {chart.notes.map((note) => (
              <li key={note} className="body-medium selectable">
                {note}
              </li>
            ))}
          </ul>
        </Group>
      )}
      <p className="label-small muted">{t.byAi}</p>
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={styles.group}>
      <h3 className="label-large muted">{title}</h3>
      {children}
    </section>
  );
}

function Terms({ terms, lang }: { terms: string[]; lang: "en" | "de" }) {
  return terms.map((term, i) => (
    <Fragment key={term}>
      {i > 0 && " · "}
      <TappableTerm text={term} lang={lang} />
    </Fragment>
  ));
}

function FamilyWord({ text, lang }: { text: string; lang: "en" | "de" }) {
  const match = /^(.*?)\s*\(([^)]*)\)\s*$/.exec(text);
  if (!match?.[1]) return <TappableText text={text} />;
  return (
    <>
      <TappableTerm text={match[1]} lang={lang} />{" "}
      <span className={`label-medium muted ${styles.sans}`}>{match[2]}</span>
    </>
  );
}
