import { M3eButton } from "@m3e/react/button";
import { M3eCard } from "@m3e/react/card";
import { nav } from "../../app/nav";
import { defineStrings, useT } from "../../lib/i18n";
import { useSettings } from "../../lib/settings";
import styles from "./SearchScreen.module.css";

const STRINGS = defineStrings({
  tr: {
    label: "Yeni",
    title: "İngilizce–İngilizce ve Almanca",
    text: "Tanımlarla İngilizce ya da İngilizce anlamlarla Almanca (Beta) öğrenin; uygulama İngilizce de olabilir.",
    open: "Dil ve mod",
    close: "Kapat",
  },
  en: {
    label: "New",
    title: "English–English and German",
    text: "Learn English with definitions, or German (Beta) with English meanings; the app can be in English too.",
    open: "Language and mode",
    close: "Dismiss",
  },
});

export function ModesNotice() {
  const isSeen = useSettings((s) => s.modesNoticeSeen || !s.onboarded);
  const set = useSettings((s) => s.set);
  const t = useT(STRINGS);
  if (isSeen) return null;
  return (
    <M3eCard variant="filled" className={styles.daily}>
      <div slot="content" className={styles.dailyBody}>
        <p className="label-medium muted">{t.label}</p>
        <p className="title-large serif">{t.title}</p>
        <p className="body-medium muted">{t.text}</p>
      </div>
      <div slot="actions">
        <M3eButton variant="text" onClick={() => set("modesNoticeSeen", true)}>
          {t.close}
        </M3eButton>
        <M3eButton
          variant="tonal"
          onClick={() => {
            set("modesNoticeSeen", true);
            nav.push("ayar", "dil");
          }}
        >
          {t.open}
        </M3eButton>
      </div>
    </M3eCard>
  );
}
