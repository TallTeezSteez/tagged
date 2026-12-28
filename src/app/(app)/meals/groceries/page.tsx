"use client";

// Meals → Groceries: one shared list, grouped by aisle (guessed from the name, changeable).
// Type to add; tap the box at the store to check it off (it drops to In the cart); tap the
// name to change it, move its aisle, put it in the pantry or delete it. Clear checked has Undo.
import { useMemo, useState } from "react";
import { Sheet } from "@/components/sheet";
import { useUndoToast } from "@/components/undo-toast";
import { MealsPage } from "@/components/meals/parts";
import { useMeals } from "@/lib/meals";
import { STORES, storeKey, useGroceryStores, type StoreId } from "@/lib/freezer";
import { notify } from "@/lib/notice";
import { AISLES, guessAisle, parseIngredient, type GroceryItem } from "@/lib/meals-math";

export default function GroceriesPage() {
  const { groceries, recipes, actions, online, pending } = useMeals();
  const [text, setText] = useState("");
  const [editing, setEditing] = useState<GroceryItem | null>(null);
  const [toast, showToast] = useUndoToast("bottom-[calc(var(--tabbar)+1rem)] md:bottom-6");
  const recipeTitle = useMemo(() => new Map(recipes.map((r) => [r.id, r.title])), [recipes]);
  // Stores (2026-11-21, hidden until the accounts_freezer_stores migration is applied): each
  // thing remembers the store we buy it at, and the list can show one store at a time.
  const stores = useGroceryStores();
  const [store, setStore] = useState<StoreId | "all">("all");
  const allOpen = groceries.filter((g) => !g.checked);
  const counts = useMemo(() => {
    const out: Record<string, number> = {};
    for (const g of allOpen) out[stores.storeOf(g.name)] = (out[stores.storeOf(g.name)] ?? 0) + 1;
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- allOpen is rebuilt from groceries each render
  }, [groceries, stores.storeOf]);
  const inStore = (g: GroceryItem) => !stores.ready || store === "all" || stores.storeOf(g.name) === store;
  const open = allOpen.filter(inStore);
  const checked = groceries.filter((g) => g.checked && inStore(g));
  const picked = STORES.find((x) => x.id === store) ?? null;
  const groups = AISLES.map((a) => ({ aisle: a, items: open.filter((g) => g.aisle === a || (a === "Other" && !(AISLES as readonly string[]).includes(g.aisle))) })).filter((g) => g.items.length);

  function add(e: React.FormEvent) {
    e.preventDefault();
    // Paste several lines at once and each becomes an item.
    const names = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (!names.length) return;
    actions.addGroceries(names.map((name) => ({ name, aisle: guessAisle(parseIngredient(name).rest || name) })));
    setText("");
  }

  const row = (g: GroceryItem) => (
    <div key={g.id} className="flex items-center gap-3 pr-2 pl-3.5">
      <button
        type="button"
        aria-label={g.checked ? `Uncheck ${g.name}` : `Check off ${g.name}`}
        aria-pressed={g.checked}
        onClick={() => actions.updateGrocery(g.id, { checked: !g.checked })}
        className={`relative flex size-[22px] shrink-0 items-center justify-center rounded-xs border-[1.6px] text-[13px] text-paper before:absolute before:-inset-3 before:content-[''] ${g.checked ? "border-ok bg-ok" : "border-overlay"}`}
      >
        {g.checked && "✓"}
      </button>
      <button type="button" onClick={() => setEditing(g)} className="min-w-0 flex-1 py-2.5 text-left">
        <span className={`block text-[16px] ${g.checked ? "text-muted line-through" : "font-semibold"}`}>{g.name}</span>
        {g.recipe_id && recipeTitle.get(g.recipe_id) && <span className="block truncate text-[12px] text-muted">{recipeTitle.get(g.recipe_id)}</span>}
      </button>
      {stores.ready && !g.checked && <StoreMark id={stores.storeOf(g.name)} name={g.name} link={store !== "all"} />}
    </div>
  );

  async function copyList() {
    const text = groups.map((group) => `${group.aisle}\n${group.items.map((g) => `- ${g.name}`).join("\n")}`).join("\n\n");
    try {
      await navigator.clipboard.writeText(text);
      notify(`Copied ${open.length} ${open.length === 1 ? "item" : "items"}`);
    } catch {
      notify("Couldn't copy the list on this device.", "err");
    }
  }

  return (
    <MealsPage title="Groceries" sub={open.length ? `${open.length} to get` : "All set"}>
      <form onSubmit={add} className="mt-3 flex gap-2">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Add an item"
          aria-label="Add an item"
          enterKeyHint="done"
          className="h-11 min-w-0 flex-1 rounded-lg bg-surface px-3.5 text-[16px] outline-none placeholder:text-muted"
        />
        <button type="submit" disabled={!text.trim()} className="bg-accent hover:bg-accent-hover text-accent-ink h-11 rounded-md px-4 text-[15px] font-semibold">
          Add
        </button>
      </form>

      {(!online || pending > 0) && (
        <p role="status" className="mt-2.5 rounded-lg bg-warn-soft px-3.5 py-2.5 text-[14px] leading-[19px]">
          <b>{online ? "Sending…" : "No signal."}</b> {pending > 0 ? `${pending} ${pending === 1 ? "change" : "changes"} saved on this phone` : "Checks are saved on this phone"} and sent when you&apos;re back online.
        </p>
      )}

      {stores.ready && allOpen.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5" role="group" aria-label="Store">
          {[{ id: "all" as const, label: "All" }, ...STORES.filter((x) => counts[x.id] || x.id === store)].map((x) => {
            const on = x.id === store;
            const count = x.id === "all" ? allOpen.length : (counts[x.id] ?? 0);
            return (
              <button key={x.id} type="button" aria-pressed={on} onClick={() => setStore(x.id)} className={`h-8 rounded-md px-3 text-[13px] font-semibold ${on ? "bg-accent text-accent-ink" : "bg-surface"}`}>
                {x.label} <span className={on ? "" : "text-muted"}>{count}</span>
              </button>
            );
          })}
          {picked && open.length > 0 && (
            <button type="button" onClick={copyList} className="ml-auto h-8 rounded-md bg-surface px-3 text-[13px] font-semibold text-accent">
              Copy this list
            </button>
          )}
        </div>
      )}
      {picked?.search && open.length > 0 && (
        <p className="px-1 pt-2 text-[13px] text-muted">
          Tap <b>Find ↗</b> on a line to look it up at {picked.label} and add it to your cart there.
        </p>
      )}

      <div className="lg:columns-2 lg:gap-6 3xl:columns-3">
        {groups.map((group) => (
          <section key={group.aisle} className="break-inside-avoid">
            <div className="flex items-baseline gap-2 px-1.5 pt-4 pb-2">
              <span className="text-[13px] font-semibold text-muted">{group.aisle}</span>
              <span className="text-[13px] text-muted">{group.items.length}</span>
            </div>
            <div className="bg-surface/30 border border-line-soft rounded-lg divide-y divide-line-soft overflow-hidden">{group.items.map(row)}</div>
          </section>
        ))}
      </div>
      {!groceries.length && <p className="mt-8 text-center text-[15px] text-muted">Nothing on the list. Add items here, or from a recipe or This week.</p>}

      {checked.length > 0 && (
        <section className="lg:max-w-[50%]">
          <div className="flex items-baseline gap-2 px-1.5 pt-5 pb-2">
            <span className="text-[13px] font-semibold text-ok">In the cart</span>
            <span className="text-[13px] text-muted">{checked.length}</span>
            <button
              type="button"
              onClick={() => {
                const gone = actions.removeGroceries(checked.map((g) => g.id));
                showToast(`Cleared ${gone.length}`, () => actions.restoreGroceries(gone));
              }}
              className="ml-auto text-[14px] font-semibold text-accent"
            >
              Clear checked
            </button>
          </div>
          <div className="bg-surface/30 border border-line-soft rounded-lg divide-y divide-line-soft overflow-hidden">{checked.map(row)}</div>
        </section>
      )}

      {editing && (
        <GrocerySheet
          item={editing}
          store={stores.ready ? stores.storeOf(editing.name) : null}
          onStore={(id) => stores.setStore(editing.name, id)}
          onClose={() => setEditing(null)}
          onDelete={() => {
            const gone = actions.removeGroceries([editing.id]);
            showToast("Deleted", () => actions.restoreGroceries(gone));
            setEditing(null);
          }}
          onPantry={() => {
            const name = parseIngredient(editing.name).rest || editing.name;
            actions.addPantry([{ name, aisle: editing.aisle }]);
            const gone = actions.removeGroceries([editing.id]);
            showToast(`${name} is in the pantry`, () => actions.restoreGroceries(gone));
            setEditing(null);
          }}
        />
      )}
      {toast}
    </MealsPage>
  );
}

