import { isLoggedIn } from "@/lib/api-auth";
import { geminiForRecipes, pageImage, pageText, readRecipeWithGemini } from "@/lib/recipe-ai";
import { allowedUrl, recipeFromHtml, type WebRecipe } from "@/lib/recipe-web";

// Add a recipe from a web link (Meals → New → From a web link): fetches the page, reads the
// recipe from it, and brings its photo along (the phone can't fetch another site's photo and
// shrink it itself). Logged in only. Nothing is saved here; the phone shows it to check first.
// Most recipe sites carry the recipe as data in the page; when one doesn't (a blog post, a
// plain page), Gemini reads the page's text instead, with the person's own key.
//
// POST { url } → { recipe, photo: { data (base64), type } | null, byAi? }

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const HEADERS = {
  // Some recipe sites turn away requests that don't look like a browser.
  "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15",
  Accept: "text/html,application/xhtml+xml",
  "Accept-Language": "en-US,en;q=0.9",
};

export async function POST(request: Request) {
  if (!(await isLoggedIn())) return Response.json({ error: "Log in first." }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { url?: string } | null;
  const url = allowedUrl(body?.url ?? "");
  if (!url) return Response.json({ error: "That doesn't look like a web link." }, { status: 400 });

  let html: string;
  try {
    const page = await fetch(url, { headers: HEADERS, redirect: "follow", signal: AbortSignal.timeout(12000) });
    if (!page.ok) return Response.json({ error: `That site said no (${page.status}). Copy the recipe in by hand instead.` }, { status: 502 });
    html = (await page.text()).slice(0, 5_000_000);
  } catch {
    return Response.json({ error: "Couldn't open that page. Check the link and try again." }, { status: 502 });
  }

  let recipe = recipeFromHtml(html, url.toString());
  let byAi = false;
  if (!recipe) {
    // No recipe data in the page: have Gemini read the page's text.
    const gemini = await geminiForRecipes();
    if ("error" in gemini) {
      const why = gemini.noKey ? " Add a free Gemini key in Settings → AI and Tagged can read pages like this one." : "";
      return Response.json({ error: `Couldn't find a recipe on that page.${why} Or copy it in by hand.` }, { status: 404 });
    }
    const read = await readRecipeWithGemini({ ...gemini, parts: [{ text: `The web page (${url.hostname}):\n\n${pageText(html)}` }] });
    if ("error" in read) return Response.json({ error: read.error }, { status: 502 });
    if (!read.recipe) return Response.json({ error: "Couldn't find a recipe on that page. Copy it in by hand instead." }, { status: 404 });
    const filled: WebRecipe = {
      ...read.recipe,
      title: read.recipe.title || "Recipe",
      source: read.recipe.source || url.hostname.replace(/^www\./, ""),
      source_url: url.toString(),
      rating: 0,
      favorite: false,
      photo_path: null,
      paprika_uid: null,
      image_url: pageImage(html),
    };
    recipe = filled;
    byAi = true;
  }

  let photo: { data: string; type: string } | null = null;
  const imageUrl = recipe.image_url ? allowedUrl(new URL(recipe.image_url, url).toString()) : null;
  if (imageUrl) {
    try {
      const img = await fetch(imageUrl, { headers: { "User-Agent": HEADERS["User-Agent"] }, signal: AbortSignal.timeout(10000) });
      const type = img.headers.get("content-type") ?? "";
      const bytes = img.ok && type.startsWith("image/") ? new Uint8Array(await img.arrayBuffer()) : null;
      if (bytes && bytes.length < 10_000_000) photo = { data: Buffer.from(bytes).toString("base64"), type };
    } catch {
      // No photo; the recipe still comes in.
    }
  }
  const { image_url: _drop, ...rest } = recipe;
  void _drop;
  return Response.json({ recipe: rest, photo, byAi });
}
