"use client";

// Today's meals at the top of the Today list: "Dinner · Chili" with its photo, tap for the recipe
// (a note like "Leftovers" just shows). Reads the small index the Meals store loads on every page,
// so it shows without opening Meals. Hidden when nothing's planned or Meals isn't there.
import Link from "next/link";
import { GroupLabel } from "@/components/ios";
import { RecipePhoto } from "@/components/meals/parts";
import { useMeals } from "@/lib/meals";
import { MEALS, type Meal } from "@/lib/meals-math";

const ORDER: Record<Meal, number> = { breakfast: 0, lunch: 1, dinner: 2, snack: 3 };
const LABEL = Object.fromEntries(MEALS) as Record<Meal, string>;

export function MealsToday() {
  const { ready, today, index } = useMeals();
  if (!ready || !today.length) return null;
  const byId = new Map(index.map((r) => [r.id, r]));
  const rows = [...today].sort((a, b) => ORDER[a.meal] - ORDER[b.meal] || a.position - b.position);
  return (
    <section aria-label="Today's meals">
      <GroupLabel label="Meals" right={<Link href="/meals" className="text-[14px] font-semibold text-accent">This week ›</Link>} />
      <div className="bg-surface/30 border border-line-soft rounded-lg divide-y divide-line-soft overflow-hidden">
        {rows.map((p) => {
          const r = p.recipe_id ? byId.get(p.recipe_id) : null;
          const body = (
            <>
              {r ? (
                <RecipePhoto recipe={r} className="size-9" rounded="rounded-md" />
              ) : (
                <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-md bg-well text-[17px]">
                  🍽️
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block text-[11px] font-semibold tracking-[0.5px] text-muted uppercase">{LABEL[p.meal]}</span>
                <span className="block truncate text-[16px] font-semibold">{r ? r.title : p.note || "Removed recipe"}</span>
              </span>
            </>
          );
          return r ? (
            <Link key={p.id} href={`/meals/recipes/${r.id}`} className="flex items-center gap-3 px-3.5 py-2">
              {body}
            </Link>
          ) : (
            <div key={p.id} className="flex items-center gap-3 px-3.5 py-2">
              {body}
            </div>
          );
        })}
      </div>
    </section>
  );
}
