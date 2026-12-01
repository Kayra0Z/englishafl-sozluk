import { M3eButton } from "@m3e/react/button";
import { M3eDialog } from "@m3e/react/dialog";
import { M3eFormField } from "@m3e/react/form-field";
import { useId, useState } from "react";
import { useCloseOnBack } from "../app/nav";
import { useT } from "../lib/i18n";
import styles from "./NameDialog.module.css";
import { COMMON } from "./strings";

export interface NameDialogProps {
  open: boolean;
  title: string;

  label: string;
  action: string;
  initial?: string;
  maxLength?: number;
  onClose: () => void;

  onSubmit: (name: string) => Promise<boolean>;
}

export function NameDialog({
  open,
  title,
  label,
  action,
  initial = "",
  maxLength = 60,
  onClose,
  onSubmit,
}: NameDialogProps) {
  const [name, setName] = useState(initial);
  const { cancel } = useT(COMMON);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setName(initial);
  }
  const id = useId();
  useCloseOnBack(open, onClose);
  const submit = async () => {
    if (!name.trim()) return;
    if (await onSubmit(name)) setName("");
  };
  return (
    <M3eDialog open={open} onClosed={onClose} className={styles.dialog}>
      <span slot="header">{title}</span>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <M3eFormField variant="outlined" className={styles.field}>
          <label slot="label" htmlFor={id}>
            {label}
          </label>

          <input
            ref={(input) => input?.setAttribute("autofocus", "")}
            onFocus={(e) => e.currentTarget.select()}
            id={id}
            value={name}
            maxLength={maxLength}
            autoComplete="off"
            enterKeyHint="done"
            onChange={(e) => setName(e.target.value)}
          />
        </M3eFormField>
      </form>
      <div slot="actions">
        <M3eButton variant="text" onClick={onClose}>
          {cancel}
        </M3eButton>
        <M3eButton variant="text" disabled={!name.trim()} onClick={() => void submit()}>
          {action}
        </M3eButton>
      </div>
    </M3eDialog>
  );
}
