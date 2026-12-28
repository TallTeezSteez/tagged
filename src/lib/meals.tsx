"use client";

// Meals: recipes, the meal plan, the grocery list and the pantry, in their own small store
// (like Finance's). Shared by both of us and live. Off the Meals pages it only loads a small
// index (recipe titles for Quick Find, today's meals for Today); a Meals page loads everything
// and listens for changes. Until the meals migration is applied the check fails and Meals stays
// hidden.
//
// No signal (a store with bad reception): the last loaded copy is kept on the device and shown,
// and grocery list changes (check off, add, edit, delete) wait in an outbox on the device and
// are sent when the phone is back online. The service worker (public/sw.js) keeps the grocery
// page itself opening offline.
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { keepUnchanged } from "@/lib/keep-unchanged";
import { changedFields, createGate, liveTables } from "@/lib/live-sync";
import { notify } from "@/lib/notice";
import { shrinkImage } from "@/lib/store";
import { todayISO } from "@/lib/dates";
import { addDaysTo, type GroceryItem, type GroceryPlan, type Meal, type PantryItem, type PlanEntry, type Recipe } from "@/lib/meals-math";

type MealsData = { recipes: Recipe[]; plan: PlanEntry[]; groceries: GroceryItem[]; pantry: PantryItem[] };
/** The small index loaded on every page: recipe titles, and today's meals. */
export type RecipeIndex = Pick<Recipe, "id" | "title" | "categories" | "photo_path">;
type Lite = { index: RecipeIndex[]; today: PlanEntry[] };
type State = { data: MealsData; lite: Lite; ready: boolean; loading: boolean; pending: number };

const EMPTY: MealsData = { recipes: [], plan: [], groceries: [], pantry: [] };
const TABLES = ["recipes", "meal_plan", "grocery_items", "pantry_items"] as const;
type Table = (typeof TABLES)[number];

// Saved on this device (wrapped in try/catch: a private window or full storage just skips it).
const CACHE_KEY = "tagged.meals.cache.v1";
const OUTBOX_KEY = "tagged.meals.outbox.v1";
const READY_KEY = "tagged.meals.ready";
function readJSON<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
function writeJSON(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Full or blocked: the app still works, just not offline.
  }
}

/** A grocery list change waiting to be sent. */
type Op = { kind: "upsert"; rows: GroceryItem[] } | { kind: "update"; id: string; patch: Partial<GroceryItem> } | { kind: "delete"; ids: string[] };

/** True when a failed save failed for lack of signal (rather than being refused). */
function offlineError(error: unknown) {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  const text = String((error as { message?: string })?.message ?? error);
  return /failed to fetch|load failed|networkerror|network request failed|fetch failed/i.test(text);
}

type Meals = MealsData &
  Lite & {
    ready: boolean;
    loading: boolean;
    /** Grocery changes waiting for signal. */
    pending: number;
    /** False while the phone has no connection. */
    online: boolean;
    actions: ReturnType<typeof createEngine>["actions"];
  };
const Ctx = createContext<Meals | null>(null);

export type { MealsData };

