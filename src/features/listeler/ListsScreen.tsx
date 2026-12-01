import { M3eButton } from "@m3e/react/button";
import { M3eCard } from "@m3e/react/card";
import { M3eFab } from "@m3e/react/fab";
import { M3eIcon } from "@m3e/react/icon";
import { M3eIconButton } from "@m3e/react/icon-button";
import { M3eList, M3eListAction } from "@m3e/react/list";
import { useState } from "react";
import { usePush, useScreen } from "../../app/TabStack";
import { isBackupDue, lastBackupLabel } from "../../lib/backupReminder";
import {
  createList,
  importReadyList,
  moveList,
  useBookCount,
  useDueCount,
  useEntryCount,
  useLists,
  useListWords,
  type WordList,
  writeErrorMessage,
} from "../../lib/db";
import { useT } from "../../lib/i18n";
import { offerInstall } from "../../lib/install";
import { useMode } from "../../lib/modes";
import { notify, saveFile } from "../../lib/platform";
import { useSettings } from "../../lib/settings";
import { IconButton } from "../../ui/IconButton";
import { NameDialog, type NameDialogProps } from "../../ui/NameDialog";
import { Screen } from "../../ui/Screen";
import { Section } from "../../ui/Section";
import { useDragReorder } from "../../ui/useDragReorder";
import { moveFocus } from "../sozluk/SearchScreen";
import { type Progress, progressOf } from "./entries";
import { ListProgress } from "./ListProgress";
import styles from "./Lists.module.css";
import { loadReadyList, type ReadyList, readyListsFor, readyListUrl } from "./readyLists";
import { LISTS, listName } from "./strings";
import { useStudyDayEnd } from "./useStudyDay";

const SORT_FROM = 3;

export function ListsScreen() {
  const t = useT(LISTS);
  const lists = useLists();
  const words = useListWords();
  const [isCreating, setCreating] = useState(false);
  const push = usePush();
  const dueCount = useDueCount(useStudyDayEnd()) ?? 0;
  const { child } = useScreen();

  const [isSorting, setSorting] = useState(false);
  const [dragOrder, setDragOrder] = useState<{ order: number[]; base: typeof lists } | null>(null);
  const order = dragOrder && dragOrder.base === lists ? dragOrder.order : undefined;
  const byId = new Map(lists?.map((l) => [l.id, l]));
  const shown = order ? order.flatMap((id) => byId.get(id) ?? []) : (lists ?? []);

  const moveRow = (id: number, by: number, via: "pointer" | "key") => {
    const ids = shown.map((l) => l.id);
    const from = ids.indexOf(id);
    const to = Math.min(Math.max(from + by, 0), ids.length - 1);
    if (from === -1 || from === to) return false;
    if (via === "key") {
      moveList(id, to).catch((error: unknown) => notify(writeErrorMessage(error)));
      return true;
    }
    ids.splice(to, 0, ...ids.splice(from, 1));
    setDragOrder({ order: ids, base: lists });
    return true;
  };
  const dropRow = (id: number) => {
    const index = order?.indexOf(id) ?? -1;
    if (index === -1) return;
    moveList(id, index).catch((error: unknown) => {
      setDragOrder(null);
      notify(writeErrorMessage(error));
    });
  };

  const actions = (lists?.length ?? 0) >= SORT_FROM && (
    <IconButton
      toggle
      selected={isSorting}
      label={isSorting ? t.finishSorting : t.sortLists}
      onClick={() => setSorting(!isSorting)}
    >
      <M3eIcon name={isSorting ? "check" : "swap_vert"} />
    </IconButton>
  );
  const openList = child?.route === "liste" ? Number(child.params[0]) : undefined;

  const fab = (
    <M3eFab variant="primary-container" size="small" extended onClick={() => setCreating(true)}>
      <M3eIcon name="add" />
      <span slot="label">{t.newList}</span>
    </M3eFab>
  );

  return (
    <Screen title={t.lists} size="large" fab={fab} actions={actions || undefined}>
      {dueCount > 0 && (
        <Section>
          <M3eCard variant="filled" className={styles.today}>
            <div slot="content" className={styles.todayBody}>
              <div>
                <p className="label-medium muted">{t.today}</p>
                <p className="title-large serif">{t.dueWords(dueCount)}</p>
              </div>
              <M3eButton variant="filled" onClick={() => push("calis", "bugun")}>
                <M3eIcon slot="icon" name="school" />
                {t.study}
              </M3eButton>
            </div>
          </M3eCard>
        </Section>
      )}
      <BackupReminder />
      <Section>
        <M3eList className={styles.list} onKeyDown={(e) => moveFocus(e)}>
          {shown.map((list) => (
            <ListRow
              key={list.id}
              list={list}
              progress={words && progressOf(words.byList.get(list.id) ?? [], words.cards)}
              isCurrent={list.id === openList}
              isSorting={isSorting}
              onOpen={() => push("liste", String(list.id))}
              onMove={(by, via) => moveRow(list.id, by, via)}
              onDrop={() => dropRow(list.id)}
            />
          ))}
        </M3eList>
      </Section>

      {lists && !isSorting && <ReadyLists lists={lists} onOpen={(id) => push("liste", String(id))} />}

      <CreateListDialog
        open={isCreating}
        onClose={() => setCreating(false)}
        onCreated={(id) => push("liste", String(id))}
      />
    </Screen>
  );
}

