"use client";

// Shared pieces of the Meals screens, in the Tagged 3 look (like Finance's): the page frame
// with its screen chips, a recipe's photo, stars, and the recipe picker for the meal plan.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { BackPill, IosSegmented } from "@/components/ios";
import { usePhotoUrls } from "@/components/photos";
import { Sheet } from "@/components/sheet";
import { useFreezerReady } from "@/lib/freezer";
import { useMeals } from "@/lib/meals";
import { MEALS, dayParts, type Meal, type Recipe } from "@/lib/meals-math";
import { WIDE_PAGE } from "@/lib/page-width";

export const MEALS_PAGES = [
  { href: "/meals", label: "This week" },
  { href: "/meals/recipes", label: "Recipes" },
  { href: "/meals/groceries", label: "Groceries" },
  { href: "/meals/pantry", label: "Pantry" },
  { href: "/meals/prep", label: "Prep" },
] as const;

/** The page frame: back pill, title, right-side buttons, the screen chips, the content. */
export function MealsPage({
  title,
  back,
  right,
  sub,
  children,
  wide = true,
}: {
  title: string;
  back?: { href: string; label: string } | null;
  right?: React.ReactNode;
  sub?: React.ReactNode;
  children: React.ReactNode;
  wide?: boolean;
}) {
  const { ready, loading } = useMeals();
  const pathname = usePathname();
  // The Freezer and Food storage join the chips once their migration is applied
  // (accounts_freezer_stores).
  const freezer = useFreezerReady();
  const pages = freezer ? [...MEALS_PAGES.slice(0, 4), { href: "/meals/freezer", label: "Freezer" }, { href: "/meals/storage", label: "Food storage" }, ...MEALS_PAGES.slice(4)] : MEALS_PAGES;
  const onScreen = pages.some((x) => x.href === pathname);
  // On a phone the row of screens is wider than the screen, so bring the current one into view.
  const chipsRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const row = chipsRef.current;
    const on = row?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!row || !on) return;
    row.scrollLeft = Math.max(0, on.offsetLeft - row.offsetLeft - (row.clientWidth - on.offsetWidth) / 2);
  }, [pathname, ready, freezer]);
  return (
    <div className="min-h-[calc(100dvh-env(safe-area-inset-top))] w-full">
      <main className={`mx-auto w-full px-4 pt-3 pb-28 md:px-6 md:pt-8 lg:px-12 ${wide ? WIDE_PAGE : "max-w-[760px]"}`}>
        {back && (
          <div className="flex h-11 items-center">
            <BackPill href={back.href} label={back.label} />
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2.5 px-1">
          <h1 className="min-w-0 flex-1 text-[32px] leading-10 font-semibold lg:text-[34px]">{title}</h1>
          {right}
        </div>
        {sub && <div className="px-1 pt-0.5 text-[14px] text-muted">{sub}</div>}
        {onScreen && (
          <nav ref={chipsRef} aria-label="Meals screens" data-no-swipe className="-mx-4 mt-3 mb-1 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:-mx-6 md:px-6">
            {pages.map((x) => {
              const on = x.href === pathname;
              return (
                <Link
                  key={x.href}
                  href={x.href}
                  aria-current={on ? "page" : undefined}
                  className={`flex h-9 shrink-0 items-center rounded-md px-4 text-[14px] font-semibold ${on ? "bg-accent hover:bg-accent-hover text-accent-ink" : "bg-surface text-ink"}`}
                >
                  {x.label}
                </Link>
              );
            })}
          </nav>
        )}
        {loading ? (
          <p className="mt-8 text-center text-muted">Loading…</p>
        ) : !ready ? (
          <p className="bg-surface/30 border border-line-soft rounded-lg mt-4 p-5 text-center text-muted">Meals needs a database update that isn&apos;t applied yet.</p>
        ) : (
          children
        )}
      </main>
    </div>
  );
}

/** A round filled + in the page header. */
export function PlusButton({ label, onClick, href }: { label: string; onClick?: () => void; href?: string }) {
  const glyph = (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
  const cls = "bg-accent hover:bg-accent-hover text-accent-ink flex size-10 shrink-0 items-center justify-center rounded-md";
  return href ? (
    <Link href={href} aria-label={label} title={label} data-shortcut="new" className={cls}>
      {glyph}
    </Link>
  ) : (
    <button type="button" aria-label={label} title={label} data-shortcut="new" onClick={onClick} className={cls}>
      {glyph}
    </button>
  );
}

/** A recipe's photo (signed link), or a soft tile with a fork and knife. */
export function RecipePhoto({ recipe, className = "", rounded = "rounded-lg" }: { recipe: Pick<Recipe, "photo_path" | "title">; className?: string; rounded?: string }) {
  const urls = usePhotoUrls(recipe.photo_path ? [{ path: recipe.photo_path }] : []);
  const url = recipe.photo_path ? urls[recipe.photo_path] : null;
  return (
    <span className={`flex shrink-0 items-center justify-center overflow-hidden bg-well text-muted ${rounded} ${className}`}>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- private, signed URLs
        <img loading="lazy" decoding="async" src={url} alt="" className="size-full object-cover" />
      ) : (
        <ForkKnife />
      )}
    </span>
  );
}

export function ForkKnife({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M7 3v8M4.5 3v5a2.5 2.5 0 0 0 5 0V3M7 11v10" />
      <path d="M17 21V3c-2.2 1.2-3.5 3.8-3.5 7v3h3.5" />
    </svg>
  );
}

