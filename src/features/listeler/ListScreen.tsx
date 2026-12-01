import { M3eButton } from "@m3e/react/button";
import { M3eFilterChip, M3eFilterChipSet } from "@m3e/react/chips";
import { M3eFormField } from "@m3e/react/form-field";
import { M3eIcon } from "@m3e/react/icon";
import { M3eList, M3eListOption, M3eSelectionList } from "@m3e/react/list";
import { M3eMenu, M3eMenuItem, M3eMenuItemRadio, M3eMenuTrigger } from "@m3e/react/menu";
import type { M3eFilterChipSetElement } from "@m3e/web/chips";
import type { M3eSelectionListElement } from "@m3e/web/list";
import { useEffect, useId, useState } from "react";
import { nav, useCloseOnBack } from "../../app/nav";
import { usePush } from "../../app/TabStack";
import {
  type Card,
  copyEntries,
  type ListEntry,
  moveEntry,
  removeEntries,
  removeList,
  renameList,
  restoreEntries,
  restoreList,
  SAVED_LIST_ID,
  setListSort,
  undoCopy,
  useList,
  useListEntries,
  writeErrorMessage,
} from "../../lib/db";
import { useT } from "../../lib/i18n";
import { activeMode, hasFeature } from "../../lib/modes";
import { notify, saveFile, useHasMouse } from "../../lib/platform";
import { useSettings } from "../../lib/settings";
import { IconButton } from "../../ui/IconButton";
import { Screen } from "../../ui/Screen";
import { EmptyState } from "../../ui/Section";
import { COMMON } from "../../ui/strings";
import { useGrowingList } from "../../ui/useGrowingList";
import { lookupBrief } from "../sozluk/dictionary";
import { loadExam } from "../sozluk/exam";
import { moveFocus, useOpenWord, useSelectedWord } from "../sozluk/SearchScreen";
import { isStudied, matchesQuery, progressOf, shownSort, sortEntries, sortsFor, type WordInfo } from "./entries";
import { EntryRow, FileSheet } from "./ListParts";
import { ListProgress } from "./ListProgress";
import styles from "./Lists.module.css";
import { ListNameDialog } from "./ListsScreen";
import { fileNameFor, toTsv } from "./listFile";
import { PasteWordsDialog } from "./PasteWordsDialog";
import { LISTS, listName } from "./strings";
import { useStudyDayEnd } from "./useStudyDay";

type StatusFilter = "all" | "fresh" | "learning" | "known" | "hard";
const STATUS_FILTERS: readonly StatusFilter[] = ["all", "fresh", "learning", "known", "hard"];
const matchesStatus = (card: Card | undefined, filter: StatusFilter): boolean => {
  if (filter === "all") return true;
  if (filter === "fresh") return !card || card.state === 0;
  if (filter === "known") return card !== undefined && card.state === 2 && card.stability >= 7;
  if (filter === "learning")
    return card !== undefined && card.state !== 0 && !(card.state === 2 && card.stability >= 7);
  return card !== undefined && (card.lapses >= 2 || card.difficulty >= 7);
};

const SEARCH_FROM = 8;

const run = async (task: () => Promise<unknown>) => {
  try {
    await task();
  } catch (error) {
    notify(writeErrorMessage(error));
  }
};

const NO_CARDS: ReadonlyMap<string, Card> = new Map();
const EMPTY_INFO: ReadonlyMap<string, WordInfo> = new Map();

