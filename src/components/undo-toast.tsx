"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Toast = { message: string; undo: () => void } | null;

// A message handed to the next page (carryToast), for an action that opens another page
// right away, like New project from the Inbox opening the new project.
// It's only good for a few seconds, so one that no page picked up can't turn up much later.
let carried: { toast: NonNullable<Toast>; at: number } | null = null;

/** Shows this Undo message on the next page that picks it up (`pickUp`). */
export function carryToast(message: string, undo: () => void) {
  carried = { toast: { message, undo }, at: Date.now() };
}

function takeCarried(): Toast {
  return carried && Date.now() - carried.at < 5000 ? carried.toast : null;
}

/** A short "Marked done · Undo" message. Returns [element, show]. */
export function useUndoToast(bottomClass = "bottom-6", layer = "z-40", pickUp = false) {
  // A page that picks up a carried message starts with it showing.
  const [toast, setToast] = useState<Toast>(() => (pickUp ? takeCarried() : null));
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Whether this page started with a carried message (kept across Strict Mode's re-run).
  const startedCarried = useRef(toast);

  const show = useCallback((message: string, undo: () => void) => {
    clearTimeout(timer.current);
    setToast({ message, undo });
    timer.current = setTimeout(() => setToast(null), 6000);
  }, []);

  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (!pickUp || !startedCarried.current) return;
    carried = null;
    const t = setTimeout(() => setToast((now) => (now === startedCarried.current ? null : now)), 6000);
    timer.current = t;
    return () => clearTimeout(t);
  }, [pickUp]);

  const element = toast && (
    <div
      role="status"
      className={`toast undo ${layer} ${bottomClass}`}
    >
      <span className="min-w-0 flex-1 text-[15px]">{toast.message}</span>
      <button
        type="button"
        onClick={() => {
          toast.undo();
          setToast(null);
        }}
        className="btn soft"
      >
        Undo
      </button>
    </div>
  );

  return [element, show] as const;
}
