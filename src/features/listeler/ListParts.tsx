import { M3eBottomSheet } from "@m3e/react/bottom-sheet";
import { M3eButton } from "@m3e/react/button";
import { M3eFormField } from "@m3e/react/form-field";
import { M3eIcon } from "@m3e/react/icon";
import { M3eIconButton } from "@m3e/react/icon-button";
import { M3eList, M3eListAction } from "@m3e/react/list";
import { lazy, Suspense, useId, useState } from "react";
import { useCloseOnBack } from "../../app/nav";
import { createList, type ListEntry, useLists, writeErrorMessage } from "../../lib/db";
import { useT } from "../../lib/i18n";
import { notify } from "../../lib/platform";
import { useDragReorder } from "../../ui/useDragReorder";
import { useLongPress } from "../../ui/useLongPress";
import styles from "./Lists.module.css";
import { LISTS, listName } from "./strings";

const SwipeRow = lazy(() => import("../sozluk/SwipeRow"));

export function EntryRow({
  entry,
  summary,
  isCurrent,
  canReorder,
  canSwipe,
  onOpen,
  onSelect,
  onMove,
  onDrop,
  onRemove,
}: {
  entry: ListEntry;
  summary: string | undefined;
  isCurrent: boolean;
  canReorder: boolean;
  canSwipe: boolean;
  onOpen: () => void;
  onSelect: () => void;
  onMove: (by: number, via: "pointer" | "key") => boolean;
  onDrop: () => void;
  onRemove: () => void;
}) {
  const { wasLong, ...press } = useLongPress(onSelect, onSelect);
  const t = useT(LISTS);
  const { offset, isDragging, handle } = useDragReorder({ onMove, onDrop });
  const row = (
    <M3eListAction
      className={styles.entry}
      aria-current={isCurrent ? "true" : undefined}
      data-dragging={isDragging ? "" : undefined}
      style={isDragging ? { translate: `0 ${offset}px` } : undefined}
      {...press}
      onClick={() => {
        if (!wasLong()) onOpen();
      }}
    >
      {canReorder && (
        <M3eIconButton slot="leading" aria-label={t.reorderHandle(entry.word)} className={styles.handle} {...handle}>
          <M3eIcon name="drag_indicator" />
        </M3eIconButton>
      )}
      <span className="title-medium serif">{entry.word}</span>
      <span slot="supporting-text" className={styles.summary}>
        {summary || " "}
      </span>
      {entry.note && <M3eIcon slot="trailing" name="sticky_note_2" className="muted" />}
    </M3eListAction>
  );
  if (!canSwipe || canReorder) return row;
  return (
    <Suspense fallback={row}>
      <SwipeRow actionClassName={styles.swipeAction} onDismissed={onRemove}>
        {row}
      </SwipeRow>
    </Suspense>
  );
}

export function FileSheet({
  mode,
  isOpen,
  count,
  currentId,
  onPick,
  onClose,
}: {
  mode: "move" | "copy";
  isOpen: boolean;
  count: number;
  currentId: number;
  onPick: (listId: number, name: string) => void;
  onClose: () => void;
}) {
  const lists = useLists();
  const [name, setName] = useState("");
  const t = useT(LISTS);
  const id = useId();
  useCloseOnBack(isOpen, onClose);
  const others = lists?.filter((l) => l.id !== currentId) ?? [];

  const create = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    try {
      const listId = await createList(trimmed);
      setName("");
      onPick(listId, trimmed);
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
      open={isOpen}
      onClosed={onClose}
    >
      <h2 slot="header" className="title-large">
        {t.fileTitle(count, mode === "move")}
      </h2>
      {others.length > 0 && (
        <M3eList className={styles.list}>
          {others.map((list) => (
            <M3eListAction key={list.id} onClick={() => onPick(list.id, listName(list))}>
              <span slot="leading" className={styles.badge} data-builtin={list.kind === "saved"}>
                <M3eIcon
                  name={list.kind === "saved" ? "bookmark" : "format_list_bulleted"}
                  filled={list.kind === "saved"}
                />
              </span>
              <span className="body-large serif">{listName(list)}</span>
              <span slot="supporting-text">{list.count === 0 ? t.empty : t.words(list.count)}</span>
            </M3eListAction>
          ))}
        </M3eList>
      )}
      <form
        className={styles.newList}
        onSubmit={(e) => {
          e.preventDefault();
          void create();
        }}
      >
        <M3eFormField variant="outlined" className={styles.field}>
          <label slot="label" htmlFor={id}>
            {t.newList}
          </label>
          <input
            id={id}
            value={name}
            maxLength={60}
            autoComplete="off"
            enterKeyHint="done"
            onChange={(e) => setName(e.target.value)}
          />
        </M3eFormField>
        <M3eButton variant="tonal" type="submit" disabled={!name.trim()}>
          <M3eIcon slot="icon" name="add" />
          {t.create}
        </M3eButton>
      </form>
    </M3eBottomSheet>
  );
}
