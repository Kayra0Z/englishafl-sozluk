import { M3eBottomSheet } from "@m3e/react/bottom-sheet";
import { M3eButton } from "@m3e/react/button";
import { M3eCheckbox } from "@m3e/react/checkbox";
import { M3eFilterChip, M3eFilterChipSet } from "@m3e/react/chips";
import { M3eFormField } from "@m3e/react/form-field";
import { M3eIcon } from "@m3e/react/icon";
import { M3eList, M3eListItem } from "@m3e/react/list";
import type { M3eFilterChipSetElement } from "@m3e/web/chips";
import { useState } from "react";
import { useCloseOnBack } from "../../app/nav";
import { type Book, changeCollections, restoreCollections, useBooks, writeErrorMessage } from "../../lib/db";
import { useT } from "../../lib/i18n";
import { notify } from "../../lib/platform";
import { NameDialog } from "../../ui/NameDialog";
import { COMMON } from "../../ui/strings";
import { COLLECTION_MAX, cleanName, collectionsOf, isIn, renamed, toggled } from "./collections";
import styles from "./Library.module.css";
import { SHELF } from "./strings";

export function CollectionFilter({
  books,
  selected,
  onSelect,
}: {
  books: readonly Book[];
  selected: string | null;
  onSelect: (name: string | null) => void;
}) {
  const t = useT(SHELF);
  const common = useT(COMMON);
  const [isRenaming, setRenaming] = useState(false);
  const collections = collectionsOf(books);
  if (collections.length === 0) return null;
  const current = collections.find(
    (c) => selected !== null && c.name.toLocaleLowerCase("tr") === selected.toLocaleLowerCase("tr"),
  );

  const rename = async (name: string) => {
    if (!current) return false;
    const to = cleanName(name);
    try {
      await changeCollections((names) => renamed(names, current.name, to));
      onSelect(to);
      setRenaming(false);
      return true;
    } catch (error) {
      notify(writeErrorMessage(error));
      return false;
    }
  };

  const remove = async () => {
    if (!current) return;
    try {
      const before = await changeCollections((names) => toggled(names, current.name, false));
      onSelect(null);
      notify(t.collectionDeleted(current.name), {
        label: common.undo,
        onAction: () => void restoreCollections(before).catch((error) => notify(writeErrorMessage(error))),
      });
    } catch (error) {
      notify(writeErrorMessage(error));
    }
  };

  return (
    <div className={styles.collections}>
      <M3eFilterChipSet
        aria-label={t.collections}
        onChange={(e) => {
          const value = (e.currentTarget as M3eFilterChipSetElement).value;
          onSelect(typeof value === "string" && value ? value : null);
        }}
      >
        {collections.map((c) => (
          <M3eFilterChip key={c.name} value={c.name} selected={current?.name === c.name}>
            <M3eIcon slot="icon" name="collections_bookmark" />
            {c.name}
            <span className="muted"> {c.count}</span>
          </M3eFilterChip>
        ))}
      </M3eFilterChipSet>
      {current && (
        <div className={styles.collectionActions}>
          <M3eButton variant="text" onClick={() => setRenaming(true)}>
            <M3eIcon slot="icon" name="edit" />
            {t.rename}
          </M3eButton>
          <M3eButton variant="text" onClick={() => void remove()}>
            <M3eIcon slot="icon" name="delete" />
            {t.deleteCollection}
          </M3eButton>
        </div>
      )}
      <NameDialog
        open={isRenaming}
        title={t.collectionNameTitle}
        label={t.collectionName}
        action={t.save}
        initial={current?.name ?? ""}
        maxLength={COLLECTION_MAX}
        onClose={() => setRenaming(false)}
        onSubmit={rename}
      />
    </div>
  );
}

export function CollectionSheet({
  bookIds,
  isOpen,
  onClose,
}: {
  bookIds: readonly number[];
  isOpen: boolean;
  onClose: () => void;
}) {
  const t = useT(SHELF);
  const books = useBooks();
  const chosen = (books ?? []).filter((b) => bookIds.includes(b.id));
  const inAll = (collection: string) => chosen.length > 0 && chosen.every((b) => isIn(b, collection));
  const inSome = (collection: string) => chosen.some((b) => isIn(b, collection));
  const [name, setName] = useState("");
  useCloseOnBack(isOpen, onClose);
  const collections = collectionsOf(books ?? []);

  const set = async (collection: string, on: boolean) => {
    try {
      await changeCollections((names) => toggled(names, collection, on), [...bookIds]);
    } catch (error) {
      notify(writeErrorMessage(error));
    }
  };

  const create = async () => {
    const clean = cleanName(name);
    if (!clean) return;
    await set(clean, true);
    setName("");
  };

  return (
    <M3eBottomSheet
      modal
      hideable
      handle
      handleLabel={t.swipeToClose}
      detents={["fit"]}
      open={isOpen}
      onClosed={onClose}
    >
      <h2 slot="header" className="title-large">
        {t.collections}
      </h2>
      {collections.length === 0 && <p className="body-medium muted">{t.collectionsEmpty}</p>}
      <M3eList className={styles.list}>
        {collections.map((c) => (
          <M3eListItem key={c.name}>
            <M3eCheckbox
              slot="leading"
              aria-label={c.name}
              checked={inAll(c.name)}
              indeterminate={!inAll(c.name) && inSome(c.name)}
              onChange={() => void set(c.name, !inAll(c.name))}
            />
            <span className="body-large">{c.name}</span>
            <span slot="supporting-text">{t.books(c.count)}</span>
          </M3eListItem>
        ))}
      </M3eList>
      <form
        className={styles.newCollection}
        onSubmit={(e) => {
          e.preventDefault();
          void create();
        }}
      >
        <M3eFormField variant="outlined" className={styles.field}>
          <label slot="label" htmlFor="new-collection">
            {t.newCollection}
          </label>
          <input
            id="new-collection"
            value={name}
            maxLength={COLLECTION_MAX}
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
