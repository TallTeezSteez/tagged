"use client";

// Saved filters (2026-11-13, from the TickTick feature list; the comments_templates_filters
// migration): each person's own smart lists, built from Areas, categories, priority, dates,
// who it's for, words and whether done projects count. They show in the Tasks menu and on the
// phone Home under the lists, and open at /projects?l=filter&id=<id>. One copy of the list is
// shared by every screen (module cache + listeners), loaded once.
import { useEffect, useSyncExternalStore } from "react";
import { addDays, todayISO } from "@/lib/dates";
import type { DateRule, PriorityKey } from "@/lib/matrix";
import { createClient } from "@/lib/supabase/client";
import type { Card } from "@/lib/types";

export type FilterRules = {
  areas?: string[] | null;
  categories?: string[] | null;
  priorities?: PriorityKey[] | null;
  date?: DateRule;
  person?: "all" | "one" | "two" | "both" | "none";
  words?: string;
  /** Also show done projects (finished in the last 30 days). */
  done?: boolean;
};
export type SavedFilter = { id: string; name: string; emoji: string | null; rules: FilterRules; position: number };

const supabase = createClient();
let cache: SavedFilter[] = [];
let ready = false;
let started = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
let snap = { list: cache, ready };
const refreshSnap = () => {
  snap = { list: cache, ready };
  emit();
};

async function load() {
  const { data, error } = await supabase.from("saved_filters").select("id,name,emoji,rules,position").order("position");
  if (error) return;
  cache = (data ?? []) as SavedFilter[];
  ready = true;
  refreshSnap();
}

export function useSavedFilters() {
  const s = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => snap,
    () => snap,
  );
  useEffect(() => {
    if (!started) {
      started = true;
      void load();
    }
  }, []);
  return s;
}

export async function saveFilter(f: Omit<SavedFilter, "position"> & { position?: number }, isNew: boolean) {
  const row = { ...f, position: f.position ?? Date.now() };
  cache = isNew ? [...cache, row] : cache.map((x) => (x.id === f.id ? { ...x, ...row } : x));
  refreshSnap();
  const q = isNew ? supabase.from("saved_filters").insert(row) : supabase.from("saved_filters").update({ name: row.name, emoji: row.emoji, rules: row.rules }).eq("id", row.id);
  const { error } = await q;
  if (error) void load();
  return !error;
}

export async function deleteFilter(id: string) {
  cache = cache.filter((x) => x.id !== id);
  refreshSnap();
  await supabase.from("saved_filters").delete().eq("id", id);
}

/** Does a project fit a filter? `cats` = the project's category ids. */
export function fitsFilter(c: Card, r: FilterRules, cats: string[], today = todayISO()) {
  if (c.archived_at) return false;
  if (c.status === "done") {
    if (!r.done) return false;
    const at = c.completed_at?.slice(0, 10);
    if (!at || at < addDays(today, -30)) return false;
  }
  if (r.areas && !r.areas.includes(c.folder_id ?? "none")) return false;
  if (r.categories && !r.categories.some((id) => cats.includes(id))) return false;
  if (r.priorities && !r.priorities.includes((c.priority ?? "none") as PriorityKey)) return false;
  const who = r.person ?? "all";
  if (who === "none" ? c.assignee : who === "both" ? c.assignee !== "both" : who !== "all" && c.assignee !== who && c.assignee !== "both") return false;
  if (r.words?.trim()) {
    const hay = `${c.title} ${c.notes ?? ""}`.toLowerCase();
    if (!r.words.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w))) return false;
  }
  const d = c.due_date ?? c.when_on ?? null;
  switch (r.date ?? "all") {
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
