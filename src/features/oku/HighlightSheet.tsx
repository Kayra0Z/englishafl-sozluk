import { M3eBottomSheet } from "@m3e/react/bottom-sheet";
import { M3eButton } from "@m3e/react/button";
import { M3eFormField } from "@m3e/react/form-field";
import { M3eIcon } from "@m3e/react/icon";
import { M3eMenu, M3eMenuItem, M3eMenuTrigger } from "@m3e/react/menu";
import { useEffect, useId, useState } from "react";
import { useCloseOnBack } from "../../app/nav";
import {
  type Annotation,
  type Locator,
  loadSections,
  removeAnnotation,
  restoreAnnotation,
  updateAnnotation,
  writeErrorMessage,
} from "../../lib/db";
import { useT } from "../../lib/i18n";
import { copyText, notify, saveFile } from "../../lib/platform";
import { type HighlightColor, useSettings } from "../../lib/settings";
import { IconButton } from "../../ui/IconButton";
import { COMMON } from "../../ui/strings";
import { type Anchor, colorOf, HIGHLIGHT_COLORS } from "./annotations";
import { BlockView } from "./Blocks";
import type { Block } from "./model";
import styles from "./Reader.module.css";
import { READER, SHELF } from "./strings";

const canShare = typeof navigator !== "undefined" && "share" in navigator;

export function HighlightSheet({
  annotation,
  word,
  title,
  author,
  onClose,
  onLookUp,
  onWrite,
}: {
  annotation: Annotation | undefined;
  word?: { word: string; range: Range };
  title: string;
  author?: string;
  onClose: () => void;
  onLookUp: (word: string, range: Range) => void;
  onWrite: (annotation: Annotation) => void;
}) {
  const t = useT(READER);
  const common = useT(COMMON);
  const shelf = useT(SHELF);
  const [shown, setShown] = useState(annotation);
  if (annotation && annotation !== shown) setShown(annotation);
  useCloseOnBack(annotation !== undefined, onClose);
  const current = colorOf(shown ?? {});
  const shareMenu = `share-${useId().replace(/[^\w-]/g, "")}`;

  const shareText = (quote: string) => {
    const text = `“${quote}”\n— ${[title, author].filter(Boolean).join(", ")}`;
    if (canShare) navigator.share({ text }).catch(() => undefined);
    else void copyText(text);
  };

  const shareImage = async (quote: string) => {
    try {
      const { renderQuoteCard } = await import("../sozluk/shareCard");
      const blob = await renderQuoteCard(quote, title, author, shown?.note);
      const file = new File([blob], `${title}.png`, { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title }).catch(() => undefined);
      } else {
        saveFile(file.name, blob, "image/png");
      }
    } catch {
      notify(t.imageFailed);
    }
  };

  const recolor = (color: HighlightColor) => {
    if (!shown) return;
    useSettings.setState({ readerHighlight: color });
    updateAnnotation(shown.id, { color }).catch((error) => notify(writeErrorMessage(error)));
  };

  const remove = async () => {
    if (!shown) return;
    onClose();
    try {
      await removeAnnotation(shown.id);
      notify(shown.note ? t.noteDeleted : t.highlightDeleted, {
        label: common.undo,
        onAction: () => void restoreAnnotation(shown).catch((error) => notify(writeErrorMessage(error))),
      });
    } catch (error) {
      notify(writeErrorMessage(error));
    }
  };

  return (
    <M3eBottomSheet
      modal
      hideable
      handle
      handleLabel={t.swipeToClose}
      detents={["fit"]}
      open={annotation !== undefined}
      onClosed={onClose}
    >
      <h2 slot="header" className="title-large">
        {shown?.note ? t.note : t.highlight}
      </h2>
      {shown && (
        <div className={styles.annotation}>
          <blockquote className={`body-large serif ${styles.quote}`}>{shown.quote}</blockquote>
          {shown.note && <p className={`body-large ${styles.noteText}`}>{shown.note}</p>}
          <fieldset className={styles.swatches} aria-label={t.color}>
            {HIGHLIGHT_COLORS.map(({ color }) => (
              <IconButton
                key={color}
                label={shelf.colors[color] ?? color}
                aria-pressed={current === color ? "true" : "false"}
                onClick={() => recolor(color)}
              >
                <M3eIcon
                  name={current === color ? "check_circle" : "circle"}
                  filled
                  style={{ color: `var(--reader-swatch-${color})` }}
                />
              </IconButton>
            ))}
          </fieldset>
          <div className={styles.annotationActions}>
            {word && (
              <M3eButton
                variant="text"
                onClick={() => {
                  onClose();
                  onLookUp(word.word, word.range);
                }}
              >
                <M3eIcon slot="icon" name="search" />
                {t.lookUp}
              </M3eButton>
            )}
            <M3eButton variant="text" onClick={() => onWrite(shown)}>
              <M3eIcon slot="icon" name="edit_note" />
              {shown.note ? t.editNote : t.addNote}
            </M3eButton>
            <M3eButton variant="text" onClick={() => void copyText(shown.quote)}>
              <M3eIcon slot="icon" name="content_copy" />
              {t.copy}
            </M3eButton>
            <M3eButton variant="text">
              <M3eIcon slot="icon" name="share" />
              {t.share}
              <M3eMenuTrigger htmlFor={shareMenu} />
            </M3eButton>
            <M3eMenu id={shareMenu}>
              <M3eMenuItem onClick={() => shareText(shown.quote)}>
                <M3eIcon slot="icon" name="notes" />
                {canShare ? t.asText : t.copyText}
              </M3eMenuItem>
              <M3eMenuItem onClick={() => void shareImage(shown.quote)}>
                <M3eIcon slot="icon" name="image" />
                {t.asImage}
              </M3eMenuItem>
            </M3eMenu>
            <M3eButton variant="text" onClick={() => void remove()}>
              <M3eIcon slot="icon" name="delete" />
              {t.delete}
            </M3eButton>
          </div>
        </div>
      )}
    </M3eBottomSheet>
  );
}

