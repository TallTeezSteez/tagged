"use client";

// One recipe: photo, title, stars, times, where it's from, then ingredients (scaled by the
// ½× 1× 2× 3× switch; tap one to cross it off) and numbered steps. Buttons: Cook (big text and
// the screen stays on), Plan (put it on a day), Groceries (its ingredients on the list), Edit.
// /meals/recipes/new and ?edit=1 show the editor instead.
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { BackPill, IosSegmented } from "@/components/ios";
import { useUndoToast } from "@/components/undo-toast";
import { CartGlyph, MealsPage, RecipePhoto, Stars, timesLine } from "@/components/meals/parts";
import { RecipeEditor } from "@/components/meals/recipe-editor";
import { useMeals } from "@/lib/meals";
import { todayISO } from "@/lib/dates";
import { groceryPlan, isHeading, lines, recipeText, scaleLine, steps, type Recipe } from "@/lib/meals-math";
import { notify } from "@/lib/notice";

export default function RecipePage() {
  return (
    <Suspense>
      <RecipeRoute />
    </Suspense>
  );
}

function RecipeRoute() {
  const { id } = useParams<{ id: string }>();
  const params = useSearchParams();
  const { recipes, ready, loading } = useMeals();
  if (id === "new") return ready ? <RecipeEditor recipe={null} /> : <MealsPage title="New recipe">{null}</MealsPage>;
  const recipe = recipes.find((r) => r.id === id);
  if (!recipe)
    return (
      <MealsPage title="Recipe" back={{ href: "/meals/recipes", label: "Recipes" }}>
        {!loading && ready && <p className="bg-surface/30 border border-line-soft rounded-lg mt-4 p-5 text-center text-muted">This recipe was deleted.</p>}
      </MealsPage>
    );
  if (params.get("edit")) return <RecipeEditor key={recipe.id} recipe={recipe} />;
  return <RecipeView recipe={recipe} cook={!!params.get("cook")} />;
}

const FACTORS: [string, string][] = [
  ["0.5", "½×"],
  ["1", "1×"],
  ["2", "2×"],
  ["3", "3×"],
];

