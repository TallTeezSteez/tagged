"use client";

// Meals → Recipes → + → Scan a recipe: take a photo of a cookbook page, a recipe card (handwriting
// too) or a screenshot, or a few for a recipe that runs over. Gemini reads them (with your own free
// key, Settings → AI) and puts the name, ingredients, directions, times and notes in the right
// spots; with no key, or if that fails, the phone reads the page itself (print only, rougher).
// It opens in the editor to check before saving. The page photos aren't kept.
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { MealsPage, Progress } from "@/components/meals/parts";
import { RecipeEditor } from "@/components/meals/recipe-editor";
import { parseRecipeText, readPages } from "@/lib/recipe-scan";
import { shrinkImage } from "@/lib/store";
import type { Recipe } from "@/lib/meals-math";

export default function ScanRecipePage() {
  const router = useRouter();
  const [pages, setPages] = useState<File[]>([]);
  const [reading, setReading] = useState<number | null>(null);
  // "ai": Gemini is reading; "phone": the on-device reader (the fallback).
  const [how, setHow] = useState<"ai" | "phone">("ai");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<Partial<Recipe> | null>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const libraryRef = useRef<HTMLInputElement>(null);
  const previews = useMemo(() => pages.map((p) => URL.createObjectURL(p)), [pages]);
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);

  /** Gemini first: the photos shrunk to fit one request. */
  async function readWithAi(): Promise<{ recipe?: Partial<Recipe>; error?: string; noKey?: boolean }> {
    try {
      let small = await Promise.all(pages.map((p) => shrinkImage(p, 1600, 0.72)));
      // About 4 MB fits in one request; many pages get shrunk a little more.
      if (small.reduce((n, b) => n + b.size, 0) > 3_000_000) small = await Promise.all(pages.map((p) => shrinkImage(p, 1150, 0.6)));
      const images = await Promise.all(small.map(async (b) => ({ type: "image/jpeg", data: await toBase64(b) })));
      const res = await fetch("/api/meals/scan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ images }) });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.recipe) return { recipe: json.recipe };
      return { error: json?.error ?? "Couldn't reach Tagged.", noKey: !!json?.noKey };
    } catch {
      return { error: "Couldn't reach Tagged." };
    }
  }

  async function read() {
    setError("");
    setNote("");
    setHow("ai");
    setReading(0);
    const ai = await readWithAi();
    if (ai.recipe) {
      setReading(null);
      return setDraft({ ...ai.recipe, title: ai.recipe.title || "Scanned recipe" });
    }
    // No key, or it didn't work: the phone reads the page itself.
    setHow("phone");
    setNote(ai.noKey ? "Reading on this phone. For a much better read (and handwriting), add a free Gemini key in Settings → AI." : `${ai.error} Reading on this phone instead.`);
    // Smaller photos read faster and just as well.
    const small = await Promise.all(pages.map((p) => shrinkImage(p, 2200, 0.85).catch(() => p)));
    const text = await readPages(small, (n) => setReading(n));
    setReading(null);
    if (!text || !text.trim()) return setError("Couldn't read any text. Try again in good light, with the page flat and filling the photo.");
    const fields = parseRecipeText(text);
    setDraft({ ...fields, title: fields.title || "Scanned recipe" });
  }

  if (draft) return <RecipeEditor recipe={null} draft={draft} onBack={() => setDraft(null)} />;

  const add = (files: FileList | null) => files && setPages((p) => [...p, ...Array.from(files)].slice(0, 6));
  return (
    <MealsPage title="Scan a recipe" back={{ href: "/meals/recipes", label: "Recipes" }} wide={false}>
      <p className="mt-2 px-1 text-[15px] leading-[22px] text-muted">
        A cookbook page, a recipe card or a screenshot. Lay it flat in good light and fill the photo with the recipe. If it runs onto another page, add that page too. The name, ingredients and directions get filled in for you, and you check everything before it&apos;s saved.
      </p>
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => add(e.target.files)} />
      <input ref={libraryRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => add(e.target.files)} />

      {pages.length > 0 && (
        <div className="mt-4 grid grid-cols-3 gap-2.5">
          {previews.map((u, i) => (
            <div key={u} className="relative aspect-[3/4] overflow-hidden rounded-lg bg-well">
              {/* eslint-disable-next-line @next/next/no-img-element -- a local preview */}
              <img src={u} alt={`Page ${i + 1}`} className="size-full object-cover" />
              <button
                type="button"
                aria-label={`Remove page ${i + 1}`}
                onClick={() => setPages((p) => p.filter((_, n) => n !== i))}
                disabled={reading !== null}
                className="absolute top-1.5 right-1.5 flex size-7 items-center justify-center rounded-pill bg-shade/55 text-[15px] text-paper"
              >
                ×
              </button>
              <span className="absolute bottom-1.5 left-1.5 rounded-pill bg-shade/55 px-2 text-[12px] font-semibold text-paper">Page {i + 1}</span>
            </div>
          ))}
        </div>
      )}

      {reading !== null ? (
        <section className="bg-surface/30 border border-line-soft rounded-lg mt-4 p-4" role="status">
          {how === "ai" ? (
            <>
              <p className="text-[16px] font-semibold">Reading the recipe…</p>
              <p className="mt-2 text-[13px] text-muted">Sorting out the name, ingredients and directions. This takes a few seconds.</p>
            </>
          ) : (
            <>
              <p className="text-[16px] font-semibold">
                Reading page {Math.min(reading + 1, pages.length)} of {pages.length}…
              </p>
              <div className="mt-3">
                <Progress fraction={pages.length ? reading / pages.length : 0} />
              </div>
              <p className="mt-2 text-[13px] text-muted">{note || "The first time takes a little longer while the reader downloads."}</p>
            </>
          )}
        </section>
      ) : (
        <div className="mt-4 flex flex-col gap-2.5">
          <div className="flex gap-2">
            <button type="button" onClick={() => cameraRef.current?.click()} className="min-h-12 flex-1 rounded-pill bg-surface text-[16px] font-semibold text-accent">
              {pages.length ? "+ Take another" : "Take a photo"}
            </button>
            <button type="button" onClick={() => libraryRef.current?.click()} className="min-h-12 flex-1 rounded-pill bg-surface text-[16px] font-semibold text-accent">
              Choose photos
            </button>
          </div>
          {pages.length > 0 && (
            <button type="button" onClick={read} className="bg-accent hover:bg-accent-hover text-accent-ink min-h-[50px] rounded-md text-[17px] font-semibold">
              Read {pages.length === 1 ? "the recipe" : `${pages.length} pages`}
            </button>
          )}
          {error && <p className="px-1 text-[14px] text-err">{error}</p>}
          <button type="button" onClick={() => router.push("/meals/recipes/new")} className="mt-1 self-center text-[14px] font-semibold text-muted">
            Type it in instead
          </button>
        </div>
      )}
    </MealsPage>
  );
}

/** A photo as base64 text, for sending. */
async function toBase64(blob: Blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
