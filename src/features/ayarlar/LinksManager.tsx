import { M3eButton } from "@m3e/react/button";
import { M3eDialog } from "@m3e/react/dialog";
import { M3eFormField } from "@m3e/react/form-field";
import { M3eIcon } from "@m3e/react/icon";
import { M3eIconButton } from "@m3e/react/icon-button";
import { M3eList, M3eListItem } from "@m3e/react/list";
import { M3eSwipeReveal } from "@m3e/react/swipe-reveal";
import { M3eSwitch } from "@m3e/react/switch";
import type { M3eSwitchElement } from "@m3e/web/switch";
import { Fragment, useState } from "react";
import { useCloseOnBack } from "../../app/nav";
import { useT } from "../../lib/i18n";
import { useMode } from "../../lib/modes";
import { notify, useHasMouse } from "../../lib/platform";
import { useSettings } from "../../lib/settings";
import { IconButton } from "../../ui/IconButton";
import { Section } from "../../ui/Section";
import { COMMON } from "../../ui/strings";
import { useDragReorder } from "../../ui/useDragReorder";
import { isBuiltIn, linkUrl, type QuickLink, suggestedLinks, toTemplate, useAllLinks } from "../sozluk/quickLinks";
import styles from "./SettingsScreen.module.css";
import { SETTINGS } from "./strings";

const host = (link: QuickLink) => {
  try {
    return new URL(link.template.replaceAll("{q}", "x")).hostname.replace(/^www\./, "");
  } catch {
    return link.template;
  }
};

export function LinksManager() {
  const t = useT(SETTINGS);
  const common = useT(COMMON);
  const links = useAllLinks();
  const hidden = useSettings((s) => s.linkHidden);
  const custom = useSettings((s) => s.customLinks);
  const set = useSettings((s) => s.set);
  const hasMouse = useHasMouse();
  const [isAdding, setAdding] = useState(false);
  const order = links.map((l) => l.id);
  const mode = useMode();
  const suggestions = suggestedLinks(mode).filter((l) => !order.includes(l.id));

  const move = (id: string, by: number) => {
    const from = order.indexOf(id);
    const to = Math.min(Math.max(from + by, 0), order.length - 1);
    if (from === -1 || from === to) return false;
    const next = [...order];
    next.splice(to, 0, ...next.splice(from, 1));
    set("linkOrder", next);
    return true;
  };

  const remove = (link: QuickLink) => {
    const before = { order, custom };
    set(
      "linkOrder",
      order.filter((id) => id !== link.id),
    );
    set(
      "customLinks",
      custom.filter((l) => l.id !== link.id),
    );
    notify(t.linkRemoved(link.label), {
      label: common.undo,
      onAction: () => {
        set("linkOrder", before.order);
        set("customLinks", before.custom);
      },
    });
  };

  return (
    <>
      <Section title={t.yourLinks}>
        <p className={`body-medium muted ${styles.hint}`}>{t.linksHint}</p>
        <M3eList className={styles.list}>
          {links.map((link) => {
            const row = (
              <LinkRow
                key={link.id}
                link={link}
                isOn={link.isOn}
                onToggle={(on) => set("linkHidden", on ? hidden.filter((id) => id !== link.id) : [...hidden, link.id])}
                onMove={(by) => move(link.id, by)}
                onRemove={!isBuiltIn(mode, link.id) && hasMouse ? () => remove(link) : undefined}
              />
            );

            return isBuiltIn(mode, link.id) || hasMouse ? (
              <Fragment key={link.id}>{row}</Fragment>
            ) : (
              <M3eSwipeReveal key={link.id} dismissible="trailing" onDismissed={() => remove(link)}>
                <span slot="trailing" className={styles.swipeAction} aria-hidden="true">
                  <M3eIcon name="delete" />
                </span>
                {row}
              </M3eSwipeReveal>
            );
          })}
        </M3eList>
        <M3eButton variant="tonal" className={styles.addLink} onClick={() => setAdding(true)}>
          <M3eIcon slot="icon" name="add_link" />
          {t.addLink}
        </M3eButton>
      </Section>

      {suggestions.length > 0 && (
        <Section title={t.suggested}>
          <M3eList className={styles.list}>
            {suggestions.map((link) => (
              <M3eListItem key={link.id}>
                {link.label}
                <span slot="supporting-text">{host(link)}</span>
                <IconButton
                  slot="trailing"
                  label={`${link.label} ekle`}
                  onClick={() => set("linkOrder", [...order, link.id])}
                >
                  <M3eIcon name="add" />
                </IconButton>
              </M3eListItem>
            ))}
          </M3eList>
        </Section>
      )}

      <AddLinkDialog
        open={isAdding}
        onClose={() => setAdding(false)}
        onAdd={(link) => {
          set("customLinks", [...custom, link]);
          set("linkOrder", [...order, link.id]);
          setAdding(false);
          notify(t.linkAdded(link.label));
        }}
      />
    </>
  );
}

