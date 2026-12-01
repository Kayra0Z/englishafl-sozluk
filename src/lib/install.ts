import { create } from "zustand";
import { requestPersistence } from "./db";
import { useSettings } from "./settings";

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export type InstallMethod = "prompt" | "ios";

interface InstallState {
  deferred?: BeforeInstallPromptEvent;
  isInstalled: boolean;

  isOpen: boolean;
}

const isStandalone = () =>
  matchMedia("(display-mode: standalone)").matches || ("standalone" in navigator && navigator.standalone === true);

const isIosSafari = () => {
  const ua = navigator.userAgent;
  const isIos = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return isIos && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
};

export const useInstall = create<InstallState>(() => ({ isInstalled: isStandalone(), isOpen: false }));

addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  useInstall.setState({ deferred: e as BeforeInstallPromptEvent });
});

addEventListener("appinstalled", () => {
  useInstall.setState({ isInstalled: true, isOpen: false, deferred: undefined });
  void requestPersistence();
});

export function useInstallMethod(): InstallMethod | null {
  const deferred = useInstall((s) => s.deferred);
  const isInstalled = useInstall((s) => s.isInstalled);
  if (isInstalled) return null;
  if (deferred) return "prompt";
  return isIosSafari() ? "ios" : null;
}

const DAY = 24 * 60 * 60 * 1000;
export const INSTALL_BACKOFF = 14 * DAY;
export const INSTALL_MAX_DISMISSALS = 3;

export function shouldOfferInstall(
  {
    visits,
    installDismissals,
    installDismissedAt,
  }: { visits: number; installDismissals: number; installDismissedAt: number },
  now: number,
): boolean {
  return visits >= 2 && installDismissals < INSTALL_MAX_DISMISSALS && now - installDismissedAt >= INSTALL_BACKOFF;
}

export function recordVisit(): void {
  const { visits, set } = useSettings.getState();
  set("visits", visits + 1);
}

export function offerInstall(): void {
  const { isInstalled, isOpen, deferred } = useInstall.getState();
  if (isInstalled || isOpen || (!deferred && !isIosSafari())) return;
  if (!shouldOfferInstall(useSettings.getState(), Date.now())) return;
  useInstall.setState({ isOpen: true });
}

export const openInstall = () => useInstall.setState({ isOpen: true });

function recordDismissal() {
  const { installDismissals, set } = useSettings.getState();
  set("installDismissals", installDismissals + 1);
  set("installDismissedAt", Date.now());
}

export function dismissInstall(): void {
  if (!useInstall.getState().isOpen) return;
  recordDismissal();
  useInstall.setState({ isOpen: false });
}

export async function install(): Promise<boolean> {
  const { deferred } = useInstall.getState();
  if (!deferred) return false;
  useInstall.setState({ isOpen: false, deferred: undefined });
  await deferred.prompt();
  const { outcome } = await deferred.userChoice;
  if (outcome === "dismissed") recordDismissal();
  return outcome === "accepted";
}
