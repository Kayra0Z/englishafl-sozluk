import { M3eBottomSheet } from "@m3e/react/bottom-sheet";
import { M3eButton } from "@m3e/react/button";
import { M3eFormField } from "@m3e/react/form-field";
import { M3eList, M3eListAction } from "@m3e/react/list";
import { useEffect, useState } from "react";
import { useCloseOnBack } from "../../app/nav";
import type { Book } from "../../lib/db";
import { useT } from "../../lib/i18n";
import { chapterAt } from "./position";
import styles from "./Reader.module.css";
import { type Hit, MAX_HITS, searchBook } from "./search";
import { READER } from "./strings";

type SearchState = { status: "idle" } | { status: "searching" | "done"; hits: Hit[] } | { status: "error" };

export function SearchSheet({
  isOpen,
  book,
  lang,
  onClose,
  onPick,
}: {
  isOpen: boolean;
  book: Book;
  lang: string;
  onClose: () => void;

  onPick: (hits: Hit[], index: number) => void;
}) {
  const t = useT(READER);
  useCloseOnBack(isOpen, onClose);
  const [query, setQuery] = useState("");
  const [state, setState] = useState<SearchState>({ status: "idle" });
  const [attempt, setAttempt] = useState(0);
  const { id, sectionCount } = book;

  // biome-ignore lint/correctness/useExhaustiveDependencies: intentional
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setState({ status: "idle" });
      return;
    }
    let isCurrent = true;
    const timer = setTimeout(() => {
      setState({ status: "searching", hits: [] });
      const report = (hits: Hit[]) => isCurrent && setState({ status: "searching", hits });
      searchBook({ id, sectionCount }, q, lang, report, () => !isCurrent)
        .then((hits) => isCurrent && setState({ status: "done", hits }))
        .catch(() => isCurrent && setState({ status: "error" }));
    }, 200);
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [query, id, sectionCount, lang, attempt]);

  const hits = state.status === "searching" || state.status === "done" ? state.hits : [];
  let summary: string | undefined;
  if (state.status === "searching") summary = t.searchingDots;
  else if (state.status === "done") {
    summary = t.hits(hits.length, MAX_HITS);
  }

  return (
    <M3eBottomSheet
      modal
      hideable
      handle
      handleLabel={t.swipeToClose}
      detents={["full"]}
      open={isOpen}
      onClosed={onClose}
      onOpened={(e) => (e.currentTarget as HTMLElement).querySelector("input")?.focus()}
    >
      <div slot="header" className={styles.searchHeader}>
        <M3eFormField variant="outlined" className={styles.searchField}>
          <label slot="label" htmlFor="book-search">
            {t.search}
          </label>
          <input
            id="book-search"
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </M3eFormField>
        {summary && <p className="label-large muted">{summary}</p>}
      </div>
      {state.status === "error" && (
        <div className={styles.searchError}>
          <p className="body-medium muted">{t.searchFailed}</p>
          <M3eButton variant="text" onClick={() => setAttempt((n) => n + 1)}>
            {t.retry}
          </M3eButton>
        </div>
      )}
      <M3eList className={styles.toc}>
        {hits.map((hit, i) => (
          <M3eListAction
            key={`${hit.locator.section}:${hit.locator.block}:${hit.locator.offset}`}
            onClick={() => onPick(hits, i)}
          >
            <span slot="overline">{book.toc[chapterAt(book.toc, hit.locator)]?.title ?? book.title}</span>
            <span className={`body-large serif ${styles.snippet}`}>
              {hit.before}
              <strong>{hit.match}</strong>
              {hit.after}
            </span>
          </M3eListAction>
        ))}
      </M3eList>
    </M3eBottomSheet>
  );
}
