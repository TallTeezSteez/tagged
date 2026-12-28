"use client";

import { useSyncExternalStore } from "react";
import { PANEL_KEYS as KEYS, type Panel } from "@/lib/boot-scripts";

// Collapsed or open side panels on the computer layout. Saved on this device
// only. The state lives on <html data-...="collapsed"> so CSS (the
// menu-collapsed: and duesoon-collapsed: variants in globals.css) can draw it
// before React loads; the <head> script in layout.tsx sets it from storage.
// The keys and the <head> script itself live in boot-scripts.ts, which isn't
// "use client", so the server component layout.tsx can import them directly.

export type { Panel };
const listeners = new Set<() => void>();

function read(panel: Panel) {
  return document.documentElement.dataset[panel] === "collapsed";
}

export function usePanelCollapsed(panel: Panel) {
  const collapsed = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => read(panel),
    () => false,
  );
  const toggle = () => {
    const next = !read(panel);
    if (next) document.documentElement.dataset[panel] = "collapsed";
    else delete document.documentElement.dataset[panel];
    try {
      if (next) localStorage.setItem(KEYS[panel], "1");
      else localStorage.removeItem(KEYS[panel]);
    } catch {
      // Storage blocked (private browsing): the choice just won't be remembered.
    }
    listeners.forEach((l) => l());
  };
  return [collapsed, toggle] as const;
}

// How far ahead the due soon panel looks. Also saved on this device only.

export type DueRange = "week" | "month" | "year";

const RANGE_KEY = "tagged.duesoon.range";
const rangeListeners = new Set<() => void>();

function readRange(): DueRange {
  try {
    const v = localStorage.getItem(RANGE_KEY);
    if (v === "week" || v === "month" || v === "year") return v;
  } catch {
    // Fall through to the default.
  }
  return "week";
}

export function useDueRange() {
  const range = useSyncExternalStore(
    (l) => {
      rangeListeners.add(l);
      return () => rangeListeners.delete(l);
    },
    readRange,
    () => "week" as DueRange,
  );
  const setRange = (next: DueRange) => {
    try {
      localStorage.setItem(RANGE_KEY, next);
    } catch {
      // The choice just won't be remembered.
    }
    rangeListeners.forEach((l) => l());
  };
  return [range, setRange] as const;
}
