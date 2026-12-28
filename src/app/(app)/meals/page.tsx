"use client";

// Meals → This week: the meal plan, Monday to Sunday. Each day lists its meals (a recipe or a
// note like "Leftovers"); + adds one, tapping a meal opens the recipe, its ⋯ moves or removes it,
// and its ⇄ swaps it for another recipe (the ones like it first; one day or the whole week).
// Press and hold a meal (or press and move with a mouse), then drag it to another day.
// "Add to grocery list" puts the week's ingredients on the grocery list (added up, pantry left off),
// and "Repeat last week" copies the week before onto this one.
import Link from "next/link";
import { useMemo, useState } from "react";
import { Sheet } from "@/components/sheet";
import { IosSegmented } from "@/components/ios";
import { useUndoToast } from "@/components/undo-toast";
import { useCardDrag } from "@/lib/use-card-drag";
import { CartGlyph, MealsPage, PlanPicker, PlusButton, RecipePhoto, RecipeRow } from "@/components/meals/parts";
import { useMeals } from "@/lib/meals";
import { freezerState, useFreezer } from "@/lib/freezer";
import { useMealPrep } from "@/lib/meal-prep";
import { todayISO } from "@/lib/dates";
import { MEALS, addDaysTo, dayParts, groceryPlan, weekStart, type Meal, type PlanEntry } from "@/lib/meals-math";
import { notify } from "@/lib/notice";

const MEAL_ORDER: Record<Meal, number> = { breakfast: 0, lunch: 1, dinner: 2, snack: 3 };
const MEAL_LABEL = Object.fromEntries(MEALS) as Record<Meal, string>;

