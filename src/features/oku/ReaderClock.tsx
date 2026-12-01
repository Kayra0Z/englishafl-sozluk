import { useEffect, useState } from "react";
import { uiLocale } from "../../lib/i18n";
import styles from "./Reader.module.css";

const time = { format: (at: Date) => at.toLocaleTimeString(uiLocale(), { hour: "2-digit", minute: "2-digit" }) };

function useIsFullscreen(): boolean {
  const [isOn, setOn] = useState(() => typeof document !== "undefined" && document.fullscreenElement !== null);
  useEffect(() => {
    const update = () => setOn(document.fullscreenElement !== null);
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, []);
  return isOn;
}

function useMinute(isOn: boolean): string {
  const [now, setNow] = useState(() => time.format(new Date()));
  useEffect(() => {
    if (!isOn) return;
    let timer = 0;
    const tick = () => {
      setNow(time.format(new Date()));
      timer = window.setTimeout(tick, 60_000 - (Date.now() % 60_000) + 50);
    };
    tick();
    return () => clearTimeout(timer);
  }, [isOn]);
  return now;
}

export function ReaderClock({ isChromeHidden }: { isChromeHidden: boolean }) {
  const isFullscreen = useIsFullscreen();
  const isShown = isFullscreen && isChromeHidden;
  const now = useMinute(isShown);
  if (!isShown) return null;
  return (
    <p className={`label-medium ${styles.clock}`} aria-hidden="true">
      {now}
    </p>
  );
}