function RecipeView({ recipe, cook }: { recipe: Recipe; cook: boolean }) {
  const { groceries, pantry, actions } = useMeals();
  const router = useRouter();
  const [factor, setFactor] = useState("1");
  const [crossed, setCrossed] = useState<Set<number>>(new Set());
  const [planning, setPlanning] = useState(false);
  const [copied, setCopied] = useState(false);
  const [toast, showToast] = useUndoToast("bottom-[calc(var(--tabbar)+1rem)] md:bottom-6", "z-40", true);
  const scale = Number(factor);
  const ingredientLines = lines(recipe.ingredients);
  const times = timesLine(recipe);

  async function toGroceries() {
    const g = groceryPlan([{ recipe, factor: scale }], groceries, pantry);
    if (!g.add.length && !g.update.length) return notify(g.skipped.length ? "Everything\'s in the pantry already." : "This recipe has no ingredients listed.");
    const undo = await actions.applyGroceryPlan(g);
    const n = g.add.length + g.update.length;
    showToast(`${n} ${n === 1 ? "item" : "items"} added to Groceries${g.skipped.length ? ` · ${g.skipped.length} in the pantry` : ""}`, undo);
  }

  const toggle = (i: number) => setCrossed((s) => {
    const next = new Set(s);
    if (next.has(i)) next.delete(i);
    else next.add(i);
    return next;
  });

  const ingredients = (big = false) => (
    <ul className={big ? "flex flex-col gap-1" : "bg-surface/30 border border-line-soft rounded-lg divide-y divide-line-soft overflow-hidden"}>
      {ingredientLines.map((l, i) =>
        isHeading(l) ? (
          <li key={i} className={`px-3.5 pt-3 pb-1 font-semibold text-accent ${big ? "text-[22px]" : "text-[14px]"}`}>
            {l.slice(0, -1)}
          </li>
        ) : (
          <li key={i}>
            <button type="button" aria-pressed={crossed.has(i)} onClick={() => toggle(i)} className={`flex w-full items-start gap-3 px-3.5 text-left ${big ? "py-2.5 text-[24px] leading-8" : "py-2.5 text-[16px] leading-[22px]"}`}>
              <span aria-hidden className={`mt-[3px] flex shrink-0 items-center justify-center rounded-xs border-[1.6px] ${crossed.has(i) ? "border-ok bg-ok text-accent-ink" : "border-overlay"} ${big ? "size-6" : "size-[18px]"}`}>
                {crossed.has(i) && "✓"}
              </span>
              <span className={crossed.has(i) ? "text-muted line-through" : ""}>{scaleLine(l, scale)}</span>
            </button>
          </li>
        ),
      )}
      {!ingredientLines.length && <li className="px-3.5 py-3 text-[15px] text-muted">No ingredients listed.</li>}
    </ul>
  );

  const directions = (big = false) => (
    <ol className="flex flex-col gap-2.5">
      {steps(recipe.directions).map((s, i) =>
        s.heading ? (
          <li key={i} className={`px-1 pt-2 font-semibold text-accent ${big ? "text-[22px]" : "text-[15px]"}`}>
            {s.heading}
          </li>
        ) : (
          <li key={i} className={`flex gap-3 rounded-lg bg-surface ${big ? "p-5 text-[26px] leading-[38px]" : "p-3.5 text-[16px] leading-6"}`}>
            <span className={`shrink-0 font-semibold text-accent tabular-nums ${big ? "w-9" : "w-5"}`}>{s.n}</span>
            <span className="min-w-0 flex-1 whitespace-pre-wrap">{s.text}</span>
          </li>
        ),
      )}
      {!recipe.directions.trim() && <li className="px-1 text-[15px] text-muted">No steps listed.</li>}
    </ol>
  );

  if (cook) return <CookMode recipe={recipe} onExit={() => router.replace(`/meals/recipes/${recipe.id}`)} ingredients={ingredients(true)} directions={directions(true)} />;

  // Share: the phone's share sheet (Messages, Mail, AirDrop…) with the recipe as text, at the
  // scale picked; where there's no share sheet (most computers) it's copied instead.
  async function share() {
    const text = recipeText(recipe, scale);
    if (navigator.share) {
      try {
        await navigator.share({ title: recipe.title, text });
        return;
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      notify("Couldn't share or copy this recipe.", "err");
    }
  }

  // Cook is the main button (filled); the other two are quiet.
  const button = "flex h-11 flex-1 items-center justify-center gap-1.5 rounded-pill px-3 text-[15px] font-semibold whitespace-nowrap";
  const quiet = `${button} bg-surface`;
  return (
    <div className="min-h-[calc(100dvh-env(safe-area-inset-top))] w-full">
      {/* A phone or tablet: one column. A computer: the photo beside the title, then ingredients
          beside the steps. A wide monitor: three across (photo and buttons, ingredients, steps),
          so the whole recipe is on screen while you cook. */}
      <main className="mx-auto w-full max-w-[760px] px-4 pt-3 pb-28 md:px-6 md:pt-8 lg:max-w-[1160px] lg:px-12 3xl:max-w-[1640px]">
        <div className="flex h-11 items-center gap-2">
          {/* Kept on a computer too: nothing else on this page leads back to Recipes. */}
          <BackPill href="/meals/recipes" label="Recipes" keep />
          <span className="flex-1" />
          <button
            type="button"
            aria-label={recipe.favorite ? "Remove from favorites" : "Add to favorites"}
            aria-pressed={recipe.favorite}
            onClick={() => actions.updateRecipe(recipe.id, { favorite: !recipe.favorite })}
            className={`flex size-9 items-center justify-center rounded-pill bg-surface text-[18px] ${recipe.favorite ? "text-err" : "text-muted"}`}
          >
            {recipe.favorite ? "♥" : "♡"}
          </button>
          <button type="button" onClick={share} aria-label="Share recipe" title="Share" className="flex h-9 min-w-9 items-center justify-center rounded-pill bg-surface px-2.5 text-[14px] font-semibold text-accent">
            {copied ? (
              "Copied"
            ) : (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M12 3v12M7.5 7.5L12 3l4.5 4.5M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
              </svg>
            )}
          </button>
          <Link href={`/meals/recipes/${recipe.id}?edit=1`} className="flex h-9 items-center rounded-pill bg-surface px-4 text-[15px] font-semibold text-accent">
            Edit
          </Link>
        </div>

        <div className="3xl:grid 3xl:grid-cols-[400px_minmax(0,1fr)] 3xl:items-start 3xl:gap-x-10">
          <div className="mt-3 lg:flex lg:items-start lg:gap-8 3xl:sticky 3xl:top-6 3xl:block">
            {recipe.photo_path && <RecipePhoto recipe={recipe} className="aspect-[4/3] w-full lg:w-[420px] 3xl:w-full" rounded="rounded-lg" />}
            <div className="min-w-0 flex-1">
              <h1 className={`mt-3 px-1 text-[28px] leading-[34px] font-semibold lg:mt-0 lg:text-[34px] lg:leading-10 ${recipe.photo_path ? "3xl:mt-4" : ""}`}>{recipe.title}</h1>
              <div className="mt-1.5 px-1">
                <Stars value={recipe.rating} onChange={(n) => actions.updateRecipe(recipe.id, { rating: n })} size={20} />
              </div>
              {times.length > 0 && <p className="mt-1.5 px-1 text-[14px] text-muted">{times.join(" · ")}</p>}
              {(recipe.source || recipe.source_url) && (
                <p className="mt-1 px-1 text-[14px] text-muted">
                  {recipe.source_url ? (
                    <a href={recipe.source_url} target="_blank" rel="noreferrer" className="font-semibold text-accent">
                      {recipe.source || new URL(recipe.source_url).hostname.replace(/^www\./, "")} ↗
                    </a>
                  ) : (
                    recipe.source
                  )}
                </p>
              )}
              {recipe.categories.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5 px-1">
                  {recipe.categories.map((c) => (
                    <Link key={c} href={`/meals/recipes?cat=${encodeURIComponent(c)}`} className="rounded-pill bg-well px-2.5 py-0.5 text-[13px] font-semibold text-muted">
                      {c}
                    </Link>
                  ))}
                </div>
              )}
              {recipe.description && <p className="mt-3 px-1 text-[15px] leading-[22px] whitespace-pre-wrap">{recipe.description}</p>}
              <div className="mt-4 flex gap-2">
                <Link href={`/meals/recipes/${recipe.id}?cook=1`} className={`${button} bg-accent hover:bg-accent-hover text-accent-ink`}>
                  Cook
                </Link>
                <button type="button" onClick={() => setPlanning(true)} className={quiet}>
                  + Plan
                </button>
                <button type="button" onClick={toGroceries} className={quiet}>
                  <CartGlyph size={18} />
                  Groceries
                </button>
              </div>
            </div>
          </div>

          <div className="lg:mt-4 lg:grid lg:grid-cols-[360px_1fr] lg:items-start lg:gap-8 3xl:mt-0 3xl:grid-cols-[380px_1fr]">
            <section className="lg:sticky lg:top-6 lg:max-h-[calc(100dvh-5.5rem)] lg:overflow-y-auto">
              <div className="flex items-center gap-2 px-1.5 pt-5 pb-2">
                <span className="text-[13px] font-semibold flex-1 text-muted">Ingredients</span>
                <IosSegmented label="Scale" className="w-[176px]" value={factor} onChange={setFactor} options={FACTORS} />
              </div>
              {recipe.servings && scale !== 1 && <p className="px-1.5 pb-2 text-[13px] text-muted">Original serves {recipe.servings.replace(/^serves\s*/i, "")}</p>}
              {ingredients()}
            </section>
            <section>
              <div className="px-1.5 pt-5 pb-2">
                <span className="text-[13px] font-semibold text-muted">Directions</span>
              </div>
              {directions()}
              {recipe.notes && (
                <>
                  <div className="px-1.5 pt-5 pb-2">
                    <span className="text-[13px] font-semibold text-muted">Notes</span>
                  </div>
                  <p className="bg-surface/30 border border-line-soft rounded-lg p-3.5 text-[15px] leading-[22px] whitespace-pre-wrap">{recipe.notes}</p>
                </>
              )}
              {recipe.nutrition && (
                <>
                  <div className="px-1.5 pt-5 pb-2">
                    <span className="text-[13px] font-semibold text-muted">Nutrition</span>
                  </div>
                  <p className="bg-surface/30 border border-line-soft rounded-lg p-3.5 text-[14px] leading-[21px] whitespace-pre-wrap text-muted">{recipe.nutrition}</p>
                </>
              )}
            </section>
          </div>
        </div>
      </main>
      {planning && <PlanPickerForRecipe recipe={recipe} onClose={() => setPlanning(false)} onDone={(label, undo) => showToast(label, undo)} />}
      {toast}
    </div>
  );
}

