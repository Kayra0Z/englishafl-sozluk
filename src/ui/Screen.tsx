import { M3eAppBar } from "@m3e/react/app-bar";
import { M3eButton } from "@m3e/react/button";
import { M3eIcon } from "@m3e/react/icon";
import type { TooltipPosition } from "@m3e/web/tooltip";
import { Component, type ReactNode, type RefObject, useEffect, useId, useRef } from "react";
import { nav } from "../app/nav";
import { useScreen } from "../app/TabStack";
import { tOf, useT } from "../lib/i18n";
import { haptic, useIsCompact } from "../lib/platform";
import { IconButton } from "./IconButton";
import styles from "./Screen.module.css";
import { EmptyState } from "./Section";
import { COMMON } from "./strings";

interface ScreenProps {
  title?: ReactNode;

  pageTitle?: string;

  size?: "small" | "medium" | "large";

  actions?: ReactNode;

  leading?: ReactNode;

  fill?: boolean;

  header?: ReactNode;

  fab?: ReactNode;

  immersive?: { isChromeHidden: boolean; bottomBar?: ReactNode };

  enter?: boolean;

  scrollerRef?: RefObject<HTMLDivElement | null>;
  children: ReactNode;
}

export function SettingsButton({ tooltip = "below" }: { tooltip?: TooltipPosition }) {
  return (
    <IconButton
      label={useT(COMMON).settings}
      tooltip={tooltip}
      onClick={() => {
        haptic();
        nav.push("ayarlar");
      }}
    >
      <M3eIcon name="settings" />
    </IconButton>
  );
}

export function Screen({
  title,
  pageTitle,
  size = "small",
  actions,
  leading,
  fill,
  header,
  fab,
  immersive,
  scrollerRef,
  enter = true,
  children,
}: ScreenProps) {
  const { depth, tab, canGoBack, focusOnMount, isActive } = useScreen();
  const t = useT(COMMON);
  const isCompact = useIsCompact();
  const hasSettings = depth === 0 && isCompact;
  const scrollerId = `scroller-${useId().replace(/[^\w-]/g, "")}`;
  const scroller = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLSpanElement>(null);

  const docTitle = pageTitle ?? (typeof title === "string" && title.trim() ? title.trim() : undefined);
  useEffect(() => {
    if (!isActive || document.getElementById("print-root")) return;
    const next = docTitle ? `${docTitle} · EnglishAFL Sözlük` : "EnglishAFL Sözlük";
    document.title = next;
    return () => {
      if (!document.getElementById("print-root") && document.title === next) {
        document.title = "EnglishAFL Sözlük";
      }
    };
  }, [isActive, docTitle]);

  useEffect(() => {
    if (focusOnMount) titleRef.current?.focus({ preventScroll: true });
  }, [focusOnMount]);

  useEffect(
    () =>
      depth === 0
        ? nav.onReselect((t) => t === tab && scroller.current?.scrollTo({ top: 0, behavior: "smooth" }))
        : undefined,
    [depth, tab],
  );

  const appBar = title !== undefined && (
    <M3eAppBar
      htmlFor={immersive ? undefined : scrollerId}
      size={size}
      scrollBehavior={immersive ? undefined : size === "small" ? "elevate" : "compress"}
      className={styles.appBar}
    >
      {leading ??
        (canGoBack && (
          <IconButton slot="leading" label={t.back} onClick={() => nav.pop()}>
            <M3eIcon name="arrow_back" />
          </IconButton>
        ))}
      <span slot="title" ref={titleRef} tabIndex={-1} className={`serif ${styles.title}`}>
        {title}
      </span>
      {(actions || hasSettings) && (
        <span slot="trailing" className={styles.actions}>
          {actions}
          {hasSettings && <SettingsButton />}
        </span>
      )}
    </M3eAppBar>
  );

  const setScroller = (element: HTMLDivElement | null) => {
    scroller.current = element;
    if (scrollerRef) scrollerRef.current = element;
  };

  if (immersive) {
    const hidden = immersive.isChromeHidden ? "" : undefined;
    return (
      <div className={styles.screen}>
        <div id={scrollerId} ref={setScroller} className={styles.scroller}>
          {children}
        </div>
        <div className={styles.chromeTop} data-hidden={hidden} inert={immersive.isChromeHidden}>
          {appBar}
        </div>
        {immersive.bottomBar && (
          <div className={styles.chromeBottom} data-hidden={hidden} inert={immersive.isChromeHidden}>
            {immersive.bottomBar}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={styles.screen}>
      <div id={scrollerId} ref={setScroller} className={styles.scroller} data-fill={fill ? "" : undefined}>
        {appBar}
        {header}
        <div className={styles.body} data-enter={enter && !fill ? "" : undefined} data-has-fab={fab ? "" : undefined}>
          {children}
        </div>
      </div>
      {fab && <div className={styles.fab}>{fab}</div>}
    </div>
  );
}

const isChunkError = (error: unknown) =>
  error instanceof Error &&
  /dynamically imported module|Importing a module script failed|error loading/i.test(error.message);

export class ScreenErrorBoundary extends Component<{ children: ReactNode }, { error?: unknown }> {
  state: { error?: unknown } = {};

  static getDerivedStateFromError(error: unknown) {
    return { error };
  }

  render() {
    const { error } = this.state;
    if (error === undefined) return this.props.children;
    const isChunk = isChunkError(error);
    const t = tOf(COMMON);
    return (
      <Screen title="">
        <EmptyState
          icon={isChunk ? "cloud_off" : "error"}
          title={isChunk ? t.loadFailed : t.somethingWrong}
          description={isChunk ? t.checkConnection : t.unexpected}
        >
          <M3eButton
            variant="tonal"
            onClick={() => (isChunk ? location.reload() : this.setState({ error: undefined }))}
          >
            {t.retry}
          </M3eButton>
        </EmptyState>
      </Screen>
    );
  }
}
