import { M3eButton } from "@m3e/react/button";
import { M3eAssistChip, M3eChipSet } from "@m3e/react/chips";
import { M3eDivider } from "@m3e/react/divider";
import { M3eIcon } from "@m3e/react/icon";
import { M3eMenu, M3eMenuItem, M3eMenuItemCheckbox, M3eMenuItemRadio, M3eMenuTrigger } from "@m3e/react/menu";
import { M3eLinearProgressIndicator } from "@m3e/react/progress-indicator";
import { type PointerEvent, type ReactNode, useEffect, useEffectEvent, useId, useRef, useState } from "react";
import { nav, WORD_ROUTE } from "../../app/nav";
import { usePush, useScreen } from "../../app/TabStack";
import {
  type SavedReview,
  saveReview,
  undoReview,
  useAllEntries,
  useList,
  useListEntries,
  useReviewCount,
  useReviewsSince,
  useWordReadings,
  writeErrorMessage,
} from "../../lib/db";
import { useT } from "../../lib/i18n";
import { activeMode, hasFeature } from "../../lib/modes";
import { haptic, notify } from "../../lib/platform";
import { useSettings } from "../../lib/settings";
import { IconButton } from "../../ui/IconButton";
import { Screen } from "../../ui/Screen";
import { EmptyState } from "../../ui/Section";
import { TappableText } from "../../ui/TappableText";
import { ARTICLES, type DictionaryEntry, lookup, type Noun } from "../sozluk/dictionary";
import { loadEnglish } from "../sozluk/english";
import { type ExamEntry, loadExam, stripBold } from "../sozluk/exam";
import { type Example, loadExamples } from "../sozluk/examples";
import { SpeakIcon, useSpeakLabel } from "../sozluk/Pronounce";
import { preparePronunciation, pronounce } from "../sozluk/speech";
import { studyDayStart } from "./entries";
import styles from "./Study.module.css";
import { LISTS, listName } from "./strings";
import {
  addFresh,
  answer,
  answered,
  answerPractice,
  blank,
  bury,
  exampleFor,
  findWord,
  frontOf,
  GRADES,
  type Grade,
  intervals,
  practice,
  rate,
  remaining,
  type Session,
  span,
  startSession,
  studiedToday,
  unseen,
} from "./study";

const MORE_FRESH = 10;

export const TODAY = "bugun";

const SWIPE = 96;

const HINT_UNTIL = 15;

