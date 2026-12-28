"use client";

// Meals → Food storage: the long-term shelf (cases of water, canned goods, rice, wheat), in
// its own small store. Each thing has how much we have, how much we want on hand, a best-by
// day and where it's kept. Shared by both of us and live. From the accounts_freezer_stores
// migration: until it's applied the load fails and `ready` stays false.
import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { keepUnchanged } from "@/lib/keep-unchanged";
import { createGate, liveTables } from "@/lib/live-sync";
import { notify } from "@/lib/notice";
import { addDaysTo } from "@/lib/meals-math";

export type StoredFood = {
  id: string;
  name: string;
  category: string;
  have: number;
  want: number | null;
  unit: string;
  best_by: string | null;
  place: string;
  notes: string;
  created_at: string;
};

export const STORAGE_CATEGORIES = ["Water", "Grains & pasta", "Canned goods", "Baking", "Meat & protein", "Fruit & vegetables", "Freeze-dried", "Snacks & drinks", "Household", "Other"] as const;
/** "Rotate soon" starts this many days before the best-by day. */
export const ROTATE_DAYS = 90;

export const isLow = (x: Pick<StoredFood, "have" | "want">) => x.want !== null && x.have < x.want;
export const rotateSoon = (x: Pick<StoredFood, "have" | "best_by">, today: string) => x.have > 0 && !!x.best_by && x.best_by <= addDaysTo(today, ROTATE_DAYS);
/** 2 → "2", 1.5 → "1.5". */
export const amountText = (n: number) => String(Math.round(n * 100) / 100);

/** Fake data for the local preview page (/tagged3-gallery): nothing loads or saves. */
let preview: StoredFood[] | null = null;
export function previewFoodStorage(rows: StoredFood[]) {
  preview = rows;
}

const TABLES = ["food_storage"] as const;

export function useFoodStorage() {
  const [supabase] = useState(() => createClient());
  const [items, setItems] = useState<StoredFood[]>(preview ?? []);
  const [ready, setReady] = useState(!!preview);
  const [loading, setLoading] = useState(!preview);
  const [gate] = useState(() => createGate());

  const reload = useMemo(() => {
    let loadedOnce = false;
    async function run() {
      const ticket = gate.begin(TABLES);
      const r = await supabase.from("food_storage").select("*").order("name").order("id");
      if (gate.stale(ticket)) {
        setTimeout(run, 200);
        return;
      }
      if (!gate.current(ticket, TABLES).length) return;
      setLoading(false);
      // Only the first load decides whether Food storage is there.
      if (r.error) return loadedOnce ? undefined : setReady(false);
      loadedOnce = true;
      setReady(true);
      const rows = (r.data ?? []).map((x) => ({ ...x, have: Number(x.have), want: x.want === null ? null : Number(x.want) })) as StoredFood[];
      setItems((d) => keepUnchanged({ items: d }, { items: rows }).items);
    }
    return run;
  }, [supabase, gate]);

  useEffect(() => {
    if (preview) return;
    const first = setTimeout(reload, 0);
    const stop = liveTables(supabase, "food-storage", TABLES, () => reload());
    return () => {
      clearTimeout(first);
      stop();
    };
  }, [supabase, reload]);

  const actions = useMemo(() => {
    async function save(change: (d: StoredFood[]) => StoredFood[], write: () => PromiseLike<{ error: unknown }>) {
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
    const sorted = (list: StoredFood[]) => [...list].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
    return {
      add(fields: Omit<StoredFood, "id" | "created_at">) {
        const row: StoredFood = { ...fields, id: crypto.randomUUID(), created_at: new Date().toISOString() };
        return save((d) => sorted([...d, row]), () => supabase.from("food_storage").insert(row));
      },
      /** Changes only these fields, so what the other person changed on it meanwhile stays. */
      update(id: string, patch: Partial<Omit<StoredFood, "id" | "created_at">>) {
        if (!Object.keys(patch).length) return Promise.resolve(true);
        return save((d) => sorted(d.map((x) => (x.id === id ? { ...x, ...patch } : x))), () => supabase.from("food_storage").update(patch).eq("id", id));
      },
      remove(id: string) {
        return save((d) => d.filter((x) => x.id !== id), () => supabase.from("food_storage").delete().eq("id", id));
      },
      restore(row: StoredFood) {
        return save((d) => sorted([...d.filter((x) => x.id !== row.id), row]), () => supabase.from("food_storage").upsert(row));
      },
    };
  }, [supabase, reload, gate]);

  return { items, ready, loading, actions };
}
