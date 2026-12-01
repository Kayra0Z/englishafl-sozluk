import { M3eButton } from "@m3e/react/button";
import { M3eIcon } from "@m3e/react/icon";
import { type MouseEvent, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { nav } from "../../app/nav";
import { useScreen } from "../../app/TabStack";
import {
  type Book,
  type Locator,
  markBookOpened,
  saveReadingPosition,
  useAnnotations,
  useBook,
  writeErrorMessage,
} from "../../lib/db";
import { formatPercent, tOf, useT } from "../../lib/i18n";
import { activeMode, textLanguage } from "../../lib/modes";
import { notify } from "../../lib/platform";
import { useSettings } from "../../lib/settings";
import { IconButton } from "../../ui/IconButton";
import { type PeekAnchor, peek } from "../../ui/peek";
import { Screen } from "../../ui/Screen";
import { EmptyState } from "../../ui/Section";
import { speakText } from "../sozluk/speech";
import { annotationAt, sameBlock } from "./annotations";
import { SectionBoundary, SectionError, SectionView } from "./Blocks";
import { BookEnd } from "./BookEnd";
import { ContentsSheet } from "./ContentsSheet";
import { type Engine, type Folio, ScrollEngine, type View } from "./engine";
import { GoToDialog } from "./GoToDialog";
import { HighlightSheet, type NoteDraft, NoteSheet, NoteWriter } from "./HighlightSheet";
import { ImageViewer } from "./ImageViewer";
import { KeysDialog } from "./KeysDialog";
import { LookSheet } from "./LookSheet";
import { type ReaderTarget, useReaderTarget } from "./library";
import { markWord, phrasesAround, sentenceAround, wordAt, wordRangeAt } from "./lookup";
import { PageCounter } from "./PageCounter";
import { PageEngine } from "./pages";
import { blockOffset, chapterAt, decodeLocator, locatorOf, rangeIn } from "./position";
import styles from "./Reader.module.css";
import { ReaderBottomBar } from "./ReaderBottomBar";
import { ReaderClock } from "./ReaderClock";
import { addHighlight, noteDraftFor, saveNote, toggleBookmark } from "./readerActions";
import { usePinchSize, usePlaceMark } from "./readerGestures";
import {
  blockAt,
  useAnnotationDrawing,
  useFullscreen,
  useLook,
  usePeekMarks,
  useReaderTheme,
  useRememberBook,
  useSavedWordMarks,
  useWakeLock,
} from "./readerHooks";
import { SearchSheet } from "./SearchSheet";
import { SelectionBar } from "./SelectionBar";
import type { Hit } from "./search";
import { READER } from "./strings";
import { useReadAloud } from "./useReadAloud";
import { useReaderKeys } from "./useReaderKeys";
import { afterPaint, measureOpen } from "./warm";

const START: Locator = { section: 0, block: 0, offset: 0 };
const HIDE_AFTER = 4;

function anchorOf(range: Range): PeekAnchor {
  const { left, right, top, bottom } = range.getBoundingClientRect();
  return { left, right, top, bottom };
}

export function ReaderScreen({ params }: { params: string[] }) {
  const t = useT(READER);
  const book = useBook(Number(params[0]));
  if (book === undefined) return <Screen title="">{null}</Screen>;
  if (book === null) {
    return (
      <Screen title={t.book}>
        <EmptyState icon="menu_book" title={t.bookNotFound} description={t.bookNotFoundText}>
          <M3eButton variant="tonal" onClick={() => nav.pop()}>
            {t.backToLibrary}
          </M3eButton>
        </EmptyState>
      </Screen>
    );
  }
  return <Reader key={book.id} book={book} />;
}

type Sheet =
  | { kind: "toc" }
  | { kind: "look" }
  | { kind: "search" }
  | { kind: "note"; at: Locator }
  | { kind: "highlight"; id: number; word?: { word: string; range: Range } }
  | { kind: "write"; draft: NoteDraft }
  | { kind: "keys" }
  | { kind: "goto" }
  | { kind: "image"; src: string; alt: string }
  | null;

function Reader({ book }: { book: Book }) {
  const t = useT(READER);
  const { isActive } = useScreen();
  const scroller = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLElement>(null);
  const engine = useRef<Engine>(null);

  const resume = useRef<Locator | undefined | null>(null);

  const sentence = useRef<{ text: string; range: Range } | null>(null);

  const hadSelection = useRef(false);

  const handledTarget = useRef(0);
  const annotations = useAnnotations(book.id);
  const [view, setView] = useState<View>();
  const [isChromeHidden, setChromeHidden] = useState(false);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [place, setPlace] = useState({ locator: book.locator ?? START, progress: book.progress });

  const [away, setAway] = useState<Locator>();

  const [found, setFound] = useState<{ hits: Hit[]; index: number }>();
  const readerTheme = useReaderTheme(isActive);
  const isPaged = useSettings((s) => s.readerMode) === "pages";

  const [folio, setFolio] = useState<Folio>();
  const pageCounts = useRef<readonly number[]>([]);
  const lang = textLanguage(book.lang);
  const last = book.sectionCount - 1;

  // biome-ignore lint/correctness/useExhaustiveDependencies: intentional
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    let hasFailed = false;
    const reader = new (isPaged ? PageEngine : ScrollEngine)(book, element, {
      view: (next) => {
        setView(next);
        if (next) afterPaint(measureOpen);
      },
      settled: (locator, progress) => {
        setPlace({ locator, progress });
        setAway((a) => (a && sameBlock(a, locator) ? undefined : a));
        saveReadingPosition(book.id, locator, progress).catch((error) => {
          if (!hasFailed) notify(writeErrorMessage(error));
          hasFailed = true;
        });
      },
      scrolled: (delta) => {
        if (delta > HIDE_AFTER && element.dataset.aloud === undefined) setChromeHidden(true);
      },
      folio: setFolio,
    });
    engine.current = reader;
    reader.setCounts(pageCounts.current);
    if (resume.current !== null) {
      void reader.jump(resume.current ?? book.locator ?? START, { save: false });
    } else {
      void markBookOpened(book.id).catch(() => undefined);
      const { target } = useReaderTarget.getState();
      const opening = target?.bookId === book.id ? target : undefined;
      if (opening) handledTarget.current = opening.id;
      void reader.jump(opening?.locator ?? book.locator ?? START, { save: false }).then(() => {
        if (opening && engine.current === reader) arrive(opening, book.locator);
      });
    }
    const flush = () => reader.flush();
    addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", flush);
    return () => {
      reader.destroy();
      engine.current = null;
      removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", flush);
    };
  }, [isPaged]);

  useLayoutEffect(() => {
    if (view) engine.current?.afterRender();
  }, [view]);

  const drawn = useAnnotationDrawing(page, view, annotations, isActive);
  useSavedWordMarks(page, view, isActive, lang);

  const blockElement = (at: Locator) => blockAt(page.current, at);

  const arrive = useEffectEvent((target: ReaderTarget, back: Locator | undefined) => {
    if (useReaderTarget.getState().target?.id === target.id) useReaderTarget.setState({ target: undefined });
    const element = blockElement(target.locator);
    const range = target.markWord && element && wordRangeAt(element, target.locator.offset, lang);
    sentence.current = null;
    if (range) markWord(range);
    if (!back) return;
    setAway((a) => a ?? back);
    notify(target.message, { label: tOf(READER).goBack, onAction: () => goBack(back) });
  });

  useEffect(() => {
    if (!isActive) return;
    const check = () => {
      const { target } = useReaderTarget.getState();
      const reader = engine.current;
      if (!reader || target?.bookId !== book.id || target.id === handledTarget.current) return;
      handledTarget.current = target.id;
      const back = reader.locator();
      void reader.jump(target.locator).then(() => arrive(target, back));
    };
    check();
    return useReaderTarget.subscribe(check);
  }, [isActive, book.id]);

  useLayoutEffect(() => {
    if (!isActive) engine.current?.flush();
  }, [isActive]);

  useLook(scroller, engine, () => {
    resume.current = engine.current?.locator();
    engine.current?.flush();
    setView(undefined);
    setFolio(undefined);
  });
  usePeekMarks(sentence);
  useWakeLock(isActive, scroller);
  useRememberBook(isActive);
  const pinchSize = usePinchSize(scroller, isActive);
  usePlaceMark(page, scroller, engine, view, { lang, hasPlace: book.locator !== undefined });
  useFullscreen(isActive);

  const goTo = async (to: Locator | number | { page: number }, message?: string) => {
    const reader = engine.current;
    if (!reader) return;
    const back = reader.locator();
    if (back) setAway((a) => a ?? back);
    if (typeof to === "number") await reader.jumpToFraction(to);
    else if ("page" in to) await (reader instanceof PageEngine && reader.jumpToPage(to.page));
    else await reader.jump(to);
    if (back && message) notify(message, { label: tOf(READER).goBack, onAction: () => goBack(back) });
  };
  const goBack = (to: Locator) => {
    setAway((a) => (a && sameBlock(a, to) ? undefined : a));
    void engine.current?.jump(to);
  };
  const followLink = (to: Locator) => void goTo(to, tOf(READER).toLink);

  const showHit = async (hit: Hit, message?: string) => {
    await goTo(hit.locator, message);
    const { offset } = hit.locator;
    const element = blockElement(hit.locator);
    const range = element && rangeIn(element, offset, offset + hit.length);
    sentence.current = null;
    if (range) markWord(range);
  };

  const stepHit = (delta: number) => {
    if (!found) return;
    const index = (found.index + delta + found.hits.length) % found.hits.length;
    const hit = found.hits[index];
    setFound({ ...found, index });
    if (hit) void showHit(hit);
  };

  const closeHits = () => {
    setFound(undefined);
    markWord(null);
  };

  const { aloud, speech, sleep, play, setSleepTimer } = useReadAloud({
    book,
    lang,
    page,
    scroller,
    engine,
    view,
    isActive,
  });
  const readAloud = () => {
    setChromeHidden(false);
    play(engine.current?.locator() ?? place.locator);
  };

  useReaderKeys(isActive, {
    page,
    scroller,
    engine,
    isPaged,
    hasHits: found !== undefined,
    onSearch: () => setSheet({ kind: "search" }),
    onKeys: () => setSheet({ kind: "keys" }),
    onHome: () => void goTo(START, tOf(READER).toStart),
    onEnd: () => void goTo(1, tOf(READER).toEnd),
    onStepHit: stepHit,
    onCloseHits: closeHits,
  });

  const lookUp = (word: string, range: Range) => {
    const around = sentenceAround(range, lang);
    const at = blockOffset(range);
    sentence.current = around;
    markWord(range);
    peek.openAt(word, anchorOf(range), lang, {
      bookId: book.id,
      sentence: around?.text,
      locator: at ? locatorOf(at.block, at.offset) : undefined,
      phrases:
        at && lang === activeMode().learning && !/\s/.test(word)
          ? phrasesAround(at.block.textContent ?? "", at.offset, lang)
          : [],
    });
  };

  const translate = (text: string, range: Range) => {
    sentence.current = null;
    markWord(range);
    peek.translateAt(text, anchorOf(range), lang);
  };

  const writeNote = (text: string, range: Range) => {
    const draft = noteDraftFor(text, range);
    if (draft) setSheet({ kind: "write", draft });
  };

  const closeSheet = (kind: NonNullable<Sheet>["kind"]) => setSheet((s) => (s?.kind === kind ? null : s));

  const bookmark = annotations?.find((a) => a.kind === "bookmark" && sameBlock(a.anchor.start, place.locator));
  const flipBookmark = async () => {
    const at = engine.current?.locator() ?? place.locator;
    const added = await toggleBookmark(book.id, bookmark, at, view?.sections.get(at.section)?.blocks[at.block]);
    if (added) setPlace((p) => ({ ...p, locator: added }));
  };

  const onPageClick = (e: MouseEvent<HTMLElement>) => {
    if (sheet?.kind === "look") {
      setSheet(null);
      return;
    }
    const target = e.target instanceof Element ? e.target : null;
    const link = target?.closest<HTMLElement>("[data-to], [data-note]");
    if (link) {
      const note = decodeLocator(link.dataset.note);
      const to = decodeLocator(link.dataset.to);
      if (note) setSheet({ kind: "note", at: note });
      else if (to) followLink(to);
      return;
    }
    if (target?.closest("a[href], m3e-button")) return;
    if (target instanceof HTMLImageElement && target.closest("figure[data-b]")) {
      setSheet({ kind: "image", src: target.currentSrc || target.src, alt: target.alt });
      return;
    }
    if (hadSelection.current) return;

    const edge = engine.current?.edgeAt(e.clientX) ?? 0;
    if (edge !== 0) {
      markWord(null);

      engine.current?.turn(useSettings.getState().readerEdges === "forward" ? 1 : edge);
      return;
    }
    if (e.detail > 1) return;
    if (getSelection()?.isCollapsed === false) return;
    const hit = wordAt(e.clientX, e.clientY, lang);
    if (hit) {
      const { startContainer, startOffset } = hit.range;
      const marked = annotationAt(drawn.current, startContainer, startOffset + Math.floor(hit.word.length / 2));
      if (marked === undefined) lookUp(hit.word, hit.range);
      else setSheet({ kind: "highlight", id: marked, word: hit });
      return;
    }
    markWord(null);
    setChromeHidden((hidden) => !hidden);
  };

  const bottomBar = (
    <ReaderBottomBar
      book={book}
      place={place}
      isPaged={isPaged}
      folio={folio}
      found={found}
      away={away}
      lang={lang}
      speech={speech}
      sleep={sleep}
      aloud={aloud}
      onStepHit={stepHit}
      onCloseHits={closeHits}
      onGoBack={goBack}
      onSeek={(to) => {
        setPlace((p) => ({ ...p, progress: to }));
        void goTo(to);
      }}
      onReadAloud={readAloud}
      onSleep={setSleepTimer}
      onGoTo={() => setSheet({ kind: "goto" })}
    />
  );

  const actions = (
    <>
      <IconButton label={t.search} onClick={() => setSheet({ kind: "search" })}>
        <M3eIcon name="search" />
      </IconButton>
      <IconButton label={bookmark ? t.removeBookmark : t.addBookmark} onClick={() => void flipBookmark()}>
        <M3eIcon name="bookmark" filled={bookmark !== undefined} />
      </IconButton>
      <IconButton label={t.contents} onClick={() => setSheet({ kind: "toc" })}>
        <M3eIcon name="toc" />
      </IconButton>
      <IconButton label={t.look} onClick={() => setSheet({ kind: "look" })}>
        <M3eIcon name="text_format" />
      </IconButton>
    </>
  );

  const retry = async () => {
    if ((await engine.current?.retry()) === false) notify(tOf(READER).sectionFailedAgain);
  };

  const indexes = view ? Array.from({ length: view.hi - view.lo + 1 }, (_, k) => view.lo + k) : [];

  return (
    <Screen title={book.title} actions={actions} immersive={{ isChromeHidden, bottomBar }} scrollerRef={scroller}>
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: intentional */}
      <article
        ref={page}
        data-page
        data-mode={isPaged ? "pages" : "scroll"}
        data-theme={readerTheme}
        lang={book.lang ?? lang}
        className={`selectable ${styles.page}`}
        onPointerDownCapture={() => {
          hadSelection.current = getSelection()?.isCollapsed === false;
        }}
        onClick={onPageClick}
        onContextMenu={(e) => {
          if (e.nativeEvent instanceof PointerEvent && e.nativeEvent.pointerType === "touch") return;
          if (getSelection()?.isCollapsed === false) return;
          e.preventDefault();
          setChromeHidden((hidden) => !hidden);
        }}
      >
        {isPaged && <div data-hit aria-hidden="true" />}
        {isPaged && <div data-seam aria-hidden="true" />}
        {view &&
          indexes.map((i) => {
            const section = view.sections.get(i);

            if (Math.abs(i - view.current) <= 1 || (!isPaged && section)) {
              return (
                <SectionBoundary key={i} index={i} blocks={section?.blocks} onRetry={() => void retry()}>
                  {section ? (
                    <SectionView index={i} blocks={section.blocks} />
                  ) : (
                    <SectionError index={i} onRetry={() => void retry()} />
                  )}
                </SectionBoundary>
              );
            }

            return isPaged ? null : (
              <div key={`spacer-${i}`} data-spacer style={{ height: view.heights.get(i) ?? 0 }} />
            );
          })}
        {view?.hi === last && view.sections.has(last) && <BookEnd book={book} />}
      </article>
      {isPaged && (
        <PageCounter
          book={book}
          onCount={(counts) => {
            pageCounts.current = counts;
            engine.current?.setCounts(counts);
          }}
        />
      )}
      <ReaderClock isChromeHidden={isChromeHidden} />
      {isPaged && folio && (
        <p className={`label-medium ${styles.folio}`} aria-live="polite">
          <span className="visually-hidden">{t.pageLabel}</span>
          {folio.pages ? `${folio.page} / ${folio.pages}` : folio.page}
        </p>
      )}
      <SelectionBar
        page={page}
        lang={lang}
        title={book.title}
        onLookUp={lookUp}
        onTranslate={translate}
        onHighlight={(text, range) => addHighlight(book.id, text, range)}
        onNote={writeNote}
        onListen={(text) => {
          aloud.current?.pause();
          speakText(text, lang);
        }}
        onDock={() => setChromeHidden(true)}
      />
      <ContentsSheet
        isOpen={sheet?.kind === "toc"}
        book={book}
        current={chapterAt(book.toc, place.locator)}
        progress={place.progress}
        annotations={annotations ?? []}
        onClose={() => closeSheet("toc")}
        onPick={(locator, message) => {
          setSheet(null);
          void goTo(locator, message);
        }}
        onOpen={(id) => setSheet({ kind: "highlight", id })}
        onDetails={() => {
          setSheet(null);
          nav.push("bilgi", String(book.id));
        }}
      />
      <HighlightSheet
        annotation={sheet?.kind === "highlight" ? annotations?.find((a) => a.id === sheet.id) : undefined}
        word={sheet?.kind === "highlight" ? sheet.word : undefined}
        title={book.title}
        author={book.author}
        onClose={() => closeSheet("highlight")}
        onLookUp={lookUp}
        onWrite={({ id, anchor, quote, note }) =>
          setSheet({ kind: "write", draft: { id, anchor, quote, note: note ?? "" } })
        }
      />
      <NoteWriter
        draft={sheet?.kind === "write" ? sheet.draft : undefined}
        onClose={() => closeSheet("write")}
        onSave={(draft, text) => {
          setSheet(null);
          void saveNote(draft, book.id, text);
        }}
      />
      <LookSheet isOpen={sheet?.kind === "look"} onClose={() => closeSheet("look")} />
      <SearchSheet
        isOpen={sheet?.kind === "search"}
        book={book}
        lang={lang}
        onClose={() => closeSheet("search")}
        onPick={(hits, index) => {
          const hit = hits[index];
          setSheet(null);
          setChromeHidden(false);
          setFound(hits.length > 1 ? { hits, index } : undefined);
          if (hit) void showHit(hit, tOf(READER).toHit);
        }}
      />
      <GoToDialog
        open={sheet?.kind === "goto"}
        pages={isPaged ? folio?.pages : undefined}
        page={folio?.page}
        percent={Math.round(place.progress * 100)}
        onClose={() => closeSheet("goto")}
        onPage={(n) => void goTo({ page: n }, tOf(READER).pageNumber(n))}
        onPercent={(to) => void goTo(to, formatPercent(Math.round(to * 100)))}
      />
      {pinchSize !== undefined && (
        <output className={`label-large ${styles.sizeChip}`} aria-live="polite">
          {pinchSize}
        </output>
      )}
      <KeysDialog isOpen={sheet?.kind === "keys"} isPaged={isPaged} onClose={() => closeSheet("keys")} />
      <ImageViewer
        image={sheet?.kind === "image" ? { src: sheet.src, alt: sheet.alt } : undefined}
        onClose={() => closeSheet("image")}
      />
      <NoteSheet
        bookId={book.id}
        at={sheet?.kind === "note" ? sheet.at : undefined}
        onClose={() => closeSheet("note")}
        onGo={(locator) => {
          setSheet(null);
          followLink(locator);
        }}
      />
    </Screen>
  );
}
