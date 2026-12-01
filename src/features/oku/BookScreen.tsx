import { M3eButton } from "@m3e/react/button";
import { M3eAssistChip, M3eChipSet } from "@m3e/react/chips";
import { M3eDialog } from "@m3e/react/dialog";
import { M3eFormField } from "@m3e/react/form-field";
import { M3eIcon } from "@m3e/react/icon";
import { M3eList, M3eListAction, M3eListItem } from "@m3e/react/list";
import { M3eMenu, M3eMenuItem, M3eMenuTrigger } from "@m3e/react/menu";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { nav, useCloseOnBack } from "../../app/nav";
import { usePush } from "../../app/TabStack";
import {
  type Book,
  removeBookFile,
  restoreBookFile,
  updateBook,
  useAnnotations,
  useBook,
  useBookFileSize,
  useBookWords,
  writeErrorMessage,
} from "../../lib/db";
import { tOf, uiLocale, useT } from "../../lib/i18n";
import { activeMode, textLanguage } from "../../lib/modes";
import { notify, saveFile, useIsOnline } from "../../lib/platform";
import { IconButton } from "../../ui/IconButton";
import { peek } from "../../ui/peek";
import { Screen } from "../../ui/Screen";
import { EmptyState, Section } from "../../ui/Section";
import { COMMON } from "../../ui/strings";
import { annotationsMarkdown, colorOf } from "./annotations";
import { CollectionSheet } from "./CollectionViews";
import { Cover } from "./Cover";
import styles from "./Library.module.css";
import {
  ACCEPT,
  measureBook,
  openBookAt,
  removeBookWithUndo,
  saveHardWords,
  saveWordsToList,
  studyBookWords,
  toggleFinished,
  updateBookFromFile,
  updateBookFromLink,
} from "./library";
import { linkFrom } from "./link";
import { isFinished } from "./shelf";
import { LIBRARY } from "./strings";

const DAY = 86_400_000;

function dayLabel(at: number): string {
  const today = new Date().setHours(0, 0, 0, 0);
  if (at >= today) return tOf(LIBRARY).today;
  if (at >= today - DAY) return tOf(LIBRARY).yesterday;
  return new Intl.DateTimeFormat(uiLocale(), { day: "numeric", month: "long", year: "numeric" }).format(at);
}

const sizeLabel = (bytes: number) =>
  new Intl.NumberFormat(uiLocale(), {
    style: "unit",
    unit: bytes >= 1e6 ? "megabyte" : "kilobyte",
    maximumFractionDigits: 1,
  }).format(bytes >= 1e6 ? bytes / 1e6 : Math.max(1, Math.round(bytes / 1e3)));

