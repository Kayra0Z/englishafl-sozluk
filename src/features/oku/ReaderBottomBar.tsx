import { M3eAssistChip } from "@m3e/react/chips";
import { M3eIcon } from "@m3e/react/icon";
import { M3eSlider, M3eSliderThumb } from "@m3e/react/slider";
import type { M3eSliderThumbElement } from "@m3e/web/slider";
import { type RefObject, useState } from "react";
import type { Book, Locator } from "../../lib/db";
import { formatPercent, useT } from "../../lib/i18n";
import { IconButton } from "../../ui/IconButton";
import type { Folio } from "./engine";
import { chapterAt, sectionAt } from "./position";
import styles from "./Reader.module.css";
import { canReadAloud, type ReadAloud, type ReadAloudState, type SleepTimer } from "./readAloud";
import { SpeechMenus } from "./SpeechMenus";
import type { Hit } from "./search";
import { READER } from "./strings";

export function ReaderBottomBar({
  book,
  place,
  isPaged,
  folio,
  found,
  away,
  lang,
  speech,
  sleep,
  aloud,
  onStepHit,
  onCloseHits,
  onGoBack,
  onSeek,
  onReadAloud,
  onSleep,
  onGoTo,
}: {
  book: Book;
  place: { locator: Locator; progress: number };
  isPaged: boolean;
  folio: Folio | undefined;
  found: { hits: Hit[]; index: number } | undefined;
  away: Locator | undefined;
  lang: string;
  speech: ReadAloudState;
  sleep: SleepTimer;
  aloud: RefObject<ReadAloud | null>;
  onStepHit: (delta: number) => void;
  onCloseHits: () => void;
  onGoBack: (to: Locator) => void;

  onSeek: (fraction: number) => void;
  onReadAloud: () => void;
  onSleep: (timer: SleepTimer) => void;

  onGoTo: () => void;
}) {
  const t = useT(READER);
  const [scrub, setScrub] = useState<number>();
  const shown = scrub ?? place.progress;
  const chapter = chapterAt(
    book.toc,
    scrub === undefined ? place.locator : { section: sectionAt(book.sectionChars, scrub).section, block: 0, offset: 0 },
  );
  const fraction = (e: Event) => {
    const value = (e.currentTarget as M3eSliderThumbElement).value;
    return value === null ? undefined : value / 1000;
  };

  return (
    <div className={styles.bottomBar}>
      {found && (
        <fieldset className={styles.hits} aria-label={t.searchResults}>
          <IconButton label={t.previousHit} onClick={() => onStepHit(-1)}>
            <M3eIcon name="keyboard_arrow_up" />
          </IconButton>
          <IconButton label={t.nextHit} onClick={() => onStepHit(1)}>
            <M3eIcon name="keyboard_arrow_down" />
          </IconButton>
          <span className={`label-large ${styles.hitCount}`} aria-live="polite">
            {found.index + 1} / {found.hits.length}
          </span>
          <IconButton label={t.closeSearch} onClick={onCloseHits}>
            <M3eIcon name="close" />
          </IconButton>
        </fieldset>
      )}
      <div className={styles.where}>
        <span className={`label-large ${styles.chapter}`}>{book.toc[chapter]?.title ?? book.title}</span>
        {isPaged && folio?.left !== undefined && scrub === undefined && (
          <span className={`label-large ${styles.left}`} title={t.pagesLeftTitle}>
            {folio.left === 0 ? t.lastPage : t.pagesLeft(folio.left)}
          </span>
        )}
        {away && (
          <M3eAssistChip className={styles.backChip} onClick={() => onGoBack(away)}>
            <M3eIcon slot="icon" name="undo" />
            {t.goBack}
          </M3eAssistChip>
        )}
        <button
          type="button"
          className={`label-large ${styles.goTo}`}
          aria-label={isPaged ? t.goToPage : t.goToPlace}
          onClick={onGoTo}
        >
          {formatPercent(Math.round(shown * 100))}
        </button>
      </div>
      {speech !== "stopped" && (
        <fieldset className={`${styles.hits} ${styles.player}`} aria-label={t.readAloudBar}>
          <IconButton label={t.previousSentence} onClick={() => aloud.current?.step(-1)}>
            <M3eIcon name="skip_previous" />
          </IconButton>
          <IconButton
            label={speech === "playing" ? t.pause : t.resume}
            onClick={() => (speech === "playing" ? aloud.current?.pause() : aloud.current?.resume())}
          >
            <M3eIcon name={speech === "playing" ? "pause" : "play_arrow"} filled />
          </IconButton>
          <IconButton label={t.nextSentence} onClick={() => aloud.current?.step(1)}>
            <M3eIcon name="skip_next" />
          </IconButton>
          <SpeechMenus lang={lang} sleep={sleep} onSleep={onSleep} />
          <IconButton label={t.stopReading} onClick={() => aloud.current?.stop()}>
            <M3eIcon name="close" />
          </IconButton>
        </fieldset>
      )}
      <div className={styles.seek}>
        <M3eSlider min={0} max={1000} step={1} className={styles.scrubber}>
          <M3eSliderThumb
            aria-label={t.position}
            value={Math.round(shown * 1000)}
            onInput={(e) => setScrub(fraction(e))}
            onChange={(e) => {
              const to = fraction(e);
              setScrub(undefined);
              if (to !== undefined) onSeek(to);
            }}
          />
        </M3eSlider>
        {canReadAloud() && speech === "stopped" && (
          <IconButton label={t.readAloud} onClick={onReadAloud}>
            <M3eIcon name="headphones" />
          </IconButton>
        )}
      </div>
    </div>
  );
}
