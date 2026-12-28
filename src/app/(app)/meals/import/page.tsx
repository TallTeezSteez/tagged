"use client";

// Meals → Import from Paprika: pick the .paprikarecipes export, see how many recipes it has
// (and how many are already here from an earlier import), then bring them all in with their
// photos, ratings and categories. Read on the device; only the recipes are uploaded.
import Link from "next/link";
import { useState } from "react";
import { MealsPage, Progress } from "@/components/meals/parts";
import { useMeals } from "@/lib/meals";
import { readPaprikaFile, type PaprikaRecipe } from "@/lib/paprika";

type Step = { kind: "pick" } | { kind: "read"; recipes: PaprikaRecipe[]; already: number } | { kind: "go"; done: number; total: number } | { kind: "done"; added: number; failed: number };

export default function ImportPage() {
  const { actions } = useMeals();
  const [step, setStep] = useState<Step>({ kind: "pick" });
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);

  async function pick(file: File | undefined) {
    if (!file) return;
    setError("");
    setReading(true);
    try {
      const all = await readPaprikaFile(file);
      if (!all.length) throw new Error("none");
      const have = actions.paprikaIds();
      const fresh = all.filter((r) => !r.paprika_uid || !have.has(r.paprika_uid));
      setStep({ kind: "read", recipes: fresh, already: all.length - fresh.length });
    } catch {
      setError("Couldn't read that file. Pick the .paprikarecipes file Paprika exported.");
    }
    setReading(false);
  }

  async function run(recipes: PaprikaRecipe[]) {
    let added = 0;
    let failed = 0;
    setStep({ kind: "go", done: 0, total: recipes.length });
    actions.holdLive(true);
    for (const [i, r] of recipes.entries()) {
      const { photo, ...fields } = r;
      const id = await actions.createRecipe(fields, photo, true).catch(() => null);
      if (id) added++;
      else failed++;
      setStep({ kind: "go", done: i + 1, total: recipes.length });
    }
    actions.holdLive(false);
    setStep({ kind: "done", added, failed });
  }

  return (
    <MealsPage title="Import from Paprika" back={{ href: "/meals/recipes", label: "Recipes" }} wide={false}>
      {step.kind === "pick" && (
        <>
          <section className="bg-surface/30 border border-line-soft rounded-lg mt-4 p-4">
            <h2 className="text-[17px] font-semibold">1. Export from Paprika</h2>
            <p className="mt-1 text-[15px] leading-[22px] text-muted">On a Mac or PC this is easiest:</p>
            <ol className="mt-1 list-decimal pl-5 text-[15px] leading-[24px]">
              <li>Open Paprika and click in the recipe list.</li>
              <li>Press Cmd + A (Ctrl + A on a PC) to select every recipe.</li>
              <li>
                File → <b>Export</b> → <b>Paprika Recipe Format</b>, and save it.
              </li>
            </ol>
            <p className="mt-2 text-[15px] leading-[22px] text-muted">On an iPhone:</p>
            <ol className="mt-1 list-decimal pl-5 text-[15px] leading-[24px]">
              <li>
                In Paprika&apos;s Recipes, tap <b>Edit</b> (or Select), then <b>Select All</b>.
              </li>
              <li>
                Tap the share button → <b>Export</b> → <b>Paprika Recipe Format</b>.
              </li>
              <li>
                <b>Save to Files</b>.
              </li>
            </ol>
          </section>
          <section className="bg-surface/30 border border-line-soft rounded-lg mt-3 p-4">
            <h2 className="text-[17px] font-semibold">2. Pick the file here</h2>
            <p className="mt-1 text-[15px] leading-[22px] text-muted">It ends in .paprikarecipes. Recipes already brought in are skipped, so it&apos;s safe to run again.</p>
            <label className={`bg-accent hover:bg-accent-hover text-accent-ink mt-3 flex min-h-[50px] cursor-pointer items-center justify-center rounded-md text-[17px] font-semibold ${reading ? "opacity-70" : ""}`}>
              {reading ? "Reading…" : "Choose file"}
              <input type="file" accept=".paprikarecipes,.paprikarecipe,application/zip,application/octet-stream" className="hidden" disabled={reading} onChange={(e) => pick(e.target.files?.[0])} />
            </label>
            {error && <p className="mt-2 text-[14px] text-err">{error}</p>}
          </section>
          <p className="mt-3 px-1 text-[13px] leading-[19px] text-muted">
            Paprika&apos;s export holds recipes only. Meal plans and grocery lists start fresh here. For the pantry, copy it out of Paprika and paste it on the Pantry screen (one item per line).
          </p>
        </>
      )}

      {step.kind === "read" && (
        <section className="bg-surface/30 border border-line-soft rounded-lg mt-4 p-4">
          <h2 className="text-[20px] font-semibold">
            {step.recipes.length} {step.recipes.length === 1 ? "recipe" : "recipes"} to bring in
          </h2>
          {step.already > 0 && <p className="mt-1 text-[15px] text-muted">{step.already} already here, skipped.</p>}
          <p className="mt-1 text-[15px] text-muted">{step.recipes.filter((r) => r.photo).length} with photos. Keep this screen open until it finishes.</p>
          <ul className="mt-3 max-h-[240px] overflow-y-auto rounded-lg bg-well px-3 py-2 text-[14px] leading-[22px]">
            {step.recipes.map((r, i) => (
              <li key={i} className="truncate">
                {r.title}
              </li>
            ))}
          </ul>
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={() => setStep({ kind: "pick" })} className="min-h-[50px] flex-1 rounded-pill bg-well text-[16px] font-semibold">
              Cancel
            </button>
            <button type="button" disabled={!step.recipes.length} onClick={() => run(step.recipes)} className="bg-accent hover:bg-accent-hover text-accent-ink min-h-[50px] flex-[2] rounded-md text-[17px] font-semibold">
              Import {step.recipes.length}
            </button>
          </div>
        </section>
      )}

      {step.kind === "go" && (
        <section className="bg-surface/30 border border-line-soft rounded-lg mt-4 p-4" role="status">
          <h2 className="text-[18px] font-semibold">
            Importing {step.done} of {step.total}…
          </h2>
          <div className="mt-3">
            <Progress fraction={step.total ? step.done / step.total : 0} />
          </div>
          <p className="mt-2 text-[14px] text-muted">Keep this screen open.</p>
        </section>
      )}

      {step.kind === "done" && (
        <section className="bg-surface/30 border border-line-soft rounded-lg mt-4 p-4">
          <h2 className="text-[20px] font-semibold">
            {step.added} {step.added === 1 ? "recipe" : "recipes"} imported
          </h2>
          {step.failed > 0 && <p className="mt-1 text-[15px] text-err">{step.failed} didn&apos;t save. Run the import again to pick them up.</p>}
          <Link href="/meals/recipes" className="bg-accent hover:bg-accent-hover text-accent-ink mt-3 flex min-h-[50px] items-center justify-center rounded-md text-[17px] font-semibold">
            See recipes
          </Link>
        </section>
      )}
    </MealsPage>
  );
}
