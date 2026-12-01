import { M3eButton } from "@m3e/react/button";
import { M3eAssistChip, M3eChipSet, M3eFilterChip, M3eFilterChipSet } from "@m3e/react/chips";
import { M3eFormField } from "@m3e/react/form-field";
import { M3eIcon } from "@m3e/react/icon";
import { M3eList, M3eListAction } from "@m3e/react/list";
import { M3eLinearProgressIndicator } from "@m3e/react/progress-indicator";
import type { M3eFilterChipSetElement } from "@m3e/web/chips";
import { useEffect, useState } from "react";
import { useBooks } from "../../lib/db";
import { useT } from "../../lib/i18n";
import { useIsOnline } from "../../lib/platform";
import { EmptyState, Section } from "../../ui/Section";
import { COMMON } from "../../ui/strings";
import { Cover } from "./Cover";
import {
  CURATED_CLASSICS,
  type DiscoverSource,
  type Discovery,
  gutenbergCover,
  gutenbergFeed,
  isSourceOf,
  parseGutenbergFeed,
  parsePlosSearch,
  parseWikiSearch,
  plosSearch,
  SOURCES,
  TOPICS,
  type WikiSource,
  wikiSearch,
} from "./discover";
import styles from "./Library.module.css";
import { fetchThroughServer } from "./library";
import { SHELF } from "./strings";

type Found = Partial<Record<DiscoverSource, Discovery[]>>;
type State =
  | { status: "loading"; query: string }
  | { status: "ready"; query: string; found: Found }
  | { status: "error"; query: string };

const ORDER: DiscoverSource[] = ["gutenberg", "simplewiki", "wikipedia", "wikinews", "wikivoyage", "plos"];
const WIKIS: WikiSource[] = ["simplewiki", "wikipedia", "wikinews", "wikivoyage"];
const ICONS = {
  gutenberg: "menu_book",
  simplewiki: "article",
  wikipedia: "article",
  wikinews: "newspaper",
  wikivoyage: "explore",
  plos: "science",
} as const;

const PREVIEW = 4;

async function books(query: string, signal: AbortSignal): Promise<Discovery[]> {
  const response = await fetchThroughServer(gutenbergFeed(query), signal);
  return parseGutenbergFeed(await response.text()).slice(0, query ? 10 : 12);
}

async function json(url: string, signal: AbortSignal): Promise<unknown> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(String(response.status));
  return response.json();
}

async function search(query: string, signal: AbortSignal): Promise<Found | null> {
  const asked: [DiscoverSource, Promise<Discovery[]>][] = query
    ? [
        ["gutenberg", books(query, signal)],
        ...WIKIS.map((wiki): [DiscoverSource, Promise<Discovery[]>] => [
          wiki,
          json(wikiSearch(wiki, query), signal).then((answer) => parseWikiSearch(answer, wiki)),
        ]),
        ["plos", json(plosSearch(query), signal).then(parsePlosSearch)],
      ]
    : [["gutenberg", books("", signal)]];
  const settled = await Promise.allSettled(asked.map(([, promise]) => promise));
  const found: Found = {};
  let failed = 0;
  settled.forEach((result, i) => {
    const source = asked[i]?.[0];
    if (!source) return;
    if (result.status === "fulfilled") found[source] = result.value;
    else failed++;
  });
  return failed === asked.length ? null : found;
}

