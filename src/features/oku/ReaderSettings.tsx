import { M3eFilterChip, M3eFilterChipSet } from "@m3e/react/chips";
import { M3eIcon } from "@m3e/react/icon";
import { M3eList, M3eListItem } from "@m3e/react/list";
import { M3eSlider, M3eSliderThumb } from "@m3e/react/slider";
import { M3eSwitch } from "@m3e/react/switch";
import type { M3eFilterChipSetElement } from "@m3e/web/chips";
import type { M3eSliderThumbElement } from "@m3e/web/slider";
import type { M3eSwitchElement } from "@m3e/web/switch";
import { tOf, useT } from "../../lib/i18n";
import { useMediaQuery } from "../../lib/platform";
import { type ReaderFont, type ReaderTheme, useSettings } from "../../lib/settings";
import { Choice } from "../../ui/Choice";
import { READER_SIZE } from "./look";
import styles from "./Reader.module.css";
import { READER } from "./strings";

const READER_THEMES: readonly ReaderTheme[] = ["auto", "paper", "sepia", "night", "black"];
const READER_FONTS: readonly ReaderFont[] = ["serif", "sans", "atkinson", "dyslexic"];

export function ReaderSettings() {
  const t = useT(READER);
  const theme = useSettings((s) => s.readerTheme);
  const font = useSettings((s) => s.readerFont);
  const size = useSettings((s) => s.readerSize);
  const isPaged = useSettings((s) => s.readerMode === "pages");
  const justify = useSettings((s) => s.readerJustify);
  const savedWords = useSettings((s) => s.readerSavedWords);
  const fullscreen = useSettings((s) => s.readerFullscreen);
  const orientationLock = useSettings((s) => s.readerOrientationLock);

  const canFullscreen = typeof document !== "undefined" && document.fullscreenEnabled;

  const isTouch = useMediaQuery("(pointer: coarse)");
  const canLock = canFullscreen && isTouch && typeof screen !== "undefined" && "lock" in screen.orientation;
  const set = useSettings((s) => s.set);

  const isWide = useMediaQuery("(min-width: 840px)");
  const spacing = [
    { value: "narrow", label: t.narrow },
    { value: "normal", label: t.normal },
    { value: "wide", label: t.wide },
  ] as const;

  return (
    <div className={styles.settings}>
      <div className={styles.setting}>
        <p className="body-large">{t.themeLabel}</p>

        <M3eFilterChipSet
          aria-label={t.themeLabel}
          onChange={(e) => {
            const next = (e.currentTarget as M3eFilterChipSetElement).value;
            const value = READER_THEMES.find((theme) => theme === next);
            if (value) set("readerTheme", value);
          }}
        >
          {READER_THEMES.map((value) => (
            <M3eFilterChip key={value} value={value} selected={value === theme}>
              {t.themes[value]}
            </M3eFilterChip>
          ))}
        </M3eFilterChipSet>
      </div>
      <Choice
        setting="readerMode"
        label={t.readingMode}
        options={[
          { value: "scroll", label: t.scrollMode },
          { value: "pages", label: t.pagesMode },
        ]}
      />
      {isPaged && (
        <Choice
          setting="readerEdges"
          label={t.edges}
          options={[
            { value: "both", label: t.edgesBoth },
            { value: "forward", label: t.edgesForward },
          ]}
        />
      )}
      <div className={styles.setting}>
        <p className="body-large">{t.font}</p>

        <M3eFilterChipSet
          aria-label={t.font}
          onChange={(e) => {
            const next = (e.currentTarget as M3eFilterChipSetElement).value;
            const value = READER_FONTS.find((f) => f === next);
            if (value) set("readerFont", value);
          }}
        >
          {READER_FONTS.map((f) => (
            <M3eFilterChip key={f} value={f} selected={f === font}>
              {t.fonts[f]}
            </M3eFilterChip>
          ))}
        </M3eFilterChipSet>
      </div>
      <Choice
        setting="readerWeight"
        label={t.weight}
        options={[
          { value: "normal", label: t.normal },
          { value: "bold", label: t.bold },
        ]}
      />
      <div className={styles.setting}>
        <p className="body-large">{t.size(size)}</p>
        <M3eSlider min={READER_SIZE.min} max={READER_SIZE.max} step={1} labelled className={styles.slider}>
          <M3eSliderThumb
            aria-label={t.sizeLabel}
            value={size}
            onInput={(e) => {
              const value = (e.currentTarget as M3eSliderThumbElement).value;
              if (value !== null) set("readerSize", value);
            }}
          />
        </M3eSlider>
      </div>
      <Choice setting="readerLineHeight" label={t.lineHeight} options={[...spacing]} />
      <Choice
        setting="readerTracking"
        label={t.tracking}
        options={[
          { value: "normal", label: t.normal },
          { value: "wide", label: t.wide },
          { value: "wider", label: t.wider },
        ]}
      />
      <Choice setting="readerMargins" label={t.margins} options={[...spacing]} />
      {isWide && <Choice setting="readerMeasure" label={t.measure} options={[...spacing]} />}
      <Choice
        setting="readerParagraphs"
        label={t.paragraphs}
        options={[
          { value: "web", label: t.spaced },
          { value: "book", label: t.indented },
        ]}
      />
      <M3eList className={styles.settingsList}>
        <M3eListItem>
          <M3eIcon slot="leading" name="format_align_justify" />
          {t.justify}
          <span slot="supporting-text">{t.justifyText}</span>
          <M3eSwitch
            slot="trailing"
            aria-label={t.justify}
            checked={justify}
            onChange={(e) => set("readerJustify", (e.currentTarget as M3eSwitchElement).checked)}
          />
        </M3eListItem>
        <M3eListItem>
          <M3eIcon slot="leading" name="format_underlined" />
          {t.markSaved}
          <span slot="supporting-text">{t.markSavedText}</span>
          <M3eSwitch
            slot="trailing"
            aria-label={t.markSaved}
            checked={savedWords}
            onChange={(e) => set("readerSavedWords", (e.currentTarget as M3eSwitchElement).checked)}
          />
        </M3eListItem>
        {canFullscreen && (
          <M3eListItem>
            <M3eIcon slot="leading" name="fullscreen" />
            {t.fullscreen}
            <span slot="supporting-text">{t.fullscreenText}</span>
            <M3eSwitch
              slot="trailing"
              aria-label={t.fullscreen}
              checked={fullscreen}
              onChange={(e) => set("readerFullscreen", (e.currentTarget as M3eSwitchElement).checked)}
            />
          </M3eListItem>
        )}
        {canLock && fullscreen && (
          <M3eListItem>
            <M3eIcon slot="leading" name="screen_lock_rotation" />
            {t.lockRotation}
            <span slot="supporting-text">{t.lockRotationText}</span>
            <M3eSwitch
              slot="trailing"
              aria-label={t.lockRotation}
              checked={orientationLock}
              onChange={(e) => set("readerOrientationLock", (e.currentTarget as M3eSwitchElement).checked)}
            />
          </M3eListItem>
        )}
      </M3eList>
    </div>
  );
}

export function readerSummary(theme: ReaderTheme, size: number): string {
  return `${tOf(READER).themes[theme] ?? ""} · ${size}`;
}
