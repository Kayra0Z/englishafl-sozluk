import type { ListEntry } from "../../lib/db";
import { tOf } from "../../lib/i18n";
import { activeMode, hasFeature } from "../../lib/modes";
import { useSettings } from "../../lib/settings";
import { PrintEntry, PrintSection, printDocument } from "../../ui/PrintDocument";
import { lookupBrief, withArticle } from "../sozluk/dictionary";
import { type CefrLevel, type ExamEntry, examParts, loadCefr, loadExam } from "../sozluk/exam";
import styles from "./ListPrint.module.css";
import { LISTS } from "./strings";

interface RowData {
  entry: ListEntry;
  ipa?: string;
  meanings: string;
  headword?: string;
  cefr?: CefrLevel;
  exam?: ExamEntry;
}

async function describeAll(entries: readonly ListEntry[]): Promise<RowData[]> {
  const mode = activeMode();
  const isGb = useSettings.getState().accent === "en-GB";
  const wantExam = hasFeature(mode, "exam");
  const wantCefr = mode.learning === "en";
  const out = new Array<RowData>(entries.length);
  let index = 0;

  const worker = async () => {
    while (index < entries.length) {
      const i = index++;
      const entry = entries[i];
      if (!entry) continue;
      const [brief, exam, cefr] = await Promise.all([
        lookupBrief(entry.word).catch(() => null),
        wantExam ? loadExam(entry.word).catch(() => null) : Promise.resolve(null),
        wantCefr ? loadCefr(entry.word).catch(() => null) : Promise.resolve(null),
      ]);
      const ipa = isGb ? (brief?.ipaGb ?? brief?.ipa) : brief?.ipa;
      const headword = brief?.noun && brief.headword === entry.word ? withArticle(entry.word, brief.noun) : undefined;
      const examMeaning = exam?.senses[0]?.tr;
      const meanings =
        examMeaning && brief?.summary && !brief.summary.includes(examMeaning)
          ? `${examMeaning} · ${brief.summary}`
          : (examMeaning ?? brief?.summary ?? "");
      const level = exam?.level ?? cefr ?? undefined;
      out[i] = {
        entry,
        ...(ipa && { ipa }),
        meanings,
        ...(headword && { headword }),
        ...(level && { cefr: level }),
        ...(exam && { exam }),
      };
    }
  };

  await Promise.all(Array.from({ length: Math.min(6, entries.length) }, worker));
  return out;
}

export async function printList(name: string, entries: readonly ListEntry[]): Promise<void> {
  const rows = await describeAll(entries);
  const learning = activeMode().learning;
  return printDocument(
    { kind: tOf(LISTS).wordList, title: name, summary: tOf(LISTS).words(entries.length) },
    <PrintSection>
      {rows.map(({ entry, ipa, meanings, headword, cefr, exam }) => {
        const examSentence = !entry.context?.sentence ? exam?.senses.find((s) => s.example)?.example : undefined;
        const note = entry.note?.trim() || exam?.note;
        return (
          <PrintEntry key={entry.id}>
            <div className={styles.item}>
              <p className={styles.head} lang={learning}>
                <span className={styles.word}>{headword ?? entry.word}</span>
                {ipa && <span className={styles.ipa}>/{ipa}/</span>}
                {cefr && <span className={styles.badge}>{cefr}</span>}
                {exam && <span className={styles.examBadge}>YDT</span>}
              </p>
              {meanings && <p className={styles.meanings}>{meanings}</p>}
              {entry.context?.sentence && (
                <p className={styles.sentence} lang={learning}>
                  {entry.context.sentence}
                </p>
              )}
              {examSentence && (
                <p className={styles.sentence} lang={learning}>
                  {examParts(examSentence).map((part) =>
                    part.bold ? (
                      <strong key={`${part.start}:${part.text}`} className={styles.highlight}>
                        {part.text}
                      </strong>
                    ) : (
                      <span key={`${part.start}:${part.text}`}>{part.text}</span>
                    ),
                  )}
                </p>
              )}
              {note && <p className={styles.note}>{note}</p>}
            </div>
          </PrintEntry>
        );
      })}
    </PrintSection>,
  );
}
