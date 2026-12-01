import { M3eButton } from "@m3e/react/button";
import { M3eIcon } from "@m3e/react/icon";
import { M3eButtonSegment, M3eSegmentedButton } from "@m3e/react/segmented-button";
import type { M3eSegmentedButtonElement } from "@m3e/web/segmented-button";
import { type CSSProperties, useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { loadMeta } from "../features/sozluk/dictionary";
import { defineStrings, useT } from "../lib/i18n";
import { MODES, orBuilt, switchMode } from "../lib/modes";
import { type ModeId, type UiLanguage, useSettings } from "../lib/settings";
import { ModePicker, UI_LANGUAGES } from "../ui/ModePicker";
import { crossfade } from "../ui/morph";
import styles from "./Onboarding.module.css";

const STRINGS = defineStrings({
  tr: {
    tagline: "Sözlük, okuma ve kelime çalışma bir arada. Ücretsiz ve reklamsız.",
    features: [
      { icon: "search", title: "Sözlük", text: "Anlamlar, telaffuz ve örnek cümleler." },
      { icon: "style", title: "Listeler ve kartlar", text: "Kelimeleri kaydedin, aralıklı tekrarla unutmayın." },
      { icon: "auto_stories", title: "Oku", text: "Kitapta ya da yazıda bir kelimeye dokunun, anlamı açılsın." },
      { icon: "lock", title: "Her şey cihazınızda", text: "Hesap yok; listeleriniz ve kitaplarınız sizde kalır." },
    ],
    language: "Uygulama dili",
    start: "Başla",
    back: "Geri",
    learnTitle: "Ne öğreniyorsunuz?",
    learnText: "Sözlük, listeler, kartlar ve AI buna göre çalışır.",
    later: "İkisini de sonra Ayarlar → Dil ve mod'dan değiştirebilirsiniz.",
    done: "Devam",
  },
  en: {
    tagline: "A dictionary, a reader and vocabulary practice in one. Free, with no ads.",
    features: [
      { icon: "search", title: "Dictionary", text: "Meanings, pronunciation and example sentences." },
      { icon: "style", title: "Lists and flashcards", text: "Save words and keep them with spaced review." },
      { icon: "auto_stories", title: "Read", text: "Tap a word in a book or an article to see its meaning." },
      { icon: "lock", title: "Everything on your device", text: "No account; your lists and books stay with you." },
    ],
    language: "App language",
    start: "Get started",
    back: "Back",
    learnTitle: "What are you learning?",
    learnText: "The dictionary, lists, flashcards and AI follow it.",
    later: "You can change both later in Settings → Language and mode.",
    done: "Continue",
  },
});

const at = (i: number) => ({ "--i": i }) as CSSProperties;

const browserLanguage = () =>
  (navigator.languages ?? [navigator.language]).some((l) => l.toLowerCase().startsWith("tr")) ? "tr" : "en";

export function Onboarding() {
  const [step, setStep] = useState<"welcome" | "mode">("welcome");

  const [arrival, setArrival] = useState<"first" | "forward" | "back">("first");
  const uiLanguage = useSettings((s) => s.uiLanguage);
  const set = useSettings((s) => s.set);
  const t = useT(STRINGS);

  const [mode, setMode] = useState<ModeId>(() =>
    orBuilt(location.pathname.startsWith("/sozluk/de/") ? "en-de" : browserLanguage() === "tr" ? "tr-en" : "en-en"),
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: intentional
  useEffect(() => set("uiLanguage", browserLanguage()), []);

  useEffect(() => void loadMeta(MODES[mode]).catch(() => undefined), [mode]);

  const pickLanguage = (next: UiLanguage) => {
    if (next === uiLanguage) return;

    crossfade(() =>
      flushSync(() => {
        set("uiLanguage", next);
        if (mode !== "en-de") setMode(orBuilt(next === "tr" ? "tr-en" : "en-en"));
      }),
    );
  };

  const go = (next: "welcome" | "mode") => {
    setArrival(next === "mode" ? "forward" : "back");
    setStep(next);
  };

  const finish = () => {
    crossfade(
      () =>
        flushSync(() => {
          useSettings.setState({ onboarded: true, modesNoticeSeen: true });
          switchMode(mode, location.pathname + location.search);
        }),
      "arrive",
    );
  };

  if (step === "mode") {
    return (
      <main className={styles.page} lang={uiLanguage}>
        <div key="mode" className={styles.column} data-arrival={arrival}>
          <Brand small />
          <h1 className="headline-small">{t.learnTitle}</h1>
          <p className="body-medium muted">{t.learnText}</p>
          <ModePicker label={t.learnTitle} value={mode} onPick={setMode} />
          <p className={`body-small muted ${styles.later}`}>{t.later}</p>
          <div className={styles.actions}>
            <M3eButton variant="text" onClick={() => go("welcome")}>
              {t.back}
            </M3eButton>
            <M3eButton variant="filled" onClick={finish}>
              {t.done}
            </M3eButton>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className={styles.page} lang={uiLanguage}>
      <div key="welcome" className={styles.column} data-arrival={arrival}>
        <header className={styles.hero}>
          <Brand />
          <p className={`body-large rise ${styles.tagline}`} style={at(2)}>
            {t.tagline}
          </p>
        </header>

        <ul className={styles.features}>
          {t.features.map((f, i) => (
            <li key={f.icon} className={`rise ${styles.feature}`} style={at(3 + i)}>
              <span className={styles.featureIcon}>
                <M3eIcon name={f.icon} />
              </span>
              <span>
                <span className={`title-small ${styles.featureTitle}`}>{f.title}</span>
                <span className="body-medium muted">{f.text}</span>
              </span>
            </li>
          ))}
        </ul>

        <div className={`rise ${styles.footer}`} style={at(3 + t.features.length)}>
          <div className={styles.language}>
            <M3eIcon name="translate" className={styles.languageIcon} />
            <M3eSegmentedButton
              aria-label={t.language}
              className={styles.segmented}
              onChange={(e) => {
                const next = (e.currentTarget as M3eSegmentedButtonElement).value;
                if (next === "tr" || next === "en") pickLanguage(next);
              }}
            >
              {UI_LANGUAGES.map((l) => (
                <M3eButtonSegment key={l.id} value={l.id} checked={l.id === uiLanguage}>
                  {l.label}
                </M3eButtonSegment>
              ))}
            </M3eSegmentedButton>
          </div>
          <M3eButton variant="filled" className={styles.start} onClick={() => go("mode")}>
            {t.start}
            <M3eIcon slot="trailing-icon" name="arrow_forward" />
          </M3eButton>
        </div>
      </div>
    </main>
  );
}

function Brand({ small = false }: { small?: boolean }) {
  return (
    <div className={small ? styles.brandSmall : styles.brand}>
      <img
        className={`${small ? "" : "pop"} ${styles.icon}`}
        src="/icon-192.png"
        alt=""
        width={small ? 40 : 72}
        height={small ? 40 : 72}
      />
      <p className={`${small ? "title-large" : "display-small rise"} serif ${styles.name}`} style={at(1)}>
        EnglishAFL Sözlük
      </p>
    </div>
  );
}
