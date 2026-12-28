"use client";

// Meals → Food storage: the long-term shelf. Each thing shows how
// much we have of how much we want, its best-by day and where it's kept; − and + change the
// count as things get used or bought. Low (under what we want) and Rotate soon (best by in
// the next 90 days, or passed) can be shown on their own, and what's low goes on the grocery
// list in one tap. Shared by both of us and live. Hidden until the accounts_freezer_stores
// migration is applied.
import { useState } from "react";
import { IosSegmented } from "@/components/ios";
import { Sheet } from "@/components/sheet";
import { useUndoToast } from "@/components/undo-toast";
import { MealsPage, PlusButton } from "@/components/meals/parts";
import { todayISO } from "@/lib/dates";
import { STORAGE_CATEGORIES, amountText, isLow, rotateSoon, useFoodStorage, type StoredFood } from "@/lib/food-storage";
import { useMeals } from "@/lib/meals";
import { guessAisle } from "@/lib/meals-math";
import { changedFields } from "@/lib/live-sync";
import { notify } from "@/lib/notice";

const monthYear = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

export default function FoodStoragePage() {
  const storage = useFoodStorage();
  const meals = useMeals();
  const today = todayISO();
  const [show, setShow] = useState<"all" | "low" | "rotate">("all");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<StoredFood | null>(null);
  const [toast, showToast] = useUndoToast("bottom-[calc(var(--tabbar)+1rem)] md:bottom-6");

  const low = storage.items.filter(isLow);
  const rotate = storage.items.filter((x) => rotateSoon(x, today));
  const shown = show === "low" ? low : show === "rotate" ? rotate : storage.items;
  const groups = STORAGE_CATEGORIES.map((c) => ({
    category: c as string,
    items: shown.filter((x) => x.category === c || (c === "Other" && !(STORAGE_CATEGORIES as readonly string[]).includes(x.category))),
  })).filter((g) => g.items.length);

  function lowToGroceries() {
    const onList = new Set(meals.groceries.filter((g) => !g.checked).map((g) => g.name.toLowerCase()));
    const lines = low.map((x) => `${amountText((x.want ?? 0) - x.have)} ${x.unit ? `${x.unit} ` : ""}${x.name}`.trim()).filter((l) => !onList.has(l.toLowerCase()));
    if (!lines.length) return notify("What's low is already on the grocery list.");
    meals.actions.addGroceries(lines.map((name) => ({ name, aisle: guessAisle(name) })));
    notify(`${lines.length} ${lines.length === 1 ? "item" : "items"} added to Groceries`);
  }

  const row = (x: StoredFood) => {
    const lowNow = isLow(x);
    const soon = rotateSoon(x, today);
    const passed = soon && x.best_by! < today;
    return (
      <div key={x.id} className="flex items-center gap-2 py-2 pr-2 pl-3.5">
        <button type="button" onClick={() => setEditing(x)} className="min-w-0 flex-1 text-left">
          <span className="block truncate text-[16px] font-semibold">{x.name}</span>
          <span className="block truncate text-[13px] text-muted">
            <b className={lowNow ? "text-warn" : "text-ink"}>
              {amountText(x.have)}
              {x.want !== null ? ` of ${amountText(x.want)}` : ""}
              {x.unit ? ` ${x.unit}` : ""}
            </b>
            {lowNow && <span className="font-semibold text-warn"> · low</span>}
            {x.best_by && (
              <>
                {" · "}
                <span className={passed ? "font-semibold text-err" : soon ? "font-semibold text-warn" : ""}>{passed ? `best by ${monthYear(x.best_by)} has passed` : `best by ${monthYear(x.best_by)}`}</span>
              </>
            )}
            {x.place && ` · ${x.place}`}
          </span>
        </button>
        <button type="button" aria-label={`One less ${x.name}`} disabled={x.have <= 0} onClick={() => storage.actions.update(x.id, { have: Math.max(0, x.have - 1) })} className="flex size-9 shrink-0 items-center justify-center rounded-pill bg-surface text-[18px] font-semibold">
          −
        </button>
        <button type="button" aria-label={`One more ${x.name}`} onClick={() => storage.actions.update(x.id, { have: x.have + 1 })} className="flex size-9 shrink-0 items-center justify-center rounded-pill bg-surface text-[18px] font-semibold">
          +
        </button>
      </div>
    );
  };

  return (
    <MealsPage
      title="Food storage"
      sub={storage.ready ? (storage.items.length ? `${storage.items.length} ${storage.items.length === 1 ? "thing" : "things"} on the shelf${low.length ? ` · ${low.length} low` : ""}${rotate.length ? ` · ${rotate.length} to rotate soon` : ""}` : "The long-term shelf: what you have, what you want on hand, and when to rotate it") : undefined}
      right={storage.ready ? <PlusButton label="Add to food storage" onClick={() => setAdding(true)} /> : null}
    >
      {storage.loading ? (
        <p className="mt-8 text-center text-muted">Loading…</p>
      ) : !storage.ready ? (
        <p className="bg-surface/30 border border-line-soft rounded-lg mt-4 p-5 text-center text-muted">Food storage needs a database update that isn&apos;t applied yet.</p>
      ) : (
        <>
          {storage.items.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-2.5">
              <IosSegmented
                className="min-w-[280px] flex-1 lg:max-w-[440px]"
                label="Show"
                value={show}
                onChange={setShow}
                options={[
                  ["all", `All ${storage.items.length}`],
                  ["low", `Low ${low.length}`],
                  ["rotate", `Rotate soon ${rotate.length}`],
                ]}
              />
              {low.length > 0 && (
                <button type="button" onClick={lowToGroceries} className="h-9 rounded-md bg-surface px-3.5 text-[14px] font-semibold text-accent lg:ml-auto">
                  Add what&apos;s low to Groceries
                </button>
              )}
            </div>
          )}
          <div className="lg:columns-2 lg:gap-6 3xl:columns-3">
            {groups.map((group) => (
              <section key={group.category} className="break-inside-avoid">
                <div className="flex items-baseline gap-2 px-1.5 pt-4 pb-2">
                  <span className="text-[13px] font-semibold text-muted">{group.category}</span>
                  <span className="text-[13px] text-muted">{group.items.length}</span>
                </div>
                <div className="bg-surface/30 border border-line-soft rounded-lg divide-y divide-line-soft overflow-hidden">{group.items.map(row)}</div>
              </section>
            ))}
          </div>
          {!storage.items.length && (
            <p className="mt-8 text-center text-[15px] text-muted">Nothing here yet. Add what&apos;s on the shelf now, with how much you&apos;d like to keep on hand.</p>
          )}
          {storage.items.length > 0 && !shown.length && <p className="mt-8 text-center text-[15px] text-muted">{show === "low" ? "Nothing is low." : "Nothing needs rotating in the next 3 months."}</p>}
        </>
      )}

      {(adding || editing) && (
        <StorageSheet
          key={editing?.id ?? "new"}
          item={editing}
          onClose={() => {
            setAdding(false);
            setEditing(null);
          }}
          onSave={(fields) => {
            // A change saves only the fields that were edited.
            if (editing) storage.actions.update(editing.id, changedFields(editing, fields));
            else storage.actions.add(fields);
          }}
          onDelete={
            editing
              ? () => {
                  const gone = editing;
                  storage.actions.remove(gone.id);
                  showToast(`Removed ${gone.name}`, () => storage.actions.restore(gone));
                }
              : undefined
          }
        />
      )}
      {toast}
    </MealsPage>
  );
}

