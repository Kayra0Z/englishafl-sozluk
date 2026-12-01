import { useEffect, useEffectEvent } from "react";
import { create } from "zustand";
import { BOOT_SPACE } from "../lib/modes";
import { resumePath } from "./resume";

export const TABS = ["sozluk", "listeler", "oku"] as const;
export type TabId = (typeof TABS)[number];

export const ROUTES = {
  kelime: 1,
  de: 1,
  liste: 1,
  calis: 1,
  yazim: 1,
  kitap: 1,
  bilgi: 1,
  notlar: 0,
  ayarlar: 0,
  ayar: 1,
} as const;
export type RouteToken = keyof typeof ROUTES;

export const WORD_ROUTE: "kelime" | "de" = BOOT_SPACE === "de" ? "de" : "kelime";

export const isWordRoute = (route: RouteToken | "root" | undefined) => route === "kelime" || route === "de";

export interface StackEntry {
  key: string;
  route: RouteToken | "root";
  params: string[];
}

export type NavDirection = "push" | "pop" | "replace" | "none";

interface NavState {
  tab: TabId;
  stacks: Record<TabId, StackEntry[]>;

  direction: NavDirection;
}

const isTab = (s: string | undefined): s is TabId => TABS.includes(s as TabId);
const rootOf = (tab: TabId): StackEntry => ({ key: `/${tab}`, route: "root", params: [] });
const top = (stack: StackEntry[]) => stack[stack.length - 1] ?? rootOf("sozluk");

function child(parent: StackEntry, route: RouteToken, params: string[]): StackEntry {
  const path = [route, ...params].map(encodeURIComponent).join("/");
  return { key: `${parent.key}/${path}`, route, params };
}

function parse(pathname: string): { tab: TabId; stack: StackEntry[] } {
  const segments = pathname
    .split("/")
    .filter(Boolean)
    .map((s) => {
      try {
        return decodeURIComponent(s);
      } catch {
        return s;
      }
    });

  if (!isTab(segments[0]) && segments[0] && segments[0] in ROUTES) segments.unshift("sozluk");
  const first = segments[0];
  if (!isTab(first)) return { tab: "sozluk", stack: [rootOf("sozluk")] };

  const stack = [rootOf(first)];
  let i = 1;
  while (i < segments.length) {
    const token = segments[i] as RouteToken;
    const arity = ROUTES[token];
    if (arity === undefined) break;
    const params = segments.slice(i + 1, i + 1 + arity);
    if (params.length < arity) break;
    stack.push(child(top(stack), token, params));
    i += 1 + arity;
  }
  return { tab: first, stack };
}

interface HistoryState {
  parent?: string;
  overlay?: number;
}

const overlays: { close: () => void }[] = [];
let isBackPending = false;

let isQuietPop = false;
const queued: (() => void)[] = [];

function whenSettled(fn: () => void) {
  if (isBackPending) queued.push(fn);
  else fn();
}

function goBack() {
  isBackPending = true;
  history.back();
}

function takeOverlayEntry(): boolean {
  overlays.length = 0;
  return (history.state as HistoryState | null)?.overlay !== undefined;
}

function trackOverlay(close: () => void): () => void {
  const overlay = { close };
  whenSettled(() => {
    overlays.push(overlay);
    history.pushState({ overlay: overlays.length } satisfies HistoryState, "", location.href);
  });
  return () =>
    whenSettled(() => {
      const index = overlays.indexOf(overlay);
      if (index === -1) return;
      overlays.splice(index, 1);
      goBack();
    });
}

export function useCloseOnBack(isOpen: boolean, onBack: () => void) {
  const close = useEffectEvent(onBack);
  useEffect(() => {
    if (!isOpen) return;
    return trackOverlay(() => close());
  }, [isOpen]);
}

const initial = parse(resumePath() ?? location.pathname);

export const useNav = create<NavState>(() => ({
  tab: initial.tab,
  stacks: {
    ...(Object.fromEntries(TABS.map((t) => [t, [rootOf(t)]])) as Record<TabId, StackEntry[]>),
    [initial.tab]: initial.stack,
  },
  direction: "none",
}));

if (location.pathname !== top(initial.stack).key) history.replaceState({}, "", top(initial.stack).key);

const activeStack = () => {
  const { tab, stacks } = useNav.getState();
  return stacks[tab];
};

