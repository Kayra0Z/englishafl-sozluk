import { M3eButton } from "@m3e/react/button";
import { M3eCard } from "@m3e/react/card";
import { M3eChipSet, M3eSuggestionChip } from "@m3e/react/chips";
import { M3eIcon } from "@m3e/react/icon";
import { M3eList, M3eListAction } from "@m3e/react/list";
import { M3eSearchBar } from "@m3e/react/search";
import {
  Fragment,
  lazy,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type RefObject,
  Suspense,
  useEffect,
  useRef,
  useState,
} from "react";
import { isWordRoute, nav, WORD_ROUTE } from "../../app/nav";
import { loadWordScreen } from "../../app/routes";
import { usePush, useScreen } from "../../app/TabStack";
import {
  lookedUpUnsaved,
  recordLookup,
  removeFromHistory,
  restoreHistory,
  useBookInProgress,
  useDueCount,
  useHistory,
} from "../../lib/db";
import { defineStrings, formatPercent, useT } from "../../lib/i18n";
import { LANGUAGE_NAMES } from "../../lib/languages";
import { activeMode, useFeature, useMode } from "../../lib/modes";
import { notify, useHasMouse, useIsCompact, useIsOnline } from "../../lib/platform";
import { useSettings } from "../../lib/settings";
import { IconButton } from "../../ui/IconButton";
import { morphSource, morphWord } from "../../ui/morph";
import { peek } from "../../ui/peek";
import { Screen, SettingsButton } from "../../ui/Screen";
import { EmptyState, Section } from "../../ui/Section";
import { COMMON } from "../../ui/strings";
import { useStudyDayEnd } from "../listeler/useStudyDay";
import { dayOf, pickResurfaced, RESURFACE_FROM, recordShown } from "./daily";
import {
  type DictionaryEntry,
  didYouMean,
  lookup,
  type SearchResults,
  type Suggestion,
  search,
  wordOfTheDay,
} from "./dictionary";
import { describeForm } from "./lemma";
import { ModesNotice } from "./ModesNotice";
import styles from "./SearchScreen.module.css";
import { takeSearchRequest, useSearchRequest } from "./searchBox";
import { SOZLUK } from "./strings";
import { translationTarget } from "./translate";

const SwipeRow = lazy(() => import("./SwipeRow"));

type Results =
  | { status: "idle" }
  | { status: "ready"; query: string; results: SearchResults; typos: string[] }
  | { status: "error"; query: string };

export function useOpenWord() {
  const push = usePush();
  return (word: string) => {
    recordLookup(word).catch(() => undefined);
    push(WORD_ROUTE, word);
  };
}

export function useSelectedWord(): string | undefined {
  const { child } = useScreen();
  return isWordRoute(child?.route) ? child.params[0] : undefined;
}

export function moveFocus(e: ReactKeyboardEvent<HTMLElement>, input?: HTMLElement | null) {
  if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
  const rows = [...e.currentTarget.querySelectorAll<HTMLElement>("m3e-list-action")];
  const current = (e.target as HTMLElement).closest("m3e-list-action");
  const index = current ? rows.indexOf(current as HTMLElement) : -1;
  const next = e.key === "ArrowDown" ? rows[index + 1] : index > 0 ? rows[index - 1] : input;
  if (!next) return;
  e.preventDefault();
  next.focus();
}

const canPaste = typeof navigator !== "undefined" && "clipboard" in navigator && "readText" in navigator.clipboard;

const SEARCH_HINT = defineStrings({
  tr: { both: (a: string, b: string) => `${a} ya da ${b} ara`, one: (a: string) => `${a} ara` },
  en: { both: (a: string, b: string) => `Search ${a} or ${b}`, one: (a: string) => `Search ${a}` },
});

function useSearchHint(): string {
  const mode = useMode();
  const names = useT(LANGUAGE_NAMES);
  const hint = useT(SEARCH_HINT);
  return mode.known === mode.learning
    ? hint.one(names[mode.learning])
    : hint.both(names[mode.learning], names[mode.known]);
}