function StorageSheet({ item, onClose, onSave, onDelete }: { item: StoredFood | null; onClose: () => void; onSave: (fields: Omit<StoredFood, "id" | "created_at">) => void; onDelete?: () => void }) {
  const [name, setName] = useState(item?.name ?? "");
  const [category, setCategory] = useState(item?.category ?? "Canned goods");
  const [have, setHave] = useState(item ? amountText(item.have) : "");
  const [want, setWant] = useState(item?.want !== null && item?.want !== undefined ? amountText(item.want) : "");
  const [unit, setUnit] = useState(item?.unit ?? "");
  const [bestBy, setBestBy] = useState(item?.best_by ?? "");
  const [place, setPlace] = useState(item?.place ?? "");
  const [notes, setNotes] = useState(item?.notes ?? "");
  const number = (text: string) => {
    const v = Number(text.replace(/[^0-9.]/g, ""));
    return text.trim() && Number.isFinite(v) ? Math.min(v, 99999) : null;
  };
  const field = "w-full rounded-lg bg-well px-3 py-2.5 text-[16px] outline-none placeholder:text-muted";
  const box = (label: string, input: React.ReactNode) => (
    <label className="block rounded-lg bg-well px-3 py-2">
      <span className="block text-[12px] text-muted">{label}</span>
      {input}
    </label>
  );
  const inner = "bare w-full bg-transparent text-[16px] outline-none placeholder:text-muted";
  return (
    <Sheet open onClose={onClose} title={item ? item.name : "Add to food storage"}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          onSave({ name: name.trim().slice(0, 200), category, have: number(have) ?? 0, want: number(want), unit: unit.trim().slice(0, 30), best_by: bestBy || null, place: place.trim().slice(0, 100), notes: notes.trim() });
          onClose();
        }}
        className="flex flex-col gap-2.5"
      >
        <h2 className="text-center text-[17px] font-semibold">{item ? "Food storage" : "Add to food storage"}</h2>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="What is it? Like Black beans" aria-label="Name" autoFocus={!item} className={`${field} text-[17px] font-semibold placeholder:font-normal`} />
        <div className="grid grid-cols-3 gap-2">
          {box("Have", <input value={have} onChange={(e) => setHave(e.target.value)} inputMode="decimal" placeholder="0" aria-label="Have" className={inner} />)}
          {box("Want on hand", <input value={want} onChange={(e) => setWant(e.target.value)} inputMode="decimal" placeholder="No goal" aria-label="Want on hand" className={inner} />)}
          {box("Counted in", <input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="cans, lb, cases" aria-label="Counted in" className={inner} />)}
        </div>
        <div className="grid grid-cols-2 gap-2">
          {box("Best by", <input type="date" value={bestBy} onChange={(e) => setBestBy(e.target.value)} aria-label="Best by" className={inner} />)}
          {box("Where it's kept", <input value={place} onChange={(e) => setPlace(e.target.value)} placeholder="Basement shelf" aria-label="Where it's kept" className={inner} />)}
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Kind">
          {STORAGE_CATEGORIES.map((c) => (
            <button key={c} type="button" aria-pressed={c === category} onClick={() => setCategory(c)} className={`h-8 rounded-md px-3 text-[13px] font-semibold ${c === category ? "bg-accent hover:bg-accent-hover text-accent-ink" : "bg-well"}`}>
              {c}
            </button>
          ))}
        </div>
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Notes" rows={2} aria-label="Notes" className={`${field} resize-y text-[15px]`} />
        <div className="flex gap-2">
          <button type="submit" disabled={!name.trim()} className="bg-accent hover:bg-accent-hover text-accent-ink min-h-12 flex-1 rounded-md text-[16px] font-semibold">
            {item ? "Save" : "Add"}
          </button>
          {onDelete && (
            <button
              type="button"
              onClick={() => {
                onDelete();
                onClose();
              }}
              className="min-h-12 rounded-pill bg-err-soft px-5 text-[15px] font-semibold text-err"
            >
              Delete
            </button>
          )}
        </div>
      </form>
    </Sheet>
  );
}