export function Discover({
  onImport,
  onOpen,
  isBusy,
}: {
  onImport: (url: string) => void;
  onOpen: (bookId: number) => void;
  isBusy: boolean;
}) {
  const t = useT(SHELF);
  const common = useT(COMMON);
  const library = useBooks();
  const [only, setOnly] = useState<DiscoverSource | "all">("all");
  const [text, setText] = useState("");
  const [state, setState] = useState<State>({ status: "loading", query: "" });
  const [attempt, setAttempt] = useState(0);
  const isOnline = useIsOnline();
  const { query } = state;

  // biome-ignore lint/correctness/useExhaustiveDependencies: intentional
  useEffect(() => {
    if (!isOnline) return;
    const abort = new AbortController();
    search(query, abort.signal).then(
      (found) => {
        if (abort.signal.aborted) return;
        setState(found ? { status: "ready", query, found } : { status: "error", query });
      },
      () => abort.signal.aborted || setState({ status: "error", query }),
    );
    return () => abort.abort();
  }, [query, attempt, isOnline]);

  const ask = (next: string) => {
    const q = next.trim();
    setText(q);
    if (q === query) return;
    setOnly("all");
    setState({ status: "loading", query: q });
  };
  const found = state.status === "ready" ? state.found : {};
  const withResults = ORDER.filter((source) => (found[source]?.length ?? 0) > 0);
  const isEmpty = query !== "" && state.status === "ready" && withResults.length === 0;
  const shown = only === "all" || !withResults.includes(only) ? withResults : [only];

  return (
    <>
      <form
        className={styles.tools}
        onSubmit={(e) => {
          e.preventDefault();
          ask(text);
        }}
      >
        <M3eFormField variant="outlined" className={styles.field}>
          <M3eIcon slot="prefix" name="search" />
          <label slot="label" htmlFor="discover-search">
            {t.searchDiscover}
          </label>
          <input
            id="discover-search"
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              if (!e.target.value.trim() && query) ask("");
            }}
          />
        </M3eFormField>
        {withResults.length > 1 && (
          <M3eFilterChipSet
            aria-label={t.bySource}
            onChange={(e) => {
              const value = (e.currentTarget as M3eFilterChipSetElement).value;
              setOnly(ORDER.find((source) => source === value) ?? "all");
            }}
          >
            <M3eFilterChip value="all" selected={shown.length > 1}>
              {t.all}
            </M3eFilterChip>
            {withResults.map((source) => (
              <M3eFilterChip key={source} value={source} selected={shown.length === 1 && shown[0] === source}>
                {t.sources[source]}
              </M3eFilterChip>
            ))}
          </M3eFilterChipSet>
        )}
        {!query && (
          <M3eChipSet aria-label={t.topics}>
            {TOPICS.map((topic) => (
              <M3eAssistChip key={topic} onClick={() => ask(topic)}>
                {topic}
              </M3eAssistChip>
            ))}
          </M3eChipSet>
        )}
      </form>

      {state.status === "loading" && (
        <M3eLinearProgressIndicator mode="indeterminate" aria-label={t.searching} className={styles.progress} />
      )}
      {!isOnline && <EmptyState icon="cloud_off" title={t.offline} description={t.offlineText} />}
      {isOnline && query !== "" && state.status === "error" && (
        <EmptyState icon="cloud_off" title={t.unreachable} description={t.unreachableText}>
          <M3eButton variant="tonal" onClick={() => setAttempt((n) => n + 1)}>
            {common.retry}
          </M3eButton>
        </EmptyState>
      )}
      {isEmpty && <EmptyState icon="search_off" title={t.noResults} description={t.noResultsText} />}
      {!query && isOnline && (
        <Section title={t.recommendedClassics}>
          <M3eList className={styles.list}>
            {CURATED_CLASSICS.map((item) => {
              const mine = library?.find((book) => isSourceOf(item, book.source));
              const about = `${item.level} · ${item.by ?? ""}`;
              return (
                <M3eListAction
                  key={item.id}
                  disabled={isBusy && !mine}
                  onClick={() => (mine ? onOpen(mine.id) : onImport(item.url))}
                >
                  <span slot="leading" className={styles.cover}>
                    <Cover title={item.title} lang="en" remote={gutenbergCover(item.url)} />
                  </span>
                  <span className={`title-medium serif ${styles.oneLine}`} lang="en">
                    {item.title}
                  </span>
                  <span slot="supporting-text" className={styles.twoLines} lang={mine ? undefined : "en"}>
                    {mine ? t.inLibrary : about}
                  </span>
                  <M3eIcon slot="trailing" name={mine ? "chevron_right" : "download"} />
                </M3eListAction>
              );
            })}
          </M3eList>
          <p className={`body-small muted ${styles.credit}`}>
            {SOURCES.gutenberg.credit} · {t.publicDomain}
          </p>
        </Section>
      )}
      {shown.map((source) => {
        const all = found[source] ?? [];
        const items = shown.length > 1 ? all.slice(0, PREVIEW) : all;
        const { credit, license } = SOURCES[source];
        const label = t.sources[source];
        return (
          <Section
            key={source}
            title={source === "gutenberg" && !query ? t.mostRead : label}
            action={
              all.length > items.length ? (
                <M3eButton variant="text" onClick={() => setOnly(source)}>
                  {t.showAllCount(all.length)}
                </M3eButton>
              ) : undefined
            }
          >
            <M3eList className={styles.list}>
              {items.map((item) => {
                const mine = library?.find((book) => isSourceOf(item, book.source));
                const about = [item.by, item.summary].filter(Boolean).join(" — ");
                return (
                  <M3eListAction
                    key={item.id}
                    disabled={isBusy && !mine}
                    onClick={() => (mine ? onOpen(mine.id) : onImport(item.url))}
                  >
                    {source === "gutenberg" ? (
                      <span slot="leading" className={styles.cover}>
                        <Cover title={item.title} lang="en" remote={gutenbergCover(item.url)} />
                      </span>
                    ) : (
                      <M3eIcon slot="leading" name={ICONS[source]} />
                    )}
                    <span className={`title-medium serif ${styles.oneLine}`} lang="en">
                      {item.title}
                    </span>
                    {(about || mine) && (
                      <span slot="supporting-text" className={styles.twoLines} lang={mine ? undefined : "en"}>
                        {mine ? t.inLibrary : about}
                      </span>
                    )}
                    <M3eIcon slot="trailing" name={mine ? "chevron_right" : "download"} />
                  </M3eListAction>
                );
              })}
            </M3eList>
            <p className={`body-small muted ${styles.credit}`}>
              {credit} · {license || t.publicDomain}
            </p>
          </Section>
        );
      })}
    </>
  );
}
