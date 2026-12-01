import { M3eButton } from "@m3e/react/button";
import { M3eFormField } from "@m3e/react/form-field";
import { M3eLinearProgressIndicator } from "@m3e/react/progress-indicator";
import { useEffect, useRef, useState } from "react";
import { nav } from "../../app/nav";
import { useList, useListEntries } from "../../lib/db";
import { useT } from "../../lib/i18n";
import { activeMode } from "../../lib/modes";
import { useSettings } from "../../lib/settings";
import { Screen } from "../../ui/Screen";
import { EmptyState } from "../../ui/Section";
import { SpeakIcon } from "../sozluk/Pronounce";
import { preparePronunciation, pronounce } from "../sozluk/speech";
import styles from "./Spelling.module.css";
import { type Answer, type DiffPart, diff, mistakes, pickWords, ROUND } from "./spelling";
import { LISTS, listName } from "./strings";

export function SpellingScreen({ params }: { params: string[] }) {
  const t = useT(LISTS);
  const listId = Number(params[0]);
  const list = useList(listId);
  const data = useListEntries(listId);
  const [round, setRound] = useState<string[] | null>(null);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [typed, setTyped] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const accent = useSettings((s) => s.accent);
  const hasVoice = "speechSynthesis" in window;
  const words = data?.entries.map((e) => e.word);

  const isReady = round === null && words !== undefined;
  useEffect(() => {
    if (isReady && words) setRound(pickWords(words, ROUND));
  }, [isReady, words]);

  useEffect(() => {
    for (const word of round ?? []) preparePronunciation(word);
  }, [round]);

  const current = round?.[answers.length];

  useEffect(() => {
    if (current && answers.length > 0) pronounce(current);
  }, [current, answers.length]);

  useEffect(() => {
    if (!current) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey && e.code === "Space") || (e.altKey && e.key.toLowerCase() === "r")) {
        e.preventDefault();
        pronounce(current);
      }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [current]);

  const title = list ? `${t.spelling} · ${listName(list)}` : t.spelling;
  if (list === null) {
    return (
      <Screen title={t.spelling}>
        <EmptyState icon="error" title={t.notFound} description={t.maybeDeleted} />
      </Screen>
    );
  }
  if (!hasVoice) {
    return (
      <Screen title={title}>
        <EmptyState icon="volume_off" title={t.noVoice} description={t.noVoiceText} />
      </Screen>
    );
  }
  if (!round) return <Screen title={title}>{null}</Screen>;
  if (round.length === 0) {
    return (
      <Screen title={title}>
        <EmptyState icon="playlist_add" title={t.emptyList} description={t.emptyListText} />
      </Screen>
    );
  }

  const start = (next: string[]) => {
    setRound(next);
    setAnswers([]);
    setTyped("");
  };

  if (!current) {
    const wrong = mistakes(answers);
    return (
      <Screen title={title}>
        <EmptyState
          icon={wrong.length === 0 ? "task_alt" : "spellcheck"}
          title={wrong.length === 0 ? t.allRight : t.rightOf(answers.length - wrong.length, answers.length)}
          description={wrong.length === 0 ? t.allRightText(answers.length) : t.marked}
        >
          <M3eButton variant="filled" onClick={() => nav.pop()}>
            {t.backToList}
          </M3eButton>
          {wrong.length > 0 && (
            <M3eButton variant="tonal" onClick={() => start(wrong.map((a) => a.word))}>
              {t.retryWrong}
            </M3eButton>
          )}
          {words && words.length > 1 && (
            <M3eButton variant={wrong.length > 0 ? "outlined" : "tonal"} onClick={() => start(pickWords(words, ROUND))}>
              {t.newRound}
            </M3eButton>
          )}
        </EmptyState>
        {wrong.length > 0 && (
          <ul className={styles.mistakes}>
            {wrong.map(({ word, typed: was }) => (
              <li key={word} className={styles.mistake}>
                <span className="label-medium muted">{t.youTyped}</span>
                <span className="title-large serif">
                  {was.trim() ? <Marked parts={diff(was, word)} /> : <span className="muted">{t.blank}</span>}
                </span>
                <span className="label-medium muted">{t.correct}</span>
                <span className="title-large serif" lang={activeMode().learning}>
                  <Marked parts={diff(word, was)} />
                </span>
              </li>
            ))}
          </ul>
        )}
      </Screen>
    );
  }

  const submit = () => {
    setAnswers([...answers, { word: current, typed }]);
    setTyped("");
    input.current?.focus();
  };

  return (
    <Screen title={title} fill>
      <div className={styles.spelling}>
        <div className={styles.progress}>
          <M3eLinearProgressIndicator
            className={styles.bar}
            value={answers.length}
            max={round.length}
            aria-label={t.progressLabel}
          />
          <span className="label-medium muted">
            {answers.length + 1} / {round.length}
          </span>
        </div>
        <div className={styles.listen}>
          <M3eButton variant="filled" size="large" onClick={() => pronounce(current)}>
            <SpeakIcon slot="icon" word={current} accent={accent} />
            {t.listen}
          </M3eButton>
          <M3eButton variant="text" onClick={() => pronounce(current, undefined, { slow: true })}>
            {t.slow}
          </M3eButton>
        </div>
        <form
          className={styles.form}
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <M3eFormField variant="outlined" className={styles.field}>
            <label slot="label" htmlFor="spelling-answer">
              {t.wordYouHeard}
            </label>
            <input
              ref={input}
              id="spelling-answer"
              lang={activeMode().learning}
              value={typed}
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="next"
              onChange={(e) => setTyped(e.target.value)}
            />
          </M3eFormField>
          <M3eButton variant="tonal" type="submit">
            {typed.trim() ? t.next : t.dontKnow}
          </M3eButton>
        </form>
      </div>
    </Screen>
  );
}

function Marked({ parts }: { parts: DiffPart[] }) {
  return parts.map((part, i) =>
    part.isWrong ? (
      // biome-ignore lint/suspicious/noArrayIndexKey: intentional
      <mark key={i} className={styles.wrong}>
        {part.text}
      </mark>
    ) : (
      part.text
    ),
  );
}
