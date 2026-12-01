import { M3eButton } from "@m3e/react/button";
import { M3eFormField } from "@m3e/react/form-field";
import { M3eIcon } from "@m3e/react/icon";
import { M3eList, M3eListAction } from "@m3e/react/list";
import { useState } from "react";
import { tOf, useT } from "../../lib/i18n";
import { useSettings } from "../../lib/settings";
import { Choice } from "../../ui/Choice";
import { Section } from "../../ui/Section";
import { askAs, OWN_PROVIDERS, ownKeyFor, ownProvider } from "../ai/own";
import { DeviceTranslation } from "./DeviceTranslation";
import styles from "./SettingsScreen.module.css";
import { SETTINGS } from "./strings";

type Trial = { status: "idle" } | { status: "running" } | { status: "ok" } | { status: "failed"; message: string };

export function AiSettings() {
  const t = useT(SETTINGS);
  const aiMode = useSettings((s) => s.aiMode);
  const aiProvider = useSettings((s) => s.aiProvider);
  const aiKeys = useSettings((s) => s.aiKeys);
  const aiModels = useSettings((s) => s.aiModels);
  const oldKey = useSettings((s) => s.aiKey);
  const set = useSettings((s) => s.set);
  const [trial, setTrial] = useState<Trial>({ status: "idle" });
  const provider = ownProvider(aiProvider);
  const key = ownKeyFor({ aiMode, aiProvider, aiKeys, aiModels, aiKey: oldKey }, provider.id);

  const change = (apply: () => void) => {
    apply();
    setTrial({ status: "idle" });
  };

  const tryKey = async () => {
    const as = askAs();
    if (aiMode === "byok" && !as.own) return;
    setTrial({ status: "running" });
    try {
      const { ask, askErrorMessage } = await import("../ai/client");
      const answer = await ask("translate", { text: "Good morning.", from: "en", to: "tr" }, as);
      setTrial(answer.ok ? { status: "ok" } : { status: "failed", message: askErrorMessage(answer.error) });
    } catch {
      setTrial({ status: "failed", message: t.trialFailed });
    }
  };

  return (
    <>
      <Section>
        <Choice
          setting="aiMode"
          label={t.usage}
          options={[
            { value: "free", label: t.serverMode },
            { value: "byok", label: t.ownKey },
          ]}
        />
        <p className={`body-medium muted ${styles.hint}`}>{aiMode === "byok" ? t.ownKeyText : t.serverModeText}</p>
        {aiMode === "free" && (
          <div className={styles.trial}>
            <M3eButton variant="tonal" disabled={trial.status === "running"} onClick={() => void tryKey()}>
              <M3eIcon slot="icon" name="bolt" />
              {trial.status === "running" ? t.trying : t.tryServer}
            </M3eButton>
            <p
              className={`body-medium ${trial.status === "failed" ? styles.error : "muted"}`}
              role="status"
              aria-live="polite"
            >
              {trial.status === "ok" && t.serverWorks}
              {trial.status === "failed" && trial.message}
            </p>
          </div>
        )}
      </Section>
      {aiMode === "byok" && (
        <>
          <Section title={t.provider}>
            <M3eList className={styles.list}>
              {OWN_PROVIDERS.map((p) => (
                <M3eListAction
                  key={p.id}
                  aria-current={p.id === provider.id ? "true" : undefined}
                  onClick={() => change(() => set("aiProvider", p.id))}
                >
                  <M3eIcon
                    slot="leading"
                    name={p.id === provider.id ? "radio_button_checked" : "radio_button_unchecked"}
                  />
                  {p.label}
                  {ownKeyFor({ aiMode, aiProvider, aiKeys, aiModels, aiKey: oldKey }, p.id) && (
                    <span slot="supporting-text">{t.keySaved}</span>
                  )}
                </M3eListAction>
              ))}
            </M3eList>
          </Section>
          <Section
            title={t.providerKey(provider.label)}
            action={
              <M3eButton variant="text" onClick={() => window.open(provider.keysUrl, "_blank", "noopener")}>
                <M3eIcon slot="icon" name="open_in_new" />
                {t.getKey}
              </M3eButton>
            }
          >
            <M3eFormField variant="outlined" className={styles.field}>
              <label slot="label" htmlFor="ai-key">
                {t.apiKey}
              </label>
              <input
                id="ai-key"
                type="password"
                autoComplete="off"
                spellCheck={false}
                placeholder={provider.keyHint}
                value={key}
                onChange={(e) => {
                  const value = e.target.value.trim();
                  change(() => set("aiKeys", { ...aiKeys, [provider.id]: value }));
                }}
              />
              <span slot="hint">{t.keyHint}</span>
            </M3eFormField>
            <M3eFormField variant="outlined" className={styles.field}>
              <label slot="label" htmlFor="ai-model">
                {t.modelOptional}
              </label>
              <input
                id="ai-model"
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                placeholder={provider.model}
                value={aiModels[provider.id] ?? ""}
                onChange={(e) => {
                  const value = e.target.value.trim();
                  change(() => set("aiModels", { ...aiModels, [provider.id]: value }));
                }}
              />
              <span slot="hint">{t.modelHint(provider.model)}</span>
            </M3eFormField>
            <div className={styles.trial}>
              <M3eButton variant="tonal" disabled={!key || trial.status === "running"} onClick={() => void tryKey()}>
                <M3eIcon slot="icon" name="bolt" />
                {trial.status === "running" ? t.trying : t.tryKey}
              </M3eButton>
              <p
                className={`body-medium ${trial.status === "failed" ? styles.error : "muted"}`}
                role="status"
                aria-live="polite"
              >
                {trial.status === "ok" && t.keyWorks}
                {trial.status === "failed" && trial.message}
                {trial.status === "idle" && !key && t.keyNeeded}
              </p>
            </div>
          </Section>
        </>
      )}
      <DeviceTranslation />
    </>
  );
}

export function aiSummary(aiMode: "free" | "byok", aiProvider: string, hasKey: boolean): string {
  const t = tOf(SETTINGS);
  if (aiMode === "free") return t.serverMode;
  return hasKey ? t.ownKeyOf(ownProvider(aiProvider).label) : t.ownKeyMissing;
}