function ListRow({
  list,
  progress,
  isCurrent,
  isSorting,
  onOpen,
  onMove,
  onDrop,
}: {
  list: WordList & { count: number };

  progress: Progress | undefined;
  isCurrent: boolean;
  isSorting: boolean;
  onOpen: () => void;
  onMove: (by: number, via: "pointer" | "key") => boolean;
  onDrop: () => void;
}) {
  const { offset, isDragging, handle } = useDragReorder({ onMove, onDrop });
  const t = useT(LISTS);
  return (
    <M3eListAction
      className={styles.entry}
      aria-current={isCurrent ? "true" : undefined}
      data-dragging={isDragging ? "" : undefined}
      style={isDragging ? { translate: `0 ${offset}px` } : undefined}
      onClick={onOpen}
    >
      <span slot="leading" className={styles.badge} data-builtin={list.kind === "saved"}>
        <M3eIcon name={list.kind === "saved" ? "bookmark" : "format_list_bulleted"} filled={list.kind === "saved"} />
      </span>
      <span className="title-medium serif">{listName(list, t)}</span>
      <span slot="supporting-text" className={styles.rowSupport}>
        {list.count === 0 ? t.empty : t.words(list.count)}
        {progress && progress.learning + progress.known > 0 && <ListProgress progress={progress} />}
      </span>
      {isSorting ? (
        <M3eIconButton
          slot="trailing"
          aria-label={t.reorderHandle(listName(list, t))}
          className={styles.handle}
          {...handle}
        >
          <M3eIcon name="drag_indicator" />
        </M3eIconButton>
      ) : (
        <M3eIcon slot="trailing" name="chevron_right" />
      )}
    </M3eListAction>
  );
}

