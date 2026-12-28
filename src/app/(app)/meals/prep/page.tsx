"use client";

// Meals → Prep: plan a batch-cooking day. Each prep day lists the recipes cooked that day, how
// many portions of each, and which meals in the week after they cover (those meals show on This
// week, marked Prep). "Add to Groceries" puts every batch's ingredients on the list at once,
// scaled to the portions (added up, pantry left off), and the checklist holds the prep steps.
// Shared by both of us and live. Hidden until the meal_prep migration is applied.
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { IosSegmented } from "@/components/ios";
import { DateSheet } from "@/components/date-sheet";
import { Sheet } from "@/components/sheet";
import { useUndoToast } from "@/components/undo-toast";
import { CartGlyph, MealsPage, PlusButton, RecipePhoto, RecipeRow } from "@/components/meals/parts";
import { useMeals } from "@/lib/meals";
import { useFreezer } from "@/lib/freezer";
import { useMealPrep, type MealPrep, type PrepKind, type PrepRecipe, type PrepTask } from "@/lib/meal-prep";
import { todayISO } from "@/lib/dates";
import { MEALS, addDaysTo, dayParts, groceryPlan, servingsNumber, type Meal, type PlanEntry, type Recipe } from "@/lib/meals-math";
import { notify } from "@/lib/notice";

/** The next Sunday (today when it's Sunday): the usual prep day. */
function nextSunday(today: string) {
  const [y, m, d] = today.split("-").map(Number);
  const back = new Date(y, m - 1, d).getDay();
  return addDaysTo(today, back === 0 ? 0 : 7 - back);
}

/** How much to scale a recipe so it makes `portions` (unscaled when its servings are unknown). */
function factorFor(recipe: Recipe, portions: number) {
  const n = servingsNumber(recipe.servings);
  return n ? portions / n : 1;
}

export default function MealPrepPage() {
  // Reads ?new= from the address, which needs a Suspense boundary.
  return (
    <Suspense>
      <MealPrep />
    </Suspense>
  );
}