export function SearchScreen() {
  const t = useT(SOZLUK);
  const common = useT(COMMON);
  const searchHint = useSearchHint();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Results>({ status: "idle" });
  const [attempt, setAttempt] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const rows = useRef<HTMLDivElement>(null);
  const { isActive } = useScreen();
  const isCompact = useIsCompact();
  const isOnline = useIsOnline();
  const modeId = useSettings((s) => s.mode);
  const openWord = useOpenWord();
  const selected = useSelectedWord();

  // biome-ignore lint/correctness/useExhaustiveDependencies: intentional
  useEffect(() => {
    if (!query.trim()) {
      setResults({ status: "idle" });
      return;
    }
    let isCurrent = true;
    search(query)
      .then(async (found) => {
        const isEmpty = !found.lemma && found.learning.length === 0 && found.known.length === 0;
        const typos = isEmpty ? await didYouMean(query).catch(() => []) : [];
        if (isCurrent) setResults({ status: "ready", query, results: found, typos });
      })
      .catch(() => isCurrent && setResults({ status: "error", query }));
    return () => {
      isCurrent = false;
    };
  }, [query, attempt, modeId]);

  const requested = useSearchRequest((s) => s.word);
  useEffect(() => {
    if (!isActive || requested === null) return;
    const word = takeSearchRequest();
    if (word === null) return;
    setQuery(word);
    const timer = setTimeout(() => {
      const box = input.current;
      if (!box) return;
      box.focus({ preventScroll: true });
      box.setSelectionRange(box.value.length, box.value.length);
    }, 0);
    return () => clearTimeout(timer);
  }, [isActive, requested]);

  useEffect(() => {
    if (!isActive) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "/" && document.activeElement?.tagName !== "INPUT") {
        e.preventDefault();
        input.current?.focus();
      }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [isActive]);

  const open = (word: string) => {
    input.current?.blur();
    morphWord(word, morphSource(rows.current, word), () => openWord(word));
  };

  const paste = async () => {
    const text = (await navigator.clipboard.readText().catch(() => "")).trim();
    if (!text) {
      notify(t.noClipboard);
      input.current?.focus();
      return;
    }
    const words = text.split(/\s+/);
    const mode = activeMode();
    if (words.length > 4 && translationTarget(mode.learning, mode, useSettings.getState().uiLanguage)) {
      input.current?.blur();
      peek.openTranslate(text, mode.learning);
      return;
    }
    setQuery(words.slice(0, 4).join(" "));
    input.current?.focus();
  };

  const submitFirst = () => {
    if (results.status !== "ready") return;
    const { lemma, learning, known, knownFirst } = results.results;
    if (knownFirst && known[0]) {
      input.current?.blur();
      peek.open(known[0].word, undefined, activeMode().known);
      return;
    }
    if (lemma && learning[0]?.word.toLowerCase() !== lemma.form) {
      open(lemma.lemma);
      return;
    }
    if (learning[0]) {
      open(learning[0].word);
      return;
    }
    if (known[0]) {
      input.current?.blur();
      peek.open(known[0].word, undefined, activeMode().known);
    }
  };

  const header = (
    <header className={styles.header}>
      {isCompact && (
        <div className={styles.top}>
          <p className={`title-large serif ${styles.wordmark}`}>
            <img className={styles.brandIcon} src="/icon-192.png" alt="" width={32} height={32} />
            <span>
              EnglishAFL <span className="accent">Sözlük</span>
            </span>
          </p>
          <span className={styles.settings}>
            <SettingsButton />
          </span>
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitFirst();
        }}
      >
        <M3eSearchBar clearable clearLabel={t.clear} onClear={() => setQuery("")} className={styles.searchBar}>
          <M3eIcon slot="leading" name="search" />
          <input
            ref={input}
            slot="input"
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            placeholder={searchHint}
            aria-label={searchHint}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                rows.current?.querySelector<HTMLElement>("m3e-list-action")?.focus();
              } else if (e.key === "Escape" && query) {
                e.preventDefault();
                setQuery("");
              }
            }}
            onFocus={() => void loadWordScreen()}
          />
          {!isOnline && (
            <span slot="trailing" className={`label-medium ${styles.offline}`} title={t.offlineHint}>
              <M3eIcon name="cloud_off" />
              {t.offline}
            </span>
          )}
          {canPaste && !query && (
            <IconButton slot="trailing" label={t.paste} onClick={() => void paste()}>
              <M3eIcon name="content_paste" />
            </IconButton>
          )}
        </M3eSearchBar>
      </form>
    </header>
  );

  return (
    <Screen header={header} enter={false}>
      <div ref={rows}>
        {results.status === "idle" && <Home onOpen={open} selected={selected} input={input} />}
        {results.status === "error" && (
          <EmptyState icon="cloud_off" title={t.unreachable} description={t.unreachableText}>
            <M3eButton variant="tonal" onClick={() => setAttempt((n) => n + 1)}>
              {common.retry}
            </M3eButton>
          </EmptyState>
        )}
        {results.status === "ready" && (
          <ResultList
            query={results.query}
            results={results.results}
            typos={results.typos}
            selected={selected}
            onOpen={open}
            onPick={setQuery}
            onKeyDown={(e) => moveFocus(e, input.current)}
          />
        )}
      </div>
    </Screen>
  );
}