/** Five stars; tappable when `onChange` is given (tap the same star again for none). */
export function Stars({ value, onChange, size = 15 }: { value: number; onChange?: (n: number) => void; size?: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${value} of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => {
        const star = (
          <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden style={{ color: n <= value ? "var(--yellow)" : "var(--overlay)" }}>
            <path fill="currentColor" d="M12 2.2l2.95 6 6.6.95-4.78 4.65 1.13 6.57L12 17.27l-5.9 3.1 1.13-6.57L2.45 9.15l6.6-.95z" />
          </svg>
        );
        return onChange ? (
          <button key={n} type="button" aria-label={`${n} star${n === 1 ? "" : "s"}`} onClick={() => onChange(n === value ? 0 : n)} className="p-0.5">
            {star}
          </button>
        ) : (
          <span key={n}>{star}</span>
        );
      })}
    </span>
  );
}

/** A row for a recipe in a list: photo, title, time and categories, stars. */
export function RecipeRow({ recipe, href, onClick, right }: { recipe: Recipe; href?: string; onClick?: () => void; right?: React.ReactNode }) {
  const meta = [recipe.total_time || recipe.cook_time, recipe.categories.slice(0, 2).join(", ")].filter(Boolean).join(" · ");
  const body = (
    <>
      <RecipePhoto recipe={recipe} className="size-14" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[16px] font-semibold">
          {recipe.title}
          {recipe.favorite && <span className="ml-1.5 text-err" aria-label="Favorite">♥</span>}
        </span>
        {meta && <span className="block truncate text-[13px] text-muted">{meta}</span>}
        {recipe.rating > 0 && <Stars value={recipe.rating} size={12} />}
      </span>
      {right}
    </>
  );
  const cls = "flex w-full items-center gap-3 px-3.5 py-2.5 text-left";
  return href ? (
    <Link href={href} className={cls}>
      {body}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={cls}>
      {body}
    </button>
  );
}

/** Pick a recipe (or type a note, like "Leftovers") for a day's meal. */
export function PlanPicker({
  day,
  meal: startMeal,
  onClose,
}: {
  day: string;
  meal: Meal;
  onClose: () => void;
}) {
  const { recipes, actions } = useMeals();
  const [meal, setMeal] = useState<Meal>(startMeal);
  const [q, setQ] = useState("");
  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const hits = recipes.filter((r) => words.every((w) => `${r.title} ${r.categories.join(" ")}`.toLowerCase().includes(w)));
    // Favorites and the best rated first while not searching.
    return words.length ? hits : [...hits].sort((a, b) => Number(b.favorite) - Number(a.favorite) || b.rating - a.rating || a.title.localeCompare(b.title));
  }, [recipes, q]);
  const d = dayParts(day);
  return (
    <Sheet open onClose={onClose} title={`${d.long}, ${d.month}`}>
      <div className="flex flex-col gap-2.5">
        <IosSegmented label="Meal" options={MEALS} value={meal} onChange={setMeal} />
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || !q.trim()) return;
            e.preventDefault();
            if (shown[0]) actions.addToPlan(day, meal, shown[0].id);
            else actions.addToPlan(day, meal, null, q);
            onClose();
          }}
          placeholder="Search recipes, or type a note"
          aria-label="Search recipes, or type a note"
          className="w-full rounded-lg bg-well px-3 py-2.5 text-[16px] outline-none placeholder:text-muted"
        />
        {q.trim() && (
          <button
            type="button"
            onClick={() => {
              actions.addToPlan(day, meal, null, q);
              onClose();
            }}
            className="flex min-h-11 items-center gap-2 rounded-lg bg-well px-3 text-left text-[15px] font-semibold text-accent"
          >
            + Add &ldquo;{q.trim()}&rdquo; as a note
          </button>
        )}
        <div className="divide-y divide-line-soft -mx-1 max-h-[50dvh] overflow-y-auto">
          {shown.slice(0, 60).map((r) => (
            <RecipeRow
              key={r.id}
              recipe={r}
              onClick={() => {
                actions.addToPlan(day, meal, r.id);
                onClose();
              }}
            />
          ))}
          {!shown.length && !q && <p className="px-3 py-6 text-center text-[14px] text-muted">No recipes yet. Add some on the Recipes screen, or type a note.</p>}
        </div>
      </div>
    </Sheet>
  );
}

/** "Prep 15 min · Cook 1 hr · Serves 4" */
export function timesLine(r: Pick<Recipe, "prep_time" | "cook_time" | "total_time" | "servings">) {
  return [r.prep_time && `Prep ${r.prep_time}`, r.cook_time && `Cook ${r.cook_time}`, r.total_time && `Total ${r.total_time}`, r.servings && `Serves ${r.servings.replace(/^serves\s*/i, "")}`].filter(Boolean) as string[];
}


/** A shopping cart in the accent color. */
export function CartGlyph({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0">
      <circle cx="9" cy="20" r="1.4" />
      <circle cx="18" cy="20" r="1.4" />
      <path d="M2.5 3.5h3l2.6 11.2a1.5 1.5 0 0 0 1.5 1.2h8.3a1.5 1.5 0 0 0 1.5-1.1l1.8-6.8H6.6" />
    </svg>
  );
}

/** A thin progress bar. */
export function Progress({ fraction }: { fraction: number }) {
  return (
    <div className="h-2 overflow-hidden rounded-pill bg-line">
      <div className="h-full rounded-pill" style={{ width: `${Math.max(0, Math.min(1, fraction)) * 100}%`, background: "var(--accent)" }} />
    </div>
  );
}
