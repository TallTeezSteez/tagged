// Server only (plain file): has Gemini read a recipe off page photos (a cookbook page, a
// handwritten card, a screenshot) or off a web page's text, and sort it into the recipe's
// fields. Uses the logged-in person's own free Gemini key (Settings → AI), like the AI page.
// Nothing is kept: the photos and text go to Google for the one request and that's all.
import { GEMINI_BUSY, GEMINI_FALLBACK } from "@/lib/ai";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { Recipe } from "@/lib/meals-math";

export type AiRecipe = Pick<Recipe, "title" | "description" | "ingredients" | "directions" | "notes" | "nutrition" | "servings" | "prep_time" | "cook_time" | "total_time" | "source" | "categories">;

const TRY_MS = 40_000;

const PROMPT = `You are copying a recipe into a recipe manager. Read the recipe and return JSON only, with exactly these keys:
{
  "found": true or false (false when there is no recipe here),
  "title": the recipe's name,
  "description": a one or two sentence intro if the source has one, else "",
  "ingredients": every ingredient, one per line, amount first ("2 cups flour"). Keep the source's amounts and wording. When the ingredients are in groups, put the group name on its own line ending with a colon ("Sauce:").
  "directions": the steps in order, one step per line, with no numbers or bullets at the start. A section name goes on its own line ending with a colon.
  "notes": tips, swaps, storage or serving notes from the source, else "",
  "nutrition": nutrition facts if given, else "",
  "servings": like "4" or "12 cookies", else "",
  "prep_time": like "15 min", else "",
  "cook_time": like "1 hr 30 min", else "",
  "total_time": else "",
  "source": the cookbook, author or site name if it shows, else "",
  "categories": up to 3 short categories like "Dinner", "Dessert", "Soup", "Crock-Pot", "Breakfast"; [] if unsure
}
Rules: copy what is written; do not invent, improve or convert anything. Fix obvious reading mistakes (like "1/2" read as "l/2"). Write fractions the way the source does. Leave out ads, stories, comments and other recipes on the page. Each string is plain text with "\\n" between lines, no markdown.`;

/** The logged-in person's Gemini key and model, or why not. */
export async function geminiForRecipes(): Promise<{ key: string; model: string } | { error: string; status: number; noKey?: boolean }> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const uid = data?.claims?.sub as string | undefined;
  if (!uid) return { error: "Log in first.", status: 401 };
  const key = (await createAdminClient().rpc("ai_key_for", { p_user: uid, p_provider: "gemini" })).data as string | null;
  if (!key) return { error: "No Gemini key yet. Add a free one in Settings → AI for better reading.", status: 400, noKey: true };
  const { data: s } = await supabase.from("ai_settings").select("provider,model").eq("user_id", uid).maybeSingle();
  return { key, model: s?.provider === "gemini" && s.model ? s.model : "gemini-flash-latest" };
}

type Part = { text: string } | { inline_data: { mime_type: string; data: string } };

const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\r/g, "").trim().slice(0, max) : "");
/** One step or ingredient per line, without the "1." or "-" a model sometimes adds anyway. */
const lines = (v: unknown, max: number) =>
  text(Array.isArray(v) ? v.filter((x) => typeof x === "string").join("\n") : v, max)
    .split("\n")
    .map((l) => l.replace(/^\s*(?:[-*•]|\d{1,2}[.)])\s+/, "").trim())
    .filter(Boolean)
    .join("\n");

/** Tidies whatever came back into the recipe's fields; null when it found no recipe. */
export function tidyAiRecipe(raw: unknown): AiRecipe | null {
  if (!raw || typeof raw !== "object") return null;
  const j = raw as Record<string, unknown>;
  const ingredients = lines(j.ingredients, 8000);
  const directions = lines(j.directions, 20000);
  if (j.found === false || (!ingredients && !directions)) return null;
  return {
    title: text(j.title, 300),
    description: text(j.description, 1000),
    ingredients,
    directions,
    notes: text(j.notes, 4000),
    nutrition: text(j.nutrition, 1000),
    servings: text(j.servings, 60),
    prep_time: text(j.prep_time, 60),
    cook_time: text(j.cook_time, 60),
    total_time: text(j.total_time, 60),
    source: text(j.source, 200),
    categories: Array.isArray(j.categories) ? [...new Set(j.categories.filter((c): c is string => typeof c === "string").map((c) => c.trim().slice(0, 60)).filter(Boolean))].slice(0, 3) : [],
  };
}

/** Asks Gemini to read the recipe from these parts (photos or page text). */
export async function readRecipeWithGemini(opts: { key: string; model: string; parts: Part[] }): Promise<{ recipe: AiRecipe | null } | { error: string }> {
  // A busy model falls back once to the lighter one, like the AI page does.
  for (const model of [...new Set([opts.model, GEMINI_FALLBACK])]) {
    let res: Response;
    try {
      res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": opts.key },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: PROMPT }, ...opts.parts] }],
          generationConfig: { responseMimeType: "application/json", temperature: 0 },
        }),
        signal: AbortSignal.timeout(TRY_MS),
      });
    } catch {
      continue;
    }
    const out = await res.json().catch(() => null);
    if (!res.ok) {
      if ([429, 500, 503].includes(res.status)) continue;
      return { error: out?.error?.message ?? `Gemini said ${res.status}` };
    }
    const reply = (out?.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? "").join("");
    try {
      return { recipe: tidyAiRecipe(JSON.parse(reply)) };
    } catch {
      return { error: "Gemini's answer couldn't be read. Try again." };
    }
  }
  return { error: GEMINI_BUSY };
}

/** A web page boiled down to its readable text (no scripts, styles or tags), for Gemini. */
export function pageText(html: string) {
  return html
    .replace(/<(script|style|noscript|svg|iframe|nav|footer|form)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&apos;|&rsquo;/g, "'")
    .replace(/&quot;|&ldquo;|&rdquo;/g, '"')
    .replace(/&frac12;/g, "½")
    .replace(/&frac14;/g, "¼")
    .replace(/&frac34;/g, "¾")
    .replace(/&deg;/g, "°")
    .replace(/[ \t]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n\s*\n+/g, "\n")
    .trim()
    .slice(0, 60_000);
}

/** The page's main picture (og:image), if it names one. */
export function pageImage(html: string) {
  const m = html.match(/<meta[^>]+property=["']og:image(?::secure_url)?["'][^>]*>/i) ?? html.match(/<meta[^>]+name=["']twitter:image["'][^>]*>/i);
  const src = m?.[0].match(/content=["']([^"']+)["']/i)?.[1];
  return src ? src.replace(/&amp;/g, "&") : null;
}
