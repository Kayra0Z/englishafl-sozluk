import { registerSW } from "virtual:pwa-register";
import { useSyncExternalStore } from "react";
import { tOf } from "./i18n";
import { useSettings } from "./settings";
import { LIB } from "./strings";

export function haptic(pattern: number | number[] = 8): void {
  if (!useSettings.getState().haptics) return;
  navigator.vibrate?.(pattern);
}

export function notify(
  message: string,
  action?: { label: string; onAction: () => void },
  { persistent = false }: { persistent?: boolean } = {},
): void {
  const closeLabel = tOf(LIB).close;
  void import("@m3e/web/snackbar").then(({ M3eSnackbar }) => {
    if (!action) {
      M3eSnackbar.open(message, persistent, { duration: persistent ? 0 : 3000, closeLabel });
      return;
    }
    M3eSnackbar.open(message, action.label, persistent, {
      duration: persistent ? 0 : 5000,
      closeLabel,
      actionCallback: action.onAction,
    });
  });
}

export function suppressBrowserMenus(): void {
  addEventListener("contextmenu", (e) => {
    if (e.defaultPrevented) return;
    const useful = e
      .composedPath()
      .some((n) => n instanceof Element && n.matches("a[href], input, textarea, [contenteditable]"));
    if (useful || getSelection()?.toString()) return;
    e.preventDefault();
  });
}

export function saveFile(name: string, contents: string | Blob, type: string): void {
  const url = URL.createObjectURL(contents instanceof Blob ? contents : new Blob([contents], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    notify(tOf(LIB).copied);
  } catch {
    notify(tOf(LIB).copyFailed);
  }
}

export const hasSelectionSearchPanel = () =>
  /Android/.test(navigator.userAgent) && !matchMedia("(display-mode: standalone)").matches;

export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mql = matchMedia(query);
      mql.addEventListener("change", onChange);
      return () => mql.removeEventListener("change", onChange);
    },
    () => matchMedia(query).matches,
  );
}

export const useIsCompact = () => !useMediaQuery("(min-width: 600px)");
export const useIsExpanded = () => useMediaQuery("(min-width: 840px)");
export const useIsLarge = () => useMediaQuery("(min-width: 1200px)");

export const useHasMouse = () => useMediaQuery("(hover: hover) and (pointer: fine)");

const onConnection = (changed: () => void) => {
  addEventListener("online", changed);
  addEventListener("offline", changed);
  return () => {
    removeEventListener("online", changed);
    removeEventListener("offline", changed);
  };
};

export const useIsOnline = () =>
  useSyncExternalStore(
    onConnection,
    () => navigator.onLine,
    () => true,
  );

export function watchConnection(): void {
  addEventListener("offline", () => notify(tOf(LIB).offline, undefined, { persistent: true }));
  addEventListener("online", () => notify(tOf(LIB).online));
}

const UPDATE_CHECK_INTERVAL = 60 * 60 * 1000;

export function watchForUpdates(): void {
  const update = registerSW({
    onNeedRefresh() {
      const t = tOf(LIB);
      notify(t.updateReady, { label: t.reload, onAction: () => void update(true) }, { persistent: true });
    },
    onRegisteredSW(_url, registration) {
      if (registration) setInterval(() => void registration.update().catch(() => undefined), UPDATE_CHECK_INTERVAL);
    },
  });
}
