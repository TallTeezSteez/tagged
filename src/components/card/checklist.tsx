"use client";

// A checklist in the open card (a card's steps) or on a step page (its sub-tasks),
// design/A4 Open Card. Tapping an item's text checks it off; items can be dragged up
// and down by holding them (press and hold on a phone), and the order is saved for both
// of you. On a phone, checked-off items fold into one "✓ 3 completed · Show" row.

import { Fragment, useState } from "react";
import { AddInput } from "@/components/add-input";
import { CheckIcon, GripIcon, TrashIcon } from "@/components/icons";
import { SwipeRow } from "@/components/project/when";
import { useCardDrag } from "@/lib/use-card-drag";
import { DoneCircle, SectionLabel } from "./window";

/** What a checklist needs from an item (a Projects Item or a Work board item). */
type ChecklistItem = { id: string; title: string; done: boolean };

export function Checklist<T extends ChecklistItem>({
  heading,
  items,
  column,
  addLabel,
  addPlaceholder,
  onAdd,
  onToggle,
  onMove,
  fold,
  trailing,
  below,
  isHeading,
  onAddHeading,
  onRenameHeading,
  onDeleteHeading,
  onSwipeWhen,
}: {
  heading: string;
  items: T[];
  /** Tells this list's drag apart from any other on the page. */
  column: string;
  addLabel: string;
  addPlaceholder: string;
  onAdd: (title: string) => void;
  onToggle: (item: T) => void;
  onMove: (id: string, beforeId: string | null) => void;
  /** Fold checked-off items into one row (phones). */
  fold: boolean;
  /** What sits at the right end of a row: a count badge, the arrow to a step, and so on. */
  trailing?: (item: T) => React.ReactNode;
  /** Anything opened up under a row (a sub-task's details). */
  below?: (item: T) => React.ReactNode;
  /** Headings group the steps under them and never count as steps. */
  isHeading?: (item: T) => boolean;
  onAddHeading?: (title: string) => void;
  onRenameHeading?: (item: T, title: string) => void;
  onDeleteHeading?: (item: T) => void;
  /** Swiping an open row right on a phone (a sub-task's When day). */
  onSwipeWhen?: (item: T) => void;
}) {
  const [showDone, setShowDone] = useState(false);
  const heading_ = (i: T) => !!isHeading?.(i);
  const steps = items.filter((i) => !heading_(i));
  const doneCount = steps.filter((i) => i.done).length;
  const folded = fold && !showDone && doneCount > 0;
  const shown = folded ? items.filter((i) => heading_(i) || !i.done) : items;
  const next = steps.find((i) => !i.done);
  // Each heading's "2 of 4": the steps under it, up to the next heading.
  const underHeading = (h: T) => {
    const from = items.indexOf(h) + 1;
    const end = items.findIndex((i, n) => n >= from && heading_(i));
    const group = items.slice(from, end === -1 ? undefined : end);
    return { done: group.filter((i) => i.done).length, total: group.length };
  };

  const { ref, target: drag } = useCardDrag<string>({
    place: (_id, _list, index) => index,
    onDrop(to) {
      const before = shown.filter((i) => i.id !== to.id)[to.index]?.id ?? null;
      onMove(to.id, before);
    },
  });
  const others = drag ? shown.filter((i) => i.id !== drag.id) : shown;
  const slot = drag && (
    <li
      style={{ height: drag.height }}
      className="rounded-lg drop-slot"
    />
  );

  return (
    <section aria-label={heading}>
      <SectionLabel count={steps.length ? `${doneCount} of ${steps.length}` : undefined}>
        {heading}
      </SectionLabel>
      <div ref={ref} className="bg-surface/30 border border-line-soft rounded-2xl px-3 pt-3 pb-3">
        {steps.length > 0 && (
          <>
            <ProgressBar done={doneCount} total={steps.length} />
            {next && (
              <p className="mt-2 truncate px-1 text-[13px] font-semibold text-ink/70">
                → Next: {next.title}
              </p>
            )}
          </>
        )}

        {fold && doneCount > 0 && (
          <button
            type="button"
            aria-expanded={showDone}
            onClick={() => setShowDone((s) => !s)}
            className="mt-1.5 flex min-h-11 w-full items-center gap-2.5 border-b border-line-soft px-1 text-left"
          >
            <span className="flex size-5 items-center justify-center rounded-pill bg-ok text-accent-ink">
              <CheckIcon className="size-3" />
            </span>
            <span className="flex-1 text-[15px] font-semibold">{doneCount} completed</span>
            <span className="text-[14px] font-semibold text-accent">{showDone ? "Hide" : "Show"}</span>
          </button>
        )}

        <ul data-column={column} className="mt-1">
          {shown.map((item) => (
            <Fragment key={item.id}>
              {drag && item.id === others[drag.index]?.id && slot}
              {heading_(item) ? (
                <li
                  data-card-id={item.id}
                  className={`border-b border-line-soft pt-3 last:border-b-0 ${item.id === drag?.id ? "hidden" : ""}`}
                >
                  <HeadingRow
                    item={item}
                    count={underHeading(item)}
                    onRename={onRenameHeading}
                    onDelete={onDeleteHeading}
                  />
                </li>
              ) : (
              <li
                data-card-id={item.id}
                className={`border-b border-line-soft last:border-b-0 ${item.id === drag?.id ? "hidden" : ""}`}
              >
                <SwipeRow onWhen={onSwipeWhen && !item.done ? () => onSwipeWhen(item) : undefined}>
                <div className="flex min-h-12 items-center gap-2 select-none">
                  <GripIcon className="size-4 cursor-grab text-ink/30" />
                  <DoneCircle
                    size={24}
                    done={item.done}
                    label={item.title}
                    onToggle={() => onToggle(item)}
                  />
                  <button
                    type="button"
                    onClick={() => onToggle(item)}
                    className="min-w-0 flex-1 self-stretch py-2.5 pl-1 text-left"
                  >
                    <span
                      className={`block text-[16px] leading-snug ${
                        item.done ? "text-muted line-through" : "font-medium"
                      }`}
                    >
                      {item.title}
                    </span>
                  </button>
                  {trailing?.(item)}
                </div>
                </SwipeRow>
                {below?.(item)}
              </li>
              )}
            </Fragment>
          ))}
          {drag && drag.index >= others.length && slot}
        </ul>

        <div className="flex flex-wrap items-start gap-2">
          <AddInput
            label={addLabel}
            placeholder={addPlaceholder}
            onAdd={onAdd}
            className="mt-2.5 has-[input]:basis-full"
            buttonClassName="bg-accent hover:bg-accent-hover text-accent-ink flex min-h-11 w-fit items-center gap-2 rounded-md px-5 text-[15px] font-semibold [&>svg]:size-4"
            inputClassName="bg-field border border-line w-full rounded-lg px-4 py-3 text-base outline-none"
          />
          {onAddHeading && (
            <AddInput
              label="Add heading"
              placeholder="Heading, like Rough-in"
              onAdd={onAddHeading}
              className="mt-2.5 has-[input]:basis-full"
              buttonClassName="bg-surface/50 border border-line-soft flex min-h-11 w-fit items-center gap-2 rounded-md px-5 text-[15px] font-semibold text-ink [&>svg]:size-4 [&>svg]:text-accent"
              inputClassName="bg-field border border-line w-full rounded-lg px-4 py-3 text-base outline-none"
            />
          )}
        </div>
      </div>
    </section>
  );
}

