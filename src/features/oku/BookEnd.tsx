import { M3eButton } from "@m3e/react/button";
import { M3eIcon } from "@m3e/react/icon";
import { nav } from "../../app/nav";
import { type Book, useBookWords } from "../../lib/db";
import { useT } from "../../lib/i18n";
import { saveWordsToList, studyBookWords, toggleFinished } from "./library";
import styles from "./Reader.module.css";
import { isFinished } from "./shelf";
import { READER } from "./strings";

export function BookEnd({ book }: { book: Book }) {
  const t = useT(READER);
  const words = useBookWords(book.id);
  return (
    <div className={styles.end} data-end>
      <p className="title-medium">{t.bookEnd}</p>
      {words && words.length > 0 && (
        <>
          <p className="body-medium">{t.lookedUpIn(words.length)}</p>
          <div className={styles.endActions}>
            <M3eButton variant="filled" onClick={() => void studyBookWords(book.id, book.title)}>
              <M3eIcon slot="icon" name="school" />
              {t.studyWords}
            </M3eButton>
            <M3eButton variant="tonal" onClick={() => void saveWordsToList(book.id, book.title)}>
              <M3eIcon slot="icon" name="playlist_add" />
              {t.saveToList}
            </M3eButton>
          </div>
        </>
      )}
      <div className={styles.endActions}>
        {!isFinished(book) && (
          <M3eButton variant="tonal" onClick={() => void toggleFinished(book)}>
            <M3eIcon slot="icon" name="done_all" />
            {t.markFinished}
          </M3eButton>
        )}
        <M3eButton variant="text" onClick={() => nav.pop()}>
          {t.backToLibrary}
        </M3eButton>
      </div>
    </div>
  );
}
