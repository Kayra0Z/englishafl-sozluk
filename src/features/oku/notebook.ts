import type { Annotation, Book } from "../../lib/db";
import { tOf } from "../../lib/i18n";
import type { HighlightColor } from "../../lib/settings";
import { annotationsMarkdown, colorOf } from "./annotations";
import { fold } from "./shelf";
import { SHELF } from "./strings";

export type NotebookBook = Pick<Book, "id" | "title" | "author" | "toc">;

export interface NotebookGroup {
  book: NotebookBook;

  annotations: Annotation[];

  latest: number;
}

const byPlace = (a: Annotation, b: Annotation) =>
  a.anchor.start.section - b.anchor.start.section ||
  a.anchor.start.block - b.anchor.start.block ||
  a.anchor.start.offset - b.anchor.start.offset;

export function notebook(
  annotations: readonly Annotation[],
  books: readonly NotebookBook[],
  query: string,
  color: HighlightColor | null,
): NotebookGroup[] {
  const q = fold(query);
  const byId = new Map(books.map((b) => [b.id, b]));
  const groups = new Map<number, NotebookGroup>();
  for (const a of annotations) {
    if (a.kind === "bookmark") continue;
    const book = byId.get(a.bookId);
    if (!book) continue;
    if (color !== null && colorOf(a) !== color) continue;
    if (q && !fold(`${a.quote} ${a.note ?? ""} ${book.title} ${book.author ?? ""}`).includes(q)) continue;
    const group = groups.get(book.id);
    if (group) {
      group.annotations.push(a);
      group.latest = Math.max(group.latest, a.createdAt);
    } else {
      groups.set(book.id, { book, annotations: [a], latest: a.createdAt });
    }
  }
  const out = [...groups.values()].sort((a, b) => b.latest - a.latest);
  for (const g of out) g.annotations.sort(byPlace);
  return out;
}

export function notebookMarkdown(groups: readonly NotebookGroup[]): string {
  const books = groups.map((g) =>
    annotationsMarkdown(g.book, g.annotations).replace(/^# /, "## ").replace(/\n## /g, "\n### "),
  );
  return `# ${tOf(SHELF).notebook}\n\n${books.join("\n")}`;
}

export const notebookCount = (groups: readonly NotebookGroup[]) => groups.reduce((n, g) => n + g.annotations.length, 0);
