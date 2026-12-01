import { M3eIcon } from "@m3e/react/icon";
import { M3eSwipeReveal } from "@m3e/react/swipe-reveal";
import type { ReactNode } from "react";

interface Props {
  actionClassName: string | undefined;
  onDismissed: () => void;
  children: ReactNode;
}

export default function SwipeRow({ actionClassName, onDismissed, children }: Props) {
  return (
    <M3eSwipeReveal dismissible="trailing" onDismissed={onDismissed}>
      <span slot="trailing" className={actionClassName} aria-hidden="true">
        <M3eIcon name="delete" />
      </span>
      {children}
    </M3eSwipeReveal>
  );
}
