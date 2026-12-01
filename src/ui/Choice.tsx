import { M3eIcon } from "@m3e/react/icon";
import { M3eList, M3eListAction } from "@m3e/react/list";
import { M3eButtonSegment, M3eSegmentedButton } from "@m3e/react/segmented-button";
import type { M3eSegmentedButtonElement } from "@m3e/web/segmented-button";
import { useIsCompact } from "../lib/platform";
import { type Settings, useSettings } from "../lib/settings";
import styles from "./Choice.module.css";

type ChoiceKey = { [K in keyof Settings]: Settings[K] extends string ? K : never }[keyof Settings];

const COMPACT_FIT = 26;

export function Choice<K extends ChoiceKey>({
  setting,
  label,
  options,
}: {
  setting: K;
  label: string;
  options: { value: Settings[K]; label: string; icon?: string }[];
}) {
  const value = useSettings((s) => s[setting]);
  const set = useSettings((s) => s.set);
  const isCompact = useIsCompact();
  const isTooWide = isCompact && options.reduce((n, o) => n + o.label.length + (o.icon ? 3 : 0), 0) > COMPACT_FIT;
  if (isTooWide) {
    return (
      <div className={styles.choice}>
        <p className="body-large">{label}</p>
        <M3eList role="radiogroup" aria-label={label} className={styles.rows}>
          {options.map((o) => (
            <M3eListAction
              key={o.value}
              role="radio"
              aria-checked={o.value === value ? "true" : "false"}
              className={o.value === value ? styles.chosen : undefined}
              onClick={() => set(setting, o.value)}
            >
              {o.icon && <M3eIcon slot="leading" name={o.icon} />}
              {o.label}
              {o.value === value && <M3eIcon slot="trailing" name="check" />}
            </M3eListAction>
          ))}
        </M3eList>
      </div>
    );
  }
  return (
    <div className={styles.choice}>
      <p className="body-large">{label}</p>
      <M3eSegmentedButton
        aria-label={label}
        className={styles.segmented}
        onChange={(e) => {
          const next = (e.currentTarget as M3eSegmentedButtonElement).value;
          if (typeof next === "string") set(setting, next as Settings[K]);
        }}
      >
        {options.map((o) => (
          <M3eButtonSegment key={o.value} value={o.value} checked={o.value === value}>
            {o.icon && <M3eIcon slot="icon" name={o.icon} />}
            {o.label}
          </M3eButtonSegment>
        ))}
      </M3eSegmentedButton>
    </div>
  );
}
