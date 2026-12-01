import { lazy, Suspense, useEffect, useRef } from "react";
import { useSettings } from "../lib/settings";
import { crossfade } from "../ui/morph";
import { opensOnWord } from "./resume";
import { Shell } from "./Shell";
import { applyColorScheme } from "./theme";

const Onboarding = lazy(() => import("./Onboarding").then((m) => ({ default: m.Onboarding })));

const STARTED_ON_WORD = opensOnWord(location.pathname);

export function App() {
  const theme = useSettings((s) => s.theme);
  const isOnboarded = useSettings((s) => s.onboarded);
  const uiLanguage = useSettings((s) => s.uiLanguage);

  useEffect(() => {
    document.documentElement.lang = uiLanguage;
  }, [uiLanguage]);

  const isFirstTheme = useRef(true);
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const resolveDark = () => theme === "dark" || (theme === "auto" && media.matches);
    const apply = () => applyColorScheme(resolveDark());

    if (isFirstTheme.current) apply();
    else crossfade(apply);
    isFirstTheme.current = false;
    if (theme !== "auto") return;
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [theme]);

  if (isOnboarded || STARTED_ON_WORD) return <Shell />;
  return (
    <Suspense fallback={null}>
      <Onboarding />
    </Suspense>
  );
}
