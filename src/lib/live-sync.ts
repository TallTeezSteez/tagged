// Shared by the Finance, Meals and Meal prep stores, for two people editing at the same time.
// A plain file (no "use client").
//
// liveTables: listens for changes and says which tables changed, so a store reloads only
// those; it also catches up after the live connection drops and comes back (a laptop lid,
// a wifi blip), which a plain subscribe() never did.
//
// createGate: keeps loads and saves from stepping on each other. A load that was asked for
// before a newer one, or that was running while a save went out, is thrown away and run
// again, so an edit never flickers back to its old value.
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Listens to these tables on one Realtime channel. `onChange` gets the tables that changed
 * (bursts are gathered for a quarter second), or every table when it should catch up: the
 * connection came back, the app came back to the front, the device came back online, or the
 * window got the cursor after a while away. Returns how to stop.
 */
export function liveTables<T extends string>(
  supabase: SupabaseClient,
  name: string,
  tables: readonly T[],
  onChange: (changed: T[]) => void,
  /** While this is true, changes are skipped (a big import reloads once at its end). */
  paused: () => boolean = () => false,
) {
  let waiting = new Set<T>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let lastAll = Date.now();
  const flush = () => {
    const changed = [...waiting];
    waiting = new Set();
    if (changed.length === tables.length) lastAll = Date.now();
    if (changed.length) onChange(changed);
  };
  const soon = (which: readonly T[]) => {
    if (paused()) return;
    for (const t of which) waiting.add(t);
    clearTimeout(timer);
    timer = setTimeout(flush, 250);
  };
  const all = () => soon(tables);

  let channel = supabase.channel(name);
  for (const table of tables) channel = channel.on("postgres_changes", { event: "*", schema: "public", table }, () => soon([table]));
  // The first SUBSCRIBED is the normal start. A later one means the connection dropped and
  // came back, and whatever changed in between never arrived: load everything again.
  let joined = false;
  channel.subscribe((status) => {
    if (status !== "SUBSCRIBED") return;
    if (joined) all();
    joined = true;
  });

  const onVisible = () => document.visibilityState === "visible" && all();
  // A safety net for a computer that sat open: at most once every 30 seconds.
  const onFocus = () => Date.now() - lastAll > 30_000 && all();
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("online", all);
  window.addEventListener("focus", onFocus);
  return () => {
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("online", all);
    window.removeEventListener("focus", onFocus);
    supabase.removeChannel(channel);
  };
}

export type Ticket = { id: number; epoch: number };

export function createGate() {
  let counter = 0;
  let epoch = 0;
  let saving = 0;
  const newest = new Map<string, number>();
  return {
    /** Call when a load starts, with the tables it's loading. */
    begin(tables: readonly string[]): Ticket {
      const id = ++counter;
      for (const t of tables) newest.set(t, id);
      return { id, epoch };
    },
    /** True when a save went out (or is still going) since this load began: its answer may
     *  be from before the save, so don't show it; load again. */
    stale(ticket: Ticket) {
      return saving > 0 || epoch !== ticket.epoch;
    },
    /** The tables of this load that no newer load has asked for since. */
    current<T extends string>(ticket: Ticket, tables: readonly T[]) {
      return tables.filter((t) => newest.get(t) === ticket.id);
    },
    /** Wrap every save in this, so loads know one is going. */
    async saving<R>(write: () => PromiseLike<R>): Promise<R> {
      saving++;
      epoch++;
      try {
        return await write();
      } finally {
        saving--;
        epoch++;
      }
    },
  };
}

/** Only the fields of `next` that differ from `base`: what an editor really changed. Saving
 *  just these keeps whatever the other person changed on the same record meanwhile. */
export function changedFields<T extends object>(base: T, next: Partial<T>): Partial<T> {
  const out: Partial<T> = {};
  for (const key of Object.keys(next) as (keyof T)[]) {
    if (JSON.stringify(base[key] ?? null) !== JSON.stringify(next[key] ?? null)) out[key] = next[key];
  }
  return out;
}
