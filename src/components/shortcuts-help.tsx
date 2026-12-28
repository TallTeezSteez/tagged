"use client";

import { useIsOwner } from "@/lib/use-is-owner";
import { SHORTCUTS, useShortcuts } from "@/lib/shortcuts";
import { XIcon } from "./icons";
import { Scrim } from "./scrim";

/** Mounts the keyboard shortcuts and shows the "?" help list. */
export function ShortcutsHelp() {
  const { helpOpen, closeHelp } = useShortcuts();
  const isOwner = useIsOwner();
  if (!helpOpen) return null;
  const rows = SHORTCUTS.filter((s) => isOwner || !s.ownerOnly);
  return (
    <Scrim onClose={closeHelp}>
      <div role="dialog" aria-modal="true" aria-label="Keyboard shortcuts" data-shortcuts-help className="dialog narrow">
        <header>
          Keyboard shortcuts
          <span className="grow" />
          <button type="button" aria-label="Close" onClick={closeHelp} className="iconbtn">
            <XIcon className="size-5" />
          </button>
        </header>
        <ul className="bodypad space-y-2.5">
          {rows.map((s) => (
            <li key={s.label} className="flex items-center justify-between gap-4">
              <span>{s.label}</span>
              <span className="flex shrink-0 items-center gap-1">
                {s.keys.map((k, i) => (
                  <span key={i} className="flex items-center gap-1">
                    {i > 0 && <span className="text-xs text-muted">then</span>}
                    <kbd>{k}</kbd>
                  </span>
                ))}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </Scrim>
  );
}
