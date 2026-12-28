"use client";

// Meals → Freezer and the grocery list's stores: two small stores from the
// accounts_freezer_stores migration, shared by both of us and live. Until it's applied the
// loads fail and `ready` stays false, so the Freezer and the store sorting stay hidden.
import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { keepUnchanged } from "@/lib/keep-unchanged";
import { createGate, liveTables } from "@/lib/live-sync";
import { notify } from "@/lib/notice";
import { addDaysTo, parseIngredient } from "@/lib/meals-math";

export type FreezerItem = {
  id: string;
  name: string;
  recipe_id: string | null;
  prep_id: string | null;
  portions: number;
  portions_left: number;
  frozen_on: string;
  use_by: string | null;
  notes: string;
  created_at: string;
};

/** Frozen meals are at their best for about three months. */
export const FREEZER_DAYS = 90;
/** "Use soon" starts this many days before the use-by day. */
export const SOON_DAYS = 21;

export type FreezerState = "gone" | "past" | "soon" | "fine";
export function freezerState(item: Pick<FreezerItem, "portions_left" | "use_by">, today: string): FreezerState {
  if (item.portions_left <= 0) return "gone";
  if (!item.use_by) return "fine";
  if (item.use_by < today) return "past";
  return item.use_by <= addDaysTo(today, SOON_DAYS) ? "soon" : "fine";
}

/** Fake data for the local preview page (/tagged3-gallery): nothing loads or saves. */
let preview: { items: FreezerItem[]; stores: Record<string, StoreId> } | null = null;
export function previewFreezer(data: { items: FreezerItem[]; stores: Record<string, StoreId> }) {
  preview = data;
}

/** Whether the Freezer is there (the migration is applied), asked once per visit. */
let freezerThere: Promise<boolean> | null = null;
export function useFreezerReady() {
  const [there, setThere] = useState(!!preview);
  useEffect(() => {
    if (preview) return;
    freezerThere ??= Promise.resolve(createClient().from("freezer_items").select("id").limit(1)).then(
      (r) => !r.error,
      () => false,
    );
    let on = true;
    freezerThere.then((v) => on && setThere(v));
    return () => {
      on = false;
    };
  }, []);
  return there;
}

const TABLES = ["freezer_items"] as const;

export function useFreezer() {
  const [supabase] = useState(() => createClient());
  const [items, setItems] = useState<FreezerItem[]>(preview?.items ?? []);
  const [ready, setReady] = useState(!!preview);
  const [loading, setLoading] = useState(!preview);
  const [gate] = useState(() => createGate());

  const reload = useMemo(() => {
    let loadedOnce = false;
    async function run() {
      const ticket = gate.begin(TABLES);
      const r = await supabase.from("freezer_items").select("*").order("use_by", { nullsFirst: false }).order("id");
      if (gate.stale(ticket)) {
        setTimeout(run, 200);
        return;
      }
      if (!gate.current(ticket, TABLES).length) return;
      setLoading(false);
      // Only the first load decides whether the Freezer is there.
      if (r.error) return loadedOnce ? undefined : setReady(false);
      loadedOnce = true;
      setReady(true);
      setItems((d) => keepUnchanged({ items: d }, { items: r.data as FreezerItem[] }).items);
    }
    return run;
  }, [supabase, gate]);

  useEffect(() => {
    if (preview) return;
    const first = setTimeout(reload, 0);
    const stop = liveTables(supabase, "freezer", TABLES, () => reload());
    return () => {
      clearTimeout(first);
      stop();
    };
  }, [supabase, reload]);

  const actions = useMemo(() => {
    async function save(change: (d: FreezerItem[]) => FreezerItem[], write: () => PromiseLike<{ error: unknown }>) {
      setItems(change);
      if (preview) return true;
      const { error } = await gate.saving(write);
      if (error) {
        console.error(error);
        notify("That didn't save. Check your connection and try again.", "err");
        await reload();
        return false;
      }
      return true;
    }
    const sorted = (list: FreezerItem[]) => [...list].sort((a, b) => (a.use_by ?? "9999").localeCompare(b.use_by ?? "9999") || a.id.localeCompare(b.id));
    return {
      /** Puts meals in the freezer. Returns the new rows, so Undo can take them back out. */
      add(list: (Pick<FreezerItem, "name" | "portions"> & Partial<Pick<FreezerItem, "recipe_id" | "prep_id" | "frozen_on" | "use_by" | "notes">>)[], today: string) {
        const rows: FreezerItem[] = list
          .filter((x) => x.name.trim())
          .map((x) => {
            const frozen = x.frozen_on ?? today;
            return {
              id: crypto.randomUUID(),
              name: x.name.trim().slice(0, 200),
              recipe_id: x.recipe_id ?? null,
              prep_id: x.prep_id ?? null,
              portions: x.portions,
              portions_left: x.portions,
              frozen_on: frozen,
              use_by: x.use_by ?? addDaysTo(frozen, FREEZER_DAYS),
              notes: x.notes ?? "",
              created_at: new Date().toISOString(),
            };
          });
        if (rows.length) save((d) => sorted([...d, ...rows]), () => supabase.from("freezer_items").insert(rows));
        return rows;
      },
      update(id: string, patch: Partial<Omit<FreezerItem, "id" | "created_at">>) {
        if (!Object.keys(patch).length) return Promise.resolve(true);
        return save((d) => sorted(d.map((x) => (x.id === id ? { ...x, ...patch } : x))), () => supabase.from("freezer_items").update(patch).eq("id", id));
      },
      remove(ids: string[]) {
        return save((d) => d.filter((x) => !ids.includes(x.id)), () => supabase.from("freezer_items").delete().in("id", ids));
      },
      restore(rows: FreezerItem[]) {
        return save((d) => sorted([...d.filter((x) => !rows.some((r) => r.id === x.id)), ...rows]), () => supabase.from("freezer_items").upsert(rows));
      },
    };
  }, [supabase, reload, gate]);

  return { items, ready, loading, actions };
}