export function ListScreen({ params }: { params: string[] }) {
  const listId = Number(params[0]);
  const t = useT(LISTS);
  const common = useT(COMMON);
  const list = useList(listId);
  const data = useListEntries(listId);
  const openWord = useOpenWord();
  const currentWord = useSelectedWord();
  const hasMouse = useHasMouse();
  const ids = `list-${useId().replace(/[^\w-]/g, "")}`;
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  const [picked, setPicked] = useState<ReadonlySet<number> | null>(null);
  const [filing, setFiling] = useState<{ mode: "move" | "copy"; isOpen: boolean }>({ mode: "move", isOpen: false });
  const [isRenaming, setRenaming] = useState(false);
  const [isPasting, setPasting] = useState(false);
  const [isPrinting, setPrinting] = useState(false);

  const dayEnd = useStudyDayEnd();
  const push = usePush();

  const [drag, setDrag] = useState<{ order: number[]; base: typeof data } | null>(null);
  useCloseOnBack(picked !== null, () => setPicked(null));
  const { limit, more } = useGrowingList(data?.entries.length ?? 0);

  const entries = data?.entries ?? [];
  const cards = data?.cards ?? NO_CARDS;
  const hasStudied = [...cards.values()].some(isStudied);
  const sort = shownSort(list?.sort ?? "added", hasStudied);
  const preSorted = sortEntries(entries, sort, EMPTY_INFO, cards);
  const preFiltered =
    hasStudied && statusFilter !== "all"
      ? preSorted.filter((e) => matchesStatus(cards.get(e.word), statusFilter))
      : preSorted;

  const infoTarget = sort === "frequency" || query.trim() !== "" ? entries : preFiltered.slice(0, limit + 24);
  const info = useWordInfo(infoTarget);

  if (list === null) {
    return (
      <Screen title={t.list}>
        <EmptyState icon="error" title={t.notFound} description={t.maybeDeleted} />
      </Screen>
    );
  }

  const dueCount = entries.filter((e) => {
    const card = cards.get(e.word);
    return card !== undefined && card.state !== 0 && card.due < dayEnd;
  }).length;
  const freshCount = entries.filter((e) => (cards.get(e.word)?.state ?? 0) === 0).length;

  const studyStatus = [dueCount > 0 && t.dueWords(dueCount), !hasStudied && freshCount > 0 && t.newWords(freshCount)]
    .filter(Boolean)
    .join(" · ");
  const sorts = sortsFor(hasStudied);
  const sorted = sortEntries(entries, sort, info, cards);
  const byStatus =
    hasStudied && statusFilter !== "all"
      ? sorted.filter((e) => matchesStatus(cards.get(e.word), statusFilter))
      : sorted;
  const filtered = query ? byStatus.filter((e) => matchesQuery(e, info.get(e.word)?.summary, query)) : byStatus;
  const byId = new Map(entries.map((e) => [e.id, e]));
  const dragOrder = drag?.base === data ? drag?.order : undefined;
  const shown = dragOrder ? dragOrder.map((id) => byId.get(id)).filter((e) => e !== undefined) : filtered;
  const visible = shown.slice(0, limit);
  const selected = picked ? entries.filter((e) => picked.has(e.id)) : [];
  const isSelecting = picked !== null;
  const isAllSelected = selected.length === filtered.length;
  const canReorder = sort === "manual" && !query && statusFilter === "all" && !isSelecting;
  const isUserList = list !== undefined && list.kind !== "saved";

  const exportList = async () => {
    const cache = await loadWordInfoBatch(
      sorted.map((e) => e.word),
      useSettings.getState().mode,
    );
    const accent = useSettings.getState().accent;
    const rows = sorted.map((e) => {
      const w = cache.get(e.word);
      const ipa = accent === "en-GB" ? (w?.ipaGb ?? w?.ipa) : w?.ipa;
      return [e.word, ipa ? `/${ipa}/` : "", w?.summary, e.note, e.context?.sentence];
    });
    saveFile(fileNameFor(list ? listName(list) : ""), toTsv(rows), "text/tab-separated-values");
  };

  const printAsPdf = async () => {
    if (isPrinting) return;
    setPrinting(true);
    try {
      const { printList } = await import("./ListPrint");
      await printList(list ? listName(list) : "", sorted);
    } catch {
      notify(t.pdfFailed);
    } finally {
      setPrinting(false);
    }
  };

  const select = (chosen: Iterable<number>) => setPicked(new Set(chosen));
  const stopSelecting = () => setPicked(null);

  const remove = (removing: number[]) =>
    run(async () => {
      const rows = await removeEntries(removing);
      stopSelecting();
      const [first] = rows;
      if (!first) return;
      notify(rows.length === 1 ? t.removedOne(first.word) : t.removedMany(rows.length), {
        label: common.undo,
        onAction: () => void run(() => restoreEntries(rows)),
      });
    });

  const fileTo = (targetId: number, name: string) =>
    run(async () => {
      const move = filing.mode === "move";
      setFiling((f) => ({ ...f, isOpen: false }));
      const result = await copyEntries(
        selected.map((e) => e.id),
        targetId,
        move,
      );
      stopSelecting();
      const count = move ? result.removed.length : result.added.length;
      if (count === 0) {
        notify(t.alreadyThere(name));
        return;
      }
      notify(t.filed(count, name, move, move ? 0 : result.skipped), {
        label: common.undo,
        onAction: () => void run(() => undoCopy(result)),
      });
    });

  const deleteList = () =>
    run(async () => {
      const removed = await removeList(listId);
      if (!removed) return;
      nav.pop();
      notify(t.listDeleted(removed.list.name), {
        label: common.undo,
        onAction: () => void run(() => restoreList(removed)),
      });
    });

  const moveRow = (id: number, by: number, via: "pointer" | "key") => {
    const order = dragOrder ?? shown.map((e) => e.id);
    const from = order.indexOf(id);
    const to = Math.min(Math.max(from + by, 0), order.length - 1);
    if (from === -1 || from === to) return false;
    if (via === "key") {
      void run(() => moveEntry(listId, id, to));
      return true;
    }
    const next = [...order];
    next.splice(to, 0, ...next.splice(from, 1));
    setDrag({ order: next, base: data });
    return true;
  };
  const dropRow = (id: number) => {
    const index = dragOrder?.indexOf(id) ?? -1;
    if (index === -1) return;
    moveEntry(listId, id, index).catch((error: unknown) => {
      setDrag(null);
      notify(writeErrorMessage(error));
    });
  };

  const actions = isSelecting ? (
    <>
      <IconButton
        label={isAllSelected ? t.clearSelection : t.selectAll}
        onClick={() => select(isAllSelected ? [] : filtered.map((e) => e.id))}
      >
        <M3eIcon name={isAllSelected ? "deselect" : "select_all"} />
      </IconButton>
      <IconButton
        label={t.move}
        disabled={selected.length === 0}
        onClick={() => setFiling({ mode: "move", isOpen: true })}
      >
        <M3eIcon name="drive_file_move" />
      </IconButton>
      <IconButton
        label={t.copy}
        disabled={selected.length === 0}
        onClick={() => setFiling({ mode: "copy", isOpen: true })}
      >
        <M3eIcon name="content_copy" />
      </IconButton>
      <IconButton
        label={t.removeFromList}
        disabled={selected.length === 0}
        onClick={() => void remove(selected.map((e) => e.id))}
      >
        <M3eIcon name="delete" />
      </IconButton>
    </>
  ) : (
    <>
      {entries.length > 1 && (
        <>
          <IconButton label={t.sort}>
            <M3eIcon name="sort" />
            <M3eMenuTrigger htmlFor={`${ids}-sort`} />
          </IconButton>
          <M3eMenu id={`${ids}-sort`}>
            {sorts.map((s) => (
              <M3eMenuItemRadio
                key={s.value}
                checked={sort === s.value}
                onClick={() => void run(() => setListSort(listId, s.value))}
              >
                {s.label}
              </M3eMenuItemRadio>
            ))}
          </M3eMenu>
        </>
      )}
      {list !== undefined && (
        <>
          <IconButton label={t.more}>
            <M3eIcon name="more_vert" />
            <M3eMenuTrigger htmlFor={`${ids}-more`} />
          </IconButton>
          <M3eMenu id={`${ids}-more`}>
            {entries.length > 0 && (
              <M3eMenuItem onClick={() => select([])}>
                <M3eIcon slot="icon" name="checklist" />
                {t.selectWords}
              </M3eMenuItem>
            )}
            <M3eMenuItem onClick={() => setPasting(true)}>
              <M3eIcon slot="icon" name="content_paste" />
              {t.pasteWords}
            </M3eMenuItem>
            {entries.length > 0 && (
              <M3eMenuItem onClick={() => void exportList()}>
                <M3eIcon slot="icon" name="download" />
                {t.exportTsv}
              </M3eMenuItem>
            )}
            {isUserList && (
              <M3eMenuItem onClick={() => setRenaming(true)}>
                <M3eIcon slot="icon" name="edit" />
                {t.rename}
              </M3eMenuItem>
            )}
            {isUserList && (
              <M3eMenuItem onClick={() => void deleteList()}>
                <M3eIcon slot="icon" name="delete" />
                {t.deleteList}
              </M3eMenuItem>
            )}
          </M3eMenu>
        </>
      )}
    </>
  );

  return (
    <Screen
      title={isSelecting ? t.selected(selected.length) : list ? listName(list, t) : ""}
      size="large"
      actions={actions}
      leading={
        isSelecting ? (
          <IconButton slot="leading" label={t.closeSelection} onClick={stopSelecting}>
            <M3eIcon name="close" />
          </IconButton>
        ) : undefined
      }
    >
      {data && entries.length === 0 && (
        <EmptyState
          icon={listId === SAVED_LIST_ID ? "bookmark" : "format_list_bulleted"}
          title={t.noWordsYet}
          description={listId === SAVED_LIST_ID ? t.savedEmpty : t.listEmpty}
        />
      )}
      {entries.length > 0 && (
        <>
          {!isSelecting && (
            <div className={styles.study}>
              <div className={styles.studyActions}>
                <M3eButton variant="filled" onClick={() => push("calis", String(listId))}>
                  <M3eIcon slot="icon" name="school" />
                  {t.study}
                </M3eButton>
                <M3eButton variant="tonal" onClick={() => push("yazim", String(listId))}>
                  <M3eIcon slot="icon" name="spellcheck" />
                  {t.spelling}
                </M3eButton>
                <M3eButton variant="outlined" disabled={isPrinting} onClick={() => void printAsPdf()}>
                  <M3eIcon slot="icon" name="picture_as_pdf" />
                  PDF
                </M3eButton>
              </div>
              {hasStudied && (
                <ListProgress
                  progress={progressOf(
                    entries.map((e) => e.word),
                    cards,
                  )}
                  withLegend
                />
              )}
              {studyStatus && <p className="body-medium muted">{studyStatus}</p>}
            </div>
          )}
          {entries.length >= SEARCH_FROM && (
            <M3eFormField variant="outlined" className={styles.search}>
              <M3eIcon slot="prefix" name="search" />
              <label slot="label" htmlFor={`${ids}-search`}>
                {t.searchList}
              </label>
              <input
                id={`${ids}-search`}
                type="search"
                enterKeyHint="search"
                autoComplete="off"
                spellCheck={false}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </M3eFormField>
          )}
          {hasStudied && !isSelecting && (
            <M3eFilterChipSet
              aria-label={t.filterByStatus}
              className={styles.filters}
              onChange={(e) => {
                const value = (e.currentTarget as M3eFilterChipSetElement).value;
                setStatusFilter(STATUS_FILTERS.find((f) => f === value) ?? "all");
              }}
            >
              {(
                [
                  ["all", t.filterAll],
                  ["fresh", t.filterFresh],
                  ["learning", t.filterLearning],
                  ["known", t.filterKnown],
                  ["hard", t.filterHard],
                ] as const
              ).map(([value, label]) => (
                <M3eFilterChip key={value} value={value} selected={statusFilter === value}>
                  {label}
                </M3eFilterChip>
              ))}
            </M3eFilterChipSet>
          )}
          <p className={`label-large muted ${styles.count}`}>
            {query || statusFilter !== "all" ? t.countOf(filtered.length, entries.length) : t.words(entries.length)}
            {entries.length > 1 && ` · ${sorts.find((s) => s.value === sort)?.label ?? ""}`}
          </p>
          {canReorder && <p className={`body-medium muted ${styles.hint}`}>{t.dragHint}</p>}
        </>
      )}
      {(query || statusFilter !== "all") && filtered.length === 0 && (
        <EmptyState icon="search_off" title={t.noMatch} description={t.noMatchText}>
          <M3eButton
            variant="tonal"
            onClick={() => {
              setQuery("");
              setStatusFilter("all");
            }}
          >
            {t.clearSearch}
          </M3eButton>
        </EmptyState>
      )}
      {picked ? (
        <M3eSelectionList
          multi
          aria-label={t.wordsLabel}
          className={styles.list}
          onChange={(e) => {
            const on = (e.currentTarget as M3eSelectionListElement).selected.map((o) => Number(o.value));
            const mounted = new Set(visible.map((s) => s.id));
            const hidden = [...picked].filter((id) => !mounted.has(id));
            select([...hidden, ...on]);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") stopSelecting();
          }}
        >
          {visible.map((entry) => (
            <M3eListOption key={entry.id} value={String(entry.id)} selected={picked.has(entry.id)}>
              <span className="title-medium serif">{entry.word}</span>
              <span slot="supporting-text" className={styles.summary}>
                {info.get(entry.word)?.summary || " "}
              </span>
            </M3eListOption>
          ))}
        </M3eSelectionList>
      ) : (
        <M3eList className={styles.list} onKeyDown={(e) => moveFocus(e)}>
          {visible.map((entry) => (
            <EntryRow
              key={entry.id}
              entry={entry}
              summary={info.get(entry.word)?.summary}
              isCurrent={entry.word === currentWord}
              canReorder={canReorder}
              canSwipe={!hasMouse}
              onOpen={() => openWord(entry.word)}
              onSelect={() => select([entry.id])}
              onMove={(by, via) => moveRow(entry.id, by, via)}
              onDrop={() => dropRow(entry.id)}
              onRemove={() => void remove([entry.id])}
            />
          ))}
        </M3eList>
      )}
      {shown.length > limit && more}
      <FileSheet
        mode={filing.mode}
        isOpen={filing.isOpen}
        count={selected.length}
        currentId={listId}
        onPick={(id, name) => void fileTo(id, name)}
        onClose={() => setFiling((f) => ({ ...f, isOpen: false }))}
      />
      <PasteWordsDialog listId={listId} open={isPasting} onClose={() => setPasting(false)} />
      <ListNameDialog
        open={isRenaming}
        title={t.renameList}
        action={t.save}
        initial={list?.name ?? ""}
        onClose={() => setRenaming(false)}
        onSubmit={async (name) => {
          try {
            await renameList(listId, name);
            setRenaming(false);
            return true;
          } catch (error) {
            notify(writeErrorMessage(error));
            return false;
          }
        }}
      />
    </Screen>
  );
}

