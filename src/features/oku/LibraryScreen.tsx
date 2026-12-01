import { M3eButton } from "@m3e/react/button";
import { M3eFilterChip, M3eFilterChipSet } from "@m3e/react/chips";
import { M3eFormField } from "@m3e/react/form-field";
import { M3eIcon } from "@m3e/react/icon";
import { M3eList, M3eListItem } from "@m3e/react/list";
import { M3eMenu, M3eMenuItemRadio, M3eMenuTrigger } from "@m3e/react/menu";
import { M3eLinearProgressIndicator } from "@m3e/react/progress-indicator";
import { M3eButtonSegment, M3eSegmentedButton } from "@m3e/react/segmented-button";
import type { M3eFilterChipSetElement } from "@m3e/web/chips";
import type { M3eSegmentedButtonElement } from "@m3e/web/segmented-button";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useCloseOnBack } from "../../app/nav";
import { usePush, useScreen } from "../../app/TabStack";
import { useBooks } from "../../lib/db";
import { useT } from "../../lib/i18n";
import { offerInstall } from "../../lib/install";
import { useFeature } from "../../lib/modes";
import { notify, useIsOnline } from "../../lib/platform";
import { type LibrarySort, useSettings } from "../../lib/settings";
import { IconButton } from "../../ui/IconButton";
import { Screen } from "../../ui/Screen";
import { EmptyState } from "../../ui/Section";
import { BookGrid, BookList, ContinueCard } from "./BookList";
import { CollectionFilter } from "./CollectionViews";
import { collectionsOf, isIn } from "./collections";
import { Discover } from "./DiscoverView";
import styles from "./Library.module.css";
import { AddMenu, type Duplicate, type DuplicateChoice, DuplicateDialog, LinkDialog } from "./LibraryDialogs";
import { useIncoming } from "./launch";
import {
  ACCEPT,
  findDuplicate,
  importErrorMessage,
  type ParsedFile,
  parseFile,
  parseLink,
  replaceBook,
  saveParsed,
} from "./library";
import { linkFrom } from "./link";
import { ImportError } from "./model";
import { SelectionActions } from "./ShelfSelection";
import { inProgress, isReading, type LibraryFilter, shelve, togglePick } from "./shelf";
import { SHELF } from "./strings";
import { markOpen, warmShelf } from "./warm";

type Importing = { name: string; done: number; total: number } | null;

const SHELF_TOOLS_FROM = 5;

const SORTS: readonly LibrarySort[] = ["opened", "title", "author", "added"];

const FILTERS: readonly LibraryFilter[] = ["all", "reading", "new", "finished"];

