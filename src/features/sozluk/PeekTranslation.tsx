import { M3eButton } from "@m3e/react/button";
import { M3eAssistChip, M3eChipSet } from "@m3e/react/chips";
import { M3eDivider } from "@m3e/react/divider";
import { M3eIcon } from "@m3e/react/icon";
import { M3eLinearProgressIndicator } from "@m3e/react/progress-indicator";
import { M3eSkeleton } from "@m3e/react/skeleton";
import { useEffect, useRef, useState } from "react";
import { useT } from "../../lib/i18n";
import { LANGUAGE_NAMES } from "../../lib/languages";
import { useMode } from "../../lib/modes";
import { copyText, notify } from "../../lib/platform";
import { useSettings } from "../../lib/settings";
import { IconButton } from "../../ui/IconButton";
import type { PeekLang } from "../../ui/peek";
import { COMMON } from "../../ui/strings";
import { speakText } from "./speech";
import { SOZLUK } from "./strings";
import {
  DeviceStalledError,
  deviceAvailability,
  knownTranslation,
  MAX_TRANSLATION,
  stalledMessage,
  TRANSLATION_SITES,
  type TranslatedBy,
  translateOnDevice,
  translateWithAi,
  translationRoute,
  translationTarget,
} from "./translate";
import styles from "./WordPeek.module.css";

type TranslationState =
  | { status: "checking" }
  | { status: "download" }
  | { status: "downloading"; progress: number }
  | { status: "ready"; text: string; by: TranslatedBy }
  | { status: "unavailable" }
  | { status: "error"; message: string; retry: boolean };

const canSpeak = typeof window !== "undefined" && "speechSynthesis" in window;

export function PeekTranslation({ text, lang, slot }: { text: string; lang: PeekLang; slot?: string }) {
  const mode = useMode();
  const uiLanguage = useSettings((s) => s.uiLanguage);
  const to = translationTarget(lang, mode, uiLanguage);
  return to ? <TranslationTo text={text} lang={lang} to={to} slot={slot} /> : null;
}

