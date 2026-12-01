import { M3eButton } from "@m3e/react/button";
import { M3eCard } from "@m3e/react/card";
import { M3eAssistChip, M3eChipSet } from "@m3e/react/chips";
import { M3eDialog } from "@m3e/react/dialog";
import { M3eFormField } from "@m3e/react/form-field";
import { M3eIcon } from "@m3e/react/icon";
import { useId, useState } from "react";
import { nav, useCloseOnBack } from "../../app/nav";
import { type Card, setWordNote, useWordStatus, type WordStatus, writeErrorMessage } from "../../lib/db";
import { tOf, useT } from "../../lib/i18n";
import { notify } from "../../lib/platform";
import { listPicker } from "../../ui/listPicker";
import { KNOWN_FROM } from "../listeler/entries";
import { span } from "../listeler/study";
import { SOZLUK } from "./strings";
import styles from "./Yours.module.css";

const HINT_FROM = 3;
const NOTE_MAX = 500;

export function studyLine(card: Pick<Card, "state" | "stability" | "due"> | undefined, now: number): string | null {
  if (!card || card.state === 0) return null;
  const t = tOf(SOZLUK);
  const label = card.state !== 2 ? t.learning : card.stability >= KNOWN_FROM ? t.known : t.reviewing;
  return card.due <= now ? t.due(label) : t.next(label, span(card.due - now));
}

export function lookupHint(status: Pick<WordStatus, "lists" | "lookups"> | undefined): string | null {
  if (!status || status.lists.length > 0 || status.lookups < HINT_FROM) return null;
  return tOf(SOZLUK).lookupHint(status.lookups);
}

export function LookupHint({ word, className }: { word: string; className?: string | undefined }) {
  const status = useWordStatus(word);
  const hint = lookupHint(status);
  if (status?.meaning || status?.note) {
    return (
      <div className={`${styles.remembered} ${className ?? ""}`}>
        {status.meaning && <p className="body-large serif">{status.meaning}</p>}
        {status.note && <p className={`body-medium serif ${styles.note}`}>{status.note}</p>}
      </div>
    );
  }
  return hint ? <p className={`body-small muted ${className ?? ""}`}>{hint}</p> : null;
}

export function Yours({
  word,
  className,
  headerClassName,
}: {
  word: string;
  className?: string | undefined;
  headerClassName?: string | undefined;
}) {
  const status = useWordStatus(word);
  const [isEditing, setEditing] = useState(false);
  const t = useT(SOZLUK);
  const [now] = useState(() => Date.now());
  if (!status) return null;
  const study = studyLine(status.card, now);
  const hint = lookupHint(status);
  const isListed = status.lists.length > 0;
  if (!isListed && !study && status.lookups < 2) return null;

  const openList = (id: number) => {
    nav.switchTab("listeler");
    nav.push("liste", String(id));
  };

  return (
    <M3eCard variant="filled" className={className}>
      <h2 slot="header" className={`title-medium ${headerClassName ?? ""}`}>
        <M3eIcon name="person" />
        {t.yours}
      </h2>
      <div slot="content" className={styles.body}>
        <M3eChipSet>
          {status.lists.map((list) => (
            <M3eAssistChip key={list.id} onClick={() => openList(list.id)}>
              <M3eIcon slot="icon" name="format_list_bulleted" />
              {list.name}
            </M3eAssistChip>
          ))}
          <M3eAssistChip onClick={() => listPicker.open(word)}>
            <M3eIcon slot="icon" name="add" />
            {t.addToList}
          </M3eAssistChip>
        </M3eChipSet>
        {study && <p className="body-medium">{study}</p>}
        {hint ? (
          <p className="body-medium muted">{hint}</p>
        ) : (
          status.lookups >= 2 && <p className="body-medium muted">{t.lookedUp(status.lookups)}</p>
        )}
        {status.note && <p className={`body-large serif selectable ${styles.note}`}>{status.note}</p>}
        {isListed && (
          <M3eButton variant="text" className={styles.edit} onClick={() => setEditing(true)}>
            <M3eIcon slot="icon" name="edit_note" />
            {status.note ? t.editNote : t.addNote}
          </M3eButton>
        )}
      </div>
      <NoteDialog word={word} note={status.note ?? ""} open={isEditing} onClose={() => setEditing(false)} />
    </M3eCard>
  );
}

export function NoteDialog({
  word,
  note,
  open,
  onClose,
}: {
  word: string;
  note: string;
  open: boolean;
  onClose: () => void;
}) {
  const [text, setText] = useState(note);
  const t = useT(SOZLUK);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setText(note);
  }
  const id = useId();
  useCloseOnBack(open, onClose);
  const save = async () => {
    try {
      await setWordNote(word, text);
      onClose();
      notify(text.trim() ? t.noteSaved : t.noteDeleted);
    } catch (error) {
      notify(writeErrorMessage(error));
    }
  };
  return (
    <M3eDialog open={open} onClosed={onClose} className={styles.dialog}>
      <span slot="header">{word}</span>
      <M3eFormField variant="outlined" className={styles.field}>
        <label slot="label" htmlFor={id}>
          {t.yourNote}
        </label>
        <textarea
          ref={(area) => area?.setAttribute("autofocus", "")}
          id={id}
          rows={4}
          value={text}
          maxLength={NOTE_MAX}
          onChange={(e) => setText(e.target.value)}
        />
      </M3eFormField>
      <div slot="actions">
        <M3eButton variant="text" onClick={onClose}>
          {t.discard}
        </M3eButton>
        <M3eButton variant="filled" onClick={() => void save()}>
          {t.save}
        </M3eButton>
      </div>
    </M3eDialog>
  );
}