export function LibraryScreen() {
  const t = useT(SHELF);
  const books = useBooks();
  const sort = useSettings((s) => s.librarySort);
  const set = useSettings((s) => s.set);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<LibraryFilter>("all");
  const [collection, setCollection] = useState<string | null>(null);
  const libraryView = useSettings((s) => s.libraryView);
  const [view, setView] = useState<"shelf" | "discover">("shelf");
  const hasDiscover = useFeature("discover");
  const [importing, setImporting] = useState<Importing>(null);
  const [isLinking, setLinking] = useState(false);
  const [duplicate, setDuplicate] = useState<Duplicate>(null);
  const isDropping = useFileDrop((files) => void importFiles(files));
  const fileInput = useRef<HTMLInputElement>(null);
  const push = usePush();
  const { isActive } = useScreen();
  const open = (id: number) => {
    markOpen();
    push("kitap", String(id));
  };
  const [picked, setPicked] = useState<ReadonlySet<number> | null>(null);
  const pick = (id: number) => setPicked((p) => togglePick(p, id));
  const stopPicking = () => setPicked(null);
  useCloseOnBack(picked !== null, stopPicking);
  useEffect(() => {
    if (picked === null || !isActive) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.querySelector("m3e-dialog[open], m3e-bottom-sheet[open]")) return;
      e.preventDefault();
      setPicked(null);
    };
    addEventListener("keydown", onKey, true);
    return () => removeEventListener("keydown", onKey, true);
  }, [picked, isActive]);

  const readingIds =
    books
      ?.filter(isReading)
      .map((b) => b.id)
      .join(",") ?? "";
  // biome-ignore lint/correctness/useExhaustiveDependencies: intentional
  useEffect(() => {
    if (!isActive || !books) return;
    return warmShelf(books.filter(isReading));
  }, [isActive, readingIds]);

  const askDuplicate = (title: string) =>
    new Promise<DuplicateChoice>((resolve) =>
      setDuplicate({
        title,
        answer: (choice) => {
          setDuplicate(null);
          resolve(choice);
        },
      }),
    );

  const importOne = async (
    name: string,
    parse: (onProgress: (done: number, total: number) => void) => Promise<ParsedFile>,
    isAlone: boolean,
  ) => {
    setImporting({ name, done: 0, total: 0 });
    const parsed = await parse((done, total) => setImporting({ name, done, total }));
    const existing = await findDuplicate(parsed.book);
    const choice = existing ? await askDuplicate(existing.title) : "add";
    if (existing && choice === "update") await replaceBook(existing, parsed);
    if (choice !== "add") return false;
    const id = await saveParsed(parsed);
    if (isAlone) notify(t.bookAdded(parsed.book.title), { label: t.read, onAction: () => open(id) });
    return true;
  };

  const importFiles = async (files: File[]) => {
    let added = 0;
    for (const file of files) {
      try {
        if (await importOne(file.name, (onProgress) => parseFile(file, onProgress), files.length === 1)) added++;
      } catch (error) {
        notify(files.length === 1 ? importErrorMessage(error) : `${file.name}: ${importErrorMessage(error)}`);
      }
    }
    setImporting(null);
    if (files.length > 1 && added > 0) notify(t.booksAdded(added));
    if (added > 0) offerInstall();
  };

  const importLink = async (link: string) => {
    const name = linkFrom(link)?.replace(/^https?:\/\/(www\.)?/, "") ?? link;
    try {
      if (await importOne(name, (onProgress) => parseLink(link, onProgress), true)) offerInstall();
    } catch (error) {
      const url = linkFrom(link);
      const open = { label: t.openPage, onAction: () => void window.open(url, "_blank", "noopener") };
      const refused = error instanceof ImportError && error.code === "refused" && url;
      notify(importErrorMessage(error), refused ? open : undefined, { persistent: Boolean(refused) });
    }
    setImporting(null);
  };

  const incoming = useIncoming();
  const receive = useEffectEvent(({ files, text }: { files: File[]; text?: string }) => {
    if (files.length > 0) void importFiles(files);
    if (!text) return;

    if (/https?:\/\//.test(text)) void importLink(text);
    else notify(t.sharedText);
  });
  // biome-ignore lint/correctness/useExhaustiveDependencies: intentional
  useEffect(() => {
    const taken = useIncoming.getState();
    if (taken.files.length === 0 && !taken.text) return;
    useIncoming.setState({ files: [], text: undefined });
    receive(taken);
  }, [incoming]);

  const pickFiles = () => fileInput.current?.click();
  const actions = { pickFiles, link: () => setLinking(true) };
  const isOnline = useIsOnline();
  const hasTools = (books?.length ?? 0) >= SHELF_TOOLS_FROM;

  const active =
    collection !== null && books && collectionsOf(books).some((c) => isIn({ collections: [c.name] }, collection))
      ? collection
      : null;
  const inCollection = books && (active ? books.filter((b) => isIn(b, active)) : books);
  const shown = inCollection && shelve(inCollection, sort, hasTools ? filter : "all", hasTools ? query : "");
  const reading = books && books.length >= 2 && !query && filter === "all" && !active ? inProgress(books) : undefined;

  const isGrid = libraryView === "grid";

  const selected = picked && view === "shelf" ? (books ?? []).filter((b) => picked.has(b.id)) : undefined;
  const shelf = { books: shown ?? [], onOpen: open, picked: selected ? picked : null, onPick: pick };
  const toolbar = view === "shelf" && (books?.length ?? 0) > 0 && (
    <>
      <IconButton label={isGrid ? t.asList : t.asCovers} onClick={() => set("libraryView", isGrid ? "list" : "grid")}>
        <M3eIcon name={isGrid ? "view_list" : "grid_view"} />
      </IconButton>
      <IconButton label={t.notebookButton} onClick={() => push("notlar")}>
        <M3eIcon name="ink_highlighter" />
      </IconButton>
      {(books?.length ?? 0) >= 2 && (
        <IconButton label={t.selectBooks} onClick={() => setPicked(new Set())}>
          <M3eIcon name="checklist" />
        </IconButton>
      )}
      {(books?.length ?? 0) >= 2 && <SortMenu sort={sort} onSort={(value) => set("librarySort", value)} />}
    </>
  );

  return (
    <Screen
      title={selected ? t.selected(selected.length) : t.read}
      size="large"
      leading={
        selected ? (
          <IconButton slot="leading" label={t.closeSelection} onClick={stopPicking}>
            <M3eIcon name="close" />
          </IconButton>
        ) : undefined
      }
      actions={
        selected ? (
          <SelectionActions
            selected={selected}
            onSelectAll={() => setPicked(new Set(shown?.map((b) => b.id)))}
            onDone={stopPicking}
          />
        ) : (
          toolbar || undefined
        )
      }
      fab={books?.length && view === "shelf" && !selected ? <AddMenu {...actions} /> : undefined}
    >
      {hasDiscover && (
        <M3eSegmentedButton
          aria-label={t.view}
          className={styles.views}
          onChange={(e) => {
            const next = (e.currentTarget as M3eSegmentedButtonElement).value;
            if (next === "shelf" || next === "discover") setView(next);
          }}
        >
          <M3eButtonSegment value="shelf" checked={view === "shelf"}>
            <M3eIcon slot="icon" name="auto_stories" />
            {t.myLibrary}
          </M3eButtonSegment>
          <M3eButtonSegment value="discover" checked={view === "discover"}>
            <M3eIcon slot="icon" name="travel_explore" />
            {t.discover}
          </M3eButtonSegment>
        </M3eSegmentedButton>
      )}
      {importing && (
        <M3eList className={styles.list}>
          <M3eListItem>
            <M3eIcon slot="leading" name="upload_file" />
            <span className={styles.oneLine}>{importing.name}</span>
            <span slot="supporting-text">{t.importing}</span>
            <M3eLinearProgressIndicator
              slot="supporting-text"
              className={styles.progress}
              mode={importing.total === 0 ? "indeterminate" : "determinate"}
              value={importing.done}
              max={importing.total || 1}
            />
          </M3eListItem>
        </M3eList>
      )}
      {view === "discover" && hasDiscover && (
        <Discover onImport={(url) => void importLink(url)} onOpen={open} isBusy={importing !== null} />
      )}
      {view === "shelf" && books?.length === 0 && !importing && (
        <EmptyState icon="auto_stories" title={t.emptyLibrary} description={t.emptyLibraryText}>
          <M3eButton variant="filled" onClick={pickFiles}>
            <M3eIcon slot="icon" name="upload_file" />
            {t.importFile}
          </M3eButton>
          <M3eButton variant="outlined" disabled={!isOnline} onClick={actions.link}>
            <M3eIcon slot="icon" name="link" />
            {t.addLink}
          </M3eButton>
          {hasDiscover && (
            <M3eButton variant="text" onClick={() => setView("discover")}>
              <M3eIcon slot="icon" name="travel_explore" />
              {t.findFree}
            </M3eButton>
          )}
        </EmptyState>
      )}
      {view === "shelf" && hasTools && (
        <div className={styles.tools}>
          <M3eFormField variant="outlined" className={styles.field}>
            <M3eIcon slot="prefix" name="search" />
            <label slot="label" htmlFor="library-search">
              {t.searchLibrary}
            </label>
            <input
              id="library-search"
              type="search"
              enterKeyHint="search"
              autoComplete="off"
              spellCheck={false}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </M3eFormField>
          <M3eFilterChipSet
            aria-label={t.byState}
            onChange={(e) => {
              const value = FILTERS.find((f) => f === (e.currentTarget as M3eFilterChipSetElement).value);
              setFilter(value ?? "all");
            }}
          >
            {FILTERS.map((f) => (
              <M3eFilterChip key={f} value={f} selected={filter === f}>
                {t.filters[f]}
              </M3eFilterChip>
            ))}
          </M3eFilterChipSet>
        </div>
      )}
      {view === "shelf" && books && books.length > 0 && (
        <CollectionFilter books={books} selected={active} onSelect={setCollection} />
      )}
      {view === "shelf" && reading && !selected && <ContinueCard book={reading} onOpen={open} />}
      {view === "shelf" && shown && shown.length > 0 && (isGrid ? <BookGrid {...shelf} /> : <BookList {...shelf} />)}
      {view === "shelf" && books && books.length > 0 && shown?.length === 0 && (
        <EmptyState icon="search_off" title={t.noMatch} description={t.noMatchText}>
          <M3eButton
            variant="tonal"
            onClick={() => {
              setQuery("");
              setFilter("all");
              setCollection(null);
            }}
          >
            {t.showAll}
          </M3eButton>
        </EmptyState>
      )}
      <input
        ref={fileInput}
        type="file"
        accept={ACCEPT}
        multiple
        hidden
        onChange={(e) => {
          const files = [...(e.currentTarget.files ?? [])];
          e.currentTarget.value = "";
          if (files.length) void importFiles(files);
        }}
      />
      {isDropping && (
        <div className={styles.drop} aria-hidden="true">
          <M3eIcon name="upload_file" />
          <p className="title-large">{t.dropHere}</p>
          <p className="body-medium">{t.dropFormats}</p>
        </div>
      )}
      <LinkDialog
        open={isLinking}
        onClose={() => setLinking(false)}
        onSubmit={(link) => {
          setLinking(false);
          void importLink(link);
        }}
      />
      <DuplicateDialog duplicate={duplicate} />
    </Screen>
  );
}