function TranslationTo({ text, lang, to, slot }: { text: string; lang: PeekLang; to: PeekLang; slot?: string }) {
  const source = text.slice(0, MAX_TRANSLATION);
  const t = useT(SOZLUK);
  const common = useT(COMMON);
  const names = useT(LANGUAGE_NAMES);
  const learning = useMode().learning;
  const [state, setState] = useState<TranslationState>({ status: "checking" });
  const [attempt, setAttempt] = useState(0);
  const run = useRef(0);
  const useDevice = useSettings((s) => s.deviceTranslation);
  const english = lang === learning ? source : state.status === "ready" ? state.text : undefined;

  const translate = () => {
    const mine = ++run.current;
    const isCurrent = () => run.current === mine;
    translateOnDevice(source, lang, to, (progress) => isCurrent() && setState({ status: "downloading", progress }))
      .then((result) => isCurrent() && setState({ status: "ready", text: result, by: "device" }))
      .catch((error: unknown) => {
        if (!isCurrent()) return;
        if (error instanceof DeviceStalledError) {
          notify(stalledMessage());
          useSettings.getState().set("deviceTranslation", false);
        } else if (navigator.onLine) translateOnline();
        else setState({ status: "error", message: t.translationFailed, retry: true });
      });
  };

  const translateOnline = () => {
    const mine = ++run.current;
    setState({ status: "checking" });
    translateWithAi(source, lang, to)
      .then((result) => {
        if (run.current !== mine) return;
        if (result.ok) setState({ status: "ready", text: result.text, by: "ai" });
        else setState({ status: "error", message: result.message, retry: result.retry });
      })
      .catch(() => run.current === mine && setState({ status: "error", message: t.translationFailed, retry: true }));
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: intentional
  useEffect(() => {
    const mine = ++run.current;
    const known = knownTranslation(source, lang, to);
    if (known !== undefined) setState({ status: "ready", ...known });
    else {
      setState({ status: "checking" });
      void (useDevice ? deviceAvailability(lang, to) : Promise.resolve("unavailable" as const)).then((availability) => {
        if (run.current !== mine) return;
        const route = translationRoute(useDevice, availability, navigator.onLine);
        if (route === "device") translate();
        else if (route === "ai") translateOnline();
        else setState({ status: route === "download" ? "download" : "unavailable" });
      });
    }
    return () => {
      run.current++;
    };
  }, [source, lang, to, attempt, useDevice]);

  return (
    <>
      <header slot={slot} className={styles.header}>
        <p className={`label-large muted ${styles.title}`}>
          {names[lang]} → {names[to]}
        </p>
        <div className={styles.headerActions}>
          {english && canSpeak && (
            <IconButton label={t.listen} onClick={() => speakText(english, learning)}>
              <M3eIcon name="volume_up" />
            </IconButton>
          )}
          {state.status === "ready" && (
            <IconButton label={t.copyTranslation} onClick={() => void copyText(state.text)}>
              <M3eIcon name="content_copy" />
            </IconButton>
          )}
        </div>
      </header>
      <div className={styles.translation}>
        <p className={`body-medium serif muted selectable ${styles.source}`}>
          {source}
          {text.length > source.length && "…"}
        </p>
        <M3eDivider />
        <div className={styles.result} aria-live="polite">
          {state.status === "ready" && (
            <div className={styles.reveal}>
              <p className={`title-medium serif selectable ${styles.lead}`}>{state.text}</p>
              <p className={`label-small muted ${styles.by}`}>
                <M3eIcon name={state.by === "device" ? "offline_bolt" : "auto_awesome"} />
                {state.by === "device" ? t.byDevice : t.byAi}
              </p>
            </div>
          )}
          {state.status === "checking" && (
            <M3eSkeleton shape="rounded" className={styles.late} role="status" aria-label={t.translating}>
              <span className={styles.skeleton} />
            </M3eSkeleton>
          )}
          {state.status === "download" && (
            <div className={styles.reveal}>
              <p className="body-medium muted">{t.modelOnce(names[to])}</p>
              <div className={styles.choices}>
                <M3eButton
                  variant="tonal"
                  onClick={() => {
                    setState({ status: "downloading", progress: 0 });
                    translate();
                  }}
                >
                  <M3eIcon slot="icon" name="download" />
                  {t.downloadAndTranslate}
                </M3eButton>
                <M3eButton variant="text" onClick={translateOnline}>
                  {t.translateWithout}
                </M3eButton>
              </div>
            </div>
          )}
          {state.status === "downloading" && (
            <div className={styles.reveal}>
              <p className="body-medium muted">{t.modelDownloading}</p>
              <M3eLinearProgressIndicator
                mode="determinate"
                value={state.progress}
                max={1}
                aria-label={t.modelDownloading}
              />
            </div>
          )}
          {state.status === "unavailable" && (
            <p className={`body-medium muted ${styles.reveal}`}>{t.noConnectionTranslate}</p>
          )}
          {state.status === "error" && (
            <div className={styles.reveal}>
              <p className="body-medium muted">{state.message}</p>
              {state.retry && (
                <M3eButton
                  variant="text"
                  size="small"
                  className={styles.retry}
                  onClick={() => setAttempt((n) => n + 1)}
                >
                  {common.retry}
                </M3eButton>
              )}
            </div>
          )}
        </div>
        <M3eChipSet className={styles.sites} aria-label={t.otherSites}>
          {TRANSLATION_SITES.map((site) => (
            <M3eAssistChip key={site.label} href={site.url(source, lang, to)} target="_blank" rel="noopener noreferrer">
              <M3eIcon slot="icon" name="open_in_new" />
              {site.label}
            </M3eAssistChip>
          ))}
        </M3eChipSet>
      </div>
    </>
  );
}
