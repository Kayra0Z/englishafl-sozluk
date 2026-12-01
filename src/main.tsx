import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/source-serif-4/opsz.css";
import "@fontsource-variable/source-serif-4/opsz-italic.css";
import "./styles/m3e-theme.css";
import "./styles/tokens.css";
import "./styles/typography.css";
import "./styles/global.css";
import { App } from "./app/App";
import { applyColorScheme } from "./app/theme";
import { db } from "./lib/db";
import { tOf } from "./lib/i18n";
import { recordVisit } from "./lib/install";
import { notify, suppressBrowserMenus, watchConnection, watchForUpdates } from "./lib/platform";
import { useSettings } from "./lib/settings";
import { LIB } from "./lib/strings";

const { theme } = useSettings.getState();
applyColorScheme(theme === "dark" || (theme === "auto" && matchMedia("(prefers-color-scheme: dark)").matches));

recordVisit();
watchConnection();
suppressBrowserMenus();
watchForUpdates();
if (new URLSearchParams(location.search).get("ac") === "paylasim" || "launchQueue" in window) {
  void import("./features/oku/launch").then((m) => m.handleLaunch());
}

db.on("versionchange", () => {
  const t = tOf(LIB);
  notify(t.updatedElsewhere, { label: t.reload, onAction: () => location.reload() }, { persistent: true });
});

const root = document.getElementById("root");
if (!root) throw new Error("#root is missing from index.html");

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