export default function MealsWeek() {
  const { plan, recipes, groceries, pantry, actions } = useMeals();
  const today = todayISO();
  const [start, setStart] = useState(() => weekStart(today));
  const [adding, setAdding] = useState<{ day: string; meal: Meal } | null>(null);
  const [editing, setEditing] = useState<PlanEntry | null>(null);
  const [swapping, setSwapping] = useState<PlanEntry | null>(null);
  const [toast, showToast] = useUndoToast("bottom-[calc(var(--tabbar)+1rem)] md:bottom-6");
  const days = Array.from({ length: 7 }, (_, i) => addDaysTo(start, i));
  const end = days[6];
  const recipeById = useMemo(() => new Map(recipes.map((r) => [r.id, r])), [recipes]);
  const week = plan.filter((p) => p.day >= start && p.day <= end);
  const planned = week.filter((p) => p.recipe_id && recipeById.has(p.recipe_id));
  const range = `${dayParts(start).month} – ${dayParts(end).month}`;
  const thisWeek = start === weekStart(today);
  const lastStart = addDaysTo(start, -7);
  const lastWeek = plan.filter((p) => p.day >= lastStart && p.day < start);
  // The strip on top of This week (2026-11-21): tonight's dinner, what's left to buy, the next prep day.
  const prep = useMealPrep();
  // The Freezer (accounts_freezer_stores migration): how many portions are ready to reheat.
  const freezer = useFreezer();
  const frozenLeft = freezer.items.reduce((n, x) => n + x.portions_left, 0);
  const frozenSoon = freezer.items.filter((x) => ["soon", "past"].includes(freezerState(x, todayISO()))).length;
  const tonight = plan.filter((p) => p.day === today && p.meal === "dinner").sort((a, b) => a.position - b.position)[0] ?? null;
  const tonightName = tonight ? (tonight.recipe_id ? recipeById.get(tonight.recipe_id)?.title : tonight.note) || "Planned" : null;
  const toGet = groceries.filter((g) => !g.checked).length;
  const nextPrep = prep.ready ? (prep.preps.filter((x) => x.prep_on >= today).sort((a, b) => a.prep_on.localeCompare(b.prep_on))[0] ?? null) : null;
  const dayEntries = (day: string) => week.filter((p) => p.day === day).sort((a, b) => MEAL_ORDER[a.meal] - MEAL_ORDER[b.meal] || a.position - b.position);

  // Drag a meal to another day (it keeps its meal); the spot it lands in sets its order.
  const { ref: dragRef, target: drag } = useCardDrag<string>({
    place: (_id, _day, index) => index,
    onDrop(to) {
      const entry = plan.find((p) => p.id === to.id);
      if (!entry) return;
      const others = dayEntries(to.status).filter((p) => p.id !== to.id);
      const prev = others[to.index - 1];
      const next = others[to.index];
      const position = prev && next ? (prev.position + next.position) / 2 : prev ? prev.position + 1 : next ? next.position - 1 : 1;
      const old = { day: entry.day, position: entry.position };
      actions.placePlan(entry.id, to.status, position);
      if (to.status !== old.day) showToast(`Moved to ${dayParts(to.status).long}`, () => actions.placePlan(entry.id, old.day, old.position));
    },
  });
  const slot = drag && <div style={{ height: drag.height }} className="drop-slot rounded-lg" />;

  function repeatLastWeek() {
    const rows = actions.copyWeek(lastStart, start);
    if (!rows.length) return notify(lastWeek.length ? "Those meals are already on this week." : "Nothing was planned last week.");
    showToast(`Copied ${rows.length} ${rows.length === 1 ? "meal" : "meals"} from last week`, () => actions.removePlans(rows.map((r) => r.id)));
  }

  async function toGroceries() {
    // Today on (or the whole week when looking ahead); a recipe planned twice counts twice.
    const from = thisWeek ? today : start;
    const sources = planned.filter((p) => p.day >= from).map((p) => ({ recipe: recipeById.get(p.recipe_id!)! }));
    if (!sources.length) return notify("No recipes planned for the rest of this week yet.");
    const g = groceryPlan(sources, groceries, pantry);
    if (!g.add.length && !g.update.length) return notify(g.skipped.length ? "Everything's in the pantry already." : "Those recipes have no ingredients listed.");
    const undo = await actions.applyGroceryPlan(g);
    const n = g.add.length + g.update.length;
    showToast(`${n} ${n === 1 ? "item" : "items"} added to Groceries${g.skipped.length ? ` · ${g.skipped.length} in the pantry` : ""}`, undo);
  }

  return (
    <MealsPage
      title={thisWeek ? "This week" : range}
      sub={thisWeek ? range : `${week.length} ${week.length === 1 ? "meal" : "meals"} planned`}
      right={
        <div className="flex items-center gap-1.5">
          <button type="button" aria-label="Last week" onClick={() => setStart(addDaysTo(start, -7))} className="flex size-9 items-center justify-center rounded-pill bg-surface text-accent">
            ‹
          </button>
          {!thisWeek && (
            <button type="button" onClick={() => setStart(weekStart(today))} className="h-9 rounded-pill bg-surface px-3.5 text-[14px] font-semibold">
              Today
            </button>
          )}
          <button type="button" aria-label="Next week" onClick={() => setStart(addDaysTo(start, 7))} className="flex size-9 items-center justify-center rounded-pill bg-surface text-accent">
            ›
          </button>
          <PlusButton label="Plan a meal" onClick={() => setAdding({ day: days.includes(today) ? today : start, meal: "dinner" })} />
        </div>
      }
    >
      {thisWeek && (
        <div className={`mt-3 grid gap-2.5 ${freezer.ready ? "grid-cols-2 sm:grid-cols-4" : prep.ready ? "grid-cols-3" : "grid-cols-2"}`}>
          {tonight?.recipe_id ? (
            <Link href={`/meals/recipes/${tonight.recipe_id}`} className="min-w-0 rounded-lg bg-surface px-3.5 py-3">
              <span className="block text-[12px] font-semibold text-muted">Tonight</span>
              <span className="block truncate text-[16px] font-semibold">{tonightName}</span>
            </Link>
          ) : (
            <button type="button" onClick={() => !tonight && setAdding({ day: today, meal: "dinner" })} className="min-w-0 rounded-lg bg-surface px-3.5 py-3 text-left">
              <span className="block text-[12px] font-semibold text-muted">Tonight</span>
              <span className={`block truncate text-[16px] font-semibold ${tonight ? "" : "text-accent"}`}>{tonightName ?? "+ Plan dinner"}</span>
            </button>
          )}
          <Link href="/meals/groceries" className="min-w-0 rounded-lg bg-surface px-3.5 py-3">
            <span className="block text-[12px] font-semibold text-muted">Groceries</span>
            <span className="block truncate text-[16px] font-semibold">{toGet ? `${toGet} to get` : "All set"}</span>
          </Link>
          {prep.ready && (
            <Link href="/meals/prep" className="min-w-0 rounded-lg bg-surface px-3.5 py-3">
              <span className="block text-[12px] font-semibold text-muted">Next prep day</span>
              <span className={`block truncate text-[16px] font-semibold ${nextPrep ? "" : "text-accent"}`}>{nextPrep ? (nextPrep.prep_on === today ? "Today" : `${dayParts(nextPrep.prep_on).long.slice(0, 3)}, ${dayParts(nextPrep.prep_on).month}`) : "+ Plan one"}</span>
            </Link>
          )}
          {freezer.ready && (
            <Link href="/meals/freezer" className="min-w-0 rounded-lg bg-surface px-3.5 py-3">
              <span className="block text-[12px] font-semibold text-muted">Freezer</span>
              <span className={`block truncate text-[16px] font-semibold ${frozenSoon ? "text-warn" : ""}`}>
                {frozenLeft ? `${frozenLeft} ${frozenLeft === 1 ? "portion" : "portions"}${frozenSoon ? ` · ${frozenSoon} to use soon` : ""}` : "Empty"}
              </span>
            </Link>
          )}
        </div>
      )}

      {/* Side by side on a computer. */}
      <div className="mt-3 flex flex-col gap-2 lg:flex-row lg:gap-2.5">
        <button
          type="button"
          onClick={toGroceries}
          disabled={!planned.length}
          className="flex min-h-12 w-full items-center gap-3 rounded-lg bg-surface px-3.5 text-left disabled:opacity-50 lg:flex-1"
        >
          <CartGlyph />
          <span className="flex-1">
            <span className="block text-[15px] font-semibold">Add {thisWeek ? "the rest of the week" : "this week"} to Groceries</span>
            <span className="block text-[13px] text-muted">
              {planned.length} {planned.length === 1 ? "recipe" : "recipes"} planned · pantry items left off
            </span>
          </span>
          <span className="text-[15px] font-semibold text-accent">Add ›</span>
        </button>

        {lastWeek.length > 0 && (
          <button type="button" onClick={repeatLastWeek} className="flex min-h-12 w-full items-center gap-3 rounded-lg bg-surface px-3.5 text-left lg:flex-1">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0">
              <path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.7M20 4v4.7h-4.7M20 12a8 8 0 0 1-13.7 5.6L4 15.3M4 20v-4.7h4.7" />
            </svg>
            <span className="flex-1">
              <span className="block text-[15px] font-semibold">Repeat last week</span>
              <span className="block text-[13px] text-muted">
                Copies {lastWeek.length} {lastWeek.length === 1 ? "meal" : "meals"} from {dayParts(lastStart).month} – {dayParts(addDaysTo(lastStart, 6)).month}
              </span>
            </span>
            <span className="text-[15px] font-semibold text-accent">Copy ›</span>
          </button>
        )}
      </div>

      {/* The week: one day under the next on a phone, two across on a tablet on its side,
          three on a laptop, four on a monitor. */}
      <div ref={dragRef} className="mt-1 grid gap-x-5 lg:grid-cols-2 xl:grid-cols-3 3xl:grid-cols-4">
        {days.map((day) => {
          const d = dayParts(day);
          const isToday = day === today;
          const entries = dayEntries(day);
          const rows = entries.filter((p) => p.id !== drag?.id);
          const here = drag?.status === day;
          return (
            <section key={day} data-column={day} aria-label={`${d.long}, ${d.month}`}>
              <div className="flex items-baseline gap-2 px-1.5 pt-4 pb-2">
                <span className={`text-[13px] font-semibold ${isToday ? "text-accent" : day < today ? "text-muted opacity-70" : "text-muted"}`}>{isToday ? `Today · ${d.long}` : d.long}</span>
                <span className="text-[13px] text-muted">{d.month}</span>
                <button type="button" onClick={() => setAdding({ day, meal: "dinner" })} className="ml-auto text-[14px] font-semibold text-accent">
                  + Add
                </button>
              </div>
              {rows.length || here ? (
                <div className={`flex flex-col ${rows.length ? "bg-surface/30 border border-line-soft rounded-lg divide-y divide-line-soft overflow-hidden" : ""}`}>
                  {entries.map((p) => {
                    const r = p.recipe_id ? recipeById.get(p.recipe_id) : null;
                    const hidden = p.id === drag?.id;
                    return (
                      <div key={p.id} className={hidden ? "contents" : ""}>
                      {here && !hidden && rows.indexOf(p) === drag.index && slot}
                      <div data-card-id={p.id} onDragStart={(e) => e.preventDefault()} className={`flex items-center gap-3 bg-surface py-2 pr-1.5 pl-3.5 select-none [-webkit-touch-callout:none] ${hidden ? "hidden" : ""}`}>
                        {r ? (
                          <Link href={`/meals/recipes/${r.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                            <RecipePhoto recipe={r} className="size-11" rounded="rounded-md" />
                            <span className="min-w-0 flex-1">
                              <span className="block text-[11px] font-semibold tracking-[0.5px] text-muted uppercase">
                                {MEAL_LABEL[p.meal]}
                                {p.prep_recipe_id && <span className="text-accent"> · Prep</span>}
                              </span>
                              <span className="block truncate text-[16px] font-semibold">{r.title}</span>
                            </span>
                          </Link>
                        ) : (
                          <span className="min-w-0 flex-1 py-0.5">
                            <span className="block text-[11px] font-semibold tracking-[0.5px] text-muted uppercase">{MEAL_LABEL[p.meal]}</span>
                            <span className="block truncate text-[16px] font-semibold">{p.note || "Removed recipe"}</span>
                          </span>
                        )}
                        <button type="button" aria-label="Swap for another recipe" title="Swap for another recipe" onClick={() => setSwapping(p)} className="-mr-2 flex size-10 shrink-0 items-center justify-center rounded-pill text-muted">
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                            <path d="M7 4 3 8l4 4M3 8h14M17 12l4 4-4 4M21 16H7" />
                          </svg>
                        </button>
                        <button type="button" aria-label="Move or remove" onClick={() => setEditing(p)} className="flex size-10 shrink-0 items-center justify-center rounded-pill text-muted">
                          <svg width="16" height="5" viewBox="0 0 20 6" fill="currentColor" aria-hidden>
                            <circle cx="3" cy="3" r="2.4" />
                            <circle cx="10" cy="3" r="2.4" />
                            <circle cx="17" cy="3" r="2.4" />
                          </svg>
                        </button>
                      </div>
                      </div>
                    );
                  })}
                  {here && drag.index >= rows.length && slot}
                </div>
              ) : (
                <button type="button" onClick={() => setAdding({ day, meal: "dinner" })} className="block w-full rounded-lg border border-dashed border-line-soft px-3.5 py-3 text-left text-[15px] text-muted">
                  Nothing planned
                </button>
              )}
            </section>
          );
        })}
      </div>

      {adding && <PlanPicker day={adding.day} meal={adding.meal} onClose={() => setAdding(null)} />}
      {editing && (
        <EntrySheet
          entry={editing}
          title={editing.recipe_id ? recipeById.get(editing.recipe_id)?.title ?? "Meal" : editing.note}
          days={days}
          onClose={() => setEditing(null)}
          onRemove={() => {
            const row = editing;
            actions.removeFromPlan(row.id);
            showToast("Removed from the plan", () => actions.restorePlan([row]));
            setEditing(null);
          }}
        />
      )}
      {swapping && (
        <SwapSheet
          entry={swapping}
          week={week}
          onClose={() => setSwapping(null)}
          onSwapped={(message, undo) => {
            showToast(message, undo);
            setSwapping(null);
          }}
        />
      )}
      {toast}
    </MealsPage>
  );
}

/** Swap a planned meal for another recipe. The recipes most like it (the most categories in
 *  common) come first, and a meal that's on several days of the week can swap on all of them. */
function SwapSheet({ entry, week, onClose, onSwapped }: { entry: PlanEntry; week: PlanEntry[]; onClose: () => void; onSwapped: (message: string, undo: () => void) => void }) {
  const { recipes, actions } = useMeals();
  const current = entry.recipe_id ? recipes.find((r) => r.id === entry.recipe_id) : undefined;
  // The same meal on this week's other days (a week of the same shake swaps in one go).
  const same = week.filter((p) => p.meal === entry.meal && p.recipe_id === entry.recipe_id && p.note === entry.note);
  const [scope, setScope] = useState<"one" | "all">("one");
  const [q, setQ] = useState("");
  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const mine = new Set((current?.categories ?? []).map((c) => c.toLowerCase()));
    const alike = (r: { categories: string[] }) => r.categories.filter((c) => mine.has(c.toLowerCase())).length;
    const hits = recipes.filter((r) => r.id !== entry.recipe_id && words.every((w) => `${r.title} ${r.categories.join(" ")}`.toLowerCase().includes(w)));
    return words.length ? hits : [...hits].sort((a, b) => alike(b) - alike(a) || Number(b.favorite) - Number(a.favorite) || b.rating - a.rating || a.title.localeCompare(b.title));
  }, [recipes, q, current, entry.recipe_id]);
  return (
    <Sheet open onClose={onClose} title={`Swap ${current?.title ?? (entry.note || "this meal")}`}>
      <div className="flex flex-col gap-2.5">
        {same.length > 1 && (
          <IosSegmented
            label="Which days"
            value={scope}
            onChange={setScope}
            options={[
              ["one", `Just ${dayParts(entry.day).long}`],
              ["all", `All ${same.length} days this week`],
            ]}
          />
        )}
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search recipes"
          aria-label="Search recipes"
          className="w-full rounded-lg bg-well px-3 py-2.5 text-[16px] outline-none placeholder:text-muted"
        />
        {!q.trim() && current && current.categories.length > 0 && <p className="px-1 text-[13px] text-muted">Recipes like this one come first.</p>}
        <div className="divide-y divide-line-soft -mx-1 max-h-[50dvh] overflow-y-auto">
          {shown.slice(0, 60).map((r) => (
            <RecipeRow
              key={r.id}
              recipe={r}
              onClick={() => {
                const ids = scope === "all" ? same.map((p) => p.id) : [entry.id];
                const undo = actions.swapPlan(ids, r.id);
                onSwapped(`Swapped for ${r.title}${ids.length > 1 ? ` on ${ids.length} days` : ""}`, undo);
              }}
            />
          ))}
          {!shown.length && <p className="px-3 py-6 text-center text-[14px] text-muted">{q.trim() ? "No recipes match." : "No other recipes yet. Add some on the Recipes screen."}</p>}
        </div>
      </div>
    </Sheet>
  );
}

/** Move a planned meal to another day or meal, or take it off the plan. */
function EntrySheet({ entry, title, days, onClose, onRemove }: { entry: PlanEntry; title: string; days: string[]; onClose: () => void; onRemove: () => void }) {
  const { actions } = useMeals();
  const [day, setDay] = useState(entry.day);
  const [meal, setMeal] = useState<Meal>(entry.meal);
  return (
    <Sheet open onClose={onClose} title={title}>
      <div className="flex flex-col gap-3">
        <IosSegmented label="Meal" options={MEALS} value={meal} onChange={setMeal} />
        <div className="grid grid-cols-7 gap-1" role="group" aria-label="Day">
          {days.map((d) => {
            const p = dayParts(d);
            return (
              <button key={d} type="button" aria-pressed={d === day} onClick={() => setDay(d)} className={`flex h-14 flex-col items-center justify-center rounded-lg text-[12px] ${d === day ? "bg-accent hover:bg-accent-hover text-accent-ink font-semibold" : "bg-well font-semibold"}`}>
                {p.weekday}
                <span className="text-[15px] font-semibold">{Number(d.slice(8))}</span>
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => {
            if (day !== entry.day || meal !== entry.meal) actions.movePlan(entry.id, day, meal);
            onClose();
          }}
          className="bg-accent hover:bg-accent-hover text-accent-ink min-h-[50px] rounded-md text-[17px] font-semibold"
        >
          Save
        </button>
        <button type="button" onClick={onRemove} className="min-h-11 rounded-pill bg-err-soft text-[15px] font-semibold text-err">
          Remove from the plan
        </button>
      </div>
    </Sheet>
  );
}
