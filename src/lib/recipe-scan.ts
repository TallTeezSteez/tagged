// Scan a cookbook page (Meals → Recipes → + → Scan a cookbook page): reads the page photos on
// the phone with tesseract.js (free, the same reader Scan receipt uses; the first use downloads
// about 3 MB, then it's cached) and sorts the text into a title, servings and times, ingredients
// and steps. It's a best guess: everything opens in the recipe editor to check before saving.
import type { Recipe } from "@/lib/meals-math";

type Fields = Partial<Pick<Recipe, "title" | "servings" | "prep_time" | "cook_time" | "total_time" | "ingredients" | "directions" | "notes" | "description">>;

const QTY = /^([-•*·]\s*)?(\d+([./]\d+)?|[½⅓⅔¼¾⅛⅜⅝⅞]|one|two|three|four|a|an)\b/i;
const UNIT = /\b(cups?|c\.|tbsps?|tablespoons?|tsps?|teaspoons?|oz|ounces?|lbs?|pounds?|grams?|g|kg|ml|liters?|cloves?|cans?|pinch|dash|sticks?|slices?|packages?|pkgs?|bunch|heads?)\b/i;
const ING_HEAD = /^(ingredients?|you('| wi)ll need|what you need)\s*:?$/i;
const DIR_HEAD = /^(directions?|instructions?|method|preparation|steps|how to make( it)?|to make)\s*:?$/i;

/** True when a line reads like an ingredient: an amount at the start, or a unit early on. */
function looksLikeIngredient(line: string) {
  const words = line.split(/\s+/).length;
  if (QTY.test(line) && words <= 12) return true;
  return words <= 8 && UNIT.test(line.split(/\s+/).slice(0, 3).join(" "));
}

/** Sorts text read off cookbook pages into recipe fields. */
export function parseRecipeText(text: string): Fields {
  // Clean up: no empty lines, words broken across lines joined back ("toma-\ntoes").
  const raw = text
    .replace(/(\w)-\n(\w)/g, "$1$2")
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter((l) => l && !/^\d{1,3}$/.test(l)); // page numbers

  const out: Fields = {};
  // Servings and times only come from short labeled lines ("Serves 6", "Cook time: 1 hour"), not
  // from a step that happens to say "bake 20 minutes".
  const short = (l: string) => l.split(/\s+/).length <= 8;
  const take = (re: RegExp) => {
    const hit = raw.find((l) => short(l) && re.test(l));
    return hit ? hit.replace(re, "").replace(/^[:\s-]+/, "").trim().slice(0, 100) : "";
  };
  out.servings = take(/^.*?\b(serves|servings|makes|yields?)\b\s*:?/i);
  out.prep_time = take(/^.*?\bprep(aration)?(\s+time\b\s*:?|\s*:)/i);
  out.cook_time = take(/^.*?\b(cook(ing)?|bak(e|ing))(\s+time\b\s*:?|\s*:)/i);
  out.total_time = take(/^.*?\btotal(\s+time\b\s*:?|\s*:)/i);
  const metaRe = /\b(serves|servings|makes|yields?|prep(aration)?(\s+time|\s*:)|(cook(ing)?|bak(e|ing))(\s+time|\s*:)|total(\s+time|\s*:))/i;
  const meta = { test: (l: string) => short(l) && metaRe.test(l) };

  // Title: the first line that has words, isn't an amount, and isn't a heading or a time.
  const titleAt = raw.findIndex((l) => /[a-z]{3}/i.test(l) && l.length <= 70 && !looksLikeIngredient(l) && !meta.test(l) && !ING_HEAD.test(l) && !DIR_HEAD.test(l));
  out.title = titleAt >= 0 ? raw[titleAt].replace(/[^\p{L}\p{N}&' ,()-]/gu, "").trim() : "";
  const body = raw.filter((l, i) => i !== titleAt && !meta.test(l));

  const ingredients: string[] = [];
  const steps: string[] = [];
  const notes: string[] = [];
  const ingAt = body.findIndex((l) => ING_HEAD.test(l));
  const dirAt = body.findIndex((l) => DIR_HEAD.test(l));

  if (ingAt >= 0 || dirAt >= 0) {
    // The page has headings: everything under Ingredients until Directions, then the steps.
    const ingEnd = dirAt > ingAt ? dirAt : body.length;
    body.forEach((l, i) => {
      if (i === ingAt || i === dirAt) return;
      if (ingAt >= 0 && i > ingAt && i < ingEnd) ingredients.push(l);
      else if (dirAt >= 0 && i > dirAt) steps.push(l);
      else if (looksLikeIngredient(l)) ingredients.push(l);
      else notes.push(l);
    });
  } else {
    // No headings: amounts are ingredients; once the long sentences start, it's the steps.
    let inSteps = false;
    for (const l of body) {
      const long = l.split(/\s+/).length >= 9 || /^\d+[.)]\s/.test(l);
      if (!inSteps && looksLikeIngredient(l)) ingredients.push(l);
      else if (inSteps || long) {
        inSteps = true;
        steps.push(l);
      } else if (!ingredients.length) notes.push(l);
      else ingredients.push(l);
    }
  }

  // Steps: lines wrapped mid-sentence are joined; a numbered line or a finished sentence starts a new one.
  const merged: string[] = [];
  for (const l of steps) {
    const fresh = /^(step\s*)?\d+[.)]\s/i.test(l);
    const last = merged[merged.length - 1];
    if (last && !fresh && !/[.!?:]$/.test(last)) merged[merged.length - 1] = `${last} ${l}`;
    else merged.push(l.replace(/^(step\s*)?\d+[.)]\s*/i, ""));
  }

  out.ingredients = ingredients.map((l) => l.replace(/^[-•*·]\s*/, "")).join("\n");
  out.directions = merged.join("\n");
  // Anything that didn't fit goes in Notes, so nothing read off the page is lost.
  out.notes = notes.join("\n");
  return out;
}

/** Reads the pages' text on the phone, one page after another. */
export async function readPages(pages: Blob[], onProgress?: (done: number) => void): Promise<string | null> {
  try {
    const { createWorker } = await import("tesseract.js");
    const worker = await createWorker("eng");
    try {
      const texts: string[] = [];
      for (const [i, page] of pages.entries()) {
        const { data } = await worker.recognize(page);
        texts.push(data.text);
        onProgress?.(i + 1);
      }
      return texts.join("\n");
    } finally {
      await worker.terminate();
    }
  } catch (e) {
    console.error("Reading the page failed", e);
    return null;
  }
}
