import { tOf } from "../../lib/i18n";
import { activeMode } from "../../lib/modes";
import { PrintEntry, PrintSection, printDocument } from "../../ui/PrintDocument";
import styles from "./ChartPrint.module.css";
import { AI } from "./strings";
import type { Chart, ChartMode } from "./tasks";

export function printChart(word: string, chart: Chart, mode: ChartMode): Promise<void> {
  const t = tOf(AI);
  const learning = activeMode().learning;
  const kind = mode === "sinav" ? `${t.title} · YDT/YDS` : t.title;
  return printDocument(
    { kind, title: word, summary: t.byAi },
    <>
      <PrintSection>
        <ol className={styles.senses}>
          {chart.senses.map((sense) => (
            <PrintEntry key={`${sense.pos}-${sense.meaning}`}>
              <li className={styles.sense}>
                <p className={styles.meaning}>
                  <span className={styles.pos}>{sense.pos}</span>
                  <span className={styles.gloss}>{sense.meaning}</span>
                </p>
                <p className={styles.example} lang={learning}>
                  {sense.example}
                </p>
                {sense.exampleTr && <p className={styles.exampleTr}>{sense.exampleTr}</p>}
                {sense.synonyms.length > 0 && (
                  <p className={styles.synonyms} lang={learning}>
                    <span className={styles.label}>{t.synonyms}:</span> {sense.synonyms.join(" · ")}
                  </p>
                )}
              </li>
            </PrintEntry>
          ))}
        </ol>
      </PrintSection>

      {(chart.collocations.length > 0 || chart.family.length > 0) && (
        <div className={styles.columns}>
          {chart.collocations.length > 0 && (
            <PrintSection title={t.patterns}>
              <ul className={styles.list} lang={learning}>
                {chart.collocations.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </PrintSection>
          )}
          {chart.family.length > 0 && (
            <PrintSection title={t.family}>
              <ul className={styles.list} lang={learning}>
                {chart.family.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </PrintSection>
          )}
        </div>
      )}

      {chart.confusables.length > 0 && (
        <PrintSection title={t.confused}>
          {chart.confusables.map((c) => (
            <PrintEntry key={c.word}>
              <p className={styles.confusable}>
                <strong lang={learning}>{c.word}</strong> — {c.note}
              </p>
            </PrintEntry>
          ))}
        </PrintSection>
      )}

      {chart.notes.length > 0 && (
        <PrintSection title={mode === "sinav" ? t.examNotes : t.notes}>
          <ul className={styles.notes}>
            {chart.notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </PrintSection>
      )}
    </>,
  );
}
