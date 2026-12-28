"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { installDialogKeys } from "../../theme/dialog-keys.js";

let installed = false;
/** Turns on the shared theme's dialog keys once (theme/dialog-keys.js): a dialog takes the cursor
 * when it opens, Escape closes the top one even when the cursor is behind it, Tab moves into it. */
export function DialogKeys() {
  useEffect(() => {
    if (installed) return;
    installed = true;
    installDialogKeys();
  }, []);
  return null;
}

/**
 * The dim layer behind every Tagged dialog, sheet and card window: the theme's `.scrim`.
 * A press on the dim part or Escape closes it (dialog-keys sends that press when the cursor is
 * still in the page behind). `sheet` slides the dialog up from the bottom on a phone.
 * Drawn at the end of the page, so nothing it was opened from can clip it.
 */
export function Scrim({
  onClose,
  children,
  sheet = false,
  className = "",
}: {
  onClose: () => void;
  children: React.ReactNode;
  sheet?: boolean;
  className?: string;
}) {
  if (typeof document === "undefined") return null;
  return createPortal(
    <div
      className={`scrim ${sheet ? "sheet" : "center"} ${className}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        // Only the top one closes: a sheet opened from a card window is its child in React.
        e.stopPropagation();
        onClose();
      }}
    >
      {children}
    </div>,
    document.body,
  );
}