function ResultList({
  query,
  results: { lemma, learning, known, knownFirst },
  typos,
  selected,
  onOpen,
  onPick,
  onKeyDown,
}: {
  query: string;
  results: SearchResults;
  typos: string[];
  selected?: string;
  onOpen: (word: string) => void;
  onPick: (word: string) => void;
  onKeyDown: (e: ReactKeyboardEvent<HTMLElement>) => void;
}) {
  const names = useT(LANGUAGE_NAMES);
  const t = useT(SOZLUK);
  const mode = useMode();
  const uiLanguage = useSettings((s) => s.uiLanguage);
  const canTranslate = translationTarget(mode.learning, mode, uiLanguage) !== null;
  if (!lemma && learning.length === 0 && known.length === 0) {
    const trimmed = query.trim();
    return (
      <EmptyState
        icon="search_off"
        title={t.noResults}
        description={`${t.notInDictionary(trimmed)} ${typos.length > 0 ? t.didYouMean : t.checkSpelling}`}
      >
        {typos.length > 0 && (
          <M3eChipSet aria-label={t.didYouMean}>
            {typos.map((word) => (
              <M3eSuggestionChip key={word} onClick={() => onPick(word)}>
                <span className="serif">{word}</span>
              </M3eSuggestionChip>
            ))}
          </M3eChipSet>
        )}
        {canTranslate && trimmed && (
          <M3eButton
            variant="tonal"
            onClick={() => peek.openTranslate(trimmed, knownFirst ? mode.known : mode.learning)}
          >
            <M3eIcon slot="icon" name="translate" />
            {t.translate}
          </M3eButton>
        )}
      </EmptyState>
    );
  }

  const both = learning.length > 0 && known.length > 0;
  const learningList = learning.length > 0 && (
    <Section key="learning" title={both ? names[mode.learning] : undefined}>
      <M3eList className={styles.results} onKeyDown={onKeyDown}>
        {learning.map((item) => (
          <ResultRow key={item.word} item={item} isSelected={item.word === selected} onOpen={() => onOpen(item.word)} />
        ))}
      </M3eList>
    </Section>
  );

  const knownList = known.length > 0 && (
    <Section key="known" title={both ? names[mode.known] : undefined}>
      <M3eList className={styles.results} onKeyDown={onKeyDown}>
        {known.map((item) => (
          <ResultRow
            key={item.word}
            item={item}
            icon="translate"
            onOpen={(e) => peek.open(item.word, e instanceof MouseEvent ? e : undefined, mode.known)}
          />
        ))}
      </M3eList>
    </Section>
  );

  return (
    <>
      {lemma && (
        <M3eList className={styles.results} onKeyDown={onKeyDown}>
          <M3eListAction className={styles.lemma} onClick={() => onOpen(lemma.lemma)}>
            <M3eIcon slot="leading" name="subdirectory_arrow_right" />
            <span className="title-medium serif" data-morph={lemma.lemma}>
              {lemma.lemma}
            </span>
            <span slot="supporting-text">
              {describeForm(lemma.form, lemma)}
              {lemma.preview && ` · ${lemma.preview}`}
            </span>
          </M3eListAction>
        </M3eList>
      )}
      {knownFirst ? [knownList, learningList] : [learningList, knownList]}
    </>
  );
}

