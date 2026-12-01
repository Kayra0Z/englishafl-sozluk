import { M3eBottomSheet } from "@m3e/react/bottom-sheet";
import { M3eButton } from "@m3e/react/button";
import { M3eIcon } from "@m3e/react/icon";
import { M3eList, M3eListAction } from "@m3e/react/list";
import { M3eTab, M3eTabs } from "@m3e/react/tabs";
import type { M3eTabsElement } from "@m3e/web/tabs";
import { type CSSProperties, useState } from "react";
import { useCloseOnBack } from "../../app/nav";
import { type Annotation, type Book, type Locator, useBookWords } from "../../lib/db";
import { formatPercent, useT } from "../../lib/i18n";
import { IconButton } from "../../ui/IconButton";
import { peek } from "../../ui/peek";
import { colorOf } from "./annotations";
import { saveWordsToList } from "./library";
import { chapterAt, chapterProgress } from "./position";
import styles from "./Reader.module.css";
import { READER } from "./strings";

export function ContentsSheet({
  isOpen,
  book,
  current,
  progress,
  annotations,
  onClose,
  onPick,
  onOpen,
  onDetails,
}: {
  isOpen: boolean;
  book: Book;
  current: number;

  progress: number;
  annotations: Annotation[];
  onClose: () => void;
  onPick: (locator: Locator, message: string) => void;

  onOpen: (id: number) => void;

  onDetails: () => void;
}) {
  const t = useT(READER);
  useCloseOnBack(isOpen, onClose);
  const words = useBookWords(book.id);
  const [tab, setTab] = useState(book.toc.length > 0 ? 0 : 1);

  const last = (list: Annotation[]) => [...list.filter((a) => !a.orphan), ...list.filter((a) => a.orphan)];
  const highlights = last(annotations.filter((a) => a.kind !== "bookmark"));
  const bookmarks = last(annotations.filter((a) => a.kind === "bookmark"));
  const chapterOf = (a: Annotation) =>
    a.orphan ? t.placeLost : (book.toc[chapterAt(book.toc, a.anchor.start)]?.title ?? book.title);
  const empty = (text: string) => <p className={`body-medium muted ${styles.sheetEmpty}`}>{text}</p>;
  const into = chapterProgress(book.toc, book.sectionChars, current, progress);

  return (
    <M3eBottomSheet
      modal
      hideable
      handle
      handleLabel={t.swipeToClose}
      detents={["half", "full"]}
      open={isOpen}
      onClosed={onClose}
      onOpened={(e) =>
        (e.currentTarget as HTMLElement).querySelector('[aria-current="true"]')?.scrollIntoView({ block: "center" })
      }
    >
      <div className={styles.bookHead}>
        <div className={styles.bookHeadText}>
          <p className={`title-medium serif ${styles.bookHeadTitle}`}>{book.title}</p>
          <p className={`body-medium muted ${styles.bookHeadTitle}`}>
            {[book.author, t.percentRead(formatPercent(Math.round(progress * 100)))].filter(Boolean).join(" · ")}
          </p>
        </div>
        <IconButton label={t.bookInfo} onClick={onDetails}>
          <M3eIcon name="info" />
        </IconButton>
      </div>
      <M3eTabs
        stretch
        disableSwipe
        className={styles.tabs}
        onChange={(e) => setTab(Math.max(0, (e.currentTarget as M3eTabsElement).selectedIndex))}
      >
        <M3eTab selected={tab === 0}>{t.tabContents}</M3eTab>
        <M3eTab selected={tab === 1}>{t.tabHighlights}</M3eTab>
        <M3eTab selected={tab === 2}>{t.tabBookmarks}</M3eTab>
        <M3eTab selected={tab === 3}>{t.tabWords}</M3eTab>
      </M3eTabs>
      {tab === 0 &&
        (book.toc.length === 0 ? (
          empty(t.noContents)
        ) : (
          <M3eList className={styles.toc}>
            {book.toc.map((entry, i) => (
              <M3eListAction
                // biome-ignore lint/suspicious/noArrayIndexKey: intentional
                key={i}
                aria-current={i === current ? "true" : undefined}
                style={{ "--depth": entry.depth } as CSSProperties}
                onClick={() => onPick(entry.locator, t.toChapter)}
              >
                <span className={`body-large serif ${styles.tocTitle}`}>{entry.title}</span>
                {i === current && into !== undefined && (
                  <span slot="trailing" className="label-large muted">
                    {formatPercent(Math.round(into * 100))}
                  </span>
                )}
              </M3eListAction>
            ))}
          </M3eList>
        ))}
      {tab === 1 &&
        (highlights.length === 0 ? (
          empty(t.noHighlights)
        ) : (
          <M3eList className={styles.toc}>
            {highlights.map((a) => (
              <M3eListAction
                key={a.id}
                onClick={() => (a.orphan ? onOpen(a.id) : onPick(a.anchor.start, t.toHighlight))}
              >
                {a.orphan ? (
                  <M3eIcon slot="leading" name="location_off" />
                ) : (
                  <M3eIcon
                    slot="leading"
                    name="circle"
                    filled
                    style={{ color: `var(--reader-swatch-${colorOf(a)})` }}
                  />
                )}
                <span slot="overline">{chapterOf(a)}</span>
                <span className={`body-large serif ${styles.clamp}`}>{a.quote}</span>
                {a.note && (
                  <span slot="supporting-text" className={styles.clamp}>
                    {a.note}
                  </span>
                )}
              </M3eListAction>
            ))}
          </M3eList>
        ))}
      {tab === 2 &&
        (bookmarks.length === 0 ? (
          empty(t.noBookmarks)
        ) : (
          <M3eList className={styles.toc}>
            {bookmarks.map((a) => (
              <M3eListAction key={a.id} onClick={() => onPick(a.anchor.start, t.toBookmark)}>
                <M3eIcon slot="leading" name="bookmark" filled />
                <span slot="overline">{chapterOf(a)}</span>
                <span className={`body-large serif ${styles.clamp}`}>{a.quote || chapterOf(a)}</span>
              </M3eListAction>
            ))}
          </M3eList>
        ))}
      {tab === 3 &&
        (!words?.length ? (
          empty(t.noWords)
        ) : (
          <>
            <div className={styles.wordsHead}>
              <span className="label-large muted">{words.length} kelime</span>
              <M3eButton variant="text" onClick={() => void saveWordsToList(book.id, book.title)}>
                <M3eIcon slot="icon" name="playlist_add" />
                {t.saveToList}
              </M3eButton>
            </div>
            <M3eList className={styles.toc}>
              {words.map((w) => (
                <M3eListAction
                  key={w.word}
                  onClick={(e) => (w.locator ? onPick(w.locator, t.toWord) : peek.open(w.word, e as MouseEvent))}
                >
                  <span slot="overline">
                    {[
                      w.locator && (book.toc[chapterAt(book.toc, w.locator)]?.title ?? book.title),
                      w.count > 1 && `${w.count} kez`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                  <span className="title-medium serif">{w.word}</span>
                  {w.sentence && (
                    <span slot="supporting-text" className={`serif ${styles.clamp}`}>
                      {w.sentence}
                    </span>
                  )}
                  <IconButton
                    slot="trailing"
                    label={t.lookUpWord(w.word)}
                    onClick={(e) => {
                      e.stopPropagation();
                      peek.open(w.word, e as unknown as MouseEvent);
                    }}
                  >
                    <M3eIcon name="dictionary" />
                  </IconButton>
                </M3eListAction>
              ))}
            </M3eList>
          </>
        ))}
    </M3eBottomSheet>
  );
}
