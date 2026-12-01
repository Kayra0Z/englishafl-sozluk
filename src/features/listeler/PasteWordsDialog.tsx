import { M3eButton } from "@m3e/react/button";
import { M3eDialog } from "@m3e/react/dialog";
import { M3eFormField } from "@m3e/react/form-field";
import { useId, useState } from "react";
import { useCloseOnBack } from "../../app/nav";
import { addWordsToList, writeErrorMessage } from "../../lib/db";
import { useT } from "../../lib/i18n";
import { notify } from "../../lib/platform";
import styles from "./Lists.module.css";
import { MAX_PASTED, parseWordList } from "./listFile";
import { LISTS } from "./strings";

export function PasteWordsDialog({ listId, open, onClose }: { listId: number; open: boolean; onClose: () => void }) {
  const [text, setText] = useState("");
  const t = useT(LISTS);
  const id = useId();
  useCloseOnBack(open, onClose);
  const words = parseWordList(text);

  const add = async () => {
    try {
      const added = await addWordsToList(listId, words);
      const skipped = words.length - added;
      notify(added === 0 ? t.pasteNone : t.pasteAdded(added, skipped));
      setText("");
      onClose();
    } catch (error) {
      notify(writeErrorMessage(error));
    }
  };

  return (
    <M3eDialog open={open} onClosed={onClose} className={styles.dialog}>
      <span slot="header">{t.pasteWords}</span>
      <M3eFormField variant="outlined" className={styles.field}>
        <label slot="label" htmlFor={id}>
          {t.onePerLine}
        </label>
        <textarea
          ref={(area) => area?.setAttribute("autofocus", "")}
          id={id}
          rows={8}
          value={text}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          onChange={(e) => setText(e.target.value)}
        />
      </M3eFormField>
      <p className={`body-small muted ${styles.pasteHint}`}>
        {words.length === 0 ? t.pasteHint : t.pasteCount(words.length, words.length === MAX_PASTED)}
      </p>
      <div slot="actions">
        <M3eButton variant="text" onClick={onClose}>
          {t.cancel}
        </M3eButton>
        <M3eButton variant="filled" disabled={words.length === 0} onClick={() => void add()}>
          {t.add}
        </M3eButton>
      </div>
    </M3eDialog>
  );
}
