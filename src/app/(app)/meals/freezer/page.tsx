"use client";

// Meals → Freezer: what's in the freezer from freezer prep days,
// with the portions left and a best-by day (about three months after it went in). "Use one"
// takes a portion off; "Plan it" puts it on a night of the meal plan and takes one off. What
// needs using soon sits on top. Shared by both of us and live. Hidden until the
// accounts_freezer_stores migration is applied.
import Link from "next/link";
import { useMemo, useState } from "react";
import { DateSheet } from "@/components/date-sheet";
import { Sheet } from "@/components/sheet";
import { useUndoToast } from "@/components/undo-toast";
import { MealsPage, PlusButton } from "@/components/meals/parts";
import { todayISO } from "@/lib/dates";
import { FREEZER_DAYS, freezerState, useFreezer, type FreezerItem } from "@/lib/freezer";
import { changedFields } from "@/lib/live-sync";
import { useMeals } from "@/lib/meals";
import { addDaysTo, dayParts, type PlanEntry } from "@/lib/meals-math";

const shortDay = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });

export default function FreezerPage() {
  const freezer = useFreezer();
  const meals = useMeals();
  const today = todayISO();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<FreezerItem | null>(null);
  const [planning, setPlanning] = useState<FreezerItem | null>(null);
  const [toast, showToast] = useUndoToast("bottom-[calc(var(--tabbar)+1rem)] md:bottom-6");

  const groups = useMemo(() => {
    const state = (x: FreezerItem) => freezerState(x, today);
    return {
      soon: freezer.items.filter((x) => state(x) === "past" || state(x) === "soon"),
      fine: freezer.items.filter((x) => state(x) === "fine"),
      gone: freezer.items.filter((x) => state(x) === "gone"),
    };
  }, [freezer.items, today]);
  const left = [...groups.soon, ...groups.fine];
  const portions = left.reduce((n, x) => n + x.portions_left, 0);

  function takeOne(item: FreezerItem) {
    freezer.actions.update(item.id, { portions_left: item.portions_left - 1 });
    showToast(`Took one ${item.name} out · ${item.portions_left - 1} left`, () => freezer.actions.update(item.id, { portions_left: item.portions_left }));
  }

  /** Puts it on a night's dinner and takes one portion off. */
  function planOn(item: FreezerItem, day: string) {
    const sameDay = meals.plan.filter((p) => p.day === day);
    const row: PlanEntry = {
      id: crypto.randomUUID(),
      day,
      meal: "dinner",
      recipe_id: item.recipe_id && meals.recipes.some((r) => r.id === item.recipe_id) ? item.recipe_id : null,
      note: item.recipe_id && meals.recipes.some((r) => r.id === item.recipe_id) ? "From the freezer" : `${item.name} (from the freezer)`,
      position: sameDay.length ? Math.max(...sameDay.map((p) => p.position)) + 1 : 1,
      created_at: new Date().toISOString(),
    };
    meals.actions.restorePlan([row]);
    freezer.actions.update(item.id, { portions_left: item.portions_left - 1 });
    const d = dayParts(day);
    showToast(`${item.name} is dinner on ${d.long}`, () => {
      meals.actions.removePlans([row.id]);
      freezer.actions.update(item.id, { portions_left: item.portions_left });
    });
  }

  const row = (item: FreezerItem) => {
    const state = freezerState(item, today);
    return (
      <div key={item.id} className="flex items-center gap-2 py-2 pr-2 pl-3.5">
        <button type="button" onClick={() => setEditing(item)} className="min-w-0 flex-1 text-left">
          <span className={`block truncate text-[16px] font-semibold ${state === "gone" ? "text-muted line-through" : ""}`}>{item.name}</span>
          <span className="block truncate text-[13px] text-muted">
            {state === "gone" ? (
              `All ${item.portions} used · frozen ${shortDay(item.frozen_on)}`
            ) : (
              <>
                <b className="text-ink">
                  {item.portions_left} of {item.portions}
                </b>{" "}
                left · frozen {shortDay(item.frozen_on)}
                {item.use_by && (
                  <>
                    {" · "}
                    <span className={state === "past" ? "font-semibold text-err" : state === "soon" ? "font-semibold text-warn" : ""}>
                      {state === "past" ? `best by ${shortDay(item.use_by)} has passed` : `best by ${shortDay(item.use_by)}`}
                    </span>
                  </>
                )}
              </>
            )}
          </span>
        </button>
        {state === "gone" ? (
          <button
            type="button"
            aria-label={`Remove ${item.name}`}
            onClick={() => {
              freezer.actions.remove([item.id]);
              showToast(`Removed ${item.name}`, () => freezer.actions.restore([item]));
            }}
            className="flex size-10 shrink-0 items-center justify-center rounded-pill text-[20px] text-muted"
          >
            ×
          </button>
        ) : (
          <>
            <button type="button" onClick={() => setPlanning(item)} className="h-9 shrink-0 rounded-md bg-surface px-3 text-[13px] font-semibold text-accent">
              Plan it
            </button>
            <button type="button" onClick={() => takeOne(item)} className="bg-accent hover:bg-accent-hover text-accent-ink h-9 shrink-0 rounded-md px-3 text-[13px] font-semibold">
              Use one
            </button>
          </>
        )}
      </div>
    );
  };

  const group = (label: string, list: FreezerItem[], tone = "text-muted", right?: React.ReactNode) =>
    list.length > 0 && (
      <section className="break-inside-avoid">
        <div className="flex items-baseline gap-2 px-1.5 pt-4 pb-2">
          <span className={`text-[13px] font-semibold ${tone}`}>{label}</span>
          <span className="text-[13px] text-muted">{list.length}</span>
          {right}
        </div>
        <div className="bg-surface/30 border border-line-soft rounded-lg divide-y divide-line-soft overflow-hidden">{list.map(row)}</div>
      </section>
    );

  return (
    <MealsPage
      title="Freezer"
      sub={freezer.ready ? (left.length ? `${portions} ${portions === 1 ? "portion" : "portions"} in ${left.length} ${left.length === 1 ? "meal" : "meals"}${groups.soon.length ? ` · ${groups.soon.length} to use soon` : ""}` : "Meals made ahead for the months to come") : undefined}
      right={freezer.ready ? <PlusButton label="Add to the freezer" onClick={() => setAdding(true)} /> : null}
    >
      {freezer.loading ? (
        <p className="mt-8 text-center text-muted">Loading…</p>
      ) : !freezer.ready ? (
        <p className="bg-surface/30 border border-line-soft rounded-lg mt-4 p-5 text-center text-muted">The Freezer needs a database update that isn&apos;t applied yet.</p>
      ) : (
        <>
          <Link href="/meals/prep?new=freezer" className="mt-3 flex min-h-12 items-center gap-3 rounded-lg bg-surface px-3.5">
            <span className="flex-1">
              <span className="block text-[15px] font-semibold">Plan a freezer prep day</span>
              <span className="block text-[13px] text-muted">Pick the recipes and portions, shop once, then put it all in here with one tap.</span>
            </span>
            <span className="text-[15px] font-semibold text-accent">Plan ›</span>
          </Link>
          <div className="lg:columns-2 lg:gap-6 3xl:columns-3">
            {group("Use soon", groups.soon, "text-warn")}
            {group("In the freezer", groups.fine)}
            {group(
              "Used up",
              groups.gone,
              "text-muted",
              <button
                type="button"
                onClick={() => {
                  const gone = groups.gone;
                  freezer.actions.remove(gone.map((x) => x.id));
                  showToast(`Cleared ${gone.length}`, () => freezer.actions.restore(gone));
                }}
                className="ml-auto text-[14px] font-semibold text-accent"
              >
                Clear
              </button>,
            )}
          </div>
          {!freezer.items.length && (
            <p className="mt-8 text-center text-[15px] text-muted">Nothing in the freezer yet. Add what&apos;s in there now, or plan a freezer prep day.</p>
          )}
        </>
      )}

      {(adding || editing) && (
        <FreezerSheet
          key={editing?.id ?? "new"}
          item={editing}
          today={today}
          recipes={meals.recipes.map((r) => ({ id: r.id, title: r.title }))}
          onClose={() => {
            setAdding(false);
            setEditing(null);
          }}
          onSave={(fields) => {
            // A change saves only the fields that were edited (the other person may have just used one).
            if (editing) freezer.actions.update(editing.id, changedFields(editing, fields));
            else freezer.actions.add([fields], today);
          }}
          onDelete={
            editing
              ? () => {
                  const gone = editing;
                  freezer.actions.remove([gone.id]);
                  showToast(`Removed ${gone.name}`, () => freezer.actions.restore([gone]));
                }
              : undefined
          }
        />
      )}
      {planning && (
        <DateSheet
          value={today}
          onClose={() => setPlanning(null)}
          onSave={(day) => {
            if (day) planOn(planning, day);
            setPlanning(null);
          }}
        />
      )}
      {toast}
    </MealsPage>
  );
}

