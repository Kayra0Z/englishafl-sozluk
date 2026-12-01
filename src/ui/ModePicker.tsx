import { M3eIcon } from "@m3e/react/icon";
import { M3eList, M3eListAction } from "@m3e/react/list";
import { defineStrings, useT } from "../lib/i18n";
import { MODE_IDS, MODES } from "../lib/modes";
import type { ModeId, UiLanguage } from "../lib/settings";
import styles from "./Choice.module.css";

export const MODE_TEXT = defineStrings({
  tr: {
    "tr-en": "İngilizce öğrenin, anlamlar Türkçe. YDT/YDS hazırlığı dahil.",
    "en-en": "İngilizce öğrenin, anlamlar İngilizce.",
    "en-de": "Almanca öğrenin, anlamlar İngilizce. Daha sade.",
    beta: "Beta",
  } as Record<ModeId | "beta", string>,
  en: {
    "tr-en": "Learn English with Turkish meanings. YDT/YDS prep included.",
    "en-en": "Learn English with English definitions.",
    "en-de": "Learn German with English meanings. Simpler.",
    beta: "Beta",
  },
});

export const UI_LANGUAGES: readonly { id: UiLanguage; label: string }[] = [
  { id: "tr", label: "Türkçe" },
  { id: "en", label: "English" },
];

function Rows<T extends string>({
  label,
  value,
  options,
  onPick,
}: {
  label: string;
  value: T;
  options: readonly { id: T; label: string; supporting?: string; badge?: string }[];
  onPick: (id: T) => void;
}) {
  return (
    <M3eList role="radiogroup" aria-label={label} className={styles.rows}>
      {options.map((o) => (
        <M3eListAction
          key={o.id}
          role="radio"
          aria-checked={o.id === value ? "true" : "false"}
          className={o.id === value ? styles.chosen : undefined}
          onClick={() => onPick(o.id)}
        >
          <span className={styles.rowLabel}>
            {o.label}
            {o.badge && <span className={`label-small ${styles.badge}`}>{o.badge}</span>}
          </span>
          {o.supporting && <span slot="supporting-text">{o.supporting}</span>}
          {o.id === value && <M3eIcon slot="trailing" name="check" />}
        </M3eListAction>
      ))}
    </M3eList>
  );
}

export function LanguagePicker({
  label,
  value,
  onPick,
}: {
  label: string;
  value: UiLanguage;
  onPick: (id: UiLanguage) => void;
}) {
  return <Rows label={label} value={value} options={UI_LANGUAGES} onPick={onPick} />;
}

export function ModePicker({ label, value, onPick }: { label: string; value: ModeId; onPick: (id: ModeId) => void }) {
  const text = useT(MODE_TEXT);
  const options = MODE_IDS.map((id) => ({
    id,
    label: MODES[id].label,
    supporting: text[id],
    ...(MODES[id].beta && { badge: text.beta }),
  }));
  return <Rows label={label} value={value} options={options} onPick={onPick} />;
}