function ResultRow({
  item,
  icon,
  isSelected = false,
  onOpen,
}: {
  item: Suggestion;
  icon?: string;
  isSelected?: boolean;
  onOpen: (e: Event) => void;
}) {
  return (
    <M3eListAction aria-current={isSelected ? "true" : undefined} onClick={onOpen}>
      {icon && <M3eIcon slot="leading" name={icon} />}
      <span className={`title-medium serif ${styles.term}`} data-morph={item.word}>
        {item.word}
      </span>
      <span slot="supporting-text" className={styles.preview}>
        {item.preview}
      </span>
    </M3eListAction>
  );
}

function Home({
  onOpen,
  selected,
  input,
}: {
  onOpen: (word: string) => void;
  selected?: string;
  input: RefObject<HTMLInputElement | null>;
}) {
  const hasDaily = useFeature("wordOfDay");
  return (
    <>
      <ModesNotice />
      <Today fallback={hasDaily ? <WordOfTheDay onOpen={onOpen} /> : null} />
      <ContinueReading />
      <RecentSearches onOpen={onOpen} selected={selected} onKeyDown={(e) => moveFocus(e, input.current)} />
    </>
  );
}

function Today({ fallback }: { fallback: ReactNode }) {
  const t = useT(SOZLUK);
  const dueCount = useDueCount(useStudyDayEnd());
  if (dueCount === undefined) return <div className={styles.dailyPlaceholder} />;
  if (dueCount === 0) return fallback;
  return (
    <M3eCard
      variant="filled"
      actionable
      className={styles.daily}
      onClick={() => {
        nav.switchTab("listeler");
        nav.push("calis", "bugun");
      }}
    >
      <div slot="content" className={styles.dailyBody}>
        <p className="label-medium muted">{t.today}</p>
        <p className={`headline-small serif ${styles.dailyWord}`}>{t.dueWords(dueCount)}</p>
        <p className="body-medium muted">{t.tapToStudy}</p>
      </div>
    </M3eCard>
  );
}

function WordOfTheDay({ onOpen }: { onOpen: (word: string) => void }) {
  const t = useT(SOZLUK);
  const modeId = useSettings((s) => s.mode);
  const [daily, setDaily] = useState<{ entry: DictionaryEntry; isResurfaced: boolean } | null>();

  // biome-ignore lint/correctness/useExhaustiveDependencies: intentional
  useEffect(() => {
    let isCurrent = true;
    const resurfaced = async () => {
      const today = dayOf(new Date());
      const { resurfaced: shown, set } = useSettings.getState();
      const word = pickResurfaced(await lookedUpUnsaved(RESURFACE_FROM), shown, today);
      const entry = word ? await lookup(word) : null;
      if (!word || !entry) return null;
      if (shown[word] !== today) set("resurfaced", recordShown(shown, word, today));
      return entry;
    };
    (async () => {
      const again = await resurfaced().catch(() => null);
      const entry = again ?? (await wordOfTheDay());
      if (isCurrent) setDaily(entry ? { entry, isResurfaced: again !== null } : null);
    })().catch(() => isCurrent && setDaily(null));
    return () => {
      isCurrent = false;
    };
  }, [modeId]);

  if (!daily) return <div className={styles.dailyPlaceholder} />;
  const { entry, isResurfaced } = daily;
  return (
    <M3eCard variant="filled" actionable className={styles.daily} onClick={() => onOpen(entry.word)}>
      <div slot="content" className={styles.dailyBody}>
        <p className="label-medium muted">{isResurfaced ? t.resurfaced : t.wordOfDay}</p>
        <p className={`headline-small serif ${styles.dailyWord}`}>
          <span data-morph={entry.word}>{entry.word}</span>
        </p>
        {entry.ipa && <p className="body-medium muted">/{entry.ipa}/</p>}
        <p className="body-large serif">{entry.summary.slice(0, 4).join(", ")}</p>
      </div>
    </M3eCard>
  );
}

