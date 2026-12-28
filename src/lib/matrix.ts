"use client";

// The Matrix's boxes and their rules (Edit matrix, 2026-11-12; like TickTick's,
// with nothing locked). Each box has a name and three rules: which Areas ("lists"), which dates
// and which priorities. A project shows in the first box whose rules it fits. Saved views are
// each person's own (matrix_views); which one is showing is kept on this device.
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { addDays, todayISO } from "@/lib/dates";
import { createClient } from "@/lib/supabase/client";
import type { Priority } from "@/lib/types";

export type DateRule = "all" | "overdue" | "today" | "tomorrow" | "next7" | "month" | "dated" | "none";
export type PriorityKey = Priority | "none";
export type QuadRule = {
  name: string;
  /** Area ids ("none" = no Area); null = all. */
  areas: string[] | null;
  date: DateRule;
  /** null = all. */
  priorities: PriorityKey[] | null;
};
export type MatrixView = { id: string; name: string; quads: QuadRule[]; position: number };

export const DATE_RULES: { value: DateRule; label: string }[] = [
  { value: "all", label: "All" },
  { value: "overdue", label: "Overdue" },
  { value: "today", label: "Today" },
  { value: "tomorrow", label: "Tomorrow" },
  { value: "next7", label: "Next 7 days" },
  { value: "month", label: "This month" },
  { value: "dated", label: "Has a date" },
  { value: "none", label: "No date" },
];
export const PRIORITIES: { value: PriorityKey; label: string }[] = [
  { value: "high", label: "High" },
  { value: "medium", label: "Medium" },
  { value: "low", label: "Low" },
  { value: "none", label: "None" },
];

/** TickTick's default rules: one priority per box. */
export const DEFAULT_QUADS: QuadRule[] = [
  { name: "Urgent & Important", areas: null, date: "all", priorities: ["high"] },
  { name: "Not Urgent & Important", areas: null, date: "all", priorities: ["medium"] },
  { name: "Urgent & Unimportant", areas: null, date: "all", priorities: ["low"] },
  { name: "Not Urgent & Unimportant", areas: null, date: "all", priorities: ["none"] },
];
export const QUAD_COLORS = ["var(--err)", "var(--warn)", "var(--blue)", "var(--ok)"];

/** What the Matrix needs from a Personal project or a Work card (Work's Area is `folder_id` here). */
export type MatrixRow = {
  id: string;
  title: string;
  due_date: string | null;
  due_time?: string | null;
  when_on?: string | null;
  priority: Priority | null;
  folder_id: string | null;
  position: number;
  created_at: string;
  updated_at?: string | null;
};

/** The day a project counts as: its due date, else its When day. */
const dayOf = (c: MatrixRow) => c.due_date ?? c.when_on ?? null;

export function fits(c: MatrixRow, r: QuadRule, today = todayISO()) {
  if (r.areas && !r.areas.includes(c.folder_id ?? "none")) return false;
  if (r.priorities && !r.priorities.includes((c.priority ?? "none") as PriorityKey)) return false;
  const d = dayOf(c);
  switch (r.date) {
    case "all":
      return true;
    case "overdue":
      return !!d && d < today;
    case "today":
      return d === today;
    case "tomorrow":
      return d === addDays(today, 1);
    case "next7":
      return !!d && d >= today && d <= addDays(today, 6);
    case "month":
      return !!d && d.slice(0, 7) === today.slice(0, 7);
    case "dated":
      return !!d;
    case "none":
      return !d;
  }
}

/** Which box (0–3) a project goes in, or -1 when none fits. */
export function boxOf(c: MatrixRow, quads: QuadRule[], today = todayISO()) {
  return quads.findIndex((r) => fits(c, r, today));
}

/** The priority dropping into a box gives a project: only when the box has exactly one. */
export function priorityFor(r: QuadRule): PriorityKey | undefined {
  return r.priorities?.length === 1 ? r.priorities[0] : undefined;
}

