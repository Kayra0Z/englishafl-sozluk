import { M3eBottomSheet } from "@m3e/react/bottom-sheet";
import { useCloseOnBack } from "../../app/nav";
import { useT } from "../../lib/i18n";
import { ReaderSettings } from "./ReaderSettings";
import { READER } from "./strings";

export function LookSheet({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const t = useT(READER);
  useCloseOnBack(isOpen, onClose);
  return (
    <M3eBottomSheet hideable handle handleLabel={t.swipeToClose} detents={["fit"]} open={isOpen} onClosed={onClose}>
      <h2 slot="header" className="title-large">
        {t.look}
      </h2>
      <ReaderSettings />
    </M3eBottomSheet>
  );
}