function ContinueReading() {
  const t = useT(SOZLUK);
  const book = useBookInProgress();
  if (!book) return null;
  return (
    <M3eCard
      variant="filled"
      actionable
      className={styles.daily}
      onClick={() => {
        nav.switchTab("oku");
        nav.push("kitap", String(book.id));
      }}
    >
      <div slot="content" className={styles.dailyBody}>
        <p className="label-medium muted">{t.continueReading}</p>
        <p className={`title-large serif ${styles.dailyWord}`}>{book.title}</p>
        <p className="body-medium muted">
          {[book.author, formatPercent(Math.max(1, Math.round(book.progress * 100)))].filter(Boolean).join(" · ")}
        </p>
      </div>
    </M3eCard>
  );
}

function RecentSearches({
  onOpen,
  selected,
  onKeyDown,
}: {
  onOpen: (word: string) => void;
  selected?: string;
  onKeyDown: (e: ReactKeyboardEvent<HTMLElement>) => void;
}) {
  const history = useHistory(12);
  const t = useT(SOZLUK);
  const common = useT(COMMON);
  const mode = useMode();
  const names = useT(LANGUAGE_NAMES);
  const hasMouse = useHasMouse();

  const forget = async (word?: string) => {
    const removed = await removeFromHistory(word).catch(() => null);
    if (!removed) return notify(t.removeFailed);
    notify(word ? t.removedFromHistory : t.historyCleared, {
      label: common.undo,
      onAction: () => void restoreHistory(removed),
    });
  };
  if (history === undefined) return null;
  if (history.length === 0) {
    return (
      <EmptyState
        icon="dictionary"
        title={t.startSearching}
        description={t.startSearchingText(
          mode.known === mode.learning ? names[mode.learning] : t.either(names[mode.learning], names[mode.known]),
        )}
      />
    );
  }
  return (
    <Section
      title={t.recent}
      action={
        <M3eButton variant="text" size="small" onClick={() => void forget()}>
          {t.clear}
        </M3eButton>
      }
    >
      <M3eList className={styles.results} onKeyDown={onKeyDown}>
        {history.map(({ word }) => {
          const row = (
            <M3eListAction
              key={word}
              aria-current={word === selected ? "true" : undefined}
              onClick={() => onOpen(word)}
            >
              <M3eIcon slot="leading" name="history" />
              <span className="body-large serif" data-morph={word}>
                {word}
              </span>
              {hasMouse && (
                <IconButton
                  slot="trailing"
                  label={t.removeSearch(word)}
                  onClick={(e) => {
                    e.stopPropagation();
                    void forget(word);
                  }}
                >
                  <M3eIcon name="close" />
                </IconButton>
              )}
            </M3eListAction>
          );

          return hasMouse ? (
            <Fragment key={word}>{row}</Fragment>
          ) : (
            <Suspense key={word} fallback={row}>
              <SwipeRow actionClassName={styles.swipeAction} onDismissed={() => void forget(word)}>
                {row}
              </SwipeRow>
            </Suspense>
          );
        })}
      </M3eList>
    </Section>
  );
}
