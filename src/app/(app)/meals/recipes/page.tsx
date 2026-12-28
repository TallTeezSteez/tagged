"use client";

// Meals → Recipes, like a cookbook: photo tiles (2 across on a phone) or a list (a per-device
// Photos | List switch), in chapters by category with a heading each (a recipe in two categories
// shows in both; ones with none are in Everything else). Searching or picking a chip (Favorites, a
// category) shows one flat set instead. The + adds one: type it in, from a web link (read off the
// page), or import a Paprika export.
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { IosSegmented } from "@/components/ios";
import { Sheet } from "@/components/sheet";
import { carryToast, useUndoToast } from "@/components/undo-toast";
import { MealsPage, PlusButton, RecipePhoto, RecipeRow, Stars } from "@/components/meals/parts";
import { useMeals } from "@/lib/meals";
import type { Recipe } from "@/lib/meals-math";
import { notify } from "@/lib/notice";

type Sort = "az" | "new" | "top";
type View = "photos" | "list";

// Photos or List, saved on this device.
const VIEW_KEY = "tagged.meals.recipes.view";
const VIEW_EVENT = "tagged:meals-view";
function readView(): View {
  try {
    return localStorage.getItem(VIEW_KEY) === "list" ? "list" : "photos";
  } catch {
    return "photos";
  }
}
function subscribeView(onChange: () => void) {
  window.addEventListener(VIEW_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(VIEW_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}
function saveView(v: View) {
  try {
    localStorage.setItem(VIEW_KEY, v);
  } catch {
    // Not saved; it still switches until the page reloads.
  }
  window.dispatchEvent(new Event(VIEW_EVENT));
}

export default function RecipesPage() {
  return (
    <Suspense>
      <Recipes />
    </Suspense>
  );
}

// Photo tiles on a computer: as many across as fit, each at least 180px wide (about six on a
// laptop, seven on a 1080p monitor, eight on a 1440p one).
const TILE_COLS = "lg:grid-cols-[repeat(auto-fill,minmax(180px,1fr))]";

function Recipes() {
  const { recipes } = useMeals();
  const router = useRouter();
  const params = useSearchParams();
  const cat = params.get("cat");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<Sort>("az");
  const view = useSyncExternalStore(subscribeView, readView, () => "photos" as View);
  const [adding, setAdding] = useState(false);
  // ?link=<a recipe page> (from the share sheet Shortcut or a bookmark) opens From a web link
  // with it filled in and starts reading it.
  const sharedLink = params.get("link");
  const [linking, setLinking] = useState(!!sharedLink);
  // Picks up "Deleted …" with Undo, handed over by a recipe's Delete.
  const [toast] = useUndoToast("bottom-[calc(var(--tabbar)+1rem)] md:bottom-6", "z-40", true);

  const cats = useMemo(() => {
    const n = new Map<string, number>();
    for (const r of recipes) for (const c of r.categories) n.set(c, (n.get(c) ?? 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([c]) => c);
  }, [recipes]);

  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const list = recipes.filter((r) => {
      if (cat === "♥" && !r.favorite) return false;
      if (cat && cat !== "♥" && !r.categories.includes(cat)) return false;
      if (!words.length) return true;
      const hay = `${r.title} ${r.categories.join(" ")} ${r.ingredients} ${r.source}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
    if (sort === "new") return [...list].sort((a, b) => b.created_at.localeCompare(a.created_at));
    if (sort === "top") return [...list].sort((a, b) => b.rating - a.rating || Number(b.favorite) - Number(a.favorite) || a.title.localeCompare(b.title));
    return list;
  }, [recipes, q, cat, sort]);

  // Chapters: each category A–Z, then the ones with none. Only while not searching or filtering.
  const chapters = useMemo(() => {
    if (q.trim() || cat) return null;
    const names = [...cats].sort((a, b) => a.localeCompare(b));
    const out = names.map((name) => ({ name, recipes: shown.filter((r) => r.categories.includes(name)) }));
    const loose = shown.filter((r) => !r.categories.length);
    if (loose.length) out.push({ name: names.length ? "Everything else" : "All recipes", recipes: loose });
    return out.filter((c) => c.recipes.length);
  }, [shown, cats, q, cat]);

  // `shelf`: inside a chapter on a computer, where the tiles line up on the page's own columns.
  const block = (list: Recipe[], shelf = false) =>
    view === "list" ? (
      // Computer: the rows flow into two columns (three on a wide monitor), so a long list is short.
      <section className="bg-surface/30 border border-line-soft rounded-lg divide-y divide-line-soft overflow-hidden lg:columns-2 lg:gap-x-0 lg:divide-y-0 3xl:columns-3 lg:*:break-inside-avoid lg:*:border-b lg:*:border-line-soft">
        {list.map((r) => (
          <RecipeRow key={r.id} recipe={r} href={`/meals/recipes/${r.id}`} />
        ))}
      </section>
    ) : (
      // Tiles as wide as they need to be: two across on a phone, three on a tablet, then as
      // many as fit (about six on a laptop, seven on a 1080p monitor, eight on a 1440p one).
      <div className={`grid grid-cols-2 gap-3 sm:grid-cols-3 lg:gap-4 ${shelf ? "lg:col-span-full lg:grid-cols-subgrid" : TILE_COLS}`}>
        {list.map((r) => (
          <RecipeTile key={r.id} recipe={r} />
        ))}
      </div>
    );

  const chip = (value: string | null, label: string) => {
    const on = cat === value;
    const href = value ? `/meals/recipes?cat=${encodeURIComponent(value)}` : "/meals/recipes";
    return (
      <Link key={label} href={href} replace aria-current={on ? "true" : undefined} className={`flex h-8 shrink-0 items-center rounded-md px-3.5 text-[14px] ${on ? "bg-accent hover:bg-accent-hover text-accent-ink font-semibold" : "bg-surface font-semibold"}`}>
        {label}
      </Link>
    );
  };

  return (
    <MealsPage title="Recipes" sub={`${recipes.length} ${recipes.length === 1 ? "recipe" : "recipes"}`} right={<PlusButton label="New recipe" onClick={() => setAdding(true)} />}>
      <div className="mt-3 flex flex-col gap-2.5 lg:flex-row lg:items-center">
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search recipes and ingredients"
          aria-label="Search recipes"
          className="h-10 w-full rounded-lg bg-surface px-3.5 text-[16px] outline-none placeholder:text-muted lg:max-w-[360px]"
        />
        <div className="flex gap-2">
          <IosSegmented
            label="Sort"
            className="min-w-0 flex-1 lg:w-[300px] lg:flex-none"
            value={sort}
            onChange={setSort}
            options={[
              ["az", "A–Z"],
              ["new", "Newest"],
              ["top", "Top rated"],
            ]}
          />
          <IosSegmented
            label="View"
            className="w-[136px] shrink-0"
            value={view}
            onChange={saveView}
            options={[
              ["photos", "Photos"],
              ["list", "List"],
            ]}
          />
        </div>
      </div>
      {(cats.length > 0 || recipes.some((r) => r.favorite)) && (
        <div data-no-swipe className="-mx-4 mt-2.5 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:-mx-6 md:px-6 lg:mx-0 lg:flex-wrap lg:px-0">
          {chip(null, "All")}
          {recipes.some((r) => r.favorite) && chip("♥", "♥ Favorites")}
          {cats.map((c) => chip(c, c))}
        </div>
      )}

      {!recipes.length ? (
        <div className="bg-surface/30 border border-line-soft rounded-lg mt-4 flex flex-col items-center gap-3 p-6 text-center">
          <p className="text-[15px] text-muted">No recipes yet.</p>
          <Link href="/meals/import" className="bg-accent hover:bg-accent-hover text-accent-ink flex min-h-11 items-center rounded-md px-5 text-[15px] font-semibold">
            Import from Paprika
          </Link>
          <button type="button" onClick={() => setAdding(true)} className="text-[15px] font-semibold text-accent">
            Or add one yourself
          </button>
        </div>
      ) : (
        <>
          {chapters ? (
            // Computer, Photos: one set of columns for the whole page. A short chapter is only as
            // wide as its recipes, so the next one sits beside it; a long one takes the full width.
            <div className={view === "photos" ? `lg:grid lg:items-start lg:gap-x-4 ${TILE_COLS}` : ""}>
            {chapters.map((c) => (
              <section
                key={c.name}
                aria-label={c.name}
                className={`mt-2 ${view === "photos" ? "lg:grid lg:grid-cols-subgrid lg:content-start" : ""}`}
                style={view === "photos" ? { gridColumn: c.recipes.length > 4 ? "1 / -1" : `span ${Math.max(2, c.recipes.length)}` } : undefined}
              >
                <div className="flex items-baseline gap-2 px-1 pt-4 pb-2.5 lg:col-span-full">
                  <h2 className="text-[22px] leading-7 font-semibold">{c.name}</h2>
                  <span className="text-[14px] text-muted">{c.recipes.length}</span>
                  {c.name !== "Everything else" && c.name !== "All recipes" && (
                    <Link href={`/meals/recipes?cat=${encodeURIComponent(c.name)}`} replace className="ml-auto text-[14px] font-semibold text-accent">
                      Open ›
                    </Link>
                  )}
                </div>
                {block(c.recipes, true)}
              </section>
            ))}
            </div>
          ) : (
            <div className="mt-3">{block(shown)}</div>
          )}
          {!shown.length && <p className="mt-6 text-center text-muted">No recipes match.</p>}
        </>
      )}

      <Sheet open={adding} onClose={() => setAdding(false)} title="New recipe">
        <div className="divide-y divide-line-soft -mx-1 overflow-hidden rounded-lg bg-well">
          {[
            { label: "Type it in", hint: "Title, ingredients, steps and a photo", onClick: () => router.push("/meals/recipes/new") },
            {
              label: "From a web link",
              hint: "Paste a recipe page's link; Tagged reads the recipe off it",
              onClick: () => {
                setAdding(false);
                setLinking(true);
              },
            },
            { label: "Scan a recipe", hint: "Take a photo; Tagged reads the recipe off it for you to check", onClick: () => router.push("/meals/scan") },
            { label: "Import from Paprika", hint: "All your recipes and photos at once", onClick: () => router.push("/meals/import") },
          ].map((o) => (
            <button key={o.label} type="button" onClick={o.onClick} className="flex w-full flex-col items-start px-4 py-3 text-left">
              <span className="text-[16px] font-semibold">{o.label}</span>
              <span className="text-[13px] text-muted">{o.hint}</span>
            </button>
          ))}
        </div>
      </Sheet>
      {linking && (
        <FromLinkSheet
          start={sharedLink ?? ""}
          onClose={() => {
            setLinking(false);
            if (sharedLink) router.replace("/meals/recipes");
          }}
        />
      )}
      {toast}
    </MealsPage>
  );
}

function RecipeTile({ recipe }: { recipe: Recipe }) {
  return (
    <Link href={`/meals/recipes/${recipe.id}`} className="block overflow-hidden rounded-lg bg-surface">
      <RecipePhoto recipe={recipe} className="aspect-[4/3] w-full" rounded="rounded-none" />
      <span className="block px-3 pt-2 pb-2.5 lg:px-3.5 lg:pt-2.5 lg:pb-3">
        <span className="line-clamp-2 text-[15px] leading-[19px] font-semibold lg:text-[16px] lg:leading-5">
          {recipe.title}
          {recipe.favorite && <span className="ml-1.5 text-err">♥</span>}
        </span>
        <span className="mt-1 flex items-center gap-2 text-[13px] text-muted">
          {recipe.rating > 0 && <Stars value={recipe.rating} size={12} />}
          <span className="truncate">{recipe.total_time || recipe.categories[0] || ""}</span>
        </span>
      </span>
    </Link>
  );
}

/** Paste a link: the server reads the recipe off the page, it's saved, and its page opens. */
function FromLinkSheet({ onClose, start = "" }: { onClose: () => void; /** A link handed in by ?link=: read right away. */ start?: string }) {
  const { actions, ready, loading } = useMeals();
  const router = useRouter();
  const [url, setUrl] = useState(start);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // A handed-in link starts by itself, once the recipes have loaded (so a double is caught).
  const [started, setStarted] = useState(false);
  const canStart = !!start && !started && ready && !loading;
  useEffect(() => {
    if (!canStart) return;
    const t = setTimeout(() => {
      setStarted(true);
      go();
    }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the recipes are in
  }, [canStart]);

  async function go(e?: React.FormEvent) {
    e?.preventDefault();
    if (!url.trim() || busy) return;
    // Already here (the other person may have just added it): open that one instead.
    const link = /^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`;
    const have = actions.findRecipe({ link });
    if (have) {
      notify(`You already have "${have.title}".`);
      return router.push(`/meals/recipes/${have.id}`);
    }
    setBusy(true);
    setError("");
    const res = await fetch("/api/meals/from-link", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: url.trim() }) }).catch(() => null);
    const json = res ? await res.json().catch(() => null) : null;
    if (!res?.ok || !json?.recipe) {
      setBusy(false);
      return setError(json?.error ?? "Couldn't reach Tagged. Check your connection.");
    }
    let photo: Blob | null = null;
    if (json.photo) {
      const bin = atob(json.photo.data);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      photo = new Blob([bytes], { type: json.photo.type });
    }
    // Checked again now that the page has been read (it took a few seconds).
    const twin = actions.findRecipe({ link: json.recipe.source_url ?? link });
    if (twin) {
      setBusy(false);
      notify(`You already have "${twin.title}".`);
      return router.push(`/meals/recipes/${twin.id}`);
    }
    const id = await actions.createRecipe(json.recipe, photo).catch(() => null);
    setBusy(false);
    if (!id) return setError("It didn't save. Try again.");
    carryToast("Recipe added", () => {
      actions.deleteRecipe(id);
      router.replace("/meals/recipes");
    });
    router.push(`/meals/recipes/${id}`);
  }

  return (
    <Sheet open onClose={onClose} title="From a web link">
      <form onSubmit={go} className="flex flex-col gap-2.5">
        <input
          autoFocus
          type="url"
          inputMode="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://…"
          aria-label="Recipe page link"
          className="w-full rounded-lg bg-well px-3 py-2.5 text-[16px] outline-none placeholder:text-muted"
        />
        {error && <p className="px-1 text-[14px] text-err">{error}</p>}
        <button type="submit" disabled={!url.trim() || busy} className="bg-accent hover:bg-accent-hover text-accent-ink min-h-[50px] rounded-md text-[17px] font-semibold">
          {busy ? "Reading the page…" : "Add recipe"}
        </button>
        <p className="px-1 text-[13px] text-muted">Works with most recipe sites (AllRecipes, Food Network, blogs). It brings the photo, ingredients, directions and times, and you can fix anything after.</p>
      </form>
    </Sheet>
  );
}