/** A line's store: a small label in All (only when it isn't Walmart, the usual one), or a
 *  link that looks the thing up at the store while one store is showing. */
function StoreMark({ id, name, link }: { id: StoreId; name: string; link: boolean }) {
  const s = STORES.find((x) => x.id === id);
  if (!s) return null;
  if (link) {
    if (!s.search) return null;
    return (
      <a href={`${s.search}${encodeURIComponent(storeKey(name))}`} target="_blank" rel="noreferrer" aria-label={`Find ${name} at ${s.label}`} className="flex h-9 shrink-0 items-center rounded-md px-2 text-[13px] font-semibold text-accent">
        Find ↗
      </a>
    );
  }
  if (id === "walmart") return null;
  return <span className="shrink-0 rounded-sm bg-surface px-1.5 py-0.5 text-[11px] font-semibold text-muted">{id === "other" ? "Other" : s.label}</span>;
}

function GrocerySheet({
  item,
  store,
  onStore,
  onClose,
  onDelete,
  onPantry,
}: {
  item: GroceryItem;
  /** The store it's bought at, or null while stores aren't there yet. */
  store: StoreId | null;
  onStore: (id: StoreId) => void;
  onClose: () => void;
  onDelete: () => void;
  onPantry: () => void;
}) {
  const { actions } = useMeals();
  const [name, setName] = useState(item.name);
  const [aisle, setAisle] = useState(item.aisle);
  const [at, setAt] = useState(store);
  return (
    <Sheet open onClose={onClose} title="Grocery item">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          if (name.trim() !== item.name || aisle !== item.aisle) actions.updateGrocery(item.id, { name: name.trim(), aisle });
          if (at && at !== store) onStore(at);
          onClose();
        }}
        className="flex flex-col gap-3"
      >
        <input value={name} onChange={(e) => setName(e.target.value)} aria-label="Item" className="w-full rounded-lg bg-well px-3 py-2.5 text-[17px] font-semibold outline-none" />
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Aisle">
          {AISLES.map((a) => (
            <button key={a} type="button" aria-pressed={a === aisle} onClick={() => setAisle(a)} className={`h-8 rounded-md px-3 text-[13px] ${a === aisle ? "bg-accent hover:bg-accent-hover text-accent-ink font-semibold" : "bg-well font-semibold"}`}>
              {a}
            </button>
          ))}
        </div>
        {at && (
          <div>
            <div className="px-1 pb-1.5 text-[12px] font-semibold tracking-[0.6px] text-muted">WHERE WE BUY IT · REMEMBERED FOR NEXT TIME</div>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Store">
              {STORES.map((s) => (
                <button key={s.id} type="button" aria-pressed={s.id === at} onClick={() => setAt(s.id)} className={`h-8 rounded-md px-3 text-[13px] font-semibold ${s.id === at ? "bg-accent hover:bg-accent-hover text-accent-ink" : "bg-well"}`}>
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        )}
        <button type="submit" className="bg-accent hover:bg-accent-hover text-accent-ink min-h-[50px] rounded-md text-[17px] font-semibold">
          Save
        </button>
        <div className="flex gap-2">
          <button type="button" onClick={onPantry} className="min-h-11 flex-1 rounded-pill bg-well text-[15px] font-semibold">
            Have it · to pantry
          </button>
          <button type="button" onClick={onDelete} className="min-h-11 flex-1 rounded-pill bg-err-soft text-[15px] font-semibold text-err">
            Delete
          </button>
        </div>
      </form>
    </Sheet>
  );
}