function FreezerSheet({
  item,
  today,
  recipes,
  onClose,
  onSave,
  onDelete,
}: {
  item: FreezerItem | null;
  today: string;
  recipes: { id: string; title: string }[];
  onClose: () => void;
  onSave: (fields: Pick<FreezerItem, "name" | "portions" | "portions_left" | "recipe_id" | "frozen_on" | "use_by" | "notes">) => void;
  onDelete?: () => void;
}) {
  const [name, setName] = useState(item?.name ?? "");
  const [portions, setPortions] = useState(item?.portions ?? 4);
  const [left, setLeft] = useState(item?.portions_left ?? 4);
  const [frozen, setFrozen] = useState(item?.frozen_on ?? today);
  const [useBy, setUseBy] = useState(item?.use_by ?? addDaysTo(today, FREEZER_DAYS));
  const [notes, setNotes] = useState(item?.notes ?? "");
  const count = (label: string, value: number, set: (n: number) => void, max = 99) => (
    <div className="flex min-h-12 items-center gap-2 rounded-lg bg-well px-3">
      <span className="flex-1 text-[15px]">{label}</span>
      <button type="button" aria-label={`One less: ${label}`} onClick={() => set(Math.max(0, value - 1))} className="flex size-9 items-center justify-center rounded-pill bg-surface text-[18px] font-semibold">
        −
      </button>
      <span className="w-8 text-center text-[17px] font-semibold tabular-nums">{value}</span>
      <button type="button" aria-label={`One more: ${label}`} onClick={() => set(Math.min(max, value + 1))} className="flex size-9 items-center justify-center rounded-pill bg-surface text-[18px] font-semibold">
        +
      </button>
    </div>
  );
  return (
    <Sheet open onClose={onClose} title={item ? item.name : "Add to the freezer"}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          // A meal named like a recipe links to it, so Plan it puts the recipe on the plan.
          const match = recipes.find((r) => r.title.trim().toLowerCase() === name.trim().toLowerCase());
          onSave({
            name: name.trim(),
            portions: Math.max(portions, item ? left : portions),
            portions_left: item ? Math.min(left, Math.max(portions, left)) : portions,
            recipe_id: match?.id ?? (item && item.name === name.trim() ? item.recipe_id : null),
            frozen_on: frozen || today,
            use_by: useBy || null,
            notes: notes.trim(),
          });
          onClose();
        }}
        className="flex flex-col gap-2.5"
      >
        <h2 className="text-center text-[17px] font-semibold">{item ? "In the freezer" : "Add to the freezer"}</h2>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          list="freezer-recipes"
          placeholder="What is it? Like Chicken enchiladas"
          aria-label="Name"
          autoFocus={!item}
          className="w-full rounded-lg bg-well px-3 py-2.5 text-[17px] font-semibold outline-none placeholder:font-normal placeholder:text-muted"
        />
        <datalist id="freezer-recipes">
          {recipes.map((r) => (
            <option key={r.id} value={r.title} />
          ))}
        </datalist>
        {count(item ? "Portions made" : "Portions", portions, (n) => setPortions(Math.max(1, n)))}
        {item && count("Portions left", left, setLeft, Math.max(portions, left))}
        <div className="grid grid-cols-2 gap-2">
          <label className="block rounded-lg bg-well px-3 py-2">
            <span className="block text-[12px] text-muted">Frozen on</span>
            <input
              type="date"
              value={frozen}
              onChange={(e) => {
                setFrozen(e.target.value);
                // The best-by day follows a new frozen day until it's been set by hand.
                if (e.target.value && useBy === addDaysTo(frozen, FREEZER_DAYS)) setUseBy(addDaysTo(e.target.value, FREEZER_DAYS));
              }}
              aria-label="Frozen on"
              className="bare w-full bg-transparent text-[15px] outline-none"
            />
          </label>
          <label className="block rounded-lg bg-well px-3 py-2">
            <span className="block text-[12px] text-muted">Best by</span>
            <input type="date" value={useBy} onChange={(e) => setUseBy(e.target.value)} aria-label="Best by" className="bare w-full bg-transparent text-[15px] outline-none" />
          </label>
        </div>
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Notes: how to reheat, which shelf, foil pan or bag…" rows={2} aria-label="Notes" className="w-full resize-y rounded-lg bg-well px-3 py-2.5 text-[15px] outline-none placeholder:text-muted" />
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