export function BookScreen({ params }: { params: string[] }) {
  const t = useT(LIBRARY);
  const common = useT(COMMON);
  const id = Number(params[0]);
  const book = useBook(id);
  const words = useBookWords(id);
  const isOnline = useIsOnline();
  const highlights = useAnnotations(id)?.filter((a) => a.kind !== "bookmark");
  const fileSize = useBookFileSize(id);
  const [isEditing, setEditing] = useState(false);
  const [isCollecting, setCollecting] = useState(false);
  const [isUpdating, setUpdating] = useState(false);
  const updateInput = useRef<HTMLInputElement>(null);
  const push = usePush();

  const isEnglishBook =
    book !== undefined && book !== null && activeMode().learning === "en" && textLanguage(book.lang) === "en";
  const toMeasure = isEnglishBook && book.difficulty === undefined ? book.id : undefined;
  const measure = useEffectEvent(() => {
    if (book && isEnglishBook && book.difficulty === undefined) void measureBook(book);
  });
  useEffect(() => {
    if (toMeasure !== undefined) measure();
  }, [toMeasure]);
  if (book === undefined) return <Screen title="">{null}</Screen>;
  if (book === null) {
    return (
      <Screen title={t.bookInfo}>
        <EmptyState icon="menu_book" title={t.bookNotFound} description={t.bookNotFoundText} />
      </Screen>
    );
  }

  const removeFile = async () => {
    const removed = await removeBookFile(book.id).catch(() => undefined);
    if (!removed) {
      notify(t.deleteFailed);
      return;
    }
    notify(t.fileDeleted, {
      label: common.undo,
      onAction: () => void restoreBookFile(removed).catch((error) => notify(writeErrorMessage(error))),
    });
  };

  const isNew = book.locator === undefined && book.openedAt === book.addedAt;
  const progress = isFinished(book)
    ? t.finished
    : isNew || book.progress === 0
      ? t.notStarted
      : t.percent(Math.max(1, Math.round(book.progress * 100)));
  const facts: [string, string][] = [
    [t.progress, progress],
    [t.lastOpened, isNew ? t.notOpened : dayLabel(book.openedAt)],
    [t.added, dayLabel(book.addedAt)],
    [t.format, t.formats[book.format] ?? book.format],
  ];
  const hardWords = book.difficulty?.words ?? [];
  const source = book.source ? linkFrom(book.source) : undefined;
  if (source) facts.push([t.source, new URL(source).hostname.replace(/^www\./, "")]);

  const exportPdf = async () => {
    try {
      const { printHighlights } = await import("./HighlightsPrint");
      const host = source && new URL(source).hostname.replace(/^www\./, "");
      await printHighlights({ ...book, source: book.author || host }, highlights ?? []);
    } catch {
      notify(t.pdfFailed);
    }
  };

  const edit = (
    <IconButton label={t.edit} onClick={() => setEditing(true)}>
      <M3eIcon name="edit" />
    </IconButton>
  );

  return (
    <Screen title={t.bookInfo} actions={edit}>
      <header className={styles.hero}>
        <span className={`${styles.cover} ${styles.coverLarge}`}>
          <Cover image={book.cover} title={book.title} isLarge />
        </span>
        <div className={styles.heroText}>
          <h1 className={`headline-small serif ${styles.heroTitle}`}>{book.title}</h1>
          {book.author && <p className="body-large muted">{book.author}</p>}
          <M3eButton variant="filled" onClick={() => push("kitap", String(book.id))}>
            <M3eIcon slot="icon" name="menu_book" />
            {isNew ? t.startReading : t.continueReading}
          </M3eButton>
        </div>
      </header>
      <dl className={styles.facts}>
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt className="label-medium muted">{label}</dt>
            <dd className="body-large">{value}</dd>
          </div>
        ))}
      </dl>
      <Section
        title={t.collections}
        action={
          <M3eButton variant="text" onClick={() => setCollecting(true)}>
            <M3eIcon slot="icon" name={book.collections ? "edit" : "add"} />
            {book.collections ? t.edit : t.add}
          </M3eButton>
        }
      >
        {book.collections ? (
          <M3eChipSet>
            {book.collections.map((name) => (
              <M3eAssistChip key={name} onClick={() => setCollecting(true)}>
                <M3eIcon slot="icon" name="collections_bookmark" />
                {name}
              </M3eAssistChip>
            ))}
          </M3eChipSet>
        ) : (
          <p className="body-medium muted">{t.noCollection}</p>
        )}
      </Section>
      <CollectionSheet bookIds={[book.id]} isOpen={isCollecting} onClose={() => setCollecting(false)} />
      <Section
        title={t.lookedUp(words?.length ?? 0)}
        action={
          words?.length ? (
            <>
              <M3eButton variant="text" onClick={() => void studyBookWords(book.id, book.title)}>
                <M3eIcon slot="icon" name="school" />
                {t.studyWords}
              </M3eButton>
              <M3eButton variant="text" onClick={() => void saveWordsToList(book.id, book.title)}>
                <M3eIcon slot="icon" name="playlist_add" />
                {t.saveToList}
              </M3eButton>
            </>
          ) : undefined
        }
      >
        {words?.length === 0 && <p className="body-medium muted">{t.lookedUpEmpty}</p>}
        {words && words.length > 0 && (
          <M3eList className={styles.list}>
            {words.map((w) => (
              <M3eListAction key={w.word} data-tappable onClick={(e) => peek.open(w.word, e as MouseEvent)}>
                <span className={`title-medium serif ${styles.oneLine}`}>{w.word}</span>
                {w.sentence && (
                  <span slot="supporting-text" className={`serif ${styles.sentence}`}>
                    {w.sentence}
                  </span>
                )}
                {w.count > 1 && (
                  <span slot="trailing" className="label-medium muted">
                    {w.count}×
                  </span>
                )}
              </M3eListAction>
            ))}
          </M3eList>
        )}
      </Section>
      {hardWords.length > 0 && (
        <Section
          title={t.hardWords}
          action={
            <M3eButton
              variant="text"
              onClick={() =>
                void saveHardWords(
                  book.title,
                  hardWords.map(([word]) => word),
                )
              }
            >
              <M3eIcon slot="icon" name="playlist_add" />
              {t.saveToList}
            </M3eButton>
          }
        >
          <p className="body-medium muted">{t.hardWordsText}</p>
          <M3eChipSet className={styles.hardWords}>
            {hardWords.map(([word, count]) => (
              <M3eAssistChip key={word} data-tappable onClick={(e) => peek.open(word, e as MouseEvent)}>
                <span className="serif">{word}</span>
                <span className="muted"> {count}×</span>
              </M3eAssistChip>
            ))}
          </M3eChipSet>
        </Section>
      )}
      {highlights && highlights.length > 0 && (
        <Section
          title={t.highlights(highlights.length)}
          action={
            <>
              <M3eButton variant="text">
                <M3eIcon slot="icon" name="download" />
                {t.export}
                <M3eMenuTrigger htmlFor="highlights-export" />
              </M3eButton>
              <M3eMenu id="highlights-export">
                <M3eMenuItem onClick={() => void exportPdf()}>
                  <M3eIcon slot="icon" name="picture_as_pdf" />
                  {t.asPdf}
                </M3eMenuItem>
                <M3eMenuItem
                  onClick={() => saveFile(`${book.title}.md`, annotationsMarkdown(book, highlights), "text/markdown")}
                >
                  <M3eIcon slot="icon" name="description" />
                  {t.asMarkdown}
                </M3eMenuItem>
              </M3eMenu>
            </>
          }
        >
          <M3eList className={styles.list}>
            {highlights.map((a) =>
              a.orphan ? (
                <M3eListItem key={a.id}>
                  <M3eIcon slot="leading" name="location_off" />
                  <span slot="overline">{t.placeLost}</span>
                  <span className={`body-large serif ${styles.sentence}`}>{a.quote}</span>
                  {a.note && (
                    <span slot="supporting-text" className={styles.sentence}>
                      {a.note}
                    </span>
                  )}
                </M3eListItem>
              ) : (
                <M3eListAction
                  key={a.id}
                  onClick={() => openBookAt({ bookId: book.id, locator: a.anchor.start, message: t.toHighlight })}
                >
                  <M3eIcon
                    slot="leading"
                    name="circle"
                    filled
                    style={{ color: `var(--reader-swatch-${colorOf(a)})` }}
                  />
                  <span className={`body-large serif ${styles.sentence}`}>{a.quote}</span>
                  {a.note && (
                    <span slot="supporting-text" className={styles.sentence}>
                      {a.note}
                    </span>
                  )}
                </M3eListAction>
              ),
            )}
          </M3eList>
        </Section>
      )}
      {fileSize != null && (
        <Section title={t.originalFile}>
          <M3eList className={styles.list}>
            <M3eListItem>
              <M3eIcon slot="leading" name="draft" />
              {sizeLabel(fileSize)}
              <span slot="supporting-text">{t.fileNote}</span>
              <M3eButton slot="trailing" variant="text" onClick={() => void removeFile()}>
                {t.delete}
              </M3eButton>
            </M3eListItem>
          </M3eList>
        </Section>
      )}
      <Section>
        <div className={styles.bookActions}>
          <M3eButton variant="outlined" onClick={() => void toggleFinished(book)}>
            <M3eIcon slot="icon" name={isFinished(book) ? "restart_alt" : "done_all"} />
            {isFinished(book) ? t.markUnread : t.markFinished}
          </M3eButton>
          {source && (
            <M3eButton variant="outlined" onClick={() => window.open(source, "_blank", "noopener")}>
              <M3eIcon slot="icon" name="open_in_new" />
              {t.openPage}
            </M3eButton>
          )}
          {book.format === "article" && source ? (
            <M3eButton
              variant="outlined"
              disabled={isUpdating || !isOnline}
              onClick={async () => {
                setUpdating(true);
                await updateBookFromLink(book);
                setUpdating(false);
              }}
            >
              <M3eIcon slot="icon" name="refresh" />
              {isUpdating ? t.updating : t.updateFromPage}
            </M3eButton>
          ) : (
            book.format !== "paste" && (
              <M3eButton variant="outlined" disabled={isUpdating} onClick={() => updateInput.current?.click()}>
                <M3eIcon slot="icon" name="upload_file" />
                {isUpdating ? t.updating : t.updateFromFile}
              </M3eButton>
            )
          )}
          <M3eButton
            variant="outlined"
            onClick={async () => {
              if (await removeBookWithUndo(book.id)) nav.pop();
            }}
          >
            <M3eIcon slot="icon" name="delete" />
            {t.deleteBook}
          </M3eButton>
        </div>
      </Section>
      <EditDialog book={isEditing ? book : undefined} onClose={() => setEditing(false)} />
      <input
        ref={updateInput}
        type="file"
        accept={ACCEPT}
        hidden
        onChange={async (e) => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = "";
          if (!file) return;
          setUpdating(true);
          await updateBookFromFile(book, file);
          setUpdating(false);
        }}
      />
    </Screen>
  );
}

