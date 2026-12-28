// Pulls a recipe out of a web page (server only). Nearly every recipe site puts the recipe in
// the page as schema.org "Recipe" data (JSON-LD) for Google, so that's what's read: title,
// ingredients, steps, servings, times, photo, categories and nutrition.
import { blankRecipe, type Recipe } from "@/lib/meals-math";

export type WebRecipe = Omit<Recipe, "id" | "created_at" | "updated_at"> & { image_url: string | null };

type Json = Record<string, unknown>;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", frac12: "½", frac14: "¼", frac34: "¾", deg: "°", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", hellip: "…" };

/** Plain text: tags gone, &amp; and &#39; turned back into characters, spaces tidied. */
function clean(v: unknown): string {
  if (typeof v === "number") return String(v);
  if (typeof v !== "string") return "";
  return v
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z0-9]+);/gi, (m, name) => ENTITIES[name.toLowerCase()] ?? m)
    .replace(/[ \t]+/g, " ")
    .trim();
}

const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);
const isType = (o: Json, t: string) => list(o["@type"]).some((x) => typeof x === "string" && x.toLowerCase() === t.toLowerCase());

/** Every object in the page's JSON-LD (inside arrays and @graph too). */
function* walk(v: unknown): Generator<Json> {
  if (Array.isArray(v)) for (const x of v) yield* walk(x);
  else if (v && typeof v === "object") {
    const o = v as Json;
    yield o;
    if (o["@graph"]) yield* walk(o["@graph"]);
  }
}

/** "PT1H20M" → "1 hr 20 min". */
function duration(v: unknown) {
  const s = clean(v);
  const m = s.match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?/i);
  if (!m || !s.startsWith("P")) return s.slice(0, 100);
  const days = Number(m[1] ?? 0);
  const hours = Number(m[2] ?? 0) + days * 24;
  const mins = Number(m[3] ?? 0);
  const total = hours * 60 + mins;
  if (!total) return "";
  const h = Math.floor(total / 60);
  const rest = total % 60;
  return [h ? `${h} hr` : "", rest ? `${rest} min` : ""].filter(Boolean).join(" ");
}

/** Steps as lines; a HowToSection's name becomes a heading ("Sauce:"). */
function instructions(v: unknown): string[] {
  const out: string[] = [];
  for (const x of list(v)) {
    if (typeof x === "string") out.push(...clean(x).split(/\n+/));
    else if (x && typeof x === "object") {
      const o = x as Json;
      if (isType(o, "HowToSection")) {
        if (o.name) out.push(`${clean(o.name).replace(/:$/, "")}:`);
        out.push(...instructions(o.itemListElement));
      } else out.push(clean(o.text ?? o.name));
    }
  }
  return out.map((s) => s.trim()).filter(Boolean);
}

function image(v: unknown): string | null {
  for (const x of list(v)) {
    if (typeof x === "string" && /^https?:\/\//.test(x)) return x;
    if (x && typeof x === "object") {
      const url = (x as Json).url ?? (x as Json).contentUrl;
      if (typeof url === "string" && /^https?:\/\//.test(url)) return url;
    }
  }
  return null;
}

function nutrition(v: unknown) {
  if (!v || typeof v !== "object") return "";
  const names: Record<string, string> = { calories: "Calories", fatContent: "Fat", saturatedFatContent: "Saturated fat", carbohydrateContent: "Carbs", sugarContent: "Sugar", fiberContent: "Fiber", proteinContent: "Protein", sodiumContent: "Sodium", cholesterolContent: "Cholesterol" };
  return Object.entries(names)
    .map(([k, label]) => ((v as Json)[k] ? `${label}: ${clean((v as Json)[k])}` : ""))
    .filter(Boolean)
    .join("\n");
}

/** The recipe in a page's HTML, or null when the page has none. */
export function recipeFromHtml(html: string, pageUrl: string): WebRecipe | null {
  const blocks = [...html.matchAll(/<script[^>]*type=["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  for (const block of blocks) {
    let data: unknown;
    try {
      data = JSON.parse(block.trim());
    } catch {
      continue;
    }
    for (const o of walk(data)) {
      if (!isType(o, "Recipe")) continue;
      const servings = list(o.recipeYield).map(clean).filter(Boolean);
      const host = new URL(pageUrl).hostname.replace(/^www\./, "");
      const author = list(o.author)
        .map((a) => (typeof a === "string" ? a : a && typeof a === "object" ? clean((a as Json).name) : ""))
        .filter(Boolean)[0];
      return {
        ...blankRecipe(),
        title: clean(o.name).slice(0, 300) || "Untitled recipe",
        description: clean(o.description).slice(0, 5000),
        ingredients: list(o.recipeIngredient ?? o.ingredients).map(clean).filter(Boolean).join("\n").slice(0, 20000),
        directions: instructions(o.recipeInstructions).join("\n").slice(0, 50000),
        nutrition: nutrition(o.nutrition).slice(0, 5000),
        // "4 servings" beats a bare "4" when a site gives both.
        servings: (servings.find((s) => /\D/.test(s)) ?? servings[0] ?? "").slice(0, 100),
        prep_time: duration(o.prepTime),
        cook_time: duration(o.cookTime),
        total_time: duration(o.totalTime),
        source: (author ? `${author} · ${host}` : host).slice(0, 300),
        source_url: pageUrl,
        categories: [...new Set([...list(o.recipeCategory), ...list(o.recipeCuisine)].map(clean).flatMap((c) => c.split(/\s*,\s*/)).filter(Boolean).map((c) => c.slice(0, 60)))].slice(0, 6),
        image_url: image(o.image),
      };
    }
  }
  return null;
}

/** Only public web pages: no local or private network addresses. */
export function allowedUrl(raw: string): URL | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (!["http:", "https:"].includes(url.protocol)) return null;
  const h = url.hostname.toLowerCase();
  if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal") || h.endsWith(".ts.net") || !h.includes(".")) return null;
  if (/^(127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h) || h.startsWith("[")) return null;
  return url;
}