/** Put this recipe on a day: the week's days as buttons, then the meal. */
function PlanPickerForRecipe({ recipe, onClose, onDone }: { recipe: Recipe; onClose: () => void; onDone: (label: string, undo: () => void) => void }) {
  const { actions } = useMeals();
  const [meal, setMeal] = useState<"breakfast" | "lunch" | "dinner" | "snack">("dinner");
  const today = todayISO();
  const days = Array.from({ length: 14 }, (_, i) => {
    const [y, m, d] = today.split("-").map(Number);
    const date = new Date(y, m - 1, d + i);
    return {
      iso: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`,
      label: i === 0 ? "Today" : i === 1 ? "Tomorrow" : date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }),
    };
  });
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <button aria-label="Close" className="absolute inset-0 bg-scrim" onClick={onClose} />
      <div role="dialog"aria-label="Plan this recipe"className="relative max-h-[90dvh] w-full overflow-y-auto rounded-t-xl bg-surface px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:max-w-md sm:rounded-xl">
        <h2 className="mb-3 text-center text-[17px] font-semibold">Plan {recipe.title}</h2>
        <IosSegmented
          label="Meal"
          value={meal}
          onChange={setMeal}
          options={[
            ["breakfast", "Breakfast"],
            ["lunch", "Lunch"],
            ["dinner", "Dinner"],
            ["snack", "Snack"],
          ]}
        />
        <div className="mt-3 grid grid-cols-2 gap-2">
          {days.map((d) => (
            <button
              key={d.iso}
              type="button"
              onClick={() => {
                const row = actions.addToPlan(d.iso, meal, recipe.id);
                onDone(`Planned for ${d.label === "Today" || d.label === "Tomorrow" ? d.label.toLowerCase() : d.label}`, () => actions.removeFromPlan(row.id));
                onClose();
              }}
              className="min-h-11 rounded-lg bg-well px-3 text-left text-[15px] font-semibold"
            >
              {d.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Big text, ingredients then steps, and the screen kept on while it's open. */
function CookMode({ recipe, onExit, ingredients, directions }: { recipe: Recipe; onExit: () => void; ingredients: React.ReactNode; directions: React.ReactNode }) {
  const [awake, setAwake] = useState<boolean | null>(null);
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    let live = true;
    const ask = async () => {
      try {
        const wl = (navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock;
        if (!wl) return setAwake(false);
        lock = await wl.request("screen");
        if (live) setAwake(true);
      } catch {
        if (live) setAwake(false);
      }
    };
    ask();
    // The lock drops when the app is in the background; ask again on coming back.
    const onVisible = () => document.visibilityState === "visible" && ask();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      live = false;
      document.removeEventListener("visibilitychange", onVisible);
      lock?.release().catch(() => {});
    };
  }, []);
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-panel pt-[env(safe-area-inset-top)]">
      <div className="mx-auto w-full max-w-[900px] px-4 pb-16 md:px-8">
        <div className="sticky top-0 z-10 flex items-center gap-3 bg-panel py-3">
          <h1 className="min-w-0 flex-1 truncate text-[22px] font-semibold">{recipe.title}</h1>
          <button type="button" onClick={onExit} className="bg-accent hover:bg-accent-hover text-accent-ink h-11 rounded-md px-5 text-[17px] font-semibold">
            Done
          </button>
        </div>
        {awake === false && <p className="pb-2 text-[14px] text-muted">This device won&apos;t keep the screen on by itself; tap now and then.</p>}
        <h2 className="text-[13px] font-semibold pt-2 pb-2 text-muted">Ingredients</h2>
        {ingredients}
        <h2 className="text-[13px] font-semibold pt-6 pb-2 text-muted">Directions</h2>
        {directions}
      </div>
    </div>
  );
}
