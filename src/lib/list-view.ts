"use client";

// Group and sort, and the ••• More menu:
// how Inbox, Today, Upcoming, Anytime, Someday and Logbook show their rows. Saved per list on
// this device. Until a choice is made a list keeps its own Things layout (`custom` false).
import { createContext, useCallback, useMemo, useSyncExternalStore } from "react";

// "custom" is the list's own layout (its own grouping, or its saved order). An Area page also
// groups its own way ("kind": its projects, then its to-dos).
export type GroupBy = "custom" | "list" | "area" | "date" | "created" | "category" | "priority" | "none" | "kind" | "owner";
export type SortBy = "custom" | "date" | "created" | "modified" | "title" | "category" | "priority";
export type Order = "asc" | "desc";

export type ListView = {
  group: GroupBy;
  sort: SortBy;
  order: Order;
  /** Off: things finished today stay in view under Completed. */
  hideDone: boolean;
  /** Each row's notes and next step under its title. */
  details: boolean;
  /** True once a group or sort other than Custom is picked: the list leaves its own layout. */
  custom: boolean;
};

export const GROUPS: { value: GroupBy; label: string }[] = [
  { value: "custom", label: "Custom" },
  { value: "list", label: "List" },
  { value: "area", label: "Area" },
  { value: "date", label: "Date" },
  { value: "created", label: "Created time" },
  { value: "category", label: "Category" },
  { value: "priority", label: "Priority" },
  { value: "none", label: "None" },
];
export const SORTS: { value: SortBy; label: string }[] = [
  { value: "custom", label: "Custom" },
  { value: "date", label: "Date" },
  { value: "created", label: "Created time" },
  { value: "modified", label: "Modified time" },
  { value: "title", label: "Title" },
  { value: "category", label: "Category" },
  { value: "priority", label: "Priority" },
];

/** Group by choices for an Area (the owner's list, 2026-11-12): no List or Area, it is one. */
export const AREA_GROUPS = GROUPS.filter((g) => g.value !== "list" && g.value !== "area");
/** Work's Group by (2026-11-12): no List or Category, plus Owner. Its smart lists group by Area when left on Custom. */
export const WORK_GROUPS: { value: GroupBy; label: string }[] = [
  { value: "custom", label: "Custom" },
  { value: "area", label: "Area" },
  { value: "date", label: "Date" },
  { value: "created", label: "Created time" },
  { value: "priority", label: "Priority" },
  { value: "owner", label: "Owner" },
  { value: "none", label: "None" },
];
export const WORK_AREA_GROUPS = WORK_GROUPS.filter((g) => g.value !== "area");

/** Order (Oldest / Newest first) shows only on these lists. */
export const ORDER_LISTS = ["today", "upcoming", "work.today", "work.upcoming"];

/** How each list groups when left alone (what its own layout already does). */
export const NATIVE: Record<string, GroupBy> = {
  inbox: "none",
  today: "area",
  upcoming: "date",
  anytime: "area",
  someday: "none",
  logbook: "date",
};

export const VIEW_LISTS = Object.keys(NATIVE);

/** An Area's view is saved under `area.<id>`; it groups its own way when left on Custom. */
export function nativeGroup(list: string): GroupBy {
  if (list.startsWith("area.") || list.startsWith("work.area.")) return "kind";
  if (list.startsWith("work.")) return list === "work.upcoming" || list === "work.logbook" ? "date" : "area";
  return NATIVE[list] ?? "none";
}

function defaults(list: string): ListView {
  return { group: "custom", sort: "custom", order: list === "logbook" ? "desc" : "asc", hideDone: true, details: false, custom: false };
}
/** Custom and Custom is the list's own layout; anything else draws the grouped one. */
const isCustom = (v: ListView) => !(v.group === "custom" && v.sort === "custom");

const KEY = (list: string) => `tagged.listView.${list}`;

function raw(list: string) {
  try {
    return localStorage.getItem(KEY(list));
  } catch {
    return null;
  }
}
function parse(list: string, text: string | null): ListView {
  try {
    if (text) {
      const v: ListView = { ...defaults(list), ...JSON.parse(text) };
      // Saved before Custom existed: left on the list's own layout means Custom and Custom.
      if (!v.custom) return { ...v, group: "custom", sort: "custom" };
      return { ...v, custom: isCustom(v) };
    }
  } catch {}
  return defaults(list);
}
function subscribe(cb: () => void) {
  window.addEventListener("tagged:list-view", cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener("tagged:list-view", cb);
    window.removeEventListener("storage", cb);
  };
}

/** The view for one list, and a setter that saves it on this device. */
export function useListView(list: string) {
  const text = useSyncExternalStore(subscribe, () => raw(list), () => null);
  const view = useMemo(() => parse(list, text), [list, text]);
  const save = useCallback(
    (next: ListView | null) => {
      try {
        if (next) localStorage.setItem(KEY(list), JSON.stringify(next));
        else localStorage.removeItem(KEY(list));
      } catch {}
      window.dispatchEvent(new Event("tagged:list-view"));
    },
    [list],
  );
  const set = useCallback(
    (patch: Partial<ListView>) => {
      const next = { ...parse(list, raw(list)), ...patch };
      save({ ...next, custom: isCustom(next) });
    },
    [list, save],
  );
  // Back to the list's own layout; Hide completed and Show details stay as they are.
  const reset = useCallback(() => {
    const d = defaults(list);
    save({ ...parse(list, raw(list)), group: d.group, sort: d.sort, order: d.order, custom: false });
  }, [list, save]);
  return { view, set, reset };
}

/** Show details: the rows read this to add their notes and next step. */
export const DetailsContext = createContext(false);
