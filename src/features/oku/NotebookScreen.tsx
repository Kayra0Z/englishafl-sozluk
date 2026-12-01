import { M3eButton } from "@m3e/react/button";
import { M3eFilterChip, M3eFilterChipSet } from "@m3e/react/chips";
import { M3eFormField } from "@m3e/react/form-field";
import { M3eIcon } from "@m3e/react/icon";
import { M3eList, M3eListAction } from "@m3e/react/list";
import type { M3eFilterChipSetElement } from "@m3e/web/chips";
import { useState } from "react";
import { useNotebook } from "../../lib/db";
import { useT } from "../../lib/i18n";
import { saveFile } from "../../lib/platform";
import type { HighlightColor } from "../../lib/settings";
import { IconButton } from "../../ui/IconButton";
import { Screen } from "../../ui/Screen";
import { EmptyState, Section } from "../../ui/Section";
import { useGrowingList } from "../../ui/useGrowingList";
import { colorOf, HIGHLIGHT_COLORS } from "./annotations";
import styles from "./Library.module.css";
import { openBookAt } from "./library";
import { type NotebookGroup, notebook, notebookCount, notebookMarkdown } from "./notebook";
import { SHELF } from "./strings";

const TOOLS_FROM = 6;

export function NotebookScreen() {
  const t = useT(SHELF);
  const data = useNotebook();
  const [query, setQuery] = useState("");
  const [color, setColor] = useState<HighlightColor | null>(null);
  const all = data ? notebook(data.annotations, data.books, "", null) : undefined;
  const groups = data ? notebook(data.annotations, data.books, query, color) : undefined;
  const total = all ? notebookCount(all) : 0;
  const shown = groups ? notebookCount(groups) : 0;
  const { limit, more } = useGrowingList(shown);

  const exportAll = () => {
    if (groups && groups.length > 0) saveFile(`${t.notebook}.md`, notebookMarkdown(groups), "text/markdown");
  };
  const actions = total > 0 && (
    <IconButton label={t.exportMarkdown} onClick={exportAll}>
      <M3eIcon name="download" />
    </IconButton>
  );

  if (!groups) return <Screen title={t.notebook}>{null}</Screen>;
  if (total === 0) {
    return (
      <Screen title={t.notebook}>
        <EmptyState icon="ink_highlighter" title={t.noNotes} description={t.noNotesText} />
      </Screen>
    );
  }

  return (
    <Screen title={t.notebook} actions={actions || undefined}>
      <p className={`label-large muted ${styles.notebookCount}`} aria-live="polite">
        {t.notesCount(shown, total)}
      </p>
      {total >= TOOLS_FROM && (
        <div className={styles.tools}>
          <M3eFormField variant="outlined" className={styles.field}>
            <M3eIcon slot="prefix" name="search" />
            <label slot="label" htmlFor="notebook-search">
              {t.searchNotes}
            </label>
            <input
              id="notebook-search"
              type="search"
              enterKeyHint="search"
              autoComplete="off"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </M3eFormField>
          <M3eFilterChipSet
            aria-label={t.byColor}
            onChange={(e) => {
              const value = (e.currentTarget as M3eFilterChipSetElement).value;
              setColor(HIGHLIGHT_COLORS.find((c) => c.color === value)?.color ?? null);
            }}
          >
            {HIGHLIGHT_COLORS.map((c) => (
              <M3eFilterChip key={c.color} value={c.color} selected={color === c.color}>
                <M3eIcon slot="icon" name="circle" filled style={{ color: `var(--reader-swatch-${c.color})` }} />
                {t.colors[c.color]}
              </M3eFilterChip>
            ))}
          </M3eFilterChipSet>
        </div>
      )}
      {shown === 0 ? (
        <EmptyState icon="search_off" title={t.noMatchingNote} description={t.noMatchingNoteText}>
          <M3eButton
            variant="tonal"
            onClick={() => {
              setQuery("");
              setColor(null);
            }}
          >
            {t.showAllNotes}
          </M3eButton>
        </EmptyState>
      ) : (
        <>
          {take(groups, limit).map((group) => (
            <BookNotes key={group.book.id} group={group} />
          ))}
          {shown > limit && more}
        </>
      )}
    </Screen>
  );
}

function take(groups: NotebookGroup[], limit: number): NotebookGroup[] {
  const out: NotebookGroup[] = [];
  let left = limit;
  for (const group of groups) {
    if (left <= 0) break;
    out.push({ ...group, annotations: group.annotations.slice(0, left) });
    left -= group.annotations.length;
  }
  return out;
}

function BookNotes({ group }: { group: NotebookGroup }) {
  const t = useT(SHELF);
  const { book, annotations } = group;
  return (
    <Section title={book.author ? `${book.title} · ${book.author}` : book.title}>
      <M3eList className={styles.list}>
        {annotations.map((a) => (
          <M3eListAction
            key={a.id}
            onClick={() =>
              openBookAt({
                bookId: book.id,
                locator: a.anchor.start,
                message: a.kind === "note" || a.note ? t.toNote : t.toHighlight,
              })
            }
          >
            <M3eIcon
              slot="leading"
              name={a.note ? "sticky_note_2" : "circle"}
              filled
              style={{ color: `var(--reader-swatch-${colorOf(a)})` }}
            />
            <span className={`body-large serif ${styles.quote}`}>{a.quote}</span>
            {a.note && (
              <span slot="supporting-text" className={styles.sentence}>
                {a.note}
              </span>
            )}
          </M3eListAction>
        ))}
      </M3eList>
    </Section>
  );
}
