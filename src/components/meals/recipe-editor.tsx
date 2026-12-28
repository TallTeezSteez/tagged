"use client";

// Add or edit a recipe: photo, title, rating, categories, servings and times, where it came
// from, ingredients (one per line), directions (one step per line), notes and nutrition.
// Saving a change sends only the fields that were edited, so what the other person changed on
// the same recipe meanwhile isn't undone.
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { BackPill } from "@/components/ios";
import { usePhotoUrls } from "@/components/photos";
import { Stars } from "@/components/meals/parts";
import { carryToast } from "@/components/undo-toast";
import { useMeals } from "@/lib/meals";
import { blankRecipe, type Recipe } from "@/lib/meals-math";
import { ChangedNote, useOpened } from "@/components/changed-note";
import { askConfirm } from "@/lib/notice";

type EditorProps = { recipe: Recipe | null; /** Filled in from a scan, still to check. */ draft?: Partial<Recipe>; onBack?: () => void };

export function RecipeEditor(props: EditorProps) {
  // "Show latest" starts the form over from the recipe as it is now.
  const [fresh, setFresh] = useState(0);
  return <RecipeForm key={fresh} {...props} onRefresh={() => setFresh((n) => n + 1)} />;
}

function RecipeForm({ recipe: live, draft, onBack, onRefresh }: EditorProps & { onRefresh: () => void }) {
  const router = useRouter();
  const { recipes, actions } = useMeals();
  // `recipe` is the recipe as it was when this opened; `live` keeps following the other person's edits.
  const { base: recipe, changed } = useOpened(live);
  const [f, setF] = useState(() => (recipe ? { ...recipe } : { ...blankRecipe(), ...draft }));
  const [catText, setCatText] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const urls = usePhotoUrls(recipe?.photo_path ? [{ path: recipe.photo_path }] : []);
  const preview = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);
  const shownPhoto = preview ?? (!removePhoto && recipe?.photo_path ? urls[recipe.photo_path] : null);

  const allCats = useMemo(() => [...new Set(recipes.flatMap((r) => r.categories))].sort((a, b) => a.localeCompare(b)), [recipes]);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const toggleCat = (c: string) => set("categories", f.categories.includes(c) ? f.categories.filter((x) => x !== c) : [...f.categories, c]);
  const back = () => (onBack ? onBack() : recipe ? router.replace(`/meals/recipes/${recipe.id}`) : router.back());

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!f.title.trim() || busy) return;
    setBusy(true);
    const typed = catText.split(",").map((c) => c.trim().slice(0, 60)).filter(Boolean);
    const url = f.source_url?.trim() ?? "";
    const fields = {
      title: f.title.trim().slice(0, 300),
      description: f.description.trim(),
      ingredients: f.ingredients.trim(),
      directions: f.directions.trim(),
      notes: f.notes.trim(),
      nutrition: f.nutrition.trim(),
      servings: f.servings.trim(),
      prep_time: f.prep_time.trim(),
      cook_time: f.cook_time.trim(),
      total_time: f.total_time.trim(),
      source: f.source.trim(),
      source_url: url ? (/^https?:\/\//.test(url) ? url : `https://${url}`) : null,
      rating: f.rating,
      categories: [...new Set([...f.categories, ...typed])],
    };
    if (recipe) {
      await actions.updateRecipe(recipe.id, fields, recipe);
      if (photo) await actions.setRecipePhoto(recipe.id, photo);
      else if (removePhoto) await actions.setRecipePhoto(recipe.id, null);
      router.replace(`/meals/recipes/${recipe.id}`);
    } else {
      // Both of us typing in the same recipe: ask before making a second one.
      const twin = actions.findRecipe({ title: fields.title, link: fields.source_url });
      if (twin && !(await askConfirm({ title: `You already have "${twin.title}"`, body: "Add this one as well?", confirm: "Add it anyway" }))) return setBusy(false);
      const id = await actions.createRecipe(fields, photo);
      if (id) router.replace(`/meals/recipes/${id}`);
      else setBusy(false);
    }
  }

  const field = "w-full rounded-lg bg-surface px-3.5 py-3 text-[16px] outline-none placeholder:text-muted";
  const label = "px-1 pb-1.5 pt-4 text-[13px] font-semibold tracking-[0.6px] text-muted uppercase";

  return (
    <div className="min-h-[calc(100dvh-env(safe-area-inset-top))] w-full">
      {/* A phone or tablet: one column. A computer: what the recipe is on the left (photo, name,
          categories, times, where it's from, notes), ingredients and steps on the right, so the
          whole thing is on screen at once. */}
      <form onSubmit={save} className="mx-auto w-full max-w-[760px] px-4 pt-3 pb-28 md:px-6 md:pt-8 lg:max-w-[1400px] lg:px-12">
        <div className="flex h-11 items-center gap-2">
          <BackPill onClick={back} label={recipe ? recipe.title : "Recipes"} keep />
          <span className="flex-1 text-center text-[17px] font-semibold">{recipe ? "Edit recipe" : "New recipe"}</span>
          <button type="submit" disabled={!f.title.trim() || busy} className="bg-accent hover:bg-accent-hover text-accent-ink h-9 rounded-md px-4 text-[15px] font-semibold">
            {busy ? "Saving…" : "Save"}
          </button>
        </div>

        {/* Not while saving: our own save changes the recipe too. */}
        {changed && !busy && (
          <div className="mt-3">
            <ChangedNote what="recipe" onRefresh={onRefresh} />
          </div>
        )}
        <div className="lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-x-8">
          <div className="lg:col-start-1 lg:row-start-1">
            <div className="mt-3 flex items-center gap-3">
              <button type="button" onClick={() => fileRef.current?.click()} aria-label={shownPhoto ? "Change photo" : "Add photo"} className="flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-surface text-[13px] font-semibold text-accent">
                {shownPhoto ? (
                  // eslint-disable-next-line @next/next/no-img-element -- a local preview or a private, signed URL
                  <img src={shownPhoto} alt="" className="size-full object-cover" />
                ) : (
                  "+ Photo"
                )}
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  setPhoto(e.target.files?.[0] ?? null);
                  setRemovePhoto(false);
                }}
              />
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <input autoFocus={!recipe} value={f.title} onChange={(e) => set("title", e.target.value)} placeholder="Recipe name" aria-label="Recipe name" className={`${field} text-[18px] font-semibold`} />
                <div className="flex items-center gap-3 px-1">
                  <Stars value={f.rating} onChange={(n) => set("rating", n)} size={22} />
                  {shownPhoto && (
                    <button
                      type="button"
                      onClick={() => {
                        setPhoto(null);
                        setRemovePhoto(true);
                      }}
                      className="ml-auto text-[14px] font-semibold text-err"
                    >
                      Remove photo
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className={label}>Categories</div>
            <div className="flex flex-wrap gap-2">
              {[...new Set([...allCats, ...f.categories])].map((c) => {
                const on = f.categories.includes(c);
                return (
                  <button key={c} type="button" aria-pressed={on} onClick={() => toggleCat(c)} className={`h-8 rounded-md px-3 text-[14px] ${on ? "bg-accent hover:bg-accent-hover text-accent-ink font-semibold" : "bg-surface font-semibold"}`}>
                    {c}
                  </button>
                );
              })}
            </div>
            <input value={catText} onChange={(e) => setCatText(e.target.value)} placeholder="New categories, with commas: Dinner, Crock-Pot" aria-label="New categories" className={`${field} mt-2`} />

            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(
                [
                  ["servings", "Servings"],
                  ["prep_time", "Prep time"],
                  ["cook_time", "Cook time"],
                  ["total_time", "Total time"],
                ] as const
              ).map(([k, l]) => (
                <label key={k} className="flex flex-col">
                  <span className="px-1 pt-2 pb-1 text-[12px] font-semibold text-muted">{l}</span>
                  <input value={f[k]} onChange={(e) => set(k, e.target.value)} className={field} />
                </label>
              ))}
            </div>

          </div>

          <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
            <div className={label}>Ingredients</div>
            <textarea
              value={f.ingredients}
              onChange={(e) => set("ingredients", e.target.value)}
              rows={8}
              placeholder={"One per line:\n2 cups flour\n1 tsp salt\nSauce:\n1 can tomato sauce"}
              aria-label="Ingredients"
              className={`${field} resize-y leading-6 lg:min-h-[280px]`}
            />
            <div className={label}>Directions</div>
            <textarea value={f.directions} onChange={(e) => set("directions", e.target.value)} rows={10} placeholder="One step per line" aria-label="Directions" className={`${field} resize-y leading-6 lg:min-h-[340px]`} />
          </div>

          <div className="lg:col-start-1 lg:row-start-2">
            <div className={label}>Where it&apos;s from</div>
            <div className="flex flex-col gap-2">
              <input value={f.source} onChange={(e) => set("source", e.target.value)} placeholder="Grandma, a cookbook, a site" aria-label="Source" className={field} />
              <input value={f.source_url ?? ""} onChange={(e) => set("source_url", e.target.value)} inputMode="url" placeholder="Link (optional)" aria-label="Source link" className={field} />
            </div>

            <div className={label}>Description</div>
            <textarea value={f.description} onChange={(e) => set("description", e.target.value)} rows={2} aria-label="Description" className={`${field} resize-y`} />
            <div className={label}>Notes</div>
            <textarea value={f.notes} onChange={(e) => set("notes", e.target.value)} rows={3} placeholder="Swaps, tips, what the kids thought" aria-label="Notes" className={`${field} resize-y`} />
            <div className={label}>Nutrition</div>
            <textarea value={f.nutrition} onChange={(e) => set("nutrition", e.target.value)} rows={2} aria-label="Nutrition" className={`${field} resize-y`} />
          </div>
        </div>

        {recipe && (
          <button
            type="button"
            onClick={async () => {
              // No confirm: the Recipes screen shows "Deleted" with Undo (it puts back the plan spots too).
              const undo = await actions.deleteRecipe(recipe.id);
              carryToast(`Deleted "${recipe.title}"`, undo);
              router.replace("/meals/recipes");
            }}
            className="mt-6 min-h-11 w-full rounded-pill bg-err-soft text-[15px] font-semibold text-err lg:w-auto lg:px-8"
          >
            Delete recipe
          </button>
        )}
      </form>
    </div>
  );
}
