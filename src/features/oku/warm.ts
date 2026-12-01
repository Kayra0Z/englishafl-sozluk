import { type Book, warmSections } from "../../lib/db";
import { useSettings } from "../../lib/settings";
import { warmFace } from "./look";

const OPEN_MARK = "oku:open";

const whenIdle = (task: () => void) =>
  "requestIdleCallback" in window ? requestIdleCallback(task, { timeout: 2000 }) : setTimeout(task, 200);

export function warmBook(book: Book) {
  void import("./ReaderScreen").catch(() => undefined);
  const section = book.locator?.section ?? 0;
  const around = [section - 1, section, section + 1].filter((i) => i >= 0 && i < book.sectionCount);
  void warmSections(book.id, around).catch(() => undefined);
  const { readerFont, readerWeight } = useSettings.getState();
  warmFace(readerFont, readerWeight);
}

export function warmShelf(books: readonly Book[]) {
  const handle = whenIdle(() => {
    for (const book of books.slice(0, 3)) warmBook(book);
  });
  return () => ("cancelIdleCallback" in window ? cancelIdleCallback(handle) : clearTimeout(handle));
}

export function afterPaint(task: () => void) {
  let isDone = false;
  const once = () => {
    if (isDone) return;
    isDone = true;
    task();
  };
  requestAnimationFrame(() => setTimeout(once));
  setTimeout(once, 250);
}

export function markOpen() {
  performance.clearMarks(OPEN_MARK);
  performance.mark(OPEN_MARK);
}

export function measureOpen() {
  if (performance.getEntriesByName(OPEN_MARK, "mark").length === 0) return;
  performance.measure(OPEN_MARK, OPEN_MARK);
  performance.clearMarks(OPEN_MARK);
}