/** A heading row: its name (tap to rename), how many of its steps are done, and delete. */
function HeadingRow<T extends ChecklistItem>({
  item,
  count,
  onRename,
  onDelete,
}: {
  item: T;
  count: { done: number; total: number };
  onRename?: (item: T, title: string) => void;
  onDelete?: (item: T) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(item.title);
  const allDone = count.total > 0 && count.done === count.total;
  if (editing) {
    return (
      <form
        className="flex min-h-11 items-center gap-2 pb-1"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim() && text.trim() !== item.title) onRename?.(item, text.trim());
          setEditing(false);
        }}
      >
        <input
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => {
            if (text.trim() && text.trim() !== item.title) onRename?.(item, text.trim());
            setEditing(false);
          }}
          aria-label="Heading name"
          className="bg-field border border-line min-w-0 flex-1 rounded-lg px-4 py-2 text-base font-semibold outline-none"
        />
      </form>
    );
  }
  return (
    <div className="flex min-h-10 items-center gap-2 pb-1 select-none">
      <GripIcon className="size-4 cursor-grab text-ink/30" />
      <button
        type="button"
        onClick={() => {
          setText(item.title);
          setEditing(true);
        }}
        className="min-w-0 flex-1 truncate text-left text-[17px] font-semibold"
      >
        {item.title}
      </button>
      {count.total > 0 && (
        <span className={`text-[13px] font-semibold ${allDone ? "text-ok" : "text-muted"}`}>
          {count.done} of {count.total}
          {allDone ? " done" : ""}
        </span>
      )}
      {onDelete && (
        <button
          type="button"
          aria-label={`Delete heading ${item.title}`}
          onClick={() => onDelete(item)}
          className="bg-surface/50 border border-line-soft flex size-9 shrink-0 items-center justify-center rounded-md text-err"
        >
          <TrashIcon className="size-4" />
        </button>
      )}
    </div>
  );
}

/** One piece per item (a plain bar past 12), filled green as they're checked off. */
export function ProgressBar({ done, total }: { done: number; total: number }) {
  if (total > 12) {
    return (
      <div className="h-1.5 overflow-hidden rounded-pill bg-line">
        <div className="h-full rounded-pill bg-ok" style={{ width: `${(done / total) * 100}%` }} />
      </div>
    );
  }
  return (
    <div className="flex gap-1">
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={`h-1.5 flex-1 rounded-pill ${i < done ? "bg-ok" : "bg-line"}`} />
      ))}
    </div>
  );
}

/** "1 of 5" in a small grey pill. */
export function CountBadge({ children }: { children: React.ReactNode }) {
  return (
    <span className="shrink-0 rounded-pill bg-ink/[0.07] px-2 py-0.5 text-[11px] font-semibold text-ink/70">
      {children}
    </span>
  );
}
