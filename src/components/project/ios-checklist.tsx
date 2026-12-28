"use client";

// A project's checklist on the project page, like a Things project:
// plain rows with a small square box, no cards, grouped under their headings (bold accent text
// over a hairline, like Things' headings). A heading whose steps are all done
// folds to one "✓ Frame the walls, Run electrical · Show" row. The box checks a step off;
// one tap on its title highlights it and a double tap opens it in place like a Things to-do
// (`StepCard`, whose expand icon opens the step page); no arrows; a gray number counts its
// open sub-tasks; press and hold (or drag with a mouse) to reorder. Steps before the first
// heading sit in an unnamed group.
import { Fragment, useState } from "react";
import { useCardDrag } from "@/lib/use-card-drag";
import { photosFor, subtasksFor, useStore } from "@/lib/store";
import type { Item } from "@/lib/types";
import { PopMenu } from "./pop-menu";
import { StepWhenButton, StepWhenSheet, SwipeRow } from "./when";
import { PickCircle } from "./checklist-pick";
import { StepCard } from "./step-card";
import { useDoubleTap } from "@/lib/double-tap";
import { BuyMark } from "./buy-mark";
import { CountSquare } from "@/components/ios";

type Group = { heading: Item | null; steps: Item[] };

export function groupChecklist(list: Item[]): Group[] {
  const groups: Group[] = [];
  let current: Group = { heading: null, steps: [] };
  for (const i of list) {
    if (i.is_heading) {
      if (current.heading || current.steps.length) groups.push(current);
      current = { heading: i, steps: [] };
    } else current.steps.push(i);
  }
  if (current.heading || current.steps.length) groups.push(current);
  return groups;
}

