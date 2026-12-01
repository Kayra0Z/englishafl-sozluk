import {
  type Annotation,
  addAnnotation,
  type Locator,
  removeAnnotation,
  restoreAnnotation,
  updateAnnotation,
  writeErrorMessage,
} from "../../lib/db";
import { tOf } from "../../lib/i18n";
import { haptic, notify } from "../../lib/platform";
import { useSettings } from "../../lib/settings";
import { COMMON } from "../../ui/strings";
import { anchorFor, excerpt } from "./annotations";
import type { NoteDraft } from "./HighlightSheet";
import { plainText } from "./lookup";
import { type Block, blockText } from "./model";
import { READER } from "./strings";

export function addHighlight(bookId: number, text: string, range: Range): void {
  const anchor = anchorFor(range);
  if (!anchor) {
    notify(tOf(READER).cannotHighlight);
    return;
  }
  addAnnotation({
    bookId,
    section: anchor.start.section,
    kind: "highlight",
    anchor,
    quote: plainText(text),
    color: useSettings.getState().readerHighlight,
  }).then(
    () => haptic(),
    (error) => notify(writeErrorMessage(error)),
  );
}

export function noteDraftFor(text: string, range: Range): NoteDraft | null {
  const anchor = anchorFor(range);
  if (anchor) return { anchor, quote: plainText(text), note: "" };
  notify(tOf(READER).cannotNote);
  return null;
}

export async function saveNote({ id, anchor, quote }: NoteDraft, bookId: number, text: string): Promise<void> {
  const note = text.trim() || undefined;
  try {
    if (id !== undefined) await updateAnnotation(id, { note });
    else if (note) {
      await addAnnotation({
        bookId,
        section: anchor.start.section,
        kind: "highlight",
        anchor,
        quote,
        note,
        color: useSettings.getState().readerHighlight,
      });
    }
  } catch (error) {
    notify(writeErrorMessage(error));
  }
}

export async function toggleBookmark(
  bookId: number,
  bookmark: Annotation | undefined,
  at: Locator,
  block: Block | undefined,
): Promise<Locator | undefined> {
  try {
    if (bookmark) {
      await removeAnnotation(bookmark.id);
      notify(tOf(READER).bookmarkRemoved, {
        label: tOf(COMMON).undo,
        onAction: () => void restoreAnnotation(bookmark).catch((error) => notify(writeErrorMessage(error))),
      });
      return undefined;
    }
    const text = block ? blockText(block) : "";
    const quote = excerpt(text.slice(at.offset)) || excerpt(text);
    await addAnnotation({ bookId, section: at.section, kind: "bookmark", anchor: { start: at, end: at }, quote });
    haptic();
    return at;
  } catch (error) {
    notify(writeErrorMessage(error));
    return undefined;
  }
}
