"use client";

import { useSyncExternalStore } from "react";

// How the Projects page looks on this device: the Lists layout (design/Tagged 3 Lists, the
// default since Oct 2026) or the old column board. Picked in Settings, saved per device.
export type ProjectsLayout = "lists" | "board";

// A new name on 2026-10-08, so every device starts on the Tagged 3 Lists once (a Board picked
// while testing the redesign doesn't stick); picking Board in Settings still works after.
const KEY = "tagged.projects.layout.v3";
const listeners = new Set<() => void>();

function read(): ProjectsLayout {
  try {
    return localStorage.getItem(KEY) === "board" ? "board" : "lists";
  } catch {
    return "lists";
  }
}

export function setProjectsLayout(layout: ProjectsLayout) {
  try {
    localStorage.setItem(KEY, layout);
  } catch {
    // Private mode or storage off: the choice just lasts until the page reloads.
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => e.key === KEY && listener();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function useProjectsLayout(): ProjectsLayout {
  return useSyncExternalStore(subscribe, read, () => "lists");
}

// Small per-device switches on the Lists home: cards or a list for the lists at the top,
// and which Areas are folded shut.
const LISTS_KEY = "tagged.lists.style";
const FOLDED_KEY = "tagged.lists.folded";
const prefListeners = new Set<() => void>();
let foldedCache: { raw: string | null; value: string[] } = { raw: null, value: [] };

function readStyle(): "cards" | "list" {
  try {
    return localStorage.getItem(LISTS_KEY) === "list" ? "list" : "cards";
  } catch {
    return "cards";
  }
}

function readFolded(): string[] {
  try {
    const raw = localStorage.getItem(FOLDED_KEY);
    if (raw !== foldedCache.raw) {
      const parsed = raw ? JSON.parse(raw) : [];
      foldedCache = { raw, value: Array.isArray(parsed) ? parsed : [] };
    }
    return foldedCache.value;
  } catch {
    return foldedCache.value;
  }
}

function subscribePrefs(listener: () => void) {
  prefListeners.add(listener);
  return () => {
    prefListeners.delete(listener);
  };
}

const EMPTY: string[] = [];

export function useListsStyle() {
  return useSyncExternalStore(subscribePrefs, readStyle, () => "cards" as const);
}

export function setListsStyle(style: "cards" | "list") {
  try {
    localStorage.setItem(LISTS_KEY, style);
  } catch {}
  prefListeners.forEach((l) => l());
}

export function useFoldedAreas() {
  return useSyncExternalStore(subscribePrefs, readFolded, () => EMPTY);
}

export function toggleFoldedArea(id: string) {
  const now = readFolded();
  const next = now.includes(id) ? now.filter((x) => x !== id) : [...now, id];
  try {
    localStorage.setItem(FOLDED_KEY, JSON.stringify(next));
  } catch {
    foldedCache = { raw: JSON.stringify(next), value: next };
  }
  prefListeners.forEach((l) => l());
}