export function IosChecklist({
  cardId,
  list,
  onToggle,
  desktop,
  onToast,
  picked = null,
  onPick,
}: {
  cardId: string;
  /** Steps and headings in order. */
  list: Item[];
  onToggle: (step: Item) => void;
  desktop: boolean;
  /** Shows the Undo message after setting a step's When day. */
  onToast?: (label: string, undo: () => void) => void;
  /** Picked steps while picking (swipe a step left to start), or null. */
  picked?: string[] | null;
  onPick?: (ids: string[] | null) => void;
}) {
  const { cards, items, photos, actions } = useStore();
  const card = cards.find((c) => c.id === cardId);
  const [opened, setOpened] = useState<string[]>([]);
  // The step opened in place (tap its title), like a Things to-do.
  const [openStep, setOpenStep] = useState<string | null>(null);
  const { tap, lit } = useDoubleTap();
  // Swipe a step right to give it a When day (Today, a day), like a project (step_when).
  const [whenFor, setWhenFor] = useState<Item | null>(null);
  const whenReady = items.some((i) => "when_on" in i);
  const groups = groupChecklist(list);
  const isFolded = (g: Group) => !!g.heading && g.steps.length > 0 && g.steps.every((s) => s.done) && !opened.includes(g.heading.id);

  // What can be dragged, in the order it shows: headings and the steps of open groups.
  const shown = groups.flatMap((g) => [...(g.heading ? [g.heading] : []), ...(isFolded(g) ? [] : g.steps)]);
  const { ref, target: drag } = useCardDrag<string>({
    place: (_id, _list, index) => index,
    onDrop(to) {
      const before = shown.filter((i) => i.id !== to.id)[to.index]?.id ?? null;
      actions.moveItem(to.id, before);
    },
  });
  const others = drag ? shown.filter((i) => i.id !== drag.id) : shown;
  const slot = (key: string) =>
    drag && (
      <li key={key} style={{ height: drag.height }} className="my-0.5 rounded-sm drop-slot" />
    );
  const slotBefore = (id: string) => drag && others[drag.index]?.id === id && slot(`slot-${id}`);

  if (!list.length) return null;

  return (
    <div ref={ref}>
      <ul data-column="project-steps">
        {groups.map((g, gi) => {
          const done = g.steps.filter((s) => s.done).length;
          const folded = isFolded(g);
          const all = g.steps.length > 0 && done === g.steps.length;
          const visible = folded ? [] : g.steps.filter((s) => s.id !== drag?.id);
          return (
            <Fragment key={g.heading?.id ?? `top-${gi}`}>
              {g.heading && (
                <>
                  {slotBefore(g.heading.id)}
                  <li data-card-id={g.heading.id} className={`select-none ${g.heading.id === drag?.id ? "hidden" : ""}`}>
                    <div className={`mb-1 flex items-baseline gap-2 border-b border-line-soft px-1 pb-1.5 ${gi ? "pt-5" : "pt-1"}`}>
                      <PopMenu
                        label={`Heading ${g.heading.title}`}
                        buttonClassName="min-w-0 flex-1 truncate text-left text-[16px] font-semibold text-accent lg:text-[15px] lg:font-semibold"
                        items={[
                          {
                            label: "Rename heading",
                            onClick: () => {
                              const t = window.prompt("Heading name", g.heading!.title);
                              if (t?.trim()) actions.updateItem(g.heading!.id, { title: t.trim() });
                            },
                          },
                          {
                            label: "Delete heading",
                            danger: true,
                            onClick: () => {
                              if (confirm(`Delete the heading "${g.heading!.title}"? Its steps stay.`)) actions.deleteItem(g.heading!.id);
                            },
                          },
                        ]}
                      >
                        {g.heading.title}
                      </PopMenu>
                      <span className={`text-[13px] ${all ? "font-semibold text-ok" : "text-muted"}`}>
                        {done} of {g.steps.length}
                        {all ? " done" : ""}
                      </span>
                    </div>
                  </li>
                </>
              )}
              {folded && (
                <li>
                  <button
                    type="button"
                    onClick={() => setOpened([...opened, g.heading!.id])}
                    className="flex min-h-10 w-full items-center gap-3 px-1 text-left text-[15px] text-muted"
                  >
                    <svg className="mx-2" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--ok)" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d="M5 12.5l4.5 4.5L19 7.5" />
                    </svg>
                    <span className="min-w-0 flex-1 truncate">{g.steps.map((s) => s.title).join(", ")}</span>
                    <span className="font-semibold">Show</span>
                  </button>
                </li>
              )}
              {visible.map((s) => {
                const subs = subtasksFor(items, s.id);
                const pics = [s, ...subs].reduce((n, i) => n + photosFor(photos, { item_id: i.id }).length, 0);
                return (
                  <Fragment key={s.id}>
                    {slotBefore(s.id)}
                    <li
                      data-card-id={s.id}
                      className="select-none [-webkit-touch-callout:none]"
                    >
                      {openStep === s.id && card && !picked ? (
                        <StepCard card={card} step={s} desktop={desktop} onClose={() => setOpenStep(null)} onToggle={onToggle} onToast={onToast} />
                      ) : (
                      <SwipeRow
                        onWhen={!picked && whenReady && !s.done ? () => setWhenFor(s) : undefined}
                        onSelect={!picked && onPick ? () => onPick([s.id]) : undefined}
                      >
                      <div data-row-menu={`step:${s.id}`} className={`group relative flex items-center gap-3 rounded-sm pl-1 ${desktop ? "min-h-[35px] gap-[9px]" : "min-h-11"} ${picked?.includes(s.id) ? "bg-accent-soft" : lit === s.id ? "bg-surface" : ""}`}>
                      {picked && onPick && (
                        <button
                          type="button"
                          aria-label={`${picked.includes(s.id) ? "Unpick" : "Pick"} ${s.title}`}
                          aria-pressed={picked.includes(s.id)}
                          onClick={() => onPick(picked.includes(s.id) ? picked.filter((x) => x !== s.id) : [...picked, s.id])}
                          className="absolute inset-0 z-10 flex items-center justify-end pr-3.5"
                        >
                          <PickCircle on={picked.includes(s.id)} />
                        </button>
                      )}
                      <span className="flex w-8 shrink-0 justify-center lg:w-5">
                        <BoxCheck label={s.title} done={s.done} onClick={() => onToggle(s)} small={desktop} />
                      </span>
                      {/* The ★ (in Today) and $ (things to buy) sit before the title, like Things. */}
                      {!s.done && (
                        <span className="-mr-1.5 flex shrink-0 items-center gap-0.5 empty:hidden lg:-mr-1">
                          {!picked && whenReady && <StepWhenButton item={s} onOpen={() => setWhenFor(s)} compact />}
                          <BuyMark cardId={cardId} itemId={s.id} />
                        </span>
                      )}
                      <button type="button" onClick={(e) => tap(e, s.id, () => setOpenStep(s.id), "step")} className={`flex min-w-0 flex-1 items-baseline gap-2 self-stretch text-left ${desktop ? "py-1.5" : "py-2"}`}>
                        <span
                          className={`min-w-0 leading-snug capitalize text-[17px] lg:text-[18px] ${
                            s.done ? "text-muted line-through" : "on-bg"
                          }`}
                        >
                          {s.title}
                        </span>
                        {/* Its open sub-tasks, right after the title. */}
                        {subs.some((x) => !x.done) && (
                          <CountSquare n={subs.filter((x) => !x.done).length} label={`${subs.filter((x) => !x.done).length} sub-tasks left`} />
                        )}
                      </button>
                      {pics > 0 && <span className="text-[12px] text-muted">📷 {pics}</span>}
                      <span className={picked ? "w-11 shrink-0" : "w-2 shrink-0"} />
                      </div>
                      </SwipeRow>
                      )}
                    </li>
                  </Fragment>
                );
              })}
            </Fragment>
          );
        })}
        {drag && drag.index >= others.length && slot("slot-end")}
      </ul>
      {whenFor && <StepWhenSheet item={whenFor} onClose={() => setWhenFor(null)} onDone={onToast} />}
    </div>
  );
}

/** Things' to-do box: a small rounded square, green with a check once done. */
export function BoxCheck({
  label,
  done,
  onClick,
  small = false,
  big = false,
}: {
  label: string;
  done: boolean;
  onClick: () => void;
  small?: boolean;
  /** The step page's title box: as big as the project's circle, in the button color. */
  big?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={done}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onClick();
      }}
      className={`relative flex shrink-0 items-center justify-center before:absolute ${
        big ? "size-[30px] rounded-xs transition-transform hover:scale-105 active:scale-95" : small ? "size-4 rounded-xs" : "size-[20px] rounded-xs"
      } before:-inset-2.5 before:content-[''] ${done ? "bg-ok" : big ? "border-[2.5px] border-accent" : "border-2 border-overlay"}`}
    >
      {done && (
        <svg width={big ? 16 : small ? 10 : 12} height={big ? 16 : small ? 10 : 12} viewBox="0 0 24 24" fill="none" stroke="var(--accent-ink)" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
      )}
    </button>
  );
}
