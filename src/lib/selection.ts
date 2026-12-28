"use client";

// The row picked out by one tap (Things' selection, 2026-10-23): a project, a step or an Area
// to-do. The computer's bottom toolbar (`DeskToolbar`) acts on it: When and Move.
import { useSyncExternalStore } from "react";

export type Selected = { kind: "project" | "step" | "todo"; id: string } | null;

let current: Selected = null;
const listeners = new Set<() => void>();

export function setSelected(next: Selected) {
  current = next;
  for (const l of listeners) l();
}

export function useSelected(): Selected {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
    () => null,
  );
}
