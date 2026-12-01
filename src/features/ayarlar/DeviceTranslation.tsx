import { M3eButton } from "@m3e/react/button";
import { M3eIcon } from "@m3e/react/icon";
import { M3eList, M3eListItem } from "@m3e/react/list";
import { M3eSwitch } from "@m3e/react/switch";
import type { M3eSwitchElement } from "@m3e/web/switch";
import { useEffect, useState } from "react";
import { useT } from "../../lib/i18n";
import { notify } from "../../lib/platform";
import { useSettings } from "../../lib/settings";
import { Section } from "../../ui/Section";
import {
  DeviceStalledError,
  deviceAvailability,
  downloadDeviceModel,
  hasDeviceTranslator,
  stalledMessage,
} from "../sozluk/translate";
import styles from "./SettingsScreen.module.css";
import { SETTINGS } from "./strings";

type ModelState =
  | { status: "checking" }
  | { status: "ready" }
  | { status: "missing" }
  | { status: "downloading"; progress: number }
  | { status: "error" };

export function DeviceTranslation() {
  const t = useT(SETTINGS);
  const enabled = useSettings((s) => s.deviceTranslation);
  const set = useSettings((s) => s.set);
  const [model, setModel] = useState<ModelState>({ status: "checking" });
  const supported = hasDeviceTranslator();

  useEffect(() => {
    if (!supported || !enabled) return;
    let current = true;
    void deviceAvailability("en", "tr").then((availability) => {
      if (current) setModel({ status: availability === "available" ? "ready" : "missing" });
    });
    return () => {
      current = false;
    };
  }, [supported, enabled]);

  if (!supported) return null;

  const download = () => {
    setModel({ status: "downloading", progress: 0 });
    downloadDeviceModel("en", "tr", (progress) => setModel({ status: "downloading", progress }))
      .then(() => downloadDeviceModel("tr", "en"))
      .then(() => setModel({ status: "ready" }))
      .catch((error: unknown) => {
        if (error instanceof DeviceStalledError) {
          notify(stalledMessage());
          set("deviceTranslation", false);
        } else setModel({ status: "error" });
      });
  };

  return (
    <Section title={t.translation}>
      <M3eList className={styles.list}>
        <M3eListItem>
          <M3eIcon slot="leading" name="translate" />
          {t.deviceEngine}
          <span slot="supporting-text">{t.deviceEngineText}</span>
          <M3eSwitch
            slot="trailing"
            aria-label={t.deviceEngine}
            checked={enabled}
            onChange={(e) => set("deviceTranslation", (e.currentTarget as M3eSwitchElement).checked)}
          />
        </M3eListItem>
        {enabled && model.status !== "checking" && (
          <M3eListItem>
            <M3eIcon slot="leading" name={model.status === "ready" ? "download_done" : "download"} />
            {t.model}
            <span slot="supporting-text" aria-live="polite">
              {model.status === "ready" && t.modelReady}
              {model.status === "missing" && t.modelMissing}
              {model.status === "downloading" && t.downloading(Math.round(model.progress * 100))}
              {model.status === "error" && t.modelError}
            </span>
            {(model.status === "missing" || model.status === "error") && (
              <M3eButton slot="trailing" variant="tonal" onClick={download}>
                {model.status === "error" ? t.retry : t.download}
              </M3eButton>
            )}
          </M3eListItem>
        )}
      </M3eList>
    </Section>
  );
}
