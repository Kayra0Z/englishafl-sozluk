import { M3eButton } from "@m3e/react/button";
import { M3eDialog } from "@m3e/react/dialog";
import { M3eFab } from "@m3e/react/fab";
import { M3eFabMenu, M3eFabMenuItem, M3eFabMenuTrigger } from "@m3e/react/fab-menu";
import { M3eFormField } from "@m3e/react/form-field";
import { M3eIcon } from "@m3e/react/icon";
import { useState } from "react";
import { useCloseOnBack } from "../../app/nav";
import { useT } from "../../lib/i18n";
import { useIsOnline } from "../../lib/platform";
import styles from "./Library.module.css";
import { linkFrom } from "./link";
import { SHELF } from "./strings";

export type DuplicateChoice = "update" | "add" | "skip";
export type Duplicate = { title: string; answer: (choice: DuplicateChoice) => void } | null;

export function DuplicateDialog({ duplicate }: { duplicate: Duplicate }) {
  const t = useT(SHELF);
  const [shown, setShown] = useState(duplicate);
  if (duplicate && duplicate !== shown) setShown(duplicate);
  const skip = () => duplicate?.answer("skip");
  useCloseOnBack(duplicate !== null, skip);
  return (
    <M3eDialog open={duplicate !== null} onClosed={skip}>
      <span slot="header">{t.duplicate}</span>
      <p className="body-medium">{t.duplicateText(shown?.title ?? "")}</p>
      <div slot="actions">
        <M3eButton variant="text" onClick={skip}>
          {t.cancel}
        </M3eButton>
        <M3eButton variant="text" onClick={() => duplicate?.answer("add")}>
          {t.addSeparately}
        </M3eButton>
        <M3eButton variant="text" onClick={() => duplicate?.answer("update")}>
          {t.update}
        </M3eButton>
      </div>
    </M3eDialog>
  );
}

export function AddMenu({ pickFiles, link }: { pickFiles: () => void; link: () => void }) {
  const t = useT(SHELF);
  const isOnline = useIsOnline();
  return (
    <>
      <M3eFab variant="primary-container" size="small" aria-label={t.add}>
        <M3eFabMenuTrigger htmlFor="library-add">
          <M3eIcon name="add" />
        </M3eFabMenuTrigger>
      </M3eFab>
      <M3eFabMenu id="library-add" variant="secondary">
        <M3eFabMenuItem onClick={pickFiles}>
          <M3eIcon slot="icon" name="upload_file" />
          {t.importFile}
        </M3eFabMenuItem>
        <M3eFabMenuItem onClick={link} disabled={!isOnline}>
          <M3eIcon slot="icon" name={isOnline ? "link" : "cloud_off"} />
          {isOnline ? t.addLink : t.addLinkOffline}
        </M3eFabMenuItem>
      </M3eFabMenu>
    </>
  );
}

export function LinkDialog({
  open,
  onClose,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  onSubmit: (link: string) => void;
}) {
  const t = useT(SHELF);
  const [link, setLink] = useState("");
  useCloseOnBack(open, onClose);
  const isValid = linkFrom(link) !== undefined;
  const submit = () => {
    if (!isValid) return;
    onSubmit(link);
    setLink("");
  };

  return (
    <M3eDialog open={open} onClosed={onClose} className={styles.dialog}>
      <span slot="header">{t.addLink}</span>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <M3eFormField variant="outlined" className={styles.field}>
          <label slot="label" htmlFor="link-url">
            {t.link}
          </label>
          <input
            id="link-url"
            type="url"
            inputMode="url"
            enterKeyHint="go"
            autoComplete="off"
            spellCheck={false}
            placeholder="https://"
            value={link}
            onChange={(e) => setLink(e.target.value)}
          />
          <span slot="hint">{t.linkHint}</span>
        </M3eFormField>
      </form>
      <div slot="actions">
        <M3eButton variant="text" onClick={onClose}>
          {t.cancel}
        </M3eButton>
        <M3eButton variant="text" disabled={!isValid} onClick={submit}>
          {t.add}
        </M3eButton>
      </div>
    </M3eDialog>
  );
}
