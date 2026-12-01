import { M3eDivider } from "@m3e/react/divider";
import { createContext, Suspense, use, useRef, useState } from "react";
import { useT } from "../lib/i18n";
import { useIsExpanded, useIsLarge } from "../lib/platform";
import { ScreenErrorBoundary } from "../ui/Screen";
import { EmptyState } from "../ui/Section";
import { nav, type RouteToken, type StackEntry, type TabId, useNav } from "./nav";
import { IMMERSIVE, PANES, ROOTS, SCREENS } from "./routes";
import { SHELL } from "./strings";
import styles from "./TabStack.module.css";
import { useEdgeBack } from "./useEdgeBack";

interface ScreenInfo {
  tab: TabId;
  entry: StackEntry;

  depth: number;

  isActive: boolean;

  canGoBack: boolean;

  child?: StackEntry;

  focusOnMount: boolean;
}

const ScreenContext = createContext<ScreenInfo | null>(null);

export function useScreen(): ScreenInfo {
  const info = use(ScreenContext);
  if (!info) throw new Error("useScreen must be used inside a TabStack screen");
  return info;
}

export function usePush() {
  const { depth } = useScreen();
  return (route: RouteToken, ...params: string[]) => nav.pushFrom(depth, route, ...params);
}

function paneCount(tab: TabId, stack: StackEntry[], isExpanded: boolean, isLarge: boolean): number {
  const { max, middle } = PANES[tab];
  const top = stack.at(-1)?.route;
  if (!isExpanded || max === 1) return 1;
  if (top !== undefined && top !== "root" && IMMERSIVE.has(top)) return 1;
  return max === 3 && isLarge && stack[1]?.route === middle ? 3 : 2;
}

type Anim = "push-in" | "push-out" | "pop-in" | "pop-out" | "dissolve-in" | "dissolve-out";
type Motion = { inKey?: string; inAnim?: Anim; outKey?: string; outAnim?: Anim } | null;
type Layer = { entry: StackEntry; depth: number };

export function TabStack({ tab, active }: { tab: TabId; active: boolean }) {
  const stack = useNav((s) => s.stacks[tab]);
  const direction = useNav((s) => s.direction);
  const isExpanded = useIsExpanded();
  const isLarge = useIsLarge();
  const panes = paneCount(tab, stack, isExpanded, isLarge);
  const paneOf = (depth: number) => Math.min(depth, panes - 1);

  const [previous, setPrevious] = useState({ stack, panes });
  const [leaving, setLeaving] = useState<Layer[]>([]);
  const [motion, setMotion] = useState<Motion>(null);

  if (stack !== previous.stack || panes !== previous.panes) {
    const keys = new Set(stack.map((e) => e.key));
    const removed = previous.stack.map((entry, depth) => ({ entry, depth })).filter((l) => !keys.has(l.entry.key));
    const newTop = stack[stack.length - 1];
    const oldTop = previous.stack[previous.stack.length - 1];
    const topDepth = stack.length - 1;
    let nextMotion: Motion = null;
    let nextLeaving: Layer[] = [];

    if (!active || direction === "none" || panes !== previous.panes) {
    } else if (panes === 1) {
      if (direction === "pop") {
        const outgoing = removed[removed.length - 1];
        nextMotion = { inKey: newTop?.key, inAnim: "pop-in", outKey: outgoing?.entry.key, outAnim: "pop-out" };
        nextLeaving = outgoing ? [outgoing] : [];
      } else {
        nextMotion = { inKey: newTop?.key, inAnim: "push-in", outKey: oldTop?.key, outAnim: "push-out" };
      }
    } else if (direction === "push") {
      const covered = paneOf(previous.stack.length - 1) === paneOf(topDepth) ? oldTop?.key : undefined;
      nextMotion = { inKey: newTop?.key, inAnim: "dissolve-in", outKey: covered, outAnim: "dissolve-out" };
    } else {
      const outgoing = direction === "pop" ? removed[removed.length - 1] : removed.find((l) => l.depth === topDepth);
      const revealed =
        direction === "replace" || (outgoing !== undefined && paneOf(outgoing.depth) === paneOf(topDepth));
      nextMotion = {
        inKey: revealed ? newTop?.key : undefined,
        inAnim: "dissolve-in",
        outKey: outgoing?.entry.key,
        outAnim: "dissolve-out",
      };
      nextLeaving = outgoing ? [outgoing] : [];
    }
    setMotion(nextMotion);
    setLeaving(nextLeaving);
    setPrevious({ stack, panes });
  }

  const topDepth = stack.length - 1;
  const topRoute = stack[topDepth]?.route;
  const tabElement = useRef<HTMLDivElement>(null);

  useEdgeBack(
    tabElement,
    active && panes === 1 && topDepth > 0 && !(topRoute && topRoute !== "root" && IMMERSIVE.has(topRoute)),
  );
  const finish = (key: string) => {
    setLeaving((list) => list.filter((l) => l.entry.key !== key));
    setMotion((m) => (m && (m.inKey === key || m.outKey === key) ? null : m));
  };

  const layers = [
    ...stack.map((entry, depth) => ({
      entry,
      depth,
      role: depth === topDepth || paneOf(depth) < panes - 1 ? "top" : "below",
    })),
    ...leaving.map((l) => ({ ...l, role: "leaving" })),
  ];
  const emptyPane = stack.length < panes ? PANES[tab].empty[stack.length - 1] : undefined;
  const t = useT(SHELL);

  return (
    <div ref={tabElement} className={styles.tab} data-active={active} data-panes={panes} inert={!active}>
      {layers.map(({ entry, depth, role }) => {
        const anim =
          motion?.inKey === entry.key ? motion.inAnim : motion?.outKey === entry.key ? motion.outAnim : undefined;
        const Component = entry.route === "root" ? ROOTS[tab] : SCREENS[entry.route];
        const pane = paneOf(depth);
        const info: ScreenInfo = {
          tab,
          entry,
          depth,
          isActive: active && role === "top",
          canGoBack: depth > panes - 1,
          child: pane < panes - 1 ? stack[depth + 1] : undefined,
          focusOnMount: depth === topDepth && (direction === "push" || direction === "replace"),
        };
        return (
          <section
            key={entry.key}
            className={styles.layer}
            style={{ gridColumn: 2 * pane + 1 }}
            data-role={role}
            data-anim={anim}
            inert={role !== "top"}
            onAnimationEnd={(e) =>
              e.target === e.currentTarget && !e.animationName.includes("fade") && finish(entry.key)
            }
          >
            <ScreenContext value={info}>
              <ScreenErrorBoundary>
                <Suspense fallback={null}>
                  <Component params={entry.params} />
                </Suspense>
              </ScreenErrorBoundary>
            </ScreenContext>
          </section>
        );
      })}
      {panes > 1 && <M3eDivider vertical className={styles.divider} style={{ gridColumn: 2 }} />}
      {panes > 2 && <M3eDivider vertical className={styles.divider} style={{ gridColumn: 4 }} />}
      {emptyPane && (
        <div className={styles.empty} style={{ gridColumn: 2 * panes - 1 }}>
          <EmptyState icon={emptyPane.icon} {...emptyPane.text(t)} />
        </div>
      )}
    </div>
  );
}