function MealPrep() {
  const prep = useMealPrep();
  // Freezer prep days (2026-11-21): a prep day is a weekly one or a freezer one, once the
  // accounts_freezer_stores migration is applied. /meals/prep?new=freezer starts a freezer day.
  const freezer = useFreezer();
  const params = useSearchParams();
  const today = todayISO();
  const [newDay, setNewDay] = useState<PrepKind | null>(params.get("new") === "freezer" ? "freezer" : null);
  const [showPast, setShowPast] = useState(false);
  const [toast, showToast] = useUndoToast("bottom-[calc(var(--tabbar)+1rem)] md:bottom-6");
  // A prep day stays "coming up" through the week it covers.
  const current = prep.preps.filter((p) => p.prep_on >= addDaysTo(today, -6));
  const past = prep.preps.filter((p) => p.prep_on < addDaysTo(today, -6)).reverse();

  return (
    <MealsPage title="Meal prep" sub={freezer.ready ? "A weekly prep for the week ahead, freezer days for the months ahead" : "Cook once, eat all week"} right={prep.ready ? <PlusButton label="New prep day" onClick={() => setNewDay("weekly")} /> : null}>
      {prep.loading ? (
        <p className="mt-8 text-center text-muted">Loading…</p>
      ) : !prep.ready ? (
        <p className="bg-surface/30 border border-line-soft rounded-lg mt-4 p-5 text-center text-muted">Meal prep needs a database update that isn&apos;t applied yet.</p>
      ) : (
        <>
          {(!current.length || freezer.ready) && (
            <div className={`mt-4 grid gap-2.5 ${freezer.ready ? "sm:grid-cols-2" : ""}`}>
              {(!current.length || freezer.ready) && (
                <button type="button" onClick={() => setNewDay("weekly")} className="block w-full rounded-lg border border-dashed border-line-soft px-4 py-4 text-left">
                  <span className="block text-[16px] font-semibold">{freezer.ready ? "+ Weekly prep day" : "Plan a prep day"}</span>
                  <span className="block text-[14px] text-muted">{freezer.ready ? "Lunches and a few dinners for the week, so weeknights are just reheating." : "Pick the day, the recipes to batch cook and the meals they cover."}</span>
                </button>
              )}
              {freezer.ready && (
                <button type="button" onClick={() => setNewDay("freezer")} className="block w-full rounded-lg border border-dashed border-line-soft px-4 py-4 text-left">
                  <span className="block text-[16px] font-semibold">+ Freezer prep day</span>
                  <span className="block text-[14px] text-muted">A big batch that goes straight in the freezer for the next month or two.</span>
                </button>
              )}
            </div>
          )}
          <div className="mt-2 grid items-start gap-x-6 lg:grid-cols-2">
            {current.map((p) => (
              <PrepDay key={p.id} prep={p} store={prep} freezer={freezer} showToast={showToast} />
            ))}
          </div>
          {past.length > 0 && (
            <div className="mt-6">
              <button type="button" onClick={() => setShowPast(!showPast)} className="px-1.5 text-[15px] font-semibold text-accent">
                {showPast ? "Hide past prep days" : `Show ${past.length} past prep ${past.length === 1 ? "day" : "days"}`}
              </button>
              {showPast && (
                <div className="mt-1 grid items-start gap-x-6 opacity-80 lg:grid-cols-2">
                  {past.map((p) => (
                    <PrepDay key={p.id} prep={p} store={prep} freezer={freezer} showToast={showToast} />
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}
      {newDay && (
        <DateSheet
          value={nextSunday(today)}
          onClose={() => setNewDay(null)}
          onSave={(day) => {
            if (day) prep.actions.addPrep(day, "", freezer.ready ? (newDay ?? "weekly") : undefined);
            setNewDay(null);
          }}
        />
      )}
      {toast}
    </MealsPage>
  );
}

type Store = ReturnType<typeof useMealPrep>;

function PrepDay({ prep, store, freezer, showToast }: { prep: MealPrep; store: Store; freezer: ReturnType<typeof useFreezer>; showToast: (message: string, undo: () => void) => void }) {
  const meals = useMeals();
  const forFreezer = freezer.ready && prep.kind === "freezer";
  const frozen = freezer.items.filter((x) => x.prep_id === prep.id);
  const [picking, setPicking] = useState(false);
  const [batch, setBatch] = useState<PrepRecipe | null>(null);
  const [changingDay, setChangingDay] = useState(false);
  const [step, setStep] = useState("");
  const recipeById = useMemo(() => new Map(meals.recipes.map((r) => [r.id, r])), [meals.recipes]);
  const batches = store.recipes.filter((r) => r.prep_id === prep.id && recipeById.has(r.recipe_id));
  const tasks = store.tasks.filter((t) => t.prep_id === prep.id).sort((a, b) => Number(a.done) - Number(b.done) || a.position - b.position);
  const covered = (b: PrepRecipe) => meals.plan.filter((p) => p.prep_recipe_id === b.id);
  const d = dayParts(prep.prep_on);
  const totalPortions = batches.reduce((n, b) => n + b.portions, 0);
  const totalMeals = batches.reduce((n, b) => n + covered(b).length, 0);
  const doneTasks = tasks.filter((t) => t.done).length;

  async function toGroceries() {
    const sources = batches.map((b) => {
      const recipe = recipeById.get(b.recipe_id)!;
      return { recipe, factor: factorFor(recipe, b.portions) };
    });
    const g = groceryPlan(sources, meals.groceries, meals.pantry);
    if (!g.add.length && !g.update.length) return notify(g.skipped.length ? "Everything's in the pantry already." : "Those recipes have no ingredients listed.");
    const undo = await meals.actions.applyGroceryPlan(g);
    const n = g.add.length + g.update.length;
    showToast(`${n} ${n === 1 ? "item" : "items"} added to Groceries${g.skipped.length ? ` · ${g.skipped.length} in the pantry` : ""}`, undo);
  }

  /** Everything cooked that day goes in the Freezer, one line per recipe with its portions. */
  function toFreezer() {
    const rows = freezer.actions.add(
      batches.map((b) => ({ name: recipeById.get(b.recipe_id)!.title, portions: b.portions, recipe_id: b.recipe_id, prep_id: prep.id, frozen_on: prep.prep_on })),
      todayISO(),
    );
    showToast(`${rows.reduce((n, r) => n + r.portions, 0)} portions are in the Freezer`, () => freezer.actions.remove(rows.map((r) => r.id)));
  }

  function removePrepDay() {
    const plans = meals.plan.filter((p) => batches.some((b) => b.id === p.prep_recipe_id));
    const kept = store.actions.deletePrep(prep.id, store.data);
    if (plans.length) meals.actions.removePlans(plans.map((p) => p.id));
    showToast(`Deleted the ${d.long} prep day`, async () => {
      if ((await store.actions.restorePrep(kept)) && plans.length) meals.actions.restorePlan(plans);
    });
  }

  function addSteps(e: React.FormEvent) {
    e.preventDefault();
    const titles = step.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    if (!titles.length) return;
    store.actions.addTasks(prep.id, titles, store.tasks);
    setStep("");
  }

  return (
    <section aria-label={`Prep day ${d.long}, ${d.month}`} className="mt-5">
      <div className="flex items-center gap-2 px-1.5 pb-2">
        <button type="button" onClick={() => setChangingDay(true)} className="min-w-0 text-left">
          <span className="block text-[20px] leading-7 font-semibold">
            {d.long}, {d.month}
          </span>
          <span className="block text-[13px] text-muted">
            {forFreezer ? "Freezer day · " : freezer.ready ? "Weekly prep · " : ""}
            {batches.length} {batches.length === 1 ? "recipe" : "recipes"} · {totalPortions} portions{forFreezer ? "" : ` · covers ${totalMeals} ${totalMeals === 1 ? "meal" : "meals"}`}
          </span>
        </button>
        <button type="button" onClick={removePrepDay} aria-label="Delete prep day" title="Delete prep day" className="ml-auto flex size-9 shrink-0 items-center justify-center rounded-pill bg-surface text-err">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
          </svg>
        </button>
      </div>

      {freezer.ready && (
        <IosSegmented
          className="mb-2"
          label="Kind of prep day"
          value={prep.kind ?? "weekly"}
          onChange={(kind) => store.actions.updatePrep(prep.id, { kind })}
          options={[
            ["weekly", "Weekly prep"],
            ["freezer", "Freezer day"],
          ]}
        />
      )}
      <div className="bg-surface/30 border border-line-soft rounded-lg divide-y divide-line-soft overflow-hidden">
        {batches.map((b) => {
          const r = recipeById.get(b.recipe_id)!;
          const c = covered(b);
          return (
            <button key={b.id} type="button" onClick={() => setBatch(b)} className="flex w-full items-center gap-3 bg-surface px-3.5 py-2.5 text-left">
              <RecipePhoto recipe={r} className="size-11" rounded="rounded-md" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[16px] font-semibold">{r.title}</span>
                <span className="block truncate text-[13px] text-muted">
                  {b.portions} portions · {c.length ? coverLine(c) : forFreezer ? "for the freezer" : "no meals picked yet"}
                </span>
              </span>
              <span className="text-[15px] text-muted">›</span>
            </button>
          );
        })}
        <button type="button" onClick={() => setPicking(true)} className="flex min-h-11 w-full items-center bg-surface px-3.5 text-left text-[15px] font-semibold text-accent">
          + Add a recipe to batch cook
        </button>
      </div>

      {batches.length > 0 && (
        <button type="button" onClick={toGroceries} className="mt-2 flex min-h-12 w-full items-center gap-3 rounded-lg bg-surface px-3.5 text-left">
          <CartGlyph />
          <span className="flex-1">
            <span className="block text-[15px] font-semibold">Add everything to Groceries</span>
            <span className="block text-[13px] text-muted">Scaled to the portions · pantry items left off</span>
          </span>
          <span className="text-[15px] font-semibold text-accent">Add ›</span>
        </button>
      )}

      {forFreezer &&
        batches.length > 0 &&
        (frozen.length ? (
          <Link href="/meals/freezer" className="mt-2 flex min-h-12 w-full items-center gap-3 rounded-lg bg-ok-soft px-3.5">
            <span className="flex-1">
              <span className="block text-[15px] font-semibold">In the Freezer</span>
              <span className="block text-[13px] text-muted">
                {frozen.reduce((n, x) => n + x.portions_left, 0)} of {frozen.reduce((n, x) => n + x.portions, 0)} portions left
              </span>
            </span>
            <span className="text-[15px] font-semibold text-accent">Open ›</span>
          </Link>
        ) : (
          <button type="button" onClick={toFreezer} className="mt-2 flex min-h-12 w-full items-center gap-3 rounded-lg bg-surface px-3.5 text-left">
            <span className="flex-1">
              <span className="block text-[15px] font-semibold">Put it all in the Freezer</span>
              <span className="block text-[13px] text-muted">When the cooking is done · tracks the portions left and a best-by day</span>
            </span>
            <span className="text-[15px] font-semibold text-accent">Add ›</span>
          </button>
        ))}

      <div className="flex items-baseline gap-2 px-1.5 pt-4 pb-2">
        <span className="text-[13px] font-semibold text-muted">Prep checklist</span>
        {tasks.length > 0 && (
          <span className="text-[13px] text-muted">
            {doneTasks} of {tasks.length} done
          </span>
        )}
        {!tasks.length && batches.length > 0 && (
          <button
            type="button"
            onClick={() => store.actions.addTasks(prep.id, [...batches.map((b) => `Cook ${recipeById.get(b.recipe_id)!.title}`), ...(forFreezer ? ["Cool completely", "Wrap in foil or bags, air pressed out", "Label with the name and date", "Lay flat in the freezer"] : ["Portion into containers", "Label and put away"])], store.tasks)}
            className="ml-auto text-[14px] font-semibold text-accent"
          >
            Fill from recipes
          </button>
        )}
      </div>
      <div className="bg-surface/30 border border-line-soft rounded-lg divide-y divide-line-soft overflow-hidden">
        {tasks.map((t) => (
          <TaskRow key={t.id} task={t} store={store} showToast={showToast} />
        ))}
        <form onSubmit={addSteps} className="flex items-center bg-surface px-3.5">
          <input
            value={step}
            onChange={(e) => setStep(e.target.value)}
            placeholder="Add a step, or paste a list"
            aria-label="Add a prep step"
            className="min-h-11 flex-1 bg-transparent text-[16px] outline-none placeholder:text-muted"
          />
          {step.trim() && (
            <button type="submit" className="text-[15px] font-semibold text-accent">
              Add
            </button>
          )}
        </form>
      </div>

      <textarea
        key={prep.notes}
        defaultValue={prep.notes}
        onBlur={(e) => e.target.value !== prep.notes && store.actions.updatePrep(prep.id, { notes: e.target.value })}
        placeholder="Notes (containers, freezer, who's cooking…)"
        aria-label="Prep day notes"
        rows={2}
        className="mt-2 w-full resize-none rounded-lg bg-surface px-3.5 py-2.5 text-[15px] outline-none placeholder:text-muted"
      />

      {picking && (
        <RecipePicker
          onClose={() => setPicking(false)}
          onPick={async (r) => {
            setPicking(false);
            const row = await store.actions.addRecipe(prep.id, r.id, servingsNumber(r.servings) ?? 4, store.recipes);
            if (row) setBatch(row);
          }}
        />
      )}
      {batch && (
        <BatchSheet
          batch={store.recipes.find((b) => b.id === batch.id) ?? batch}
          prepOn={prep.prep_on}
          store={store}
          onClose={() => setBatch(null)}
          onRemove={() => {
            const row = batch;
            const plans = covered(row);
            store.actions.removeRecipe(row.id);
            if (plans.length) meals.actions.removePlans(plans.map((p) => p.id));
            setBatch(null);
            showToast(`Took ${recipeById.get(row.recipe_id)?.title ?? "it"} off the prep day`, async () => {
              if ((await store.actions.restoreRecipe(row)) && plans.length) meals.actions.restorePlan(plans);
            });
          }}
        />
      )}
      {changingDay && (
        <DateSheet
          value={prep.prep_on}
          onClose={() => setChangingDay(false)}
          onSave={(day) => {
            if (day && day !== prep.prep_on) store.actions.updatePrep(prep.id, { prep_on: day });
            setChangingDay(false);
          }}
        />
      )}
    </section>
  );
}

const MEAL_LABEL = Object.fromEntries(MEALS) as Record<Meal, string>;

/** "Mon lunch, Tue lunch, Wed dinner" (or "5 meals, Mon – Fri" when it's long). */
function coverLine(plans: PlanEntry[]) {
  const sorted = [...plans].sort((a, b) => a.day.localeCompare(b.day));
  if (sorted.length > 3) return `${sorted.length} meals, ${dayParts(sorted[0].day).weekday} – ${dayParts(sorted[sorted.length - 1].day).weekday}`;
  return sorted.map((p) => `${dayParts(p.day).weekday} ${MEAL_LABEL[p.meal].toLowerCase()}`).join(", ");
}

function TaskRow({ task, store, showToast }: { task: PrepTask; store: Store; showToast: (message: string, undo: () => void) => void }) {
  return (
    <div className="flex items-center gap-3 bg-surface py-1 pr-1.5 pl-3.5">
      <button
        type="button"
        role="checkbox"
        aria-checked={task.done}
        aria-label={task.title}
        onClick={() => store.actions.updateTask(task.id, { done: !task.done })}
        className="flex min-h-10 min-w-0 flex-1 items-center gap-3 text-left"
      >
        <span className={`flex size-[22px] shrink-0 items-center justify-center rounded-xs border-[1.5px] ${task.done ? "border-transparent bg-ok text-accent-ink" : "border-overlay"}`}>
          {task.done && (
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
          )}
        </span>
        <span className={`min-w-0 flex-1 text-[16px] ${task.done ? "text-muted line-through" : ""}`}>{task.title}</span>
      </button>
      <button
        type="button"
        aria-label={`Remove ${task.title}`}
        onClick={() => {
          store.actions.removeTask(task.id);
          showToast("Step removed", () => store.actions.restoreTask(task));
        }}
        className="flex size-9 shrink-0 items-center justify-center rounded-pill text-[18px] text-muted"
      >
        ×
      </button>
    </div>
  );
}

/** One batch: how many portions, and which meals of the week after the prep day it covers. */
function BatchSheet({ batch, prepOn, store, onClose, onRemove }: { batch: PrepRecipe; prepOn: string; store: Store; onClose: () => void; onRemove: () => void }) {
  const meals = useMeals();
  const recipe = meals.recipes.find((r) => r.id === batch.recipe_id);
  const [portions, setPortions] = useState(batch.portions);
  const days = Array.from({ length: 7 }, (_, i) => addDaysTo(prepOn, i));
  const covered = meals.plan.filter((p) => p.prep_recipe_id === batch.id);
  const at = (day: string, meal: Meal) => covered.find((p) => p.day === day && p.meal === meal);

  function toggle(day: string, meal: Meal) {
    const there = at(day, meal);
    if (there) return meals.actions.removePlans([there.id]);
    const sameDay = meals.plan.filter((p) => p.day === day);
    const row: PlanEntry = {
      id: crypto.randomUUID(),
      day,
      meal,
      recipe_id: batch.recipe_id,
      note: "",
      position: sameDay.length ? Math.max(...sameDay.map((p) => p.position)) + 1 : 1,
      created_at: new Date().toISOString(),
      prep_recipe_id: batch.id,
    };
    meals.actions.restorePlan([row]);
  }

  function savePortions(n: number) {
    const v = Math.max(1, Math.min(200, n));
    setPortions(v);
    store.actions.setPortions(batch.id, v);
  }

  return (
    <Sheet open onClose={onClose} title={recipe?.title ?? "Batch"}>
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-3 rounded-lg bg-well px-3.5 py-2">
          <span className="flex-1">
            <span className="block text-[15px] font-semibold">Portions</span>
            <span className="block text-[13px] text-muted">
              {recipe && servingsNumber(recipe.servings) ? `The recipe makes ${servingsNumber(recipe.servings)} · groceries scale to fit` : "The recipe has no servings, so groceries aren't scaled"}
            </span>
          </span>
          <button type="button" aria-label="Fewer portions" onClick={() => savePortions(portions - 1)} className="flex size-9 items-center justify-center rounded-pill bg-surface text-[20px] font-semibold text-accent">
            −
          </button>
          <span className="w-8 text-center text-[20px] font-semibold tabular-nums">{portions}</span>
          <button type="button" aria-label="More portions" onClick={() => savePortions(portions + 1)} className="flex size-9 items-center justify-center rounded-pill bg-surface text-[20px] font-semibold text-accent">
            +
          </button>
        </div>

        <div>
          <p className="px-1 pb-1.5 text-[14px] font-semibold">
            Meals it covers <span className="font-normal text-muted">· {covered.length} picked, they show on This week</span>
          </p>
          <div className="grid grid-cols-[64px_repeat(7,minmax(0,1fr))] gap-1" role="group" aria-label="Meals it covers">
            <span />
            {days.map((day) => (
              <span key={day} className="text-center text-[12px] leading-4 font-semibold text-muted">
                {dayParts(day).weekday}
                <span className="block text-[13px] text-ink">{Number(day.slice(8))}</span>
              </span>
            ))}
            {MEALS.map(([meal, label]) => (
              <div key={meal} className="contents">
                <span className="flex items-center text-[13px] font-semibold">{label}</span>
                {days.map((day) => {
                  const on = !!at(day, meal);
                  return (
                    <button
                      key={day}
                      type="button"
                      aria-pressed={on}
                      aria-label={`${dayParts(day).long} ${label}`}
                      onClick={() => toggle(day, meal)}
                      className={`flex h-10 items-center justify-center rounded-sm ${on ? "bg-accent hover:bg-accent-hover text-accent-ink" : "bg-well"}`}
                    >
                      {on && (
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                          <path d="M5 12.5l4.5 4.5L19 7.5" />
                        </svg>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>

        <button type="button" onClick={onClose} className="bg-accent hover:bg-accent-hover text-accent-ink min-h-[50px] rounded-md text-[17px] font-semibold">
          Done
        </button>
        <button type="button" onClick={onRemove} className="min-h-11 rounded-pill bg-err-soft text-[15px] font-semibold text-err">
          Take off this prep day
        </button>
      </div>
    </Sheet>
  );
}

/** Pick a recipe to batch cook. */
function RecipePicker({ onClose, onPick }: { onClose: () => void; onPick: (r: Recipe) => void }) {
  const { recipes } = useMeals();
  const [q, setQ] = useState("");
  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const hits = recipes.filter((r) => words.every((w) => `${r.title} ${r.categories.join(" ")}`.toLowerCase().includes(w)));
    return words.length ? hits : [...hits].sort((a, b) => Number(b.favorite) - Number(a.favorite) || b.rating - a.rating || a.title.localeCompare(b.title));
  }, [recipes, q]);
  return (
    <Sheet open onClose={onClose} title="Batch cook a recipe">
      <div className="flex flex-col gap-2.5">
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && shown[0]) {
              e.preventDefault();
              onPick(shown[0]);
            }
          }}
          placeholder="Search recipes"
          aria-label="Search recipes"
          className="w-full rounded-lg bg-well px-3 py-2.5 text-[16px] outline-none placeholder:text-muted"
        />
        <div className="divide-y divide-line-soft -mx-1 max-h-[55dvh] overflow-y-auto">
          {shown.slice(0, 60).map((r) => (
            <RecipeRow key={r.id} recipe={r} onClick={() => onPick(r)} />
          ))}
          {!shown.length && <p className="px-3 py-6 text-center text-[14px] text-muted">{q ? "No recipes match." : "No recipes yet. Add some on the Recipes screen."}</p>}
        </div>
      </div>
    </Sheet>
  );
}
