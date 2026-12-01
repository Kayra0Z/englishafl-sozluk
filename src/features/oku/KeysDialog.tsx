import { M3eButton } from "@m3e/react/button";
import { M3eDialog } from "@m3e/react/dialog";
import { useCloseOnBack } from "../../app/nav";
import { useT } from "../../lib/i18n";
import styles from "./Reader.module.css";
import { READER } from "./strings";

export const TEXT_FIELD = "input, textarea, select, [contenteditable='true']";
export const OWN_KEYS =
  "button, a[href], [role='button'], [role='slider'], m3e-button, m3e-icon-button, m3e-slider, m3e-assist-chip";
export const MOVE_KEYS = new Set([
  "arrowdown",
  "arrowup",
  "arrowleft",
  "arrowright",
  "pagedown",
  "pageup",
  " ",
  "home",
  "end",
]);

type Strings = (typeof READER)["en"];

function keysFor(t: Strings, isPaged: boolean): [keys: string[], action: string][] {
  const space = t.space;
  const moves: [string[], string][] = isPaged
    ? [
        [["→", "↓", space], t.nextPage],
        [["←", "↑", `Shift+${space}`], t.previousPage],
      ]
    : [
        [["↓", "↑"], t.scroll],
        [[space, "Page Down"], t.screenDown],
        [[`Shift+${space}`, "Page Up"], t.screenUp],
      ];
  return [
    ...moves,
    [["Home", "End"], t.startEnd],
    [["Ctrl+F"], t.search],
    [["Ctrl++", "Ctrl+-", "Ctrl+0"], t.zoom],
    [["F3", "Shift+F3"], t.nextPreviousHit],
    [["Esc"], t.closeBack],
    [["?"], t.thisList],
  ];
}

export function KeysDialog({ isOpen, isPaged, onClose }: { isOpen: boolean; isPaged: boolean; onClose: () => void }) {
  const t = useT(READER);
  useCloseOnBack(isOpen, onClose);
  return (
    <M3eDialog open={isOpen} onClosed={onClose}>
      <span slot="header">{t.keys}</span>
      <dl className={styles.keys}>
        {keysFor(t, isPaged).map(([keys, action]) => (
          <div key={action} className={styles.keyRow}>
            <dt>
              {keys.map((k) => (
                <kbd key={k} className={`label-large ${styles.kbd}`}>
                  {k}
                </kbd>
              ))}
            </dt>
            <dd className="body-medium">{action}</dd>
          </div>
        ))}
      </dl>
      <div slot="actions">
        <M3eButton variant="text" onClick={onClose}>
          {t.close}
        </M3eButton>
      </div>
    </M3eDialog>
  );
}
