"use client";

// Meals → Prep: prep days for batch cooking, in a small store used only by the Prep screen.
// A prep day has the recipes cooked that day (with how many portions) and a checklist. The
// meals a batch covers are ordinary meal plan rows with prep_recipe_id set, so they show on
// This week; they're written through the Meals store so This week updates at once. Shared by
// both of us and live (Realtime channel "meal-prep"). Until the meal_prep migration is applied
// the load fails and `ready` stays false.
import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { keepUnchanged } from "@/lib/keep-unchanged";
import { createGate, liveTables } from "@/lib/live-sync";
import { notify } from "@/lib/notice";

/** `kind` is there once the accounts_freezer_stores migration is applied (a missing one is weekly). */
export type PrepKind = "weekly" | "freezer";
export type MealPrep = { id: string; prep_on: string; title: string; notes: string; created_at: string; kind?: PrepKind };
export type PrepRecipe = { id: string; prep_id: string; recipe_id: string; portions: number; position: number; created_at: string };
export type PrepTask = { id: string; prep_id: string; title: string; done: boolean; position: number; created_at: string };
type Data = { preps: MealPrep[]; recipes: PrepRecipe[]; tasks: PrepTask[] };

const EMPTY: Data = { preps: [], recipes: [], tasks: [] };
const TABLES = ["meal_preps", "meal_prep_recipes", "meal_prep_tasks"] as const;