export function MealsProvider({ children, preview }: { children: React.ReactNode; /** Fake data for the local preview page: nothing loads or saves. */ preview?: MealsData }) {
  const [state, setState] = useState<State>({ data: preview ?? EMPTY, lite: { index: preview?.recipes ?? [], today: [] }, ready: !!preview, loading: !preview, pending: 0 });
  const [engine] = useState(() => createEngine(setState));
  const [online, setOnline] = useState(true);
  const pathname = usePathname();
  const awake = !preview && pathname.startsWith("/meals");

  // The copy saved on this device first (so Meals shows with no signal), then the small index.
  useEffect(() => {
    if (preview) return;
    const t = setTimeout(() => {
      engine.restore();
      engine.probe();
    }, 0);
    const update = () => {
      setOnline(navigator.onLine);
      // Back online: send what waited, then load fresh.
      if (navigator.onLine) engine.flush().then(() => engine.probe());
    };
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      clearTimeout(t);
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, [engine, preview]);

  // On a Meals page: the service worker keeps the grocery page for no-signal trips to the store.
  useEffect(() => {
    if (!awake || !("serviceWorker" in navigator) || !navigator.onLine) return;
    navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then(() => navigator.serviceWorker.ready)
      .then((reg) => reg.active?.postMessage({ type: "keep-offline-pages" }))
      .catch(() => {});
  }, [awake]);

  useEffect(() => {
    if (!awake) return;
    const { supabase, reload } = engine;
    const first = setTimeout(reload, 0);
    // Live: only the tables that changed are loaded again (a grocery check-off on the other
    // device no longer re-downloads every recipe here), and everything is caught up after the
    // connection drops and comes back. A Paprika import adds hundreds of recipes; it pauses
    // this and reloads once at the end.
    const stop = liveTables(supabase, "meals", TABLES, (changed) => reload(changed), engine.holding);
    return () => {
      clearTimeout(first);
      stop();
    };
  }, [awake, engine]);

  // Off the Meals pages the index refreshes when the app comes back to the front.
  useEffect(() => {
    if (awake || preview) return;
    const onVisible = () => document.visibilityState === "visible" && engine.probe();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [awake, engine, preview]);

  const value = useMemo(
    () => ({ ...state.data, ...state.lite, ready: state.ready, loading: state.loading, pending: state.pending, online, actions: engine.actions }),
    [state, online, engine],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useMeals() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useMeals needs MealsProvider");
  return v;
}

/** True when Meals is there (for the tab bar and menu). */
export function useMealsReady() {
  return useContext(Ctx)?.ready ?? false;
}

type Publish = React.Dispatch<React.SetStateAction<State>>;

function createEngine(publish: Publish) {
  const supabase = createClient();
  let current = EMPTY;
  let hold = false;
  let loaded = false;
  const gate = createGate();
  let outbox: Op[] = [];
  let saveTimer: ReturnType<typeof setTimeout> | undefined;

  /** Keeps a copy on the device (recipes left out if they'd be too big to fit). */
  function keepCopy() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      const full = JSON.stringify(current);
      writeJSON(CACHE_KEY, full.length < 3_000_000 ? current : { ...current, recipes: [] });
    }, 400);
  }

  /** Shows the copy saved on this device, before anything loads. */
  function restore() {
    outbox = readJSON<Op[]>(OUTBOX_KEY) ?? [];
    const saved = readJSON<MealsData>(CACHE_KEY);
    const wasReady = readJSON<boolean>(READY_KEY) === true;
    if (saved && wasReady) {
      current = { ...EMPTY, ...saved };
      const data = current;
      publish((s) => ({ ...s, data, ready: true, loading: false, pending: outbox.length }));
    } else publish((s) => ({ ...s, pending: outbox.length }));
  }

  /** Is Meals there? Loads the small index too (recipe titles, today's meals). */
  async function probe() {
    const [index, today] = await Promise.all([
      supabase.from("recipes").select("id, title, categories, photo_path").order("title"),
      supabase.from("meal_plan").select("*").eq("day", todayISO()).order("position"),
    ]);
    const error = index.error ?? today.error;
    // No signal: keep what this device last knew.
    if (error && offlineError(error)) return publish((s) => ({ ...s, loading: s.ready ? false : s.loading }));
    writeJSON(READY_KEY, !error);
    publish((s) => ({
      ...s,
      ready: !error,
      loading: error ? false : s.loading,
      lite: error ? s.lite : { index: index.data as RecipeIndex[], today: today.data as PlanEntry[] },
    }));
  }

  /** Sends the grocery changes that waited for signal, in order (one send at a time). */
  let flushing: Promise<void> | null = null;
  function flush() {
    flushing ??= (async () => {
      while (outbox.length) {
        const op = outbox[0];
        const { error } = await runOp(op);
        if (error && offlineError(error)) break;
        if (error) console.error("Dropped a grocery change that was refused", error, op);
        outbox = outbox.slice(1);
        writeJSON(OUTBOX_KEY, outbox.length ? outbox : null);
      }
      publish((s) => ({ ...s, pending: outbox.length }));
    })().finally(() => {
      flushing = null;
    });
    return flushing;
  }

  async function runOp(op: Op): Promise<{ error: unknown }> {
    try {
      if (op.kind === "upsert") return await supabase.from("grocery_items").upsert(op.rows);
      if (op.kind === "update") return await supabase.from("grocery_items").update(op.patch).eq("id", op.id);
      return await supabase.from("grocery_items").delete().in("id", op.ids);
    } catch (error) {
      return { error };
    }
  }

  /** One table's rows. Ties in `position` (both of us adding at the same moment) are broken
   *  by id, so the order is the same on every device. */
  function load(table: Table) {
    if (table === "recipes") return supabase.from("recipes").select("*").order("title").order("id");
    if (table === "meal_plan") return supabase.from("meal_plan").select("*").order("day").order("position").order("id");
    if (table === "grocery_items") return supabase.from("grocery_items").select("*").order("position").order("id");
    return supabase.from("pantry_items").select("*").order("name").order("id");
  }
  const KEY = { recipes: "recipes", meal_plan: "plan", grocery_items: "groceries", pantry_items: "pantry" } as const;

  /** Loads these tables (all of them by default) and shows them. */
  async function reload(tables: readonly Table[] = TABLES) {
    // Anything still waiting goes first, so a fresh load doesn't undo it on screen.
    if (outbox.length) {
      await flush();
      if (outbox.length) return;
    }
    // Until everything has loaded once, a part load isn't enough.
    if (!loaded) tables = TABLES;
    const ticket = gate.begin(tables);
    const results = await Promise.all(tables.map(load));
    // A save went out while this was loading: the answer may be from before it. Load again
    // rather than flash the old value back on screen.
    if (gate.stale(ticket)) {
      setTimeout(() => reload(tables), 200);
      return;
    }
    const error = results.find((r) => r.error)?.error;
    if (error) {
      // No signal: keep showing the copy on this device.
      if (offlineError(error)) return publish((s) => ({ ...s, loading: false }));
      const at = tables.indexOf("recipes");
      publish((s) => ({ ...s, ready: at >= 0 && !loaded ? !results[at].error : s.ready, loading: false }));
      return;
    }
    // Only the tables no newer load has asked for since (a slow answer never beats a newer one).
    const keep = new Set(gate.current(ticket, tables));
    const next = { ...current } as Record<string, unknown>;
    tables.forEach((table, i) => {
      if (keep.has(table)) next[KEY[table]] = results[i].data;
    });
    current = keepUnchanged(current, next as MealsData);
    loaded = true;
    const data = current;
    writeJSON(READY_KEY, true);
    keepCopy();
    const today = todayISO();
    publish((s) => ({
      ...s,
      data,
      ready: true,
      loading: false,
      lite: { index: data.recipes.map(({ id, title, categories, photo_path }) => ({ id, title, categories, photo_path })), today: data.plan.filter((p) => p.day === today) },
    }));
  }

  const set: Set = (change) => {
    current = change(current);
    const data = current;
    publish((s) => ({ ...s, data }));
    keepCopy();
  };

  /** Sends a grocery change now, or keeps it in the outbox until there's signal. */
  async function send(op: Op) {
    const { error } = outbox.length ? { error: new Error("Failed to fetch") } : await gate.saving(() => runOp(op));
    if (!error) return true;
    if (offlineError(error)) {
      outbox = [...outbox, op];
      writeJSON(OUTBOX_KEY, outbox);
      publish((s) => ({ ...s, pending: outbox.length }));
      if (navigator.onLine) flush();
      return true;
    }
    console.error(error);
    notify("That didn't save. Check your connection and try again.", "err");
    await reload();
    return false;
  }
  /** A grocery change: shown right away, then sent (or kept for when there's signal). Several
   *  sends go in order. */
  async function grocery(change: (d: MealsData) => MealsData, ...ops: Op[]) {
    set(change);
    for (const op of ops) if (!(await send(op))) return false;
    return true;
  }

  const actions = {
    ...makeActions(supabase, set, () => reload(), () => current, grocery, gate),
    /** Stops reloading on every live change (for a big import), and reloads once when it ends. */
    holdLive(on: boolean) {
      hold = on;
      if (!on) reload();
    },
  };
  return { supabase, restore, probe, flush, reload, actions, holding: () => hold };
}

