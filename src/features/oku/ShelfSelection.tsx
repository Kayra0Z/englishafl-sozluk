import { M3eIcon } from "@m3e/react/icon";
import { useState } from "react";
import { usePush } from "../../app/TabStack";
import type { Book } from "../../lib/db";
import { useT } from "../../lib/i18n";
import { IconButton } from "../../ui/IconButton";
import { CollectionSheet } from "./CollectionViews";
import { removeBooksWithUndo, setFinishedMany } from "./library";
import { isFinished } from "./shelf";
import { SHELF } from "./strings";

export function SelectionActions({
  selected,
  onSelectAll,
  onDone,
}: {
  selected: Book[];
  onSelectAll: () => void;
  onDone: () => void;
}) {
  const t = useT(SHELF);
  const push = usePush();
  const [isCollecting, setCollecting] = useState(false);
  const none = selected.length === 0;
  const allFinished = !none && selected.every(isFinished);
  const only = selected.length === 1 ? selected[0] : undefined;

  return (
    <>
      <IconButton label={t.selectAll} onClick={onSelectAll}>
        <M3eIcon name="select_all" />
      </IconButton>
      <IconButton label={t.collections} disabled={none} onClick={() => setCollecting(true)}>
        <M3eIcon name="collections_bookmark" />
      </IconButton>
      <IconButton
        label={allFinished ? t.markUnread : t.markFinished}
        disabled={none}
        onClick={() => void setFinishedMany(selected, !allFinished)}
      >
        <M3eIcon name={allFinished ? "remove_done" : "done_all"} />
      </IconButton>
      {only && (
        <IconButton label={t.bookInfo} onClick={() => push("bilgi", String(only.id))}>
          <M3eIcon name="info" />
        </IconButton>
      )}
      <IconButton
        label={t.delete}
        disabled={none}
        onClick={() => {
          void removeBooksWithUndo(selected.map((b) => b.id));
          onDone();
        }}
      >
        <M3eIcon name="delete" />
      </IconButton>
      <CollectionSheet bookIds={selected.map((b) => b.id)} isOpen={isCollecting} onClose={() => setCollecting(false)} />
    </>
  );
}
