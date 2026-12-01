import { M3eIcon } from "@m3e/react/icon";
import { M3eMenu, M3eMenuItem, M3eMenuItemRadio, M3eMenuTrigger } from "@m3e/react/menu";
import { useEffect, useId, useState } from "react";
import { uiLocale, useT } from "../../lib/i18n";
import { activeMode, hasFeature } from "../../lib/modes";
import { useSettings } from "../../lib/settings";
import { IconButton } from "../../ui/IconButton";
import { accentLabel } from "../sozluk/speech";
import { canReadAloud, type SleepTimer, voicesFor } from "./readAloud";
import { READER } from "./strings";

const RATES = [0.75, 1, 1.25, 1.5, 2];
const SLEEP_TIMERS: readonly SleepTimer[] = ["off", "chapter", 15, 30, 60];

function useVoices(lang: string): SpeechSynthesisVoice[] {
  const [voices, setVoices] = useState(() => voicesFor(lang));
  useEffect(() => {
    if (!canReadAloud()) return;
    const update = () => setVoices(voicesFor(lang));
    update();
    speechSynthesis.addEventListener("voiceschanged", update);
    return () => speechSynthesis.removeEventListener("voiceschanged", update);
  }, [lang]);
  return voices;
}

function voiceLabel(voice: SpeechSynthesisVoice, voices: SpeechSynthesisVoice[]): string {
  const tag = voice.lang.replace("_", "-");
  const region = tag.split("-")[1]?.toUpperCase() ?? "";
  const accent = tag === "en-US" || tag === "en-GB" ? accentLabel(tag) : undefined;
  let place = accent ?? tag;
  if (!accent && region) {
    try {
      place = new Intl.DisplayNames([uiLocale()], { type: "region" }).of(region) ?? tag;
    } catch {}
  }
  const shared = voices.filter((v) => v.lang.replace("_", "-") === tag).length > 1;
  return shared ? `${place} · ${voice.name}` : place;
}

export function SpeechMenus({
  lang,
  sleep,
  onSleep,
}: {
  lang: string;
  sleep: SleepTimer;
  onSleep: (timer: SleepTimer) => void;
}) {
  const t = useT(READER);
  const id = useId().replace(/[^\w-]/g, "");
  const rate = useSettings((s) => s.readerSpeechRate);
  const voice = useSettings((s) => s.readerVoice);
  const accent = useSettings((s) => s.accent);
  const set = useSettings((s) => s.set);
  const voices = useVoices(lang)
    .map((v, _, all) => ({ voice: v, label: voiceLabel(v, all) }))
    .sort((a, b) => a.label.localeCompare(b.label, "tr"));
  const picked = voices.some((v) => v.voice.voiceURI === voice) ? voice : "";
  return (
    <>
      <IconButton label={t.speed}>
        <M3eIcon name="speed" />
        <M3eMenuTrigger htmlFor={`speed-${id}`} />
      </IconButton>
      <M3eMenu id={`speed-${id}`}>
        {RATES.map((r) => (
          <M3eMenuItemRadio key={r} checked={rate === r} onClick={() => set("readerSpeechRate", r)}>
            {`${r.toLocaleString(uiLocale())}×`}
          </M3eMenuItemRadio>
        ))}
        {voices.length > 1 && (
          <M3eMenuItem>
            <M3eIcon slot="icon" name="record_voice_over" />
            {t.voice}
            <M3eMenuTrigger htmlFor={`voice-${id}`} />
          </M3eMenuItem>
        )}
      </M3eMenu>
      {voices.length > 1 && (
        <M3eMenu id={`voice-${id}`}>
          <M3eMenuItemRadio checked={picked === ""} onClick={() => set("readerVoice", "")}>
            {lang === "en" && hasFeature(activeMode(), "accents")
              ? t.dictionaryAccent(accentLabel(accent))
              : t.deviceDefault}
          </M3eMenuItemRadio>
          {voices.map(({ voice: v, label }) => (
            <M3eMenuItemRadio
              key={v.voiceURI}
              checked={picked === v.voiceURI}
              onClick={() => set("readerVoice", v.voiceURI)}
            >
              {label}
            </M3eMenuItemRadio>
          ))}
        </M3eMenu>
      )}
      <IconButton label={t.sleepTimer}>
        <M3eIcon name="bedtime" filled={sleep !== "off"} />
        <M3eMenuTrigger htmlFor={`sleep-${id}`} />
      </IconButton>
      <M3eMenu id={`sleep-${id}`}>
        {SLEEP_TIMERS.map((value) => (
          <M3eMenuItemRadio key={value} checked={sleep === value} onClick={() => onSleep(value)}>
            {t.sleep[value]}
          </M3eMenuItemRadio>
        ))}
      </M3eMenu>
    </>
  );
}
