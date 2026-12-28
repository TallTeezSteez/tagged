"use client";

import { Scrim } from "./scrim";

// The shared theme's dialog: a sheet that slides up from the bottom on a phone, a centered
// window on bigger screens (theme: .scrim.sheet > .dialog).
export function Sheet({
  open,
  onClose,
  title,
  action,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <Scrim sheet onClose={onClose}>
      <div role="dialog" data-sheet aria-label={title} className="dialog narrow">
        <header>
          <h2 className="min-w-0 truncate text-[17px]">{title}</h2>
          <span className="grow" />
          {action}
        </header>
        <div className="bodypad">{children}</div>
      </div>
    </Scrim>
  );
}