export function StudyScreen({ params }: { params: string[] }) {
  const isToday = params[0] === TODAY;
  const t = useT(LISTS);
  const listId = isToday ? Number.NaN : Number(params[0]);
  const list = useList(listId);
  const listData = useListEntries(listId);
  const allData = useAllEntries(isToday);
  const data = isToday ? allData : listData;
  const direction = useSettings((s) => s.studyDirection);
  const speaks = useSettings((s) => s.studySpeak);
  const accent = useSettings((s) => s.accent);
  const setSetting = useSettings((s) => s.set);
  const studyNew = useSettings((s) => s.studyNew);
  const studyReviews = useSettings((s) => s.studyReviews);
  const menuId = `study-menu-${useId().replace(/[^\w-]/g, "")}`;
  const [dayStart] = useState(() => studyDayStart(Date.now()));
  const today = useReviewsSince(dayStart);
  const total = useReviewCount();
  const { isActive } = useScreen();
  const push = usePush();
  const [session, setSession] = useState<Session | null>(null);
  const [isRevealed, setRevealed] = useState(false);

  const [last, setLast] = useState<{ saved: SavedReview | null; session: Session } | null>(null);
  const [isSaving, setSaving] = useState(false);
  const words = data ? [...data.entries].sort((a, b) => a.addedAt - b.addedAt).map((e) => e.word) : undefined;
  const current = session?.current ?? null;
  const entry = useEntry(current);
  const ipaGb = useIpaGb(
    accent === "en-GB" && hasFeature(activeMode(), "englishPanel") ? current : null,
    typeof entry === "object" ? entry?.ipaGb : undefined,
  );
  const exam = useExamEntry(hasFeature(activeMode(), "exam") ? current : null);
  const readings = useWordReadings(current ?? "", 1);
  const forms = typeof entry === "object" && entry !== null ? entry.inflections.map((f) => f.form) : [];
  const examples = useExamples(current, entry === undefined ? undefined : forms);

  const isReady = session === null && words !== undefined && today !== undefined;
  useEffect(() => {
    if (!isReady || !words || !today || !data) return;
    const now = new Date();
    const done = studiedToday(today, now);
    const limits = {
      fresh: Number(studyNew) - done.fresh,
      reviews: studyReviews === "all" ? Number.POSITIVE_INFINITY : Number(studyReviews) - done.reviews,
    };
    setSession(startSession(words, data.cards, limits, now));
  }, [isReady, words, today, data, studyNew, studyReviews]);

  const next = session?.pending[0];
  useEffect(() => {
    if (next) void lookup(next).catch(() => undefined);
    if (next) preparePronunciation(next);
  }, [next]);

  const grade = async (g: Grade) => {
    if (!session || current === null || !isRevealed || isSaving) return;
    const now = new Date();
    if (session.isPractice) {
      haptic();
      setLast({ saved: null, session });
      setSession(answerPractice(session, g, now));
      setRevealed(false);
      return;
    }
    const result = rate(current, session.cards.get(current), g, now);
    setSaving(true);
    try {
      const saved = await saveReview(result.card, result.review);
      haptic();
      setLast({ saved, session });
      setSession(answer(session, result.card, g, now));
      setRevealed(false);
    } catch (error) {
      notify(writeErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const undo = async () => {
    if (!last) return;
    try {
      if (last.saved) await undoReview(last.saved);
      setSession(last.session);
      setRevealed(true);
      setLast(null);
    } catch (error) {
      notify(writeErrorMessage(error));
    }
  };

  const reveal = () => {
    if (current !== null) setRevealed(true);
  };

  const hasMeanings = typeof entry === "object" && entry !== null && entry.summary.length > 0;
  const front = current !== null && hasMeanings ? frontOf(session?.cards.get(current), direction) : "word";
  const isEnglishShown = current !== null && entry !== undefined && (front === "word" || isRevealed);

  useEffect(() => {
    if (speaks && isActive && isEnglishShown && current !== null) pronounce(current);
  }, [speaks, isActive, isEnglishShown, current]);

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (e.defaultPrevented || e.altKey || e.metaKey || e.ctrlKey) return;
    if (
      e.target instanceof HTMLElement &&
      e.target.closest("input, textarea, m3e-dialog[open], m3e-bottom-sheet[open]")
    )
      return;
    const digit = Number(e.key);
    if (e.key === " " || e.key === "Enter") {
      if (e.target instanceof HTMLElement && e.target.closest("m3e-button, m3e-icon-button")) return;
      e.preventDefault();
      if (isRevealed) void grade(3);
      else reveal();
    } else if (digit >= 1 && digit <= 4 && isRevealed) {
      e.preventDefault();

      void grade(session?.isPractice && digit > 1 ? 3 : (digit as Grade));
    } else if (e.key.toLowerCase() === "u" && last) {
      e.preventDefault();
      void undo();
    }
  });
  useEffect(() => {
    if (!isActive) return;
    const listener = (e: KeyboardEvent) => onKey(e);
    addEventListener("keydown", listener);
    return () => removeEventListener("keydown", listener);
  }, [isActive]);

  const skipToday = () => {
    if (!session || current === null) return;
    setLast({ saved: null, session });
    setSession(bury(session, new Date()));
    setRevealed(false);
    notify(t.buriedCard(current));
  };

  const actions = (
    <>
      {last && (
        <IconButton label={t.undoAnswer} onClick={() => void undo()}>
          <M3eIcon name="undo" />
        </IconButton>
      )}
      {current !== null && (
        <>
          <IconButton label={t.studyOptions}>
            <M3eIcon name="more_vert" />
            <M3eMenuTrigger htmlFor={menuId} />
          </IconButton>
          <M3eMenu id={menuId}>
            <M3eMenuItemRadio checked={direction === "word"} onClick={() => setSetting("studyDirection", "word")}>
              {t.directionWord}
            </M3eMenuItemRadio>
            <M3eMenuItemRadio checked={direction === "meaning"} onClick={() => setSetting("studyDirection", "meaning")}>
              {t.directionMeaning}
            </M3eMenuItemRadio>
            <M3eMenuItemRadio checked={direction === "mixed"} onClick={() => setSetting("studyDirection", "mixed")}>
              {t.directionMixed}
            </M3eMenuItemRadio>
            <M3eDivider />
            <M3eMenuItemCheckbox checked={speaks} onClick={() => setSetting("studySpeak", !speaks)}>
              {t.autoSpeak}
            </M3eMenuItemCheckbox>
            <M3eMenuItem onClick={skipToday}>
              <M3eIcon slot="icon" name="skip_next" />
              {t.buryCard}
            </M3eMenuItem>
          </M3eMenu>
        </>
      )}
    </>
  );

  if (list === null && !isToday) {
    return (
      <Screen title={t.study}>
        <EmptyState icon="error" title={t.notFound} description={t.maybeDeleted} />
      </Screen>
    );
  }

  const title = isToday ? t.today : list ? listName(list) : "";
  if (!session || !words) return <Screen title={title}>{null}</Screen>;

  if (current === null) {
    return (
      <Screen title={title} actions={actions}>
        <Summary
          session={session}
          words={words}
          backLabel={isToday ? t.finish : t.backToList}
          onMore={() => setSession(addFresh(session, words, MORE_FRESH, new Date()))}
          onPractice={() => {
            setSession(practice(session.missed, session.cards, new Date()));
            setLast(null);
            setRevealed(false);
          }}
        />
      </Screen>
    );
  }

  const own = data?.entries.find((e) => e.word === current);
  const ownSentence = own?.context?.sentence ?? readings?.[0]?.sentence ?? undefined;
  const examSense = exam?.senses.find((s) => s.example) ?? exam?.senses[0];
  const examSentence = examSense?.example ? stripBold(examSense.example) : undefined;

  const example =
    ownSentence === undefined && examSentence === undefined
      ? exampleFor(examples ?? [], session.cards.get(current))
      : undefined;
  const sentence = ownSentence ?? examSentence ?? example?.[0];
  const meaning = own?.context?.meaning ?? (ownSentence === undefined ? examSense?.tr : undefined);
  const note = own?.note ?? exam?.note;
  const clue = sentence ? blank(sentence, current, forms) : null;
  const done = answered(session);
  const left = remaining(session);
  const labels = intervals(session.cards.get(current), new Date());

  const displayedIpa =
    typeof entry === "object" ? (accent === "en-GB" && (entry?.ipaGb ?? ipaGb)) || entry?.ipa : undefined;
  const lapses = session.cards.get(current)?.lapses ?? 0;

  return (
    <Screen title={title} actions={actions} fill>
      <div className={styles.study}>
        <div className={styles.progress}>
          <M3eLinearProgressIndicator
            className={styles.bar}
            value={done}
            max={done + left}
            aria-label={t.progressLabel}
          />
          <span className="label-medium muted">{t.left(left)}</span>
        </div>

        <FlashCard key={`${current}-${done}`} isRevealed={isRevealed} onReveal={reveal} onSwipe={(g) => void grade(g)}>
          {front === "word" ? (
            <div className={styles.front}>
              <EnglishSide
                word={current}
                ipa={displayedIpa}
                noun={typeof entry === "object" && entry?.word === current ? entry.noun : undefined}
              />
            </div>
          ) : (
            <div className={styles.front}>
              <Meanings entry={entry} tappable={false} />
              {clue && (
                <blockquote className={`body-large serif ${styles.sentence}`} lang={activeMode().learning}>
                  {clue}
                </blockquote>
              )}
            </div>
          )}
          {isRevealed && (
            <div className={styles.back}>
              <M3eDivider />
              {front === "meaning" && (
                <div className={styles.front}>
                  <EnglishSide
                    word={current}
                    ipa={displayedIpa}
                    noun={typeof entry === "object" && entry?.word === current ? entry.noun : undefined}
                  />
                </div>
              )}
              {entry === null && <p className="body-large muted">{t.notInDictionary}</p>}
              {entry === "offline" && <p className="body-large muted">{t.meaningOffline}</p>}
              {meaning && <p className="body-large serif">{meaning}</p>}
              {front === "word" && <Meanings entry={entry} tappable={activeMode().known === activeMode().learning} />}
              {note && <p className={`body-medium ${styles.note}`}>{note}</p>}
              {sentence && (
                <blockquote className={`body-large serif ${styles.sentence}`} lang={activeMode().learning}>
                  {highlight(sentence, current, forms)}
                  {example?.[1] && (
                    <span className={`body-medium ${styles.translation}`} lang={activeMode().known}>
                      {example[1]}
                    </span>
                  )}
                </blockquote>
              )}
              {lapses >= 4 && <p className="body-small muted">{t.leech(lapses)}</p>}
              <M3eButton variant="text" className={styles.open} onClick={() => push(WORD_ROUTE, current)}>
                <M3eIcon slot="icon" name="open_in_new" />
                {t.wordPage}
              </M3eButton>
            </div>
          )}
        </FlashCard>

        <div className={styles.answers}>
          {isRevealed && session.isPractice ? (
            <div className={styles.practice}>
              <M3eButton variant="tonal" onClick={() => void grade(1)}>
                {t.grades[1]}
              </M3eButton>
              <M3eButton variant="filled" onClick={() => void grade(3)}>
                {t.knewIt}
              </M3eButton>
            </div>
          ) : isRevealed ? (
            <>
              <div className={styles.grades}>
                {GRADES.map((g) => (
                  <div key={g} className={styles.grade}>
                    <span className="label-small muted">{labels[g]}</span>
                    <M3eButton variant={g === 3 ? "filled" : "tonal"} disabled={isSaving} onClick={() => void grade(g)}>
                      {t.grades[g]}
                    </M3eButton>
                  </div>
                ))}
              </div>
              {(total ?? 0) < HINT_UNTIL && <p className={`body-small muted ${styles.hint}`}>{t.gradeHint}</p>}
            </>
          ) : (
            <M3eButton variant="filled" className={styles.show} onClick={reveal}>
              {t.showAnswer}
            </M3eButton>
          )}
        </div>
      </div>
    </Screen>
  );
}

function FlashCard({
  isRevealed,
  onReveal,
  onSwipe,
  children,
}: {
  isRevealed: boolean;
  onReveal: () => void;
  onSwipe: (grade: Grade) => void;
  children: ReactNode;
}) {
  const [dx, setDx] = useState(0);
  const t = useT(LISTS);
  const start = useRef<{ x: number; y: number; id: number } | null>(null);

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (!isRevealed || e.button !== 0) return;
    if (e.target instanceof Element && e.target.closest("button, a, m3e-button, m3e-icon-button, [data-tappable]")) {
      return;
    }
    if (getSelection()?.toString()) return;
    start.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const s = start.current;
    if (!s || s.id !== e.pointerId) return;
    const x = e.clientX - s.x;
    if (dx === 0 && Math.abs(e.clientY - s.y) > Math.abs(x)) {
      start.current = null;
      return;
    }
    if (dx === 0 && Math.abs(x) > 8) e.currentTarget.setPointerCapture(e.pointerId);
    setDx(x);
  };
  const up = () => {
    if (!start.current) return;
    start.current = null;
    if (Math.abs(dx) >= SWIPE) onSwipe(dx < 0 ? 1 : 3);
    setDx(0);
  };

  const pull = Math.min(1, Math.abs(dx) / SWIPE);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: intentional
    // biome-ignore lint/a11y/useKeyWithClickEvents: intentional
    <div
      className={styles.card}
      data-revealed={isRevealed ? "" : undefined}
      data-swiping={dx !== 0 ? "" : undefined}
      style={dx !== 0 ? { translate: `${dx}px 0`, rotate: `${dx / 40}deg` } : undefined}
      onClick={() => {
        if (!isRevealed) onReveal();
      }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
    >
      {dx !== 0 && (
        <span
          className={`label-large ${styles.verdict}`}
          data-grade={dx < 0 ? "again" : "good"}
          style={{ opacity: pull }}
          aria-hidden="true"
        >
          {dx < 0 ? t.grades[1] : t.grades[3]}
        </span>
      )}
      {children}
    </div>
  );
}

