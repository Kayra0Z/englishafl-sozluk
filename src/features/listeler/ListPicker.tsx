import { M3eBottomSheet } from "@m3e/react/bottom-sheet";
import { M3eButton } from "@m3e/react/button";
import { M3eCheckbox } from "@m3e/react/checkbox";
import { M3eFormField } from "@m3e/react/form-field";
import { M3eIcon } from "@m3e/react/icon";
import { M3eList, M3eListItem } from "@m3e/react/list";
import { useState } from "react";
import { useCloseOnBack } from "../../app/nav";
import { createList, toggleInList, useLists, useListsWith, writeErrorMessage } from "../../lib/db";
import { useT } from "../../lib/i18n";
import { offerInstall } from "../../lib/install";
import { notify } from "../../lib/platform";
import { listPicker, useListPicker } from "../../ui/listPicker";
import styles from "./Lists.module.css";
import { LISTS, listName } from "./strings";

export function ListPicker() {
  const word = useListPicker((s) => s.word);
  const isOpen = useListPicker((s) => s.isOpen);
  const lists = useLists();
  const t = useT(LISTS);
  const holding = useListsWith(word);
  const [name, setName] = useState("");
  useCloseOnBack(isOpen, listPicker.close);

  const toggle = async (listId: number) => {
    try {
      await toggleInList(listId, word);
    } catch (error) {
      notify(writeErrorMessage(error));
    }
  };

  const create = async () => {
    if (!name.trim()) return;
    try {
      const id = await createList(name);
      await toggleInList(id, word);
      setName("");
      offerInstall();
    } catch (error) {
      notify(writeErrorMessage(error));
    }
  };

  return (
    <M3eBottomSheet
      modal
      hideable
      handle
      handleLabel={t.swipeToClose}
      detents={["fit"]}
      open={isOpen}
      onClosed={listPicker.close}
    >
      <h2 slot="header" className="title-large">
        {t.addTo} <span className="serif">{word}</span>
      </h2>
      <M3eList className={styles.list}>
        {lists?.map((list) => {
          const isIn = holding?.has(list.id) ?? false;
          return (
            <M3eListItem key={list.id}>
              <M3eCheckbox
                slot="leading"
                aria-label={listName(list)}
                checked={isIn}
                onChange={() => void toggle(list.id)}
              />
              <span className="body-large serif">{listName(list)}</span>
              <span slot="supporting-text">{list.count === 0 ? t.empty : t.words(list.count)}</span>
            </M3eListItem>
          );
        })}
      </M3eList>
      <form
        className={styles.newList}
        onSubmit={(e) => {
          e.preventDefault();
          void create();
        }}
      >
        <M3eFormField variant="outlined" className={styles.field}>
          <label slot="label" htmlFor="picker-new-list">
            {t.newList}
          </label>
          <input
            id="picker-new-list"
            value={name}
            maxLength={60}
            autoComplete="off"
            enterKeyHint="done"
            onChange={(e) => setName(e.target.value)}
          />
        </M3eFormField>
        <M3eButton variant="tonal" type="submit" disabled={!name.trim()}>
          <M3eIcon slot="icon" name="add" />
          {t.create}
        </M3eButton>
      </form>
    </M3eBottomSheet>
  );
}