function LinkRow({
  link,
  isOn,
  onToggle,
  onMove,
  onRemove,
}: {
  link: QuickLink;
  isOn: boolean;
  onToggle: (on: boolean) => void;
  onMove: (by: number) => boolean;
  onRemove?: () => void;
}) {
  const t = useT(SETTINGS);
  const { offset, isDragging, handle } = useDragReorder({ onMove: (by) => onMove(by) });

  return (
    <M3eListItem
      className={styles.linkRow}
      data-dragging={isDragging ? "" : undefined}
      style={{ translate: `0 ${offset}px` }}
    >
      <M3eIconButton slot="leading" aria-label={t.reorder(link.label)} className={styles.handle} {...handle}>
        <M3eIcon name="drag_indicator" />
      </M3eIconButton>
      {link.label}
      <span slot="supporting-text">{host(link)}</span>
      <span slot="trailing" className={styles.linkActions}>
        {onRemove && (
          <IconButton label={t.removeLink(link.label)} onClick={onRemove}>
            <M3eIcon name="delete" />
          </IconButton>
        )}
        <M3eSwitch
          aria-label={link.label}
          checked={isOn}
          onChange={(e) => onToggle((e.currentTarget as M3eSwitchElement).checked)}
        />
      </span>
    </M3eListItem>
  );
}

function AddLinkDialog({
  open,
  onClose,
  onAdd,
}: {
  open: boolean;
  onClose: () => void;
  onAdd: (link: QuickLink) => void;
}) {
  const t = useT(SETTINGS);
  const [label, setLabel] = useState("");
  const [address, setAddress] = useState("");
  useCloseOnBack(open, onClose);
  const result = address.trim() ? toTemplate(address) : undefined;
  const canAdd = label.trim() !== "" && result?.ok === true;

  const add = () => {
    if (!canAdd || !result?.ok) return;
    onAdd({ id: `custom-${Date.now()}`, label: label.trim(), template: result.template });
    setLabel("");
    setAddress("");
  };

  return (
    <M3eDialog open={open} onClosed={onClose} className={styles.dialog}>
      <span slot="header">{t.addLink}</span>
      <form
        id="add-link"
        className={styles.dialogBody}
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <p className="body-medium muted">
          {t.addLinkHelpBefore} <strong>example</strong> {t.addLinkHelpAfter}
        </p>
        <M3eFormField variant="outlined" className={styles.field}>
          <label slot="label" htmlFor="link-label">
            {t.name}
          </label>
          <input
            id="link-label"
            value={label}
            maxLength={30}
            autoComplete="off"
            onChange={(e) => setLabel(e.target.value)}
          />
        </M3eFormField>
        <M3eFormField variant="outlined" className={styles.field}>
          <label slot="label" htmlFor="link-address">
            {t.address}
          </label>
          <input
            id="link-address"
            type="url"
            inputMode="url"
            value={address}
            autoComplete="off"
            spellCheck={false}
            placeholder="https://…/example"
            onChange={(e) => setAddress(e.target.value)}
          />
          {result && (
            <span slot="hint" className={result.ok ? undefined : styles.error}>
              {result.ok ? t.example(linkUrl({ id: "", label: "", template: result.template }, "run")) : result.message}
            </span>
          )}
        </M3eFormField>
      </form>
      <div slot="actions">
        <M3eButton variant="text" onClick={onClose}>
          {t.cancel}
        </M3eButton>
        <M3eButton variant="text" disabled={!canAdd} onClick={add}>
          {t.add}
        </M3eButton>
      </div>
    </M3eDialog>
  );
}
