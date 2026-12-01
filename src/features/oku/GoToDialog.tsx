import { M3eButton } from "@m3e/react/button";
import { M3eDialog } from "@m3e/react/dialog";
import { M3eFormField } from "@m3e/react/form-field";
import { useId, useState } from "react";
import { useCloseOnBack } from "../../app/nav";
import { useT } from "../../lib/i18n";
import styles from "../../ui/NameDialog.module.css";
import { READER } from "./strings";

export function GoToDialog({
  open,
  pages,
  page,
  percent,
  onClose,
  onPage,
  onPercent,
}: {
  open: boolean;

  pages: number | undefined;
  page: number | undefined;
  percent: number;
  onClose: () => void;
  onPage: (page: number) => void;
  onPercent: (fraction: number) => void;
}) {
  const t = useT(READER);
  const id = useId();
  const [value, setValue] = useState("");
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setValue(String(pages ? (page ?? 1) : percent));
  }
  useCloseOnBack(open, onClose);
  const max = pages ?? 100;
  const number = Number(value);
  const isValid = value.trim() !== "" && Number.isInteger(number) && number >= (pages ? 1 : 0) && number <= max;
  const submit = () => {
    if (!isValid) return;
    if (pages) onPage(number);
    else onPercent(number / 100);
    onClose();
  };

  return (
    <M3eDialog open={open} onClosed={onClose} className={styles.dialog}>
      <span slot="header">{pages ? t.goToPage : t.goToPlace}</span>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <M3eFormField variant="outlined" className={styles.field}>
          <label slot="label" htmlFor={id}>
            {pages ? t.pageRange(pages) : t.percentRange}
          </label>
          <input
            ref={(input) => input?.setAttribute("autofocus", "")}
            onFocus={(e) => e.currentTarget.select()}
            id={id}
            value={value}
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="off"
            enterKeyHint="go"
            onChange={(e) => setValue(e.target.value.replace(/\D/g, ""))}
          />
          {!pages && <span slot="suffix">%</span>}
        </M3eFormField>
      </form>
      <div slot="actions">
        <M3eButton variant="text" onClick={onClose}>
          {t.cancel}
        </M3eButton>
        <M3eButton variant="text" disabled={!isValid} onClick={submit}>
          {t.go}
        </M3eButton>
      </div>
    </M3eDialog>
  );
}
