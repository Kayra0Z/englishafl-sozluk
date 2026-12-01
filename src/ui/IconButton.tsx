import { M3eIconButton } from "@m3e/react/icon-button";
import { M3eTooltip } from "@m3e/react/tooltip";
import type { TooltipPosition } from "@m3e/web/tooltip";
import { type ComponentProps, useId } from "react";
import styles from "./IconButton.module.css";

type IconButtonProps = Omit<ComponentProps<typeof M3eIconButton>, "aria-label" | "id" | "slot"> & {
  label: string;
  tooltip?: TooltipPosition;
  slot?: string;
};

export function IconButton({ label, tooltip = "below", slot, children, ...props }: IconButtonProps) {
  const id = `icon-button-${useId().replace(/[^\w-]/g, "")}`;
  return (
    <span slot={slot} className={styles.root}>
      <M3eIconButton id={id} aria-label={label} {...props}>
        {children}
      </M3eIconButton>
      <M3eTooltip htmlFor={id} position={tooltip}>
        {label}
      </M3eTooltip>
    </span>
  );
}