function Summary({
  session,
  words,
  backLabel,
  onMore,
  onPractice,
}: {
  session: Session;
  words: string[];
  backLabel: string;
  onMore: () => void;
  onPractice: () => void;
}) {
  const push = usePush();
  const done = answered(session);
  const t = useT(LISTS);
  const [now] = useState(() => Date.now());
  const minutes = Math.max(1, Math.round((now - session.startedAt) / 60_000));
  const correct = done === 0 ? 0 : Math.round((100 * (done - session.answers[1])) / done);
  const nextDue = Math.min(
    ...words.map((w) => session.cards.get(w)).flatMap((c) => (c && c.state !== 0 && c.due > now ? [c.due] : [])),
  );
  const moreFresh = session.isPractice ? 0 : unseen(words, session.cards).length;
  const next = Number.isFinite(nextDue) ? t.nextReview(span(nextDue - now)) : "";

  return (
    <EmptyState
      icon={done > 0 ? "task_alt" : "event_available"}
      title={session.isPractice ? t.practiceDone : done > 0 ? t.sessionDone : t.nothingToday}
      description={
        session.isPractice
          ? t.practiceSummary(done, minutes)
          : done > 0
            ? t.sessionSummary(done, correct, minutes, next)
            : next || t.allStudied
      }
    >
      <M3eButton variant="filled" onClick={() => nav.pop()}>
        {backLabel}
      </M3eButton>
      {session.missed.length > 0 && (
        <M3eButton variant="tonal" onClick={onPractice}>
          <M3eIcon slot="icon" name="replay" />
          {t.practiceMissed}
        </M3eButton>
      )}
      {moreFresh > 0 && (
        <M3eButton variant="tonal" onClick={onMore}>
          {t.moreFresh(Math.min(MORE_FRESH, moreFresh))}
        </M3eButton>
      )}
      {session.missed.length > 0 && (
        <div className={styles.missed}>
          <p className="label-large muted">{t.missedWords}</p>
          <M3eChipSet>
            {session.missed.map((word) => (
              <M3eAssistChip key={word} onClick={() => push(WORD_ROUTE, word)}>
                {word}
              </M3eAssistChip>
            ))}
          </M3eChipSet>
        </div>
      )}
    </EmptyState>
  );
}

