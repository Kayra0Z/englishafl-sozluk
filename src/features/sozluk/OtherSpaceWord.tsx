import { M3eButton } from "@m3e/react/button";
import { M3eIcon } from "@m3e/react/icon";
import { useT } from "../../lib/i18n";
import { LANGUAGE_NAMES } from "../../lib/languages";
import { MODE_IDS, MODES, modeFor, switchMode } from "../../lib/modes";
import type { Space } from "../../lib/settings";
import { Screen } from "../../ui/Screen";
import { EmptyState } from "../../ui/Section";
import { SOZLUK } from "./strings";

export function OtherSpaceWord({ word, space }: { word: string; space: Space }) {
  const mode = MODES[modeFor(space)];
  const t = useT(SOZLUK);
  const names = useT(LANGUAGE_NAMES);
  return (
    <Screen title={word} size="large">
      <EmptyState
        icon="translate"
        title={t.otherSpaceTitle(names[space])}
        description={t.otherSpaceText(word, mode.label)}
      >
        {MODE_IDS.includes(mode.id) && (
          <M3eButton variant="filled" onClick={() => switchMode(mode.id, location.pathname)}>
            <M3eIcon slot="icon" name="swap_horiz" />
            {t.switchTo(mode.label)}
          </M3eButton>
        )}
      </EmptyState>
    </Screen>
  );
}
