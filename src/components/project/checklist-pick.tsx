"use client";

// Picking checklist rows, like picking projects (swipe a row left, or ⋯ → Select on a
// computer): each row gets a round check on the right, a tap adds or removes it, Done at the
// top right, and a floating bar at the bottom: When (Today or a day for all of them), Move
// (steps to another project, sub-tasks under another step), Delete (with a confirm) and ⋯
// (Mark as done, with Undo). Used by the project page's checklist and the step page.
import { useState } from "react";
import { Dots } from "@/components/ios";
import { Sheet } from "@/components/sheet";
import { stepsFor, useStore } from "@/lib/store";
import type { Item } from "@/lib/types";
import { PopMenu } from "./pop-menu";
import { DayWhenSheet, StarGlyph } from "./when";

/** The round check shown on the right of a row while picking. */
export function PickCircle({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden
      className={`flex size-6 shrink-0 items-center justify-center rounded-pill border-[1.6px] text-[13px] font-semibold ${
        on ? "border-accent bg-accent text-accent-ink" : "border-overlay"
      }`}
    >
      {on && "✓"}
    </span>
  );
}

export function ChecklistPickBar({
  kind,
  cardId,
  stepId,
  ids,
  onExit,
  onToast,
}: {
  kind: "step" | "sub";
  cardId: string;
  /** Sub-tasks: the step they're under (left out of the Move list). */
  stepId?: string;
  ids: string[];
  onExit: () => void;
  onToast: (label: string, undo: () => void) => void;
}) {
  const { cards, items, actions } = useStore();
  const [sheet, setSheet] = useState<"when" | "move" | null>(null);
  const [q, setQ] = useState("");
  const picked = items.filter((i) => ids.includes(i.id));
  const noun = kind === "step" ? (ids.length === 1 ? "step" : "steps") : ids.length === 1 ? "sub-task" : "sub-tasks";
  const none = ids.length === 0;
  const btn = "flex h-11 items-center gap-1.5 rounded-pill px-3 text-[16px] font-semibold disabled:opacity-35";

  function markDone() {
    const was = picked.map((i) => [i.id, i.done] as const);
    actions.updateItems(ids, { done: true });
    onToast(`Checked off ${ids.length} ${noun}`, () => was.forEach(([id, done]) => actions.updateItem(id, { done })));
    onExit();
  }
  function remove() {
    if (!confirm(`Delete ${ids.length} ${noun}${kind === "step" ? " and their sub-tasks, photos and files" : ""}? This can't be undone.`)) return;
    ids.forEach((id) => actions.deleteItem(id));
    onExit();
  }
  function moveTo(targetCard: string, parentId: string | null, name: string) {
    const was = picked.map((i) => ({ id: i.id, card: i.card_id, parent: i.parent_id }));
    actions.moveItemsTo(ids, targetCard, parentId);
    onToast(`Moved ${ids.length} ${noun} to “${name}”`, () => was.forEach((w) => actions.moveItemsTo([w.id], w.card, w.parent)));
    setSheet(null);
    onExit();
  }

  // Where they can go: other live projects (steps), or this project's other steps (sub-tasks).
  const targets =
    kind === "step"
      ? cards
          .filter((c) => c.id !== cardId && !c.archived_at && c.status !== "done")
          .filter((c) => c.title.toLowerCase().includes(q.trim().toLowerCase()))
          .sort((a, b) => a.title.localeCompare(b.title))
          .map((c) => ({ id: c.id, title: c.title, card: c.id, parent: null as string | null }))
      : stepsFor(items, cardId)
          .filter((s) => s.id !== stepId)
          .sort((a, b) => a.position - b.position)
          .map((s) => ({ id: s.id, title: s.title, card: cardId, parent: s.id as string | null }));

  return (
    <>
      <button
        type="button"
        onClick={onExit}
        className="bg-accent hover:bg-accent-hover text-accent-ink fixed top-[calc(env(safe-area-inset-top)+0.6rem)] right-4 z-50 h-10 rounded-pill px-5 text-[16px] font-semibold"
      >
        Done
      </button>
      <div className="bg-ground border border-line fixed inset-x-4 bottom-[max(1.5rem,env(safe-area-inset-bottom))] z-50 mx-auto flex max-w-[400px] items-center justify-between rounded-pill px-2">
        <button type="button" disabled={none} onClick={() => setSheet("when")} className={btn}>
          <StarGlyph className="size-[18px] text-yellow" /> When
        </button>
        <button type="button" disabled={none} onClick={() => (setQ(""), setSheet("move"))} className={btn}>
          <span className="text-[18px] leading-none">→</span> Move
        </button>
        <button type="button" disabled={none} onClick={remove} className={`${btn} text-err`}>
          <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
          </svg>
          Delete
        </button>
        {none ? (
          <span className="flex size-11 items-center justify-center opacity-35" aria-hidden>
            <Dots width={18} />
          </span>
        ) : (
          <PopMenu
            label="More"
            align="right"
            buttonClassName="flex size-11 items-center justify-center rounded-pill"
            items={[{ label: ids.length === 1 ? "Mark as done" : `Mark ${ids.length} done`, onClick: markDone }]}
          >
            <Dots width={18} />
          </PopMenu>
        )}
      </div>

      {sheet === "when" && (
        <DayWhenSheet
          name={`${ids.length} ${noun}`}
          value={null}
          onClose={() => setSheet(null)}
          onSet={(day) => {
            if (day !== null) actions.updateItems(ids, { when_on: day });
          }}
          onDone={(label) => {
            const was = picked.map((i: Item) => [i.id, i.when_on ?? null] as const);
            onToast(label, () => was.forEach(([id, when_on]) => actions.updateItem(id, { when_on })));
            onExit();
          }}
        />
      )}
      {sheet === "move" && (
        <Sheet open onClose={() => setSheet(null)} title={kind === "step" ? `Move ${ids.length} ${noun} to` : `Move ${ids.length} ${noun} under`}>
          <div className="flex flex-col gap-2.5 pt-2">
            {kind === "step" && (
              <input
                autoFocus
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Find a project"
                className="w-full rounded-lg bg-well px-3.5 py-3 text-[16px] outline-none placeholder:text-muted"
              />
            )}
            <div className="border border-line-soft rounded-lg divide-y divide-line-soft max-h-[50vh] overflow-y-auto bg-well">
              {targets.map((t) => (
                <button key={t.id} type="button" onClick={() => moveTo(t.card, t.parent, t.title)} className="flex min-h-[48px] w-full items-center px-3.5 text-left text-[16px] capitalize">
                  {t.title}
                </button>
              ))}
              {!targets.length && <p className="px-3.5 py-3 text-[15px] text-muted">{kind === "step" ? "No other projects match." : "This project has no other steps."}</p>}
            </div>
          </div>
        </Sheet>
      )}
    </>
  );
}