interface CachedWordInfo extends WordInfo {
  ipa?: string;
  ipaGb?: string;
}

const knownByMode = new Map<string, Map<string, CachedWordInfo>>();
const cacheFor = (mode: string) => {
  let map = knownByMode.get(mode);
  if (!map) {
    map = new Map();
    knownByMode.set(mode, map);
  }
  return map;
};

async function loadWordInfoBatch(
  words: readonly string[],
  mode: string,
  onProgress?: (updated: Map<string, CachedWordInfo>) => void,
): Promise<Map<string, CachedWordInfo>> {
  const known = cacheFor(mode);
  const queue = words.filter((word) => word && !known.has(word));
  if (queue.length === 0) return known;
  let index = 0;
  let loaded = 0;
  const wantExam = hasFeature(activeMode(), "exam");
  const worker = async () => {
    while (index < queue.length) {
      const word = queue[index++];
      if (!word || known.has(word)) continue;
      const brief = await lookupBrief(word).catch(() => undefined);
      if (brief === undefined) continue;
      let summary = brief?.summary ?? "";
      if (!summary && wantExam) {
        const exam = await loadExam(word).catch(() => null);
        summary = exam?.senses[0]?.tr ?? "";
      }
      known.set(word, {
        summary,
        zipf: brief?.zipf ?? 0,
        ...(brief?.ipa && { ipa: brief.ipa }),
        ...(brief?.ipaGb && { ipaGb: brief.ipaGb }),
      });
      loaded++;
      if (onProgress && loaded % 12 === 0) onProgress(known);
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, queue.length) }, worker));
  return known;
}

function useWordInfo(entries: readonly ListEntry[]): ReadonlyMap<string, WordInfo> {
  const mode = useSettings((s) => s.mode);
  const [state, setState] = useState<{ mode: string; map: ReadonlyMap<string, WordInfo> }>(() => ({
    mode,
    map: new Map(cacheFor(mode)),
  }));
  const words = entries.map((e) => e.word).join("\n");
  useEffect(() => {
    const list = words ? words.split("\n") : [];
    const known = cacheFor(mode);
    const missing = list.filter((word) => word && !known.has(word));
    if (missing.length === 0) {
      setState((prev) => (prev.mode === mode && prev.map.size === known.size ? prev : { mode, map: new Map(known) }));
      return;
    }
    let isCurrent = true;
    void loadWordInfoBatch(missing, mode, (partial) => {
      if (isCurrent) setState({ mode, map: new Map(partial) });
    }).then((updated) => {
      if (isCurrent) setState({ mode, map: new Map(updated) });
    });
    return () => {
      isCurrent = false;
    };
  }, [words, mode]);
  return state.mode === mode ? state.map : cacheFor(mode);
}
