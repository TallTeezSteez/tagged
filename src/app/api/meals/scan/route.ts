import { geminiForRecipes, readRecipeWithGemini } from "@/lib/recipe-ai";

// Scan a recipe (Meals → Recipes → + → Scan a recipe): the page photos go to Gemini with the
// logged-in person's own key, which reads them (print or handwriting) and sorts the text into
// the recipe's fields. Nothing is saved here; the phone opens it in the editor to check first.
// The photos aren't kept. With no Gemini key the phone reads the page itself instead.
//
// POST { images: [{ data (base64), type }] } → { recipe } | { error, noKey? }

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Vercel takes about 4.5 MB in one request; the phone shrinks the photos to fit.
const MAX_BASE64 = 4_300_000;

export async function POST(request: Request) {
  const gemini = await geminiForRecipes();
  if ("error" in gemini) return Response.json({ error: gemini.error, noKey: gemini.noKey ?? false }, { status: gemini.status });
  const body = (await request.json().catch(() => null)) as { images?: { data?: unknown; type?: unknown }[] } | null;
  const images = (body?.images ?? [])
    .filter((i): i is { data: string; type: string } => typeof i?.data === "string" && typeof i?.type === "string" && /^image\/(jpeg|png|webp|heic|heif)$/.test(i.type))
    .slice(0, 6);
  if (!images.length) return Response.json({ error: "No photos came through. Try again." }, { status: 400 });
  if (images.reduce((n, i) => n + i.data.length, 0) > MAX_BASE64) return Response.json({ error: "Those photos are too big to send. Try fewer pages." }, { status: 413 });

  const result = await readRecipeWithGemini({ ...gemini, parts: images.map((i) => ({ inline_data: { mime_type: i.type, data: i.data } })) });
  if ("error" in result) return Response.json({ error: result.error }, { status: 502 });
  if (!result.recipe) return Response.json({ error: "Couldn't find a recipe in that photo. Try again in good light, with the page flat and filling the photo." }, { status: 404 });
  return Response.json({ recipe: result.recipe });
}
