import { M3eBadge } from "@m3e/react/badge";
import { M3eIcon } from "@m3e/react/icon";
import { M3eNavBar, M3eNavItem } from "@m3e/react/nav-bar";
import { M3eNavRail } from "@m3e/react/nav-rail";
import { lazy, Suspense, useEffect, useState } from "react";
import { useStudyDayEnd } from "../features/listeler/useStudyDay";
import { useDueCount } from "../lib/db";
import { useT } from "../lib/i18n";
import { useInstall } from "../lib/install";
import { haptic, useIsCompact } from "../lib/platform";
import { useListPicker } from "../ui/listPicker";
import { usePeek } from "../ui/peek";
import { SettingsButton } from "../ui/Screen";
import { nav, TABS, type TabId, useNav } from "./nav";
import { IMMERSIVE } from "./routes";
import styles from "./Shell.module.css";
import { SHELL } from "./strings";
import { TabStack } from "./TabStack";

const WordPeek = lazy(() => import("../features/sozluk/WordPeek").then((m) => ({ default: m.WordPeek })));
const InstallSheet = lazy(() => import("./InstallSheet").then((m) => ({ default: m.InstallSheet })));
const ListPicker = lazy(() => import("../features/listeler/ListPicker").then((m) => ({ default: m.ListPicker })));

const TAB_ICONS: Record<TabId, string> = { sozluk: "dictionary", listeler: "bookmarks", oku: "auto_stories" };

export function Shell() {
  const tab = useNav((s) => s.tab);
  const isCompact = useIsCompact();
  const isImmersive = useNav((s) => {
    const route = s.stacks[s.tab].at(-1)?.route;
    return route !== undefined && route !== "root" && IMMERSIVE.has(route);
  });
  const hasPeeked = usePeek((s) => s.word !== "");
  const [hasOfferedInstall, setOfferedInstall] = useState(false);
  const isInstallOpen = useInstall((s) => s.isOpen);
  if (isInstallOpen && !hasOfferedInstall) setOfferedInstall(true);
  const hasPickedList = useListPicker((s) => s.word !== "");
  const dueCount = useDueCount(useStudyDayEnd());

  useEffect(() => {
    if (dueCount === undefined || !("setAppBadge" in navigator)) return;
    void (dueCount > 0 ? navigator.setAppBadge(dueCount) : navigator.clearAppBadge()).catch(() => undefined);
  }, [dueCount]);

  const [visited, setVisited] = useState<ReadonlySet<TabId>>(() => new Set([tab]));
  if (!visited.has(tab)) setVisited(new Set(visited).add(tab));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || usePeek.getState().isOpen) return;
      if (document.querySelector("m3e-dialog[open], m3e-bottom-sheet[open], m3e-menu[open], dialog[open]")) return;
      nav.pop();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);

  const t = useT(SHELL);
  const items = TABS.map((id) => {
    const badge = id === "listeler" && (dueCount ?? 0) > 0 && (
      <M3eBadge className={styles.badge} aria-label={t.due(dueCount ?? 0)}>
        {(dueCount ?? 0) > 99 ? "99+" : dueCount}
      </M3eBadge>
    );
    return (
      <M3eNavItem
        key={id}
        selected={id === tab}
        onClick={() => {
          haptic();
          nav.switchTab(id);
        }}
      >
        <span slot="icon" className={styles.icon}>
          <M3eIcon name={TAB_ICONS[id]} />
          {badge}
        </span>
        <span slot="selected-icon" className={styles.icon}>
          <M3eIcon name={TAB_ICONS[id]} filled />
          {badge}
        </span>
        {t.tabs[id]}
      </M3eNavItem>
    );
  });

  return (
    <div className={styles.shell} data-compact={isCompact} data-immersive={isImmersive}>
      {!isCompact && !isImmersive && (
        <div className={styles.rail}>
          <div className={styles.brand}>
            <img className={styles.brandIcon} src="/icon-192.png" alt="" width={40} height={40} />
            <p className={`title-small serif ${styles.wordmark}`}>
              EnglishAFL
              <span className="accent">Sözlük</span>
            </p>
          </div>
          <M3eNavRail className={styles.railItems} mode="compact">
            {items}
          </M3eNavRail>
          <div className={styles.railFooter}>
            <SettingsButton tooltip="after" />
          </div>
        </div>
      )}
      <main className={styles.content}>
        {TABS.filter((id) => visited.has(id)).map((id) => (
          <TabStack key={id} tab={id} active={id === tab} />
        ))}
        {hasOfferedInstall && (
          <Suspense fallback={null}>
            <InstallSheet />
          </Suspense>
        )}
        {hasPickedList && (
          <Suspense fallback={null}>
            <ListPicker />
          </Suspense>
        )}
        {hasPeeked && (
          <Suspense fallback={null}>
            <WordPeek />
          </Suspense>
        )}
      </main>
      {isCompact && !isImmersive && (
        <div className={styles.bar}>
          <M3eNavBar>{items}</M3eNavBar>
        </div>
      )}
    </div>
  );
}
