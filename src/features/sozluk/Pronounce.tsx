import { M3eIcon } from "@m3e/react/icon";
import { useT } from "../../lib/i18n";
import type { Accent } from "../../lib/settings";
import { useRecording } from "./speech";
import { SOZLUK } from "./strings";

export function SpeakIcon({ word, accent, slot }: { word: string; accent: Accent; slot?: string }) {
  const kind = useRecording(word, accent);
  return <M3eIcon slot={slot} name={kind === "recording" ? "record_voice_over" : "volume_up"} />;
}

export function useSpeakLabel(word: string, accent: Accent, label?: string): string {
  const t = useT(SOZLUK);
  const kind = useRecording(word, accent);
  const name = label ?? t.listen;
  return kind === "recording" ? `${name} · ${t.recording}` : kind === "voice" ? `${name} · ${t.deviceVoice}` : name;
}
