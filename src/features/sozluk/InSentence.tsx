import { M3eButton } from "@m3e/react/button";
import { M3eIcon } from "@m3e/react/icon";
import { useEffect, useRef, useState } from "react";
import { useT } from "../../lib/i18n";
import { useIsOnline } from "../../lib/platform";
import { COMMON } from "../../ui/strings";
import type { Sense } from "../ai/tasks";
import styles from "./InSentence.module.css";
import { SOZLUK } from "./strings";

type State =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; sense: Sense }
  | { status: "error"; message: string; retry: boolean };

export function InSentence({
  word,
  sentence,
  onSense,
}: {
  word: string;
  sentence: string;
  onSense: (meaning: string) => void;
}) {
  const t = useT(SOZLUK);
  const common = useT(COMMON);
  const [state, setState] = useState<State>({ status: "idle" });
  const isOnline = useIsOnline();
  const abort = useRef<AbortController>(null);
  const report = useRef(onSense);
  report.current = onSense;

  useEffect(() => {
    let isCurrent = true;
    setState({ status: "idle" });
    void import("../ai/sense")
      .then(({ cachedSense }) => cachedSense(word, sentence))
      .then((sense) => {
        if (!isCurrent || !sense) return;
        setState({ status: "ready", sense });
        report.current(sense.meaning);
      })
      .catch(() => undefined);
    return () => {
      isCurrent = false;
      abort.current?.abort();
    };
  }, [word, sentence]);

  const ask = async () => {
    abort.current = new AbortController();
    const { signal } = abort.current;
    setState({ status: "loading" });
    const { loadSense } = await import("../ai/sense");
    const result = await loadSense(word, sentence, signal);
    if (signal.aborted) return;
    if (result.ok) {
      setState({ status: "ready", sense: result.sense });
      report.current(result.sense.meaning);
    } else setState({ status: "error", message: result.message, retry: result.retry });
  };

  if (state.status === "idle") {
    if (!isOnline) return null;
    return (
      <M3eButton variant="tonal" className={styles.ask} onClick={() => void ask()}>
        <M3eIcon slot="icon" name="auto_awesome" />
        {t.showInSentence}
      </M3eButton>
    );
  }
  if (state.status === "loading") {
    return (
      <div className={styles.box} role="status">
        <p className={`body-medium ${styles.line}`}>
          <M3eIcon name="auto_awesome" className={styles.thinking} />
          {t.readingSentence}
        </p>
      </div>
    );
  }
  if (state.status === "error") {
    return (
      <div className={`${styles.box} ${styles.error}`} role="status">
        <p className="body-medium">{state.message}</p>
        {state.retry && (
          <M3eButton variant="text" onClick={() => void ask()}>
            {common.retry}
          </M3eButton>
        )}
      </div>
    );
  }
  const { meaning, pos, phrase } = state.sense;
  return (
    <div className={`selectable ${styles.box}`}>
      <p className={`title-medium serif ${styles.line} ${styles.meaning}`}>
        <M3eIcon name="auto_awesome" />
        {meaning}
      </p>
      <div className={styles.more}>
        <p className={`label-medium ${styles.by}`}>
          {[t.inThisSentence, pos, phrase && t.patternLower(phrase)].filter(Boolean).join(" · ")}
        </p>
      </div>
    </div>
  );
}