function EditDialog({ book, onClose }: { book: Book | undefined; onClose: () => void }) {
  const t = useT(LIBRARY);
  const [shown, setShown] = useState(book);
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [cover, setCover] = useState<Blob>();
  const picker = useRef<HTMLInputElement>(null);
  if (book && book !== shown) {
    setShown(book);
    setTitle(book.title);
    setAuthor(book.author ?? "");
    setCover(book.cover);
  }
  useCloseOnBack(book !== undefined, onClose);

  const save = async () => {
    if (!shown || !title.trim()) return;
    try {
      await updateBook(shown.id, { title: title.trim(), author: author.trim() || undefined, cover });
      onClose();
    } catch (error) {
      notify(writeErrorMessage(error));
    }
  };

  return (
    <M3eDialog open={book !== undefined} onClosed={onClose} className={styles.dialog}>
      <span slot="header">{t.editBook}</span>
      <div className={styles.editForm}>
        <M3eFormField variant="outlined" className={styles.field}>
          <label slot="label" htmlFor="book-title">
            {t.title}
          </label>
          <input id="book-title" required value={title} onChange={(e) => setTitle(e.target.value)} />
        </M3eFormField>
        <M3eFormField variant="outlined" className={styles.field}>
          <label slot="label" htmlFor="book-author">
            {t.author}
          </label>
          <input id="book-author" value={author} onChange={(e) => setAuthor(e.target.value)} />
        </M3eFormField>
        <div className={styles.editCover}>
          <span className={`${styles.cover} ${styles.coverLarge}`}>
            <Cover image={cover} title={title || (shown?.title ?? "")} isLarge />
          </span>
          <div className={styles.editCoverActions}>
            <M3eButton variant="tonal" onClick={() => picker.current?.click()}>
              <M3eIcon slot="icon" name="image" />
              {t.pickCover}
            </M3eButton>
            {cover && (
              <M3eButton variant="text" onClick={() => setCover(undefined)}>
                {t.removeCover}
              </M3eButton>
            )}
          </div>
        </div>
        <input
          ref={picker}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const file = e.currentTarget.files?.[0];
            e.currentTarget.value = "";
            if (file?.type.startsWith("image/")) setCover(file);
            else if (file) notify(t.notAnImage);
          }}
        />
      </div>
      <div slot="actions">
        <M3eButton variant="text" onClick={onClose}>
          {t.cancel}
        </M3eButton>
        <M3eButton variant="text" disabled={!title.trim()} onClick={() => void save()}>
          {t.save}
        </M3eButton>
      </div>
    </M3eDialog>
  );
}