const supabase = createClient();
export type MatrixMode = "personal" | "work";
// Which view is showing, per mode, on this device.
const keyFor = (mode: MatrixMode) => (mode === "work" ? "tagged.matrix.view.work" : "tagged.matrix.view");
const listeners = new Set<() => void>();
const readPick = (mode: MatrixMode) => {
  try {
    return localStorage.getItem(keyFor(mode)) ?? "default";
  } catch {
    return "default";
  }
};
function setPickFor(mode: MatrixMode, id: string) {
  try {
    localStorage.setItem(keyFor(mode), id);
  } catch {
    // Not remembered.
  }
  listeners.forEach((l) => l());
}

/**
 * Saved Matrix views for Personal or Work (each person's own; Work's apart since the
 * work_matrix_and_dates migration). `ready` is false until the migrations are applied (then
 * only the default view exists and Edit matrix can't save).
 */
export function useMatrixViews(mode: MatrixMode = "personal") {
  const [views, setViews] = useState<MatrixView[]>([]);
  const [ready, setReady] = useState(false);
  const pick = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => readPick(mode),
    () => "default",
  );
  useEffect(() => {
    let live = true;
    // Personal reads every row (so it works before the mode column exists) and keeps its own;
    // Work asks for the mode column, so it stays read-only until that migration is applied.
    void supabase
      .from("matrix_views")
      .select(mode === "work" ? "id,name,quads,position,mode" : "*")
      .order("position")
      .then(({ data, error }) => {
        if (!live) return;
        if (!error) {
          const rows = (data ?? []) as unknown as (MatrixView & { mode?: MatrixMode })[];
          setViews(rows.filter((v) => (v.mode ?? "personal") === mode).map(({ id, name, quads, position }) => ({ id, name, quads, position })));
          setReady(true);
        }
      });
    return () => {
      live = false;
    };
  }, [mode]);
  const current = views.find((v) => v.id === pick) ?? null;
  const quads = current?.quads ?? DEFAULT_QUADS;
  const setPick = useCallback((id: string) => setPickFor(mode, id), [mode]);

  const save = useCallback(
    async (id: string | null, name: string, q: QuadRule[]) => {
      if (id) {
        setViews((all) => all.map((v) => (v.id === id ? { ...v, name, quads: q } : v)));
        await supabase.from("matrix_views").update({ name, quads: q }).eq("id", id);
        return id;
      }
      const view: MatrixView = { id: crypto.randomUUID(), name, quads: q, position: Date.now() };
      setViews((all) => [...all, view]);
      await supabase.from("matrix_views").insert((mode === "work" ? { ...view, mode } : view) as MatrixView);
      setPickFor(mode, view.id);
      return view.id;
    },
    [mode],
  );
  const remove = useCallback(
    async (id: string) => {
      setViews((all) => all.filter((v) => v.id !== id));
      if (readPick(mode) === id) setPickFor(mode, "default");
      await supabase.from("matrix_views").delete().eq("id", id);
    },
    [mode],
  );

  return { views, ready, current, quads, pick, setPick, save, remove };
}

// How each box sorts and groups (its ••• menu), on this device.
export type BoxView = { group: "none" | "area" | "date" | "priority"; sort: "date" | "title" | "priority" | "created" | "modified"; order: "asc" | "desc" };
const BOX_DEFAULT: BoxView = { group: "none", sort: "date", order: "asc" };
const boxListeners = new Set<() => void>();
const boxCache = new Map<string, BoxView>();
function readBox(key: string): BoxView {
  if (boxCache.has(key)) return boxCache.get(key)!;
  let v = BOX_DEFAULT;
  try {
    v = { ...BOX_DEFAULT, ...JSON.parse(localStorage.getItem(`tagged.matrix.box.${key}`) ?? "{}") };
  } catch {
    // Default.
  }
  boxCache.set(key, v);
  return v;
}
export function useBoxView(key: string) {
  const view = useSyncExternalStore(
    (l) => {
      boxListeners.add(l);
      return () => boxListeners.delete(l);
    },
    () => readBox(key),
    () => BOX_DEFAULT,
  );
  const set = (patch: Partial<BoxView>) => {
    const next = { ...readBox(key), ...patch };
    boxCache.set(key, next);
    try {
      localStorage.setItem(`tagged.matrix.box.${key}`, JSON.stringify(next));
    } catch {
      // Not remembered.
    }
    boxListeners.forEach((l) => l());
  };
  return [view, set] as const;
}
