import { M3eBottomSheet } from "@m3e/react/bottom-sheet";
import { M3eButton } from "@m3e/react/button";
import { M3eIcon } from "@m3e/react/icon";
import { useT } from "../lib/i18n";
import { dismissInstall, install, useInstall, useInstallMethod } from "../lib/install";
import styles from "./InstallSheet.module.css";
import { useCloseOnBack } from "./nav";
import { SHELL } from "./strings";

export function InstallSheet() {
  const isOpen = useInstall((s) => s.isOpen);
  const method = useInstallMethod();
  useCloseOnBack(isOpen, dismissInstall);
  const t = useT(SHELL).install;

  return (
    <M3eBottomSheet
      modal
      hideable
      handle
      handleLabel={t.handle}
      open={isOpen && method !== null}
      onClosed={dismissInstall}
    >
      <h2 slot="header" className="headline-small serif">
        {t.title}
      </h2>
      <div className={styles.body}>
        {method === "ios" ? (
          <>
            <p className="body-large">{t.ios}</p>
            <ol className={styles.steps}>
              <li>
                <M3eIcon name="ios_share" />
                <span className="body-large">
                  {t.iosShare[0]}
                  <strong>{t.iosShare[1]}</strong>
                  {t.iosShare[2]}
                </span>
              </li>
              <li>
                <M3eIcon name="add_box" />
                <span className="body-large">
                  {t.iosAdd[0]}
                  <strong>{t.iosAdd[1]}</strong>
                  {t.iosAdd[2]}
                </span>
              </li>
            </ol>
            <div className={styles.actions}>
              <M3eButton variant="filled" onClick={dismissInstall}>
                {t.ok}
              </M3eButton>
            </div>
          </>
        ) : (
          <>
            <p className="body-large">{t.other}</p>
            <div className={styles.actions}>
              <M3eButton variant="text" onClick={dismissInstall}>
                {t.notNow}
              </M3eButton>
              <M3eButton variant="filled" onClick={() => void install()}>
                <M3eIcon slot="icon" name="install_mobile" />
                {t.install}
              </M3eButton>
            </div>
          </>
        )}
      </div>
    </M3eBottomSheet>
  );
}
