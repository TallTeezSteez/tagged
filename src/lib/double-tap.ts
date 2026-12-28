"use client";

// Things' open gesture: one tap picks a row out (a soft highlight),
// a second tap on the same row within 350ms opens it. A keyboard press (Enter) opens straight
// away. `tap(e, id, open, kind)` is the row's click handler; `lit` is the highlighted row's id.
// With a `kind`, the highlighted row is also the selection the computer's toolbar acts on.
import { useEffect, useRef, useState } from "react";
import { setSelected, type Selected } from "./selection";

export function useDoubleTap() {
  const last = useRef<{ id: string; at: number } | null>(null);
  const [lit, setLit] = useState<string | null>(null);
  // Leaving the page drops the selection.
  useEffect(() => () => setSelected(null), []);
  // `openNow`: one click picks the row and opens it too (the two panes on a computer, where a
  // click just swaps what the right pane shows).
  function tap(e: React.MouseEvent, id: string, open: () => void, kind?: NonNullable<Selected>["kind"], openNow?: boolean) {
    e.preventDefault();
    e.stopPropagation();
    if (openNow) {
      last.current = null;
      setLit(id);
      if (kind) setSelected({ kind, id });
      open();
      return;
    }
    const now = Date.now();
    // detail 0 is a keyboard press, not a pointer.
    if (e.detail === 0 || (last.current?.id === id && now - last.current.at < 350)) {
      last.current = null;
      open();
      return;
    }
    last.current = { id, at: now };
    setLit(id);
    if (kind) setSelected({ kind, id });
  }
  return { tap, lit, setLit };
}
