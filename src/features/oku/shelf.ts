import type { Book } from "../../lib/db";
import type { LibrarySort } from "../../lib/settings";

export const fold = (text: string) =>
  text.toLocaleLowerCase("tr").replace(/ı/g, "i").normalize("NFD").replace(/\p{M}/gu, "").trim();

export const isFinished = (book: Pick<Book, "progress">) => book.progress >= 0.995;

export const isReading = (book: Pick<Book, "progress">) => book.progress > 0 && !isFinished(book);

export function inProgress<T extends Pick<Book, "progress" | "openedAt">>(books: readonly T[]): T | undefined {
  return books.filter(isReading).toSorted((a, b) => b.openedAt - a.openedAt)[0];
}

export function togglePick(picked: ReadonlySet<number> | null, id: number): ReadonlySet<number> | null {
  const next = new Set(picked);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next.size === 0 ? null : next;
}

export type LibraryFilter = "all" | "reading" | "new" | "finished";

const collator = new Intl.Collator("tr", { sensitivity: "base", numeric: true });

const ORDER: Record<LibrarySort, (a: Book, b: Book) => number> = {
  opened: (a, b) => b.openedAt - a.openedAt,
  added: (a, b) => b.addedAt - a.addedAt,
  title: (a, b) => collator.compare(a.title, b.title),

  author: (a, b) =>
    Number(!a.author) - Number(!b.author) ||
    collator.compare(a.author ?? "", b.author ?? "") ||
    collator.compare(a.title, b.title),
};

export function shelve(books: Book[], sort: LibrarySort, filter: LibraryFilter, query: string): Book[] {
  const q = fold(query);
  return books
    .filter((b) => !q || fold(`${b.title} ${b.author ?? ""}`).includes(q))
    .filter((b) => {
      if (filter === "finished") return isFinished(b);
      if (filter === "new") return b.progress === 0;
      if (filter === "reading") return b.progress > 0 && !isFinished(b);
      return true;
    })
    .toSorted(ORDER[sort]);
}