export interface NoteDraft {
  id?: number;
  anchor: Anchor;
  quote: string;
  note: string;
}

export function NoteWriter({
  draft,
  onClose,
  onSave,
}: {
  draft: NoteDraft | undefined;
  onClose: () => void;
  onSave: (draft: NoteDraft, note: string) => void;
}) {
  const t = useT(READER);
  const [shown, setShown] = useState(draft);
  const [text, setText] = useState(draft?.note ?? "");
  if (draft && draft !== shown) {
    setShown(draft);
    setText(draft.note);
  }
  useCloseOnBack(draft !== undefined, onClose);
  return (
    <M3eBottomSheet
      modal
      hideable
      handle
      handleLabel={t.swipeToClose}
      detents={["fit"]}
      open={draft !== undefined}
      onClosed={onClose}
      onOpened={(e) => (e.currentTarget as HTMLElement).querySelector("textarea")?.focus()}
    >
      <h2 slot="header" className="title-large">
        {t.note}
      </h2>
      <div className={styles.annotation}>
        {shown && <blockquote className={`body-large serif ${styles.quote}`}>{shown.quote}</blockquote>}
        <M3eFormField variant="outlined" className={styles.searchField}>
          <label slot="label" htmlFor="annotation-note">
            {t.yourNote}
          </label>
          <textarea id="annotation-note" rows={4} value={text} onChange={(e) => setText(e.target.value)} />
        </M3eFormField>
        <div className={styles.noteActions}>
          <M3eButton variant="filled" onClick={() => shown && onSave(shown, text)}>
            {t.save}
          </M3eButton>
        </div>
      </div>
    </M3eBottomSheet>
  );
}

type NoteState = { status: "loading" } | { status: "ready"; block: Block } | { status: "missing" };

export function NoteSheet({
  bookId,
  at,
  onClose,
  onGo,
}: {
  bookId: number;
  at: Locator | undefined;
  onClose: () => void;
  onGo: (locator: Locator) => void;
}) {
  const t = useT(READER);
  const [note, setNote] = useState<NoteState>({ status: "loading" });
  const [shown, setShown] = useState(at);
  if (at && at !== shown) setShown(at);
  useCloseOnBack(at !== undefined, onClose);

  useEffect(() => {
    if (!at) return;
    let isCurrent = true;
    setNote({ status: "loading" });
    loadSections(bookId, [at.section])
      .then(([section]) => {
        const block = section?.blocks[at.block];
        if (isCurrent) setNote(block ? { status: "ready", block } : { status: "missing" });
      })
      .catch(() => isCurrent && setNote({ status: "missing" }));
    return () => {
      isCurrent = false;
    };
  }, [bookId, at]);

  return (
    <M3eBottomSheet
      modal
      hideable
      handle
      handleLabel={t.swipeToClose}
      detents={["fit"]}
      open={at !== undefined}
      onClosed={onClose}
    >
      <h2 slot="header" className="title-large">
        {t.note}
      </h2>
      <div className={`selectable ${styles.note}`}>
        {note.status === "ready" && <BlockView block={note.block} index={0} />}
        {note.status === "missing" && <p className="body-medium muted">{t.noteMissing}</p>}
      </div>
      {shown && (
        <div className={styles.noteActions}>
          <M3eButton variant="text" onClick={() => onGo(shown)}>
            {t.readInNote}
            <M3eIcon slot="trailing-icon" name="arrow_forward" />
          </M3eButton>
        </div>
      )}
    </M3eBottomSheet>
  );
}
