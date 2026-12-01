import { M3eButton } from "@m3e/react/button";
import { M3eCard } from "@m3e/react/card";
import { M3eIcon } from "@m3e/react/icon";
import { M3eLoadingIndicator } from "@m3e/react/loading-indicator";
import { M3eMenu, M3eMenuItem, M3eMenuTrigger } from "@m3e/react/menu";
import { M3eButtonSegment, M3eSegmentedButton } from "@m3e/react/segmented-button";
import type { M3eSegmentedButtonElement } from "@m3e/web/segmented-button";
import { useEffect, useId, useRef, useState } from "react";
import { tOf, useT } from "../../lib/i18n";
import { useFeature } from "../../lib/modes";
import { notify, saveFile, useIsOnline } from "../../lib/platform";
import { useSettings } from "../../lib/settings";
import { IconButton } from "../../ui/IconButton";
import { COMMON } from "../../ui/strings";
import { type ExamEntry, examPromptContext } from "../sozluk/exam";
import styles from "./AiAnalysis.module.css";
import { ChartView } from "./ChartView";
import { cachedChart, loadChart } from "./chart";
import { AI } from "./strings";
import type { Chart, ChartMode } from "./tasks";

const MODES: readonly ChartMode[] = ["standart", "sinav"];

type State =
  | { status: "idle" }
  | { status: "loading"; mode: ChartMode }
  | { status: "ready"; mode: ChartMode; chart: Chart }
  | { status: "error"; mode: ChartMode; message: string; retry: boolean };

interface Props {
  word: string;

  exam?: ExamEntry | undefined;

  className: string | undefined;
  headerClassName: string | undefined;
}

export function AiAnalysis({ word, exam, className, headerClassName }: Props) {
  const t = useT(AI);
  const common = useT(COMMON);
  const hasExam = useFeature("exam");
  const appMode = useSettings((s) => s.mode);
  const lastMode = useSettings((s) => (hasExam ? s.aiChartMode : "standart"));
  const set = useSettings((s) => s.set);
  const [state, setState] = useState<State>({ status: "idle" });
  const [isExporting, setExporting] = useState(false);
  const exportMenu = `ai-export-${useId().replace(/[^\w-]/g, "")}`;
  const isOnline = useIsOnline();
  const run = useRef(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: intentional
  useEffect(() => {
    const mine = ++run.current;
    setState({ status: "idle" });
    void cachedChart(word, lastMode).then((chart) => {
      if (chart && run.current === mine) setState({ status: "ready", mode: lastMode, chart });
    });
    return () => {
      run.current++;
    };
  }, [word, appMode]);

  const show = (mode: ChartMode, fresh = false) => {
    const mine = ++run.current;
    set("aiChartMode", mode);
    setState({ status: "loading", mode });
    loadChart(word, mode, fresh, undefined, mode === "sinav" && exam ? examPromptContext(exam) : undefined)
      .then((result) => {
        if (run.current !== mine) return;
        setState(result.ok ? { status: "ready", mode, chart: result.chart } : { status: "error", mode, ...result });
      })
      .catch(() => {
        if (run.current === mine) setState({ status: "error", mode, message: tOf(AI).analysisFailed, retry: true });
      });
  };

  const exportImage = async () => {
    if (state.status !== "ready" || isExporting) return;
    setExporting(true);
    try {
      const { renderChartCard } = await import("../sozluk/shareCard");
      const blob = await renderChartCard(word, state.chart, state.mode);
      const file = new File([blob], `${word}-analiz.png`, { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: word }).catch(() => undefined);
      } else {
        saveFile(file.name, blob, "image/png");
      }
    } catch {
      notify(t.exportFailed);
    } finally {
      setExporting(false);
    }
  };

  const exportPdf = async () => {
    if (state.status !== "ready" || isExporting) return;
    setExporting(true);
    try {
      const { printChart } = await import("./ChartPrint");
      await printChart(word, state.chart, state.mode);
    } catch {
      notify(t.exportFailed);
    } finally {
      setExporting(false);
    }
  };

  return (
    <M3eCard variant="filled" className={className}>
      <div slot="header" className={`${headerClassName ?? ""} ${styles.header}`}>
        <M3eIcon name="auto_awesome" />
        <h2 className="title-medium">{t.title}</h2>
        {state.status === "ready" && (
          <>
            <IconButton label={t.exportChart} disabled={isExporting}>
              <M3eIcon name="share" />
              <M3eMenuTrigger htmlFor={exportMenu} />
            </IconButton>
            <M3eMenu id={exportMenu}>
              <M3eMenuItem onClick={() => void exportImage()}>
                <M3eIcon slot="icon" name="image" />
                {t.asImage}
              </M3eMenuItem>
              <M3eMenuItem onClick={() => void exportPdf()}>
                <M3eIcon slot="icon" name="picture_as_pdf" />
                {t.asPdf}
              </M3eMenuItem>
            </M3eMenu>
          </>
        )}
        {state.status === "ready" && isOnline && (
          <IconButton label={t.regenerate} onClick={() => show(state.mode, true)}>
            <M3eIcon name="refresh" />
          </IconButton>
        )}
      </div>
      <div slot="content" className={styles.content}>
        {state.status === "idle" ? (
          <>
            <p className="body-medium muted">{isOnline ? (hasExam ? t.introExam : t.intro) : t.needsConnection}</p>
            <div className={styles.start}>
              {hasExam && (
                <M3eButton variant="outlined" disabled={!isOnline} onClick={() => show("sinav")}>
                  YDT/YDS
                </M3eButton>
              )}
              <M3eButton variant="filled" disabled={!isOnline} onClick={() => show("standart")}>
                {hasExam ? t.standard : t.analyze}
              </M3eButton>
            </div>
          </>
        ) : (
          <>
            {hasExam && (
              <M3eSegmentedButton
                aria-label={t.kind}
                className={styles.modes}
                onChange={(e) => {
                  const next = (e.currentTarget as M3eSegmentedButtonElement).value;
                  if ((next === "standart" || next === "sinav") && next !== state.mode) show(next);
                }}
              >
                {MODES.map((m) => (
                  <M3eButtonSegment key={m} value={m} checked={m === state.mode}>
                    {m === "sinav" ? "YDT/YDS" : t.standard}
                  </M3eButtonSegment>
                ))}
              </M3eSegmentedButton>
            )}
            <div aria-live="polite" className={styles.result}>
              {state.status === "loading" && (
                <div className={styles.thinking}>
                  <M3eLoadingIndicator />
                  <p className="body-medium muted">{t.preparing}</p>
                </div>
              )}
              {state.status === "error" && (
                <div className={styles.thinking}>
                  <p className="body-medium muted">{state.message}</p>
                  {state.retry && (
                    <M3eButton variant="tonal" onClick={() => show(state.mode, true)}>
                      {common.retry}
                    </M3eButton>
                  )}
                </div>
              )}
              {state.status === "ready" && <ChartView chart={state.chart} mode={state.mode} />}
            </div>
          </>
        )}
      </div>
    </M3eCard>
  );
}
