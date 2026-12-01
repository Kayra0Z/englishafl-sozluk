import { M3eCard } from "@m3e/react/card";
import { M3eIcon } from "@m3e/react/icon";
import { M3eList, M3eListAction } from "@m3e/react/list";
import { M3eLinearProgressIndicator } from "@m3e/react/progress-indicator";
import { M3eSwipeReveal } from "@m3e/react/swipe-reveal";
import type { PointerEvent } from "react";
import { usePush } from "../../app/TabStack";
import type { Book } from "../../lib/db";
import { formatPercent, tOf, useT } from "../../lib/i18n";
import { useHasMouse } from "../../lib/platform";
import { IconButton } from "../../ui/IconButton";
import { Section } from "../../ui/Section";
import { useLongPress } from "../../ui/useLongPress";
import { Cover } from "./Cover";
import styles from "./Library.module.css";
import { removeBookWithUndo } from "./library";
import { chapterAt } from "./position";
import { isFinished, isReading } from "./shelf";
import { SHELF } from "./strings";
import { warmBook } from "./warm";

function progressLabel(book: Book): string {
  const t = tOf(SHELF);
  if (isFinished(book)) return t.finished;
  if (book.progress === 0) return t.fresh;
  return t.percent(Math.max(1, Math.round(book.progress * 100)));
}

function ProgressBar({ book }: { book: Book }) {
  if (!isReading(book)) return null;
  return (
    <M3eLinearProgressIndicator
      className={styles.bookProgress}
      value={Math.max(1, Math.round(book.progress * 100))}
      max={100}
      aria-label={`Okunan: %${Math.round(book.progress * 100)}`}
    />
  );
}

export interface ShelfSelection {
  picked: ReadonlySet<number> | null;
  onPick: (id: number) => void;
}

interface ShelfProps extends ShelfSelection {
  books: Book[];
  onOpen: (id: number) => void;
}

function useShelfBook(book: Book, { onOpen, picked, onPick }: Omit<ShelfProps, "books">) {
  const push = usePush();
  const { wasLong, onPointerDown, ...press } = useLongPress(
    () => onPick(book.id),
    () => push("bilgi", String(book.id)),
  );
  return {
    isPicked: picked?.has(book.id) === true,
    handlers: {
      ...press,
      onPointerDown: (e: PointerEvent) => {
        if (picked === null) warmBook(book);
        onPointerDown(e);
      },
      onClick: (e: Event) => {
        if (wasLong()) return;
        const { ctrlKey, metaKey } = e as MouseEvent;
        if (picked !== null || ctrlKey || metaKey) onPick(book.id);
        else onOpen(book.id);
      },
    },
  };
}

const pressed = (picked: ReadonlySet<number> | null, isPicked: boolean) =>
  picked === null ? undefined : isPicked ? "true" : "false";

export function BookList({ books, ...props }: ShelfProps) {
  const hasMouse = useHasMouse();
  return (
    <Section>
      <M3eList className={styles.list}>
        {books.map((book) =>
          hasMouse || props.picked !== null ? (
            <BookRow key={book.id} book={book} {...props} />
          ) : (
            <M3eSwipeReveal key={book.id} dismissible="trailing" onDismissed={() => void removeBookWithUndo(book.id)}>
              <span slot="trailing" className={styles.swipeAction} aria-hidden="true">
                <M3eIcon name="delete" />
              </span>
              <BookRow book={book} {...props} />
            </M3eSwipeReveal>
          ),
        )}
      </M3eList>
    </Section>
  );
}

function BookRow({ book, ...props }: Omit<ShelfProps, "books"> & { book: Book }) {
  const t = useT(SHELF);
  const push = usePush();
  const { isPicked, handlers } = useShelfBook(book, props);
  return (
    <M3eListAction
      className={isPicked ? styles.picked : undefined}
      aria-pressed={pressed(props.picked, isPicked)}
      {...handlers}
    >
      <span slot="leading" className={styles.cover}>
        {isPicked ? (
          <span className={styles.pickMark}>
            <M3eIcon name="check" />
          </span>
        ) : (
          <Cover image={book.cover} title={book.title} />
        )}
      </span>
      <span className={`title-medium serif ${styles.title}`}>{book.title}</span>
      <span slot="supporting-text" className={styles.rowMeta}>
        <span className={styles.oneLine}>{[book.author, progressLabel(book)].filter(Boolean).join(" · ")}</span>
        <ProgressBar book={book} />
      </span>
      {props.picked === null && (
        <IconButton
          slot="trailing"
          label={t.bookInfo}
          onClick={(e) => {
            e.stopPropagation();
            push("bilgi", String(book.id));
          }}
        >
          <M3eIcon name="info" />
        </IconButton>
      )}
    </M3eListAction>
  );
}

export function BookGrid({ books, ...props }: ShelfProps) {
  return (
    <Section>
      <ul className={styles.grid}>
        {books.map((book) => (
          <li key={book.id}>
            <GridBook book={book} {...props} />
          </li>
        ))}
      </ul>
    </Section>
  );
}

function GridBook({ book, ...props }: Omit<ShelfProps, "books"> & { book: Book }) {
  const { isPicked, handlers } = useShelfBook(book, props);
  return (
    <M3eCard
      variant="filled"
      actionable
      className={`${styles.tile} ${isPicked ? styles.picked : ""}`}
      aria-label={[book.title, book.author, progressLabel(book)].filter(Boolean).join(", ")}
      aria-pressed={pressed(props.picked, isPicked)}
      {...handlers}
    >
      <div slot="content" className={styles.tileBody}>
        <span className={`${styles.cover} ${styles.tileCover}`}>
          <Cover image={book.cover} title={book.title} lang={book.lang} isLarge />
          {isPicked && (
            <span className={`${styles.pickMark} ${styles.tilePick}`}>
              <M3eIcon name="check" />
            </span>
          )}
        </span>
        <span className={`title-small serif ${styles.title}`} aria-hidden="true">
          {book.title}
        </span>
        {isReading(book) ? (
          <ProgressBar book={book} />
        ) : (
          <span className="label-small muted" aria-hidden="true">
            {progressLabel(book)}
          </span>
        )}
      </div>
    </M3eCard>
  );
}

export function ContinueCard({ book, onOpen }: { book: Book; onOpen: (id: number) => void }) {
  const chapter = book.locator ? book.toc[chapterAt(book.toc, book.locator)]?.title : undefined;
  const percent = Math.max(1, Math.round(book.progress * 100));
  return (
    <Section>
      <M3eCard
        variant="filled"
        actionable
        className={styles.continue}
        onPointerDown={() => warmBook(book)}
        onClick={() => onOpen(book.id)}
      >
        <div slot="content" className={styles.continueBody}>
          <span className={`${styles.cover} ${styles.continueCover}`}>
            <Cover image={book.cover} title={book.title} />
          </span>
          <div className={styles.continueText}>
            <p className="label-medium muted">Okumaya devam</p>
            <p className={`title-large serif ${styles.title}`}>{book.title}</p>
            {chapter && <p className={`body-medium muted ${styles.oneLine}`}>{chapter}</p>}
            <div className={styles.continueProgress}>
              <ProgressBar book={book} />
              <span className="label-medium muted">{formatPercent(percent)}</span>
            </div>
          </div>
        </div>
      </M3eCard>
    </Section>
  );
}
