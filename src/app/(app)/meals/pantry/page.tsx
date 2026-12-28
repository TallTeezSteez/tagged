"use client";

// Meals → Pantry: what's on hand, grouped by aisle. Anything here is left off the grocery list
// when a recipe or the week is added ("salt" covers "kosher salt"). Type or paste a list to add
// (one per line); tap one to change its aisle; × removes it with Undo.
import { useState } from "react";
import { Sheet } from "@/components/sheet";
import { useUndoToast } from "@/components/undo-toast";
import { MealsPage } from "@/components/meals/parts";
import { useMeals } from "@/lib/meals";
import { AISLES, guessAisle, type PantryItem } from "@/lib/meals-math";

export default function PantryPage() {
  const { pantry, actions } = useMeals();
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<PantryItem | null>(null);
  const [toast, showToast] = useUndoToast("bottom-[calc(var(--tabbar)+1rem)] md:bottom-6");
  const shown = pantry.filter((p) => p.name.toLowerCase().includes(q.trim().toLowerCase()));
  const groups = AISLES.map((a) => ({ aisle: a, items: shown.filter((p) => (p.aisle === a) || (a === "Other" && !(AISLES as readonly string[]).includes(p.aisle))) })).filter((g) => g.items.length);

  function add(e: React.FormEvent) {
    e.preventDefault();
    const names = text.split(/\r?\n|,/).map((l) => l.trim()).filter(Boolean);
    if (!names.length) return;
    actions.addPantry(names.map((name) => ({ name, aisle: guessAisle(name) })));
    setText("");
  }

  return (
    <MealsPage title="Pantry" sub={`${pantry.length} on hand · left off the grocery list`}>
      <form onSubmit={add} className="mt-3 flex items-start gap-2">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !text.includes("\n")) add(e);
          }}
          rows={text.includes("\n") ? 5 : 1}
          placeholder="Add, or paste a list (one per line)"
          aria-label="Add to the pantry"
          className="min-h-11 min-w-0 flex-1 resize-none rounded-lg bg-surface px-3.5 py-2.5 text-[16px] outline-none placeholder:text-muted"
        />
        <button type="submit" disabled={!text.trim()} className="bg-accent hover:bg-accent-hover text-accent-ink h-11 rounded-md px-4 text-[15px] font-semibold">
          Add
        </button>
      </form>
      {pantry.length > 12 && (
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the pantry" aria-label="Search the pantry" className="mt-2 h-10 w-full rounded-lg bg-surface px-3.5 text-[16px] outline-none placeholder:text-muted" />
      )}

      <div className="lg:columns-2 lg:gap-6 3xl:columns-3">
        {groups.map((group) => (
          <section key={group.aisle} className="break-inside-avoid">
            <div className="flex items-baseline gap-2 px-1.5 pt-4 pb-2">
              <span className="text-[13px] font-semibold text-muted">{group.aisle}</span>
              <span className="text-[13px] text-muted">{group.items.length}</span>
            </div>
            <div className="bg-surface/30 border border-line-soft rounded-lg divide-y divide-line-soft overflow-hidden">
              {group.items.map((p) => (
                <div key={p.id} className="flex items-center gap-2 pr-1.5 pl-3.5">
                  <button type="button" onClick={() => setEditing(p)} className="min-w-0 flex-1 py-2.5 text-left text-[16px] font-semibold">
                    {p.name}
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${p.name}`}
                    onClick={() => {
                      const gone = actions.removePantry(p.id);
                      if (gone) showToast(`Removed ${gone.name}`, () => actions.restorePantry(gone));
                    }}
                    className="flex size-10 shrink-0 items-center justify-center rounded-pill text-[20px] text-muted"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
      {!pantry.length && (
        <p className="mt-8 text-center text-[15px] text-muted">
          Nothing here yet. Add the staples you always have (salt, olive oil, flour) so they stay off the grocery list.
        </p>
      )}

      {editing && (
        <Sheet open onClose={() => setEditing(null)} title={editing.name}>
          <PantryEdit item={editing} onClose={() => setEditing(null)} />
        </Sheet>
      )}
      {toast}
    </MealsPage>
  );
}

function PantryEdit({ item, onClose }: { item: PantryItem; onClose: () => void }) {
  const { actions } = useMeals();
  const [name, setName] = useState(item.name);
  const [aisle, setAisle] = useState(item.aisle);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return;
        actions.updatePantry(item.id, { name: name.trim(), aisle });
        onClose();
      }}
      className="flex flex-col gap-3"
    >
      <input value={name} onChange={(e) => setName(e.target.value)} aria-label="Name" className="w-full rounded-lg bg-well px-3 py-2.5 text-[17px] font-semibold outline-none" />
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Aisle">
        {AISLES.map((a) => (
          <button key={a} type="button" aria-pressed={a === aisle} onClick={() => setAisle(a)} className={`h-8 rounded-md px-3 text-[13px] ${a === aisle ? "bg-accent hover:bg-accent-hover text-accent-ink font-semibold" : "bg-well font-semibold"}`}>
            {a}
          </button>
        ))}
      </div>
      <button type="submit" className="bg-accent hover:bg-accent-hover text-accent-ink min-h-[50px] rounded-md text-[17px] font-semibold">
        Save
      </button>
    </form>
  );
}