function ReadyLists({ lists, onOpen }: { lists: WordList[]; onOpen: (id: number) => void }) {
  const mode = useMode();
  const t = useT(LISTS);
  const [busy, setBusy] = useState<string | null>(null);

  const open = async (ready: ReadyList) => {
    const url = readyListUrl(ready.id);
    const mine = lists.find((l) => l.kind === "imported" && l.source?.url === url);
    if (mine && mine.source?.version === ready.version) {
      onOpen(mine.id);
      return;
    }
    if (busy) return;
    setBusy(ready.id);
    try {
      const words = await loadReadyList(ready.id);
      const displayName = t.readyNames[ready.id] ?? ready.name;
      const { listId, added, isNew } = await importReadyList({ url, version: ready.version }, displayName, words);
      if (isNew) notify(t.readyAdded(displayName, added));
      else if (added > 0) notify(t.readyUpdated(displayName, added));
      onOpen(listId);
    } catch (error) {
      if (mine) onOpen(mine.id);
      else notify(error instanceof Error && error.message === "list" ? t.readyFailed : writeErrorMessage(error));
    } finally {
      setBusy(null);
    }
  };

  if (readyListsFor(mode).length === 0) return null;
  return (
    <Section title={t.readyLists}>
      <M3eList className={styles.list}>
        {readyListsFor(mode).map((ready) => {
          const mine = lists.find((l) => l.kind === "imported" && l.source?.url === readyListUrl(ready.id));
          return (
            <M3eListAction key={ready.id} disabled={busy === ready.id} onClick={() => void open(ready)}>
              <span slot="leading" className={styles.badge}>
                <M3eIcon name={mine ? "check" : "download"} />
              </span>
              <span className="title-medium serif">{t.readyNames[ready.id] ?? ready.name}</span>
              <span slot="supporting-text">
                {mine ? t.inYourLists : t.words(ready.count)} · {t.readyDescriptions[ready.id]}
              </span>
              <M3eIcon slot="trailing" name={mine ? "chevron_right" : "add"} />
            </M3eListAction>
          );
        })}
      </M3eList>
    </Section>
  );
}

export function BackupReminder() {
  const t = useT(LISTS);
  const words = useEntryCount();
  const bookCount = useBookCount() ?? 0;
  const lastBackupAt = useSettings((s) => s.lastBackupAt);
  const dismissedAt = useSettings((s) => s.backupDismissedAt);
  const set = useSettings((s) => s.set);
  const [isBusy, setBusy] = useState(false);
  const [now] = useState(() => Date.now());
  if (words === undefined || !isBackupDue({ words, lastBackupAt, dismissedAt }, now)) return null;

  const backUp = async () => {
    if (isBusy) return;
    setBusy(true);
    try {
      const { backupFileName, createBackup, createBookBackup } = await import("../../lib/backup");
      if (bookCount > 0) {
        saveFile(backupFileName(new Date(), "zip"), await createBookBackup(), "application/zip");
      } else {
        saveFile(backupFileName(new Date()), JSON.stringify(await createBackup()), "application/json");
      }
      set("lastBackupAt", Date.now());
      notify(t.backupSaved);
    } catch {
      notify(t.backupFailed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section>
      <M3eCard variant="outlined" className={styles.today}>
        <div slot="content" className={styles.todayBody}>
          <div>
            <p className="title-medium">{lastBackupLabel(lastBackupAt, now)}</p>
            <p className="body-medium muted">{t.onlyHere(words)}</p>
          </div>
          <div className={styles.reminderActions}>
            <M3eButton variant="text" disabled={isBusy} onClick={() => set("backupDismissedAt", Date.now())}>
              {t.later}
            </M3eButton>
            <M3eButton variant="tonal" disabled={isBusy} onClick={() => void backUp()}>
              {t.backUp}
            </M3eButton>
          </div>
        </div>
      </M3eCard>
    </Section>
  );
}

function CreateListDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (id: number) => void;
}) {
  const t = useT(LISTS);
  const submit = async (name: string) => {
    let id: number;
    try {
      id = await createList(name);
    } catch (error) {
      notify(writeErrorMessage(error));
      return false;
    }
    onClose();
    notify(t.created);
    onCreated(id);
    offerInstall();
    return true;
  };
  return <ListNameDialog open={open} title={t.newList} action={t.create} onClose={onClose} onSubmit={submit} />;
}

export function ListNameDialog(props: Omit<NameDialogProps, "label">) {
  return <NameDialog label={useT(LISTS).listName} {...props} />;
}