function useFileDrop(onDrop: (files: File[]) => void): boolean {
  const { isActive } = useScreen();
  const [isOver, setOver] = useState(false);
  const drop = useEffectEvent(onDrop);
  useEffect(() => {
    if (!isActive) return;
    const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes("Files") === true;
    const over = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      setOver(true);
    };
    const leave = (e: DragEvent) => {
      if (e.relatedTarget === null) setOver(false);
    };
    const dropped = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      setOver(false);
      const files = [...(e.dataTransfer?.files ?? [])];
      if (files.length) drop(files);
    };
    addEventListener("dragover", over);
    addEventListener("dragleave", leave);
    addEventListener("drop", dropped);
    return () => {
      removeEventListener("dragover", over);
      removeEventListener("dragleave", leave);
      removeEventListener("drop", dropped);
      setOver(false);
    };
  }, [isActive]);
  return isOver;
}

function SortMenu({ sort, onSort }: { sort: LibrarySort; onSort: (sort: LibrarySort) => void }) {
  const t = useT(SHELF);
  return (
    <>
      <IconButton label={t.sort}>
        <M3eIcon name="sort" />
        <M3eMenuTrigger htmlFor="library-sort" />
      </IconButton>
      <M3eMenu id="library-sort">
        {SORTS.map((s) => (
          <M3eMenuItemRadio key={s} checked={sort === s} onClick={() => onSort(s)}>
            {t.sorts[s]}
          </M3eMenuItemRadio>
        ))}
      </M3eMenu>
    </>
  );
}