// ---------- Grocery stores ----------

export const STORES = [
  { id: "walmart", label: "Walmart", search: "https://www.walmart.com/search?q=" },
  { id: "costco", label: "Costco", search: "https://www.costco.com/CatalogSearch?keyword=" },
  { id: "amazon", label: "Amazon", search: "https://www.amazon.com/s?k=" },
  { id: "other", label: "Somewhere else", search: null },
] as const;
export type StoreId = (typeof STORES)[number]["id"];
/** Where a thing goes until it's been moved once: most of our shopping is Walmart. */
export const DEFAULT_STORE: StoreId = "walmart";

/** The thing itself ("3 yellow onions" → "yellow onion"), which is what a store is remembered
 *  for, and what goes in a store's search box (the amount left off). */
export const storeKey = (name: string) => (parseIngredient(name).key || name.trim().toLowerCase()).slice(0, 200);

const STORE_TABLES = ["grocery_stores"] as const;

export function useGroceryStores() {
  const [supabase] = useState(() => createClient());
  const [map, setMap] = useState<Record<string, StoreId>>(preview?.stores ?? {});
  const [ready, setReady] = useState(!!preview);
  const [gate] = useState(() => createGate());

  const reload = useMemo(() => {
    let loadedOnce = false;
    async function run() {
      const ticket = gate.begin(STORE_TABLES);
      const r = await supabase.from("grocery_stores").select("item, store");
      if (gate.stale(ticket)) {
        setTimeout(run, 200);
        return;
      }
      if (!gate.current(ticket, STORE_TABLES).length) return;
      if (r.error) return loadedOnce ? undefined : setReady(false);
      loadedOnce = true;
      setReady(true);
      setMap(Object.fromEntries((r.data ?? []).map((x) => [x.item as string, x.store as StoreId])));
    }
    return run;
  }, [supabase, gate]);

  useEffect(() => {
    if (preview) return;
    const first = setTimeout(reload, 0);
    const stop = liveTables(supabase, "grocery-stores", STORE_TABLES, () => reload());
    return () => {
      clearTimeout(first);
      stop();
    };
  }, [supabase, reload]);

  const storeOf = useMemo(() => (name: string): StoreId => map[storeKey(name)] ?? DEFAULT_STORE, [map]);

  /** Remembers which store a thing comes from (for this line and every time it's on the list). */
  async function setStore(name: string, store: StoreId) {
    const item = storeKey(name);
    if (!item) return;
    setMap((m) => ({ ...m, [item]: store }));
    if (preview) return;
    const { error } = await gate.saving(() => supabase.from("grocery_stores").upsert({ item, store, updated_at: new Date().toISOString() }));
    if (error) {
      console.error(error);
      notify("That didn't save. Check your connection and try again.", "err");
      await reload();
    }
  }

  return { ready, storeOf, setStore };
}