function EnglishSide({ word, ipa, noun }: { word: string; ipa?: string | undefined; noun?: Noun | undefined }) {
  const accent = useSettings((s) => s.accent);
  const speakLabel = useSpeakLabel(word, accent);
  return (
    <>
      <p className={`display-small serif ${styles.word}`} lang={activeMode().learning}>
        {noun && <span className="muted">{ARTICLES[noun.gender]} </span>}
        {word}
      </p>
      <div className={styles.sound}>
        {ipa && <span className="body-large muted">/{ipa}/</span>}
        <IconButton label={speakLabel} onClick={() => pronounce(word)}>
          <SpeakIcon word={word} accent={accent} />
        </IconButton>
      </div>
    </>
  );
}

function Meanings({
  entry,
  tappable = false,
}: {
  entry: DictionaryEntry | null | "offline" | undefined;
  tappable?: boolean;
}) {
  if (typeof entry !== "object" || entry === null) return null;
  if (entry.groups.length === 0) {
    return (
      <>
        {entry.senses.slice(0, 3).map((m) => {
          const text = m.definitions
            .slice(0, 2)
            .map((d) => d.definition)
            .join("; ");
          return (
            <p key={m.partOfSpeech} className={styles.meaning}>
              <span className="label-medium muted">{m.partOfSpeech}</span>
              <span className="body-large serif">{tappable ? <TappableText text={text} /> : text}</span>
            </p>
          );
        })}
        {entry.noun?.plural && (
          <p className={styles.meaning} lang="de">
            <span className="label-medium muted">Plural</span>
            <span className="body-large serif">die {entry.noun.plural}</span>
          </p>
        )}
      </>
    );
  }
  return entry.groups.slice(0, 3).map((g) => (
    <p key={g.category} className={styles.meaning}>
      <span className="label-medium muted">{g.label}</span>
      <span className="body-large serif">{g.terms.slice(0, 5).join(", ")}</span>
    </p>
  ));
}

