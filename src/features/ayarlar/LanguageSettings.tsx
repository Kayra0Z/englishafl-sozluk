import { M3eButton } from "@m3e/react/button";
import { M3eDialog } from "@m3e/react/dialog";
import { useState } from "react";
import { flushSync } from "react-dom";
import { useCloseOnBack } from "../../app/nav";
import { defineStrings, useT } from "../../lib/i18n";
import { MODES, switchMode, switchReopens, useMode } from "../../lib/modes";
import { type ModeId, useSettings } from "../../lib/settings";
import { LanguagePicker, ModePicker } from "../../ui/ModePicker";
import { crossfade } from "../../ui/morph";
import { Section } from "../../ui/Section";
import styles from "./SettingsScreen.module.css";

export const LANGUAGE_STRINGS = defineStrings({
  tr: {
    title: "Dil ve mod",
    appLanguage: "Uygulama dili",
    mode: "Mod",
    modeNote: "Sözlük, listeler, kartlar ve AI moda göre çalışır.",
    switchTitle: (label: string) => `${label} moduna geçilsin mi?`,
    switchText:
      "Uygulama yeniden açılır. Her öğrenilen dilin listeleri, kartları ve kitapları ayrı tutulur: hiçbiri silinmez, o dile dönünce yerinde olur.",
    cancel: "Vazgeç",
    confirm: "Geç",
  },
  en: {
    title: "Language and mode",
    appLanguage: "App language",
    mode: "Mode",
    modeNote: "The dictionary, lists, flashcards and AI follow the mode.",
    switchTitle: (label: string) => `Switch to ${label}?`,
    switchText:
      "The app reopens. Each language learned keeps its own lists, flashcards and books: nothing is deleted, and they are there when you come back to it.",
    cancel: "Cancel",
    confirm: "Switch",
  },
});

export const languageSummary = (uiLanguage: "tr" | "en", mode: ModeId) =>
  `${uiLanguage === "tr" ? "Türkçe" : "English"} · ${MODES[mode].label}`;

export function LanguageSettings() {
  const t = useT(LANGUAGE_STRINGS);
  const uiLanguage = useSettings((s) => s.uiLanguage);
  const set = useSettings((s) => s.set);
  const mode = useMode();
  const [asking, setAsking] = useState<ModeId | null>(null);
  useCloseOnBack(asking !== null, () => setAsking(null));

  const pick = (next: ModeId) => {
    if (next === mode.id) return;
    if (switchReopens(next)) setAsking(next);
    else switchMode(next);
  };

  return (
    <>
      <Section title={t.appLanguage}>
        <LanguagePicker
          label={t.appLanguage}
          value={uiLanguage}
          onPick={(next) => next !== uiLanguage && crossfade(() => flushSync(() => set("uiLanguage", next)))}
        />
      </Section>
      <Section title={t.mode}>
        <p className={`body-medium muted ${styles.note}`}>{t.modeNote}</p>
        <ModePicker label={t.mode} value={mode.id} onPick={pick} />
      </Section>
      <M3eDialog open={asking !== null} onClosed={() => setAsking(null)} className={styles.dialog}>
        <span slot="header">{asking && t.switchTitle(MODES[asking].label)}</span>
        <p className="body-medium">{t.switchText}</p>
        <div slot="actions">
          <M3eButton variant="text" onClick={() => setAsking(null)}>
            {t.cancel}
          </M3eButton>
          <M3eButton variant="text" onClick={() => asking && switchMode(asking)}>
            {t.confirm}
          </M3eButton>
        </div>
      </M3eDialog>
    </>
  );
}