type Set = (change: (d: MealsData) => MealsData) => void;
type Supabase = ReturnType<typeof createClient>;
type RecipeFields = Partial<Omit<Recipe, "id" | "created_at" | "updated_at">>;

type GroceryWrite = (change: (d: MealsData) => MealsData, ...ops: Op[]) => Promise<boolean>;

/** A save that changed nothing because the row is gone (the other person deleted it). */
const GONE = { gone: true };

/** A web link boiled down for comparing: no www, tracking bits, #part or trailing slash. */
export function sameLinkKey(link: string | null | undefined) {
  if (!link) return "";
  try {
    const u = new URL(link.trim());
    const query = [...u.searchParams].filter(([k]) => !/^(utm_|fbclid|gclid|ref$|srsltid)/i.test(k));
    return `${u.hostname.replace(/^www\./, "").toLowerCase()}${u.pathname.replace(/\/+$/, "")}${query.length ? `?${new URLSearchParams(query)}` : ""}`;
  } catch {
    return link.trim().toLowerCase();
  }
}

function makeActions(supabase: Supabase, set: Set, reload: () => Promise<void>, get: () => MealsData, grocery: GroceryWrite, gate: ReturnType<typeof createGate>) {
  async function save(change: (d: MealsData) => MealsData, write: () => PromiseLike<{ error: unknown }>, quiet = false) {
    set(change);
    const { error } = await gate.saving(write);
    if (error) {
      if (error !== GONE) console.error(error);
      if (quiet) return false;
      notify(error === GONE ? "That was deleted on another device, so the change wasn't saved." : "That didn't save. Check your connection and try again.", "err");
      await reload();
      return false;
    }
    return true;
  }
  const now = () => new Date().toISOString();
  const nextPosition = (list: { position: number }[]) => (list.length ? Math.max(...list.map((x) => x.position)) + 1 : 1);

  /** Shrinks a photo and uploads it under recipes/; returns its path. */
  async function uploadPhoto(photo: Blob) {
    const blob = await shrinkImage(photo, 1400, 0.72);
    const path = `recipes/${crypto.randomUUID()}.jpg`;
    const up = await supabase.storage.from("photos").upload(path, blob, { contentType: "image/jpeg" });
    if (up.error) {
      console.error(up.error);
      return null;
    }
    return path;
  }

  return {
    reload,

    // ----- Recipes -----

    /** Adds a recipe (with an optional photo); returns its id. */
    async createRecipe(fields: RecipeFields & { title: string }, photo?: Blob | null, quiet = false) {
      const photo_path = photo ? await uploadPhoto(photo) : null;
      const row = {
        description: "",
        ingredients: "",
        directions: "",
        notes: "",
        nutrition: "",
        servings: "",
        prep_time: "",
        cook_time: "",
        total_time: "",
        source: "",
        source_url: null,
        rating: 0,
        favorite: false,
        categories: [],
        paprika_uid: null,
        ...fields,
        photo_path: photo_path ?? fields.photo_path ?? null,
        id: crypto.randomUUID(),
        created_at: now(),
        updated_at: now(),
      } as Recipe;
      const ok = await save(
        (d) => ({ ...d, recipes: [...d.recipes, row].sort((a, b) => a.title.localeCompare(b.title)) }),
        () => supabase.from("recipes").insert(row),
        quiet,
      );
      if (!ok && quiet) set((d) => ({ ...d, recipes: d.recipes.filter((r) => r.id !== row.id) }));
      return ok ? row.id : null;
    },
    /**
     * Changes a recipe. From the editor, pass `base` (the recipe as it was when the editor
     * opened): only the fields that differ from it are saved, so what the other person changed
     * on the same recipe meanwhile isn't undone.
     */
    updateRecipe(id: string, fields: RecipeFields, base?: Recipe | null) {
      const patch = base ? changedFields<RecipeFields>(base, fields) : fields;
      if (!Object.keys(patch).length) return Promise.resolve(true);
      const at = now();
      return save(
        (d) => ({ ...d, recipes: d.recipes.map((r) => (r.id === id ? { ...r, ...patch, updated_at: at } : r)) }),
        async () => {
          const res = await supabase.from("recipes").update({ ...patch, updated_at: at }).eq("id", id).select("id");
          return { error: res.error ?? (res.data?.length ? null : GONE) };
        },
      );
    },
    /** A recipe already here from this web link, or with this exact name (to avoid doubles). */
    findRecipe(by: { link?: string | null; title?: string }) {
      const key = sameLinkKey(by.link);
      const title = by.title?.trim().toLowerCase();
      return get().recipes.find((r) => (key && sameLinkKey(r.source_url) === key) || (title && r.title.trim().toLowerCase() === title)) ?? null;
    },
    /** A new photo (or null to remove it); the old one is deleted. */
    async setRecipePhoto(id: string, photo: Blob | null) {
      const old = get().recipes.find((r) => r.id === id)?.photo_path ?? null;
      const photo_path = photo ? await uploadPhoto(photo) : null;
      if (photo && !photo_path) return notify("The photo didn't upload. Try again.", "err");
      const ok = await save(
        (d) => ({ ...d, recipes: d.recipes.map((r) => (r.id === id ? { ...r, photo_path } : r)) }),
        () => supabase.from("recipes").update({ photo_path }).eq("id", id),
      );
      if (ok && old) await supabase.storage.from("photos").remove([old]);
    },
    /** Deletes a recipe (and its spots on the meal plan). Returns an Undo that puts it all back;
     *  the photo is only removed once the Undo has run out. */
    async deleteRecipe(id: string) {
      const recipe = get().recipes.find((r) => r.id === id);
      const planned = get().plan.filter((p) => p.recipe_id === id);
      const listed = get().groceries.filter((g) => g.recipe_id === id).map((g) => g.id);
      const ok = await save(
        (d) => ({
          ...d,
          recipes: d.recipes.filter((r) => r.id !== id),
          plan: d.plan.filter((p) => p.recipe_id !== id),
          groceries: d.groceries.map((g) => (g.recipe_id === id ? { ...g, recipe_id: null } : g)),
        }),
        () => supabase.from("recipes").delete().eq("id", id),
      );
      if (!ok || !recipe) return () => {};
      const photo = recipe.photo_path;
      const removePhoto = photo ? setTimeout(() => supabase.storage.from("photos").remove([photo]), 10000) : undefined;
      return async () => {
        clearTimeout(removePhoto);
        const back = await save(
          (d) => ({ ...d, recipes: [...d.recipes, recipe].sort((a, b) => a.title.localeCompare(b.title)) }),
          () => supabase.from("recipes").insert(recipe),
        );
        if (!back) return;
        if (planned.length) await save((d) => ({ ...d, plan: [...d.plan, ...planned] }), () => supabase.from("meal_plan").insert(planned));
        if (listed.length)
          await save(
            (d) => ({ ...d, groceries: d.groceries.map((g) => (listed.includes(g.id) ? { ...g, recipe_id: id } : g)) }),
            () => supabase.from("grocery_items").update({ recipe_id: id }).in("id", listed),
          );
      };
    },
    /** Paprika ids already here, so a second import skips them. */
    paprikaIds() {
      return new Set(get().recipes.map((r) => r.paprika_uid).filter(Boolean) as string[]);
    },

    // ----- Meal plan -----

    addToPlan(day: string, meal: Meal, recipeId: string | null, note = "") {
      const row: PlanEntry = { id: crypto.randomUUID(), day, meal, recipe_id: recipeId, note: note.trim(), position: nextPosition(get().plan.filter((p) => p.day === day)), created_at: now() };
      save(
        (d) => ({ ...d, plan: [...d.plan, row] }),
        () => supabase.from("meal_plan").insert(row),
      );
      return row;
    },
    movePlan(id: string, day: string, meal: Meal) {
      return save(
        (d) => ({ ...d, plan: d.plan.map((p) => (p.id === id ? { ...p, day, meal } : p)) }),
        () => supabase.from("meal_plan").update({ day, meal }).eq("id", id),
      );
    },
    removeFromPlan(id: string) {
      return save(
        (d) => ({ ...d, plan: d.plan.filter((p) => p.id !== id) }),
        () => supabase.from("meal_plan").delete().eq("id", id),
      );
    },
    /** Swap: puts another recipe on planned meals (one day, or every day of the week it's on).
     *  A meal a prep batch covered stops counting as that batch's. Returns the Undo. */
    swapPlan(ids: string[], recipeId: string) {
      const before = get().plan.filter((p) => ids.includes(p.id));
      const linked = before.filter((p) => p.prep_recipe_id).map((p) => p.id);
      const plain = before.filter((p) => !p.prep_recipe_id).map((p) => p.id);
      save(
        (d) => ({ ...d, plan: d.plan.map((p) => (ids.includes(p.id) ? { ...p, recipe_id: recipeId, note: "", ...(p.prep_recipe_id ? { prep_recipe_id: null } : {}) } : p)) }),
        async () => {
          if (plain.length) {
            const r = await supabase.from("meal_plan").update({ recipe_id: recipeId, note: "" }).in("id", plain);
            if (r.error) return r;
          }
          // Only rows that had a prep link name that column, so this works before the meal_prep migration too.
          if (linked.length) return supabase.from("meal_plan").update({ recipe_id: recipeId, note: "", prep_recipe_id: null }).in("id", linked);
          return { error: null };
        },
      );
      return () => {
        save(
          (d) => ({
            ...d,
            plan: d.plan.map((p) => {
              const old = before.find((b) => b.id === p.id);
              return old ? { ...p, recipe_id: old.recipe_id, note: old.note, ...(old.prep_recipe_id ? { prep_recipe_id: old.prep_recipe_id } : {}) } : p;
            }),
          }),
          async () => {
            for (const old of before) {
              const r = await supabase
                .from("meal_plan")
                .update({ recipe_id: old.recipe_id, note: old.note, ...(old.prep_recipe_id ? { prep_recipe_id: old.prep_recipe_id } : {}) })
                .eq("id", old.id);
              if (r.error) return r;
            }
            return { error: null };
          },
        );
      };
    },
    /** Drag and drop: a planned meal to another day (or another spot in its day). */
    placePlan(id: string, day: string, position: number) {
      return save(
        (d) => ({ ...d, plan: d.plan.map((p) => (p.id === id ? { ...p, day, position } : p)) }),
        () => supabase.from("meal_plan").update({ day, position }).eq("id", id),
      );
    },
    /** Repeat last week: copies one week's meals onto the week starting `to` (same weekdays and
     *  meals), skipping any already there. Returns the new rows, for Undo. */
    copyWeek(from: string, to: string) {
      const utc = (iso: string) => {
        const [y, m, d] = iso.split("-").map(Number);
        return Date.UTC(y, m - 1, d);
      };
      const gap = Math.round((utc(to) - utc(from)) / 86400000);
      const plan = get().plan;
      const inWeek = (day: string, start: string) => day >= start && day <= addDaysTo(start, 6);
      const target = plan.filter((p) => inWeek(p.day, to));
      const rows: PlanEntry[] = plan
        .filter((p) => inWeek(p.day, from))
        .map((p) => ({ ...p, id: crypto.randomUUID(), day: addDaysTo(p.day, gap), created_at: now(), ...(p.prep_recipe_id ? { prep_recipe_id: null } : {}) }))
        .filter((r) => !target.some((t) => t.day === r.day && t.meal === r.meal && t.recipe_id === r.recipe_id && t.note === r.note));
      if (rows.length) save((d) => ({ ...d, plan: [...d.plan, ...rows] }), () => supabase.from("meal_plan").insert(rows));
      return rows;
    },
    /** Takes plan entries off (Undo for Repeat last week). */
    removePlans(ids: string[]) {
      return save(
        (d) => ({ ...d, plan: d.plan.filter((p) => !ids.includes(p.id)) }),
        () => supabase.from("meal_plan").delete().in("id", ids),
      );
    },
    /** Puts back plan entries (Undo). */
    restorePlan(rows: PlanEntry[]) {
      return save(
        (d) => ({ ...d, plan: [...d.plan, ...rows] }),
        () => supabase.from("meal_plan").insert(rows),
      );
    },

    // ----- Grocery list -----

    addGroceries(rows: { name: string; aisle: string; recipe_id?: string | null }[]) {
      let pos = nextPosition(get().groceries);
      const full: GroceryItem[] = rows.map((r) => ({ id: crypto.randomUUID(), name: r.name.trim().slice(0, 300), aisle: r.aisle, checked: false, recipe_id: r.recipe_id ?? null, position: pos++, created_at: now() }));
      if (!full.length) return Promise.resolve(true);
      return grocery((d) => ({ ...d, groceries: [...d.groceries, ...full] }), { kind: "upsert", rows: full });
    },
    /** Adds what groceryPlan worked out: new lines, and more added to lines already there.
     *  Goes through the outbox like every grocery change, so it works with no signal.
     *  Returns how to undo it. */
    async applyGroceryPlan(plan: GroceryPlan) {
      const before = get().groceries;
      const oldNames = new Map(plan.update.map((u) => [u.id, before.find((g) => g.id === u.id)?.name ?? u.name]));
      let pos = nextPosition(before);
      const added: GroceryItem[] = plan.add.map((r) => ({ id: crypto.randomUUID(), name: r.name.slice(0, 300), aisle: r.aisle, checked: false, recipe_id: r.recipe_id, position: pos++, created_at: now() }));
      const ops: Op[] = [...(added.length ? [{ kind: "upsert" as const, rows: added }] : []), ...plan.update.map((u) => ({ kind: "update" as const, id: u.id, patch: { name: u.name } }))];
      await grocery(
        (d) => ({
          ...d,
          groceries: [
            ...d.groceries.map((g) => {
              const u = plan.update.find((x) => x.id === g.id);
              return u ? { ...g, name: u.name } : g;
            }),
            ...added,
          ],
        }),
        ...ops,
      );
      return async () => {
        const ids = added.map((a) => a.id);
        await grocery(
          (d) => ({ ...d, groceries: d.groceries.filter((g) => !ids.includes(g.id)).map((g) => (oldNames.has(g.id) ? { ...g, name: oldNames.get(g.id)! } : g)) }),
          ...(ids.length ? [{ kind: "delete" as const, ids }] : []),
          ...[...oldNames].map(([id, name]) => ({ kind: "update" as const, id, patch: { name } })),
        );
      };
    },
    updateGrocery(id: string, patch: Partial<Pick<GroceryItem, "name" | "aisle" | "checked">>) {
      return grocery((d) => ({ ...d, groceries: d.groceries.map((g) => (g.id === id ? { ...g, ...patch } : g)) }), { kind: "update", id, patch });
    },
    /** Removes lines; returns them for Undo. */
    removeGroceries(ids: string[]) {
      const gone = get().groceries.filter((g) => ids.includes(g.id));
      grocery((d) => ({ ...d, groceries: d.groceries.filter((g) => !ids.includes(g.id)) }), { kind: "delete", ids });
      return gone;
    },
    restoreGroceries(rows: GroceryItem[]) {
      return grocery((d) => ({ ...d, groceries: [...d.groceries, ...rows].sort((a, b) => a.position - b.position) }), { kind: "upsert", rows });
    },

    // ----- Pantry -----

    addPantry(rows: { name: string; aisle: string }[]) {
      const have = new Set(get().pantry.map((p) => p.name.toLowerCase()));
      const full: PantryItem[] = rows
        .map((r) => ({ name: r.name.trim().slice(0, 200), aisle: r.aisle }))
        .filter((r) => r.name && !have.has(r.name.toLowerCase()) && (have.add(r.name.toLowerCase()), true))
        .map((r) => ({ ...r, id: crypto.randomUUID(), created_at: now() }));
      if (!full.length) return Promise.resolve(true);
      return save(
        (d) => ({ ...d, pantry: [...d.pantry, ...full].sort((a, b) => a.name.localeCompare(b.name)) }),
        () => supabase.from("pantry_items").insert(full),
      );
    },
    updatePantry(id: string, patch: Partial<Pick<PantryItem, "name" | "aisle">>) {
      return save(
        (d) => ({ ...d, pantry: d.pantry.map((p) => (p.id === id ? { ...p, ...patch } : p)) }),
        () => supabase.from("pantry_items").update(patch).eq("id", id),
      );
    },
    removePantry(id: string) {
      const gone = get().pantry.find((p) => p.id === id);
      save(
        (d) => ({ ...d, pantry: d.pantry.filter((p) => p.id !== id) }),
        () => supabase.from("pantry_items").delete().eq("id", id),
      );
      return gone ?? null;
    },
    restorePantry(row: PantryItem) {
      return save(
        (d) => ({ ...d, pantry: [...d.pantry, row].sort((a, b) => a.name.localeCompare(b.name)) }),
        () => supabase.from("pantry_items").insert(row),
      );
    },
  };
}