export function useMealPrep() {
  const [supabase] = useState(() => createClient());
  const [data, setData] = useState<Data>(EMPTY);
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(true);

  // Keeps loads and saves from stepping on each other (src/lib/live-sync.ts).
  const [gate] = useState(() => createGate());

  const reload = useMemo(() => {
    let loadedOnce = false;
    async function run() {
      const ticket = gate.begin(TABLES);
      const [preps, recipes, tasks] = await Promise.all([
        supabase.from("meal_preps").select("*").order("prep_on").order("id"),
        supabase.from("meal_prep_recipes").select("*").order("position").order("id"),
        supabase.from("meal_prep_tasks").select("*").order("position").order("id"),
      ]);
      // A save went out while this was loading: the answer may be from before it. Load again
      // rather than flash old values back on screen.
      if (gate.stale(ticket)) {
        setTimeout(run, 200);
        return;
      }
      // A newer load has started since: its answer is the one to show.
      if (!gate.current(ticket, TABLES).length) return;
      const error = preps.error ?? recipes.error ?? tasks.error;
      setLoading(false);
      // Only the first load decides whether Prep is there; a later blip keeps what's on screen.
      if (error) return loadedOnce ? undefined : setReady(false);
      loadedOnce = true;
      setReady(true);
      setData((d) => keepUnchanged(d, { preps: preps.data as MealPrep[], recipes: recipes.data as PrepRecipe[], tasks: tasks.data as PrepTask[] }));
    }
    return run;
  }, [supabase, gate]);

  useEffect(() => {
    const first = setTimeout(reload, 0);
    // Live, and caught up after the connection drops and comes back (src/lib/live-sync.ts).
    const stop = liveTables(supabase, "meal-prep", TABLES, () => reload());
    return () => {
      clearTimeout(first);
      stop();
    };
  }, [supabase, reload]);

  const actions = useMemo(() => {
    const now = () => new Date().toISOString();
    async function save(change: (d: Data) => Data, write: () => PromiseLike<{ error: unknown }>) {
      setData(change);
      const { error } = await gate.saving(write);
      if (error) {
        console.error(error);
        notify("That didn't save. Check your connection and try again.", "err");
        await reload();
        return false;
      }
      return true;
    }
    const next = (list: { position: number }[]) => (list.length ? Math.max(...list.map((x) => x.position)) + 1 : 1);
    return {
      /** Pass `kind` only once the Freezer is there (the column comes with it). */
      addPrep(prep_on: string, title = "", kind?: PrepKind) {
        const row: MealPrep = { id: crypto.randomUUID(), prep_on, title: title.trim(), notes: "", created_at: now(), ...(kind ? { kind } : {}) };
        save((d) => ({ ...d, preps: [...d.preps, row].sort((a, b) => a.prep_on.localeCompare(b.prep_on)) }), () => supabase.from("meal_preps").insert(row));
        return row;
      },
      updatePrep(id: string, patch: Partial<Pick<MealPrep, "prep_on" | "title" | "notes" | "kind">>) {
        return save((d) => ({ ...d, preps: d.preps.map((p) => (p.id === id ? { ...p, ...patch } : p)) }), () => supabase.from("meal_preps").update(patch).eq("id", id));
      },
      /** Deletes a prep day (its batches, checklist and covered meals go with it). Returns its
       *  rows, so Undo can put them back. */
      deletePrep(id: string, d: Data) {
        const kept = { prep: d.preps.find((p) => p.id === id)!, recipes: d.recipes.filter((r) => r.prep_id === id), tasks: d.tasks.filter((t) => t.prep_id === id) };
        save((x) => ({ preps: x.preps.filter((p) => p.id !== id), recipes: x.recipes.filter((r) => r.prep_id !== id), tasks: x.tasks.filter((t) => t.prep_id !== id) }), () => supabase.from("meal_preps").delete().eq("id", id));
        return kept;
      },
      async restorePrep(kept: { prep: MealPrep; recipes: PrepRecipe[]; tasks: PrepTask[] }) {
        setData((d) => ({ preps: [...d.preps, kept.prep], recipes: [...d.recipes, ...kept.recipes], tasks: [...d.tasks, ...kept.tasks] }));
        const [a, b, c] = await gate.saving(async () => {
          const a = await supabase.from("meal_preps").insert(kept.prep);
          const b = kept.recipes.length ? await supabase.from("meal_prep_recipes").insert(kept.recipes) : { error: null };
          const c = kept.tasks.length ? await supabase.from("meal_prep_tasks").insert(kept.tasks) : { error: null };
          return [a, b, c];
        });
        if (a.error || b.error || c.error) {
          notify("Some of that didn't come back. Check your connection and try again.", "err");
          await reload();
          return false;
        }
        return true;
      },
      async addRecipe(prep_id: string, recipe_id: string, portions: number, all: PrepRecipe[]) {
        const row: PrepRecipe = { id: crypto.randomUUID(), prep_id, recipe_id, portions, position: next(all.filter((r) => r.prep_id === prep_id)), created_at: now() };
        const ok = await save((d) => ({ ...d, recipes: [...d.recipes, row] }), () => supabase.from("meal_prep_recipes").insert(row));
        return ok ? row : null;
      },
      setPortions(id: string, portions: number) {
        return save((d) => ({ ...d, recipes: d.recipes.map((r) => (r.id === id ? { ...r, portions } : r)) }), () => supabase.from("meal_prep_recipes").update({ portions }).eq("id", id));
      },
      removeRecipe(id: string) {
        return save((d) => ({ ...d, recipes: d.recipes.filter((r) => r.id !== id) }), () => supabase.from("meal_prep_recipes").delete().eq("id", id));
      },
      restoreRecipe(row: PrepRecipe) {
        return save((d) => ({ ...d, recipes: [...d.recipes, row] }), () => supabase.from("meal_prep_recipes").insert(row));
      },
      addTasks(prep_id: string, titles: string[], all: PrepTask[]) {
        let pos = next(all.filter((t) => t.prep_id === prep_id));
        const rows: PrepTask[] = titles.map((title) => ({ id: crypto.randomUUID(), prep_id, title: title.trim().slice(0, 300), done: false, position: pos++, created_at: now() })).filter((t) => t.title);
        if (!rows.length) return Promise.resolve(true);
        return save((d) => ({ ...d, tasks: [...d.tasks, ...rows] }), () => supabase.from("meal_prep_tasks").insert(rows));
      },
      updateTask(id: string, patch: Partial<Pick<PrepTask, "title" | "done">>) {
        return save((d) => ({ ...d, tasks: d.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)) }), () => supabase.from("meal_prep_tasks").update(patch).eq("id", id));
      },
      removeTask(id: string) {
        return save((d) => ({ ...d, tasks: d.tasks.filter((t) => t.id !== id) }), () => supabase.from("meal_prep_tasks").delete().eq("id", id));
      },
      restoreTask(row: PrepTask) {
        return save((d) => ({ ...d, tasks: [...d.tasks, row] }), () => supabase.from("meal_prep_tasks").insert(row));
      },
    };
  }, [supabase, reload, gate]);

  return { ...data, data, ready, loading, actions };
}
