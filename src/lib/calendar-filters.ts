"use client";

import { P1, P2 } from "@/lib/people";
import { useSyncExternalStore } from "react";
import type { Person } from "@/lib/types";

// Which sources are hidden on the Calendar tab. Saved on this device only,
// so each of you can choose your own view.

const KEY = "tagged.calendar.hidden";
const listeners = new Set<() => void>();
let cache: string[] | null = null;

function read(): string[] {
  if (cache) return cache;
  try {
    cache = JSON.parse(localStorage.getItem(KEY) ?? "[]");
  } catch {
    cache = [];
  }
  return cache!;
}

function write(next: string[]) {
  cache = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Private browsing can block storage; the choice just won't be remembered.
  }
  listeners.forEach((l) => l());
}

const EMPTY: string[] = [];

export function useHiddenSources() {
  const hidden = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    read,
    () => EMPTY,
  );
  const toggle = (source: string) =>
    write(hidden.includes(source) ? hidden.filter((s) => s !== source) : [...hidden, source]);
  return { hidden, toggle, isShown: (source: string) => !hidden.includes(source) };
}

// Day, Week, or Month on the Calendar tab. Also saved on this device only.

// Year, Agenda, Multi-day ("days") and Multi-week ("weeks") since 2026-11-12.
export type CalendarView = "day" | "week" | "month" | "year" | "agenda" | "days" | "weeks" | "panes";
const VIEWS_OK = ["day", "week", "month", "year", "agenda", "days", "weeks", "panes"];

const VIEW_KEY = "tagged.calendar.view";
const viewListeners = new Set<() => void>();

function readView(): CalendarView {
  try {
    const v = localStorage.getItem(VIEW_KEY);
    if (v && VIEWS_OK.includes(v)) return v as CalendarView;
  } catch {
    // Fall through to the default.
  }
  return "month";
}

export function useCalendarView() {
  const view = useSyncExternalStore(
    (l) => {
      viewListeners.add(l);
      return () => viewListeners.delete(l);
    },
    readView,
    () => "month" as CalendarView,
  );
  const setView = (next: CalendarView) => {
    try {
      localStorage.setItem(VIEW_KEY, next);
    } catch {
      // The choice just won't be remembered.
    }
    viewListeners.forEach((l) => l());
  };
  return [view, setView] as const;
}

// The Calendar's All / the owner / the other person switch. Also saved on this device only.

const PERSON_KEY = "tagged.calendar.person";
const personListeners = new Set<() => void>();

function readPerson(): Person | null {
  try {
    const v = localStorage.getItem(PERSON_KEY);
    if (v === P1 || v === P2) return v;
  } catch {
    // Fall through to All.
  }
  return null;
}

export function useCalendarPerson() {
  const person = useSyncExternalStore(
    (l) => {
      personListeners.add(l);
      return () => personListeners.delete(l);
    },
    readPerson,
    () => null,
  );
  const setPerson = (next: Person | null) => {
    try {
      if (next) localStorage.setItem(PERSON_KEY, next);
      else localStorage.removeItem(PERSON_KEY);
    } catch {
      // The choice just won't be remembered.
    }
    personListeners.forEach((l) => l());
  };
  return [person, setPerson] as const;
}

// Side by side: up to 3 panes, each with its own
// calendar (P1, P2, "tagged", "all" or "cal:<linked calendar id>") and its own view.
// Saved on this device only.

export type PaneView = "day" | "week" | "month";
export type CalendarPane = { who: string; view: PaneView };
export const MAX_PANES = 3;

const PANES_KEY = "tagged.calendar.panes";
const DEFAULT_PANES: CalendarPane[] = [
  { who: P1, view: "day" },
  { who: P2, view: "day" },
  { who: "tagged", view: "day" },
];
const paneListeners = new Set<() => void>();
let paneCache: CalendarPane[] | null = null;

function readPanes(): CalendarPane[] {
  if (paneCache) return paneCache;
  try {
    const v = JSON.parse(localStorage.getItem(PANES_KEY) ?? "null");
    if (Array.isArray(v) && v.length && v.every((p) => p && typeof p.who === "string" && ["day", "week", "month"].includes(p.view)))
      paneCache = v.slice(0, MAX_PANES);
  } catch {}
  return (paneCache ??= DEFAULT_PANES);
}

export function useCalendarPanes() {
  const panes = useSyncExternalStore(
    (l) => {
      paneListeners.add(l);
      return () => paneListeners.delete(l);
    },
    readPanes,
    () => DEFAULT_PANES,
  );
  const setPanes = (next: CalendarPane[]) => {
    paneCache = next;
    try {
      localStorage.setItem(PANES_KEY, JSON.stringify(next));
    } catch {
      // The choice just won't be remembered.
    }
    paneListeners.forEach((l) => l());
  };
  return [panes, setPanes] as const;
}

// How many days Multi-day shows (2 to 7) and how many weeks Multi-week shows (2 or 3).
// Saved on this device only, like the view.
const SPAN_KEY = "tagged.calendar.span";
type Span = { days: number; weeks: number };
const DEFAULT_SPAN: Span = { days: 3, weeks: 2 };
const spanListeners = new Set<() => void>();
let spanCache: Span | null = null;

function readSpan(): Span {
  if (spanCache) return spanCache;
  try {
    const v = JSON.parse(localStorage.getItem(SPAN_KEY) ?? "null") as Partial<Span> | null;
    spanCache = {
      days: Math.min(7, Math.max(2, Math.round(Number(v?.days) || DEFAULT_SPAN.days))),
      weeks: v?.weeks === 3 ? 3 : 2,
    };
  } catch {
    spanCache = DEFAULT_SPAN;
  }
  return spanCache;
}

export function useCalendarSpan() {
  const span = useSyncExternalStore(
    (l) => {
      spanListeners.add(l);
      return () => spanListeners.delete(l);
    },
    readSpan,
    () => DEFAULT_SPAN,
  );
  const setSpan = (patch: Partial<Span>) => {
    spanCache = { ...readSpan(), ...patch };
    try {
      localStorage.setItem(SPAN_KEY, JSON.stringify(spanCache));
    } catch {
      // Just not remembered.
    }
    spanListeners.forEach((l) => l());
  };
  return [span, setSpan] as const;
}