function setStack(stack: StackEntry[], direction: NavDirection) {
  const quiet = takeQuietPop(direction);
  useNav.setState((s) => ({ stacks: { ...s.stacks, [s.tab]: stack }, direction: quiet }));
}

function takeQuietPop(direction: NavDirection): NavDirection {
  const quiet = isQuietPop && direction === "pop" ? "none" : direction;
  isQuietPop = false;
  return quiet;
}

const reselectListeners = new Set<(tab: TabId) => void>();

export const nav = {
  push(route: RouteToken, ...params: string[]) {
    whenSettled(() => {
      const stack = activeStack();
      const parent = top(stack);

      if (parent.route === route && parent.params.join("/") === params.join("/")) return;
      const entry = child(parent, route, params);
      const state = { parent: parent.key } satisfies HistoryState;
      if (takeOverlayEntry()) history.replaceState(state, "", entry.key);
      else history.pushState(state, "", entry.key);
      setStack([...stack, entry], "push");
    });
  },

  pushFrom(depth: number, route: RouteToken, ...params: string[]) {
    whenSettled(() => {
      const stack = activeStack();
      const source = stack[depth];
      if (!source) return;
      if (depth >= stack.length - 1) {
        nav.push(route, ...params);
        return;
      }
      const created = child(source, route, params);
      const current = stack[depth + 1];
      if (current?.key === created.key && stack.length === depth + 2) return;
      takeOverlayEntry();

      const state = history.state as HistoryState | null;
      history.replaceState(
        state?.parent === source.key ? ({ parent: source.key } satisfies HistoryState) : {},
        "",
        created.key,
      );
      setStack([...stack.slice(0, depth + 1), current?.key === created.key ? current : created], "replace");
    });
  },

  pop() {
    whenSettled(() => {
      const stack = activeStack();
      const parent = stack[stack.length - 2];
      if (!parent) {
        isQuietPop = false;
        return;
      }
      takeOverlayEntry();
      const state = history.state as HistoryState | null;
      if (state?.parent === parent.key) {
        goBack();
        return;
      }

      history.replaceState({}, "", parent.key);
      setStack(stack.slice(0, -1), "pop");
    });
  },

  back({ quiet = false }: { quiet?: boolean } = {}) {
    if (overlays.length > 0) {
      whenSettled(goBack);
      return;
    }
    isQuietPop = quiet;
    nav.pop();
  },

  hasOverlay: () => overlays.length > 0,

  popToRoot() {
    whenSettled(() => {
      const stack = activeStack();
      const root = stack[0];
      if (stack.length < 2 || !root) return;
      takeOverlayEntry();
      history.replaceState({}, "", root.key);
      setStack([root], "pop");
    });
  },

  switchTab(tab: TabId) {
    whenSettled(() => {
      const state = useNav.getState();
      if (tab === state.tab) {
        if (state.stacks[tab].length > 1) nav.popToRoot();
        else for (const listener of reselectListeners) listener(tab);
        return;
      }
      takeOverlayEntry();
      history.replaceState({}, "", top(state.stacks[tab]).key);
      useNav.setState({ tab, direction: "none" });
    });
  },

  onReselect(fn: (tab: TabId) => void) {
    reselectListeners.add(fn);
    return () => void reselectListeners.delete(fn);
  },
};

addEventListener("popstate", () => {
  isBackPending = false;

  const depth = (history.state as HistoryState | null)?.overlay ?? 0;
  while (overlays.length > depth) overlays.pop()?.close();

  const { tab, stack } = parse(location.pathname);
  const state = useNav.getState();
  const previous = state.stacks[tab];

  const merged = stack.map((entry, i) => {
    const existing = previous[i];
    return existing?.key === entry.key ? existing : entry;
  });
  const isSame = tab === state.tab && merged.length === previous.length && merged.every((e, i) => e === previous[i]);
  if (!isSame) {
    const direction: NavDirection =
      tab !== state.tab
        ? "none"
        : merged.length < previous.length
          ? "pop"
          : merged.length > previous.length
            ? "push"
            : "none";
    useNav.setState({ tab, stacks: { ...state.stacks, [tab]: merged }, direction: takeQuietPop(direction) });
  }

  while (!isBackPending && queued.length > 0) queued.shift()?.();
});
