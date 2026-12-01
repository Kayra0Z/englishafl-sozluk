import type { Annotation } from "../../lib/db";
import { tOf } from "../../lib/i18n";
import { PrintEntry, PrintSection, printDocument } from "../../ui/PrintDocument";
import { annotationGroups } from "./annotations";
import styles from "./HighlightsPrint.module.css";
import type { TocEntry } from "./model";
import { LIBRARY } from "./strings";

const quoteText = (text: string) =>
  text
    .replace(/\p{Cf}/gu, "")
    .replace(/\s+/g, " ")
    .trim();

export function printHighlights(
  book: { title: string; source?: string; lang?: string; toc: TocEntry[] },
  annotations: Annotation[],
): Promise<void> {
  const t = tOf(LIBRARY);
  const groups = annotationGroups(book.toc, annotations);
  const all = groups.flatMap((g) => g.annotations);
  const notes = all.filter((a) => a.note?.trim()).length;
  return printDocument(
    {
      kind: t.highlightsTitle,
      title: book.title,
      source: book.source,
      summary: t.highlightsSummary(all.length, notes),
    },
    groups.map((group) => (
      <PrintSection
        key={group.annotations[0]?.id}
        title={group.annotations[0]?.orphan ? <span className={styles.label}>{group.title}</span> : group.title}
      >
        {group.annotations.map((a) => (
          <PrintEntry key={a.id}>
            <div className={styles.entry} data-color={a.color}>
              <p className={styles.quote} lang={book.lang}>
                {quoteText(a.quote)}
              </p>
              {a.note?.trim() && <p className={styles.note}>{a.note.trim()}</p>}
            </div>
          </PrintEntry>
        ))}
      </PrintSection>
    )),
  );
}