function highlight(sentence: string, word: string, forms: readonly string[]): ReactNode {
  const found = findWord(sentence, word, forms);
  if (!found) return <TappableText text={sentence} />;
  const end = found.index + found.length;
  return (
    <>
      <TappableText text={sentence.slice(0, found.index)} />
      <b className={styles.mark}>{sentence.slice(found.index, end)}</b>
      <TappableText text={sentence.slice(end)} />
    </>
  );
}

function useIpaGb(word: string | null, direct: string | undefined): string | undefined {
  const [loaded, setLoaded] = useState<{ word: string; ipa?: string } | null>(null);
  useEffect(() => {
    if (word === null || direct) return;
    let isCurrent = true;
    loadEnglish(word)
      .then((e) => isCurrent && setLoaded({ word, ipa: e?.ipaGb }))
      .catch(() => undefined);
    return () => {
      isCurrent = false;
    };
  }, [word, direct]);
  return direct ?? (word !== null && loaded?.word === word ? loaded.ipa : undefined);
}

function useExamples(word: string | null, forms: readonly string[] | undefined): Example[] | undefined {
  const [state, setState] = useState<{ word: string; rows: Example[] } | null>(null);
  const formsKey = forms?.join("|");
  useEffect(() => {
    if (word === null || formsKey === undefined) return;
    let isCurrent = true;
    loadExamples(word, formsKey ? formsKey.split("|") : [])
      .then((rows) => isCurrent && setState({ word, rows }))
      .catch(() => isCurrent && setState({ word, rows: [] }));
    return () => {
      isCurrent = false;
    };
  }, [word, formsKey]);
  return state?.word === word ? state.rows : undefined;
}

function useExamEntry(word: string | null): ExamEntry | null {
  const [state, setState] = useState<{ word: string; entry: ExamEntry | null } | null>(null);
  useEffect(() => {
    if (word === null) return;
    let isCurrent = true;
    loadExam(word)
      .then((entry) => isCurrent && setState({ word, entry }))
      .catch(() => isCurrent && setState({ word, entry: null }));
    return () => {
      isCurrent = false;
    };
  }, [word]);
  return word !== null && state?.word === word ? state.entry : null;
}

function useEntry(word: string | null): DictionaryEntry | null | "offline" | undefined {
  const [state, setState] = useState<{ word: string; entry: DictionaryEntry | null | "offline" } | null>(null);
  useEffect(() => {
    if (word === null) return;
    let isCurrent = true;
    lookup(word)
      .then((entry) => isCurrent && setState({ word, entry }))
      .catch(() => isCurrent && setState({ word, entry: "offline" }));
    return () => {
      isCurrent = false;
    };
  }, [word]);
  return state?.word === word ? state.entry : undefined;
}
