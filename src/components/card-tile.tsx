"use client";

import { P1, P2, NAME1, NAME2, INITIAL1, INITIAL2 } from "@/lib/people";
import {
  TILE_ROW_BOTTOM,
  TILE_ROW_NEXT,
  TILE_ROW_TITLE,
  TILE_ROW_TOP,
  TILE_ROW_TRACK,
  TILE_SHELL,
} from "@/lib/card-size";
import Link from "next/link";
import { useState } from "react";
import { daysFromToday } from "@/lib/dates";
import { shoppingTotals } from "@/lib/shopping";
import { shoppingFor, useStore } from "@/lib/store";
import { priorityInfo, type Assignee, type Card, type Folder, type Item, type Photo } from "@/lib/types";
import { AreaIcon } from "./area-icon";
import { AreaSlot, DueChip, NextLine, PriorityBadge, ProgressBar, ShoppingChip } from "./board-card";
import { PrivateMark } from "./project/private-mark";
import { CheckCircle } from "./check-circle";
import { PhotoThumb } from "./photos";
import {
  ArrowRightIcon,
  CheckIcon,
  ChevronDown,
  NoteIcon,
  PlusIcon,
} from "./icons";

export function CardTile({
  card,
  folder,
  steps,
  photos,
  hidden = false,
  onToggleDone,
  onMoveUpNext,
}: {
  card: Card;
  folder: Folder | undefined;
  steps: Item[];
  photos: Photo[];
  /** Hidden while it's being dragged (a slot shows where it will land). */
  hidden?: boolean;
  onToggleDone: () => void;
  /** Backlog cards only: the "→ Up Next" button. */
  onMoveUpNext?: () => void;
}) {
  const { actions, shopping } = useStore();
  const cart = shoppingFor(shopping, card.id);
  const cartTotals = shoppingTotals(cart);
  const [open, setOpen] = useState(false);
  const isDone = card.status === "done";
  const done = steps.filter((s) => s.done).length;
  const next = steps.find((s) => !s.done);
  const toBuy = steps.filter((s) => !s.done && s.title.trimStart().toLowerCase().startsWith("buy")).length;
  const late = !isDone && card.due_date ? -daysFromToday(card.due_date) : 0;
  const priority = priorityInfo(card.priority);
  const href = `/projects/${card.id}`;

  // The whole card opens it (the link is stretched underneath everything); only the
  // buttons on top catch their own taps. Every row keeps its space even when empty,
  // so all closed cards are the same size.
  return (
    <div
      data-card-id={card.id}
      className={`${TILE_SHELL} ${
        late > 0 ? "border-err" : "border-line-soft"
      } ${isDone ? "opacity-80" : ""} ${hidden ? "hidden" : ""}`}
    >
      <Link
        href={href}
        draggable={false}
        aria-label={card.title}
        className="absolute inset-0 rounded-xl active:bg-ink/[0.03]"
      />

      <div className="pointer-events-none relative">
        {/* Area (a small icon tile and its name), and the round check that moves the card to Done */}
        <div className={TILE_ROW_TOP}>
          <AreaSlot tile={folder && <AreaIcon folder={folder} size={14} />} name={folder?.name} />
          <span className="pointer-events-auto">
            <CheckCircle
              done={isDone}
              label={isDone ? `Move ${card.title} back to Up Next` : `Mark ${card.title} done`}
              onToggle={onToggleDone}
            />
          </span>
        </div>

        {/* Title (up to two lines) and the first photo */}
        <div className="mt-0.5 flex items-start gap-3">
          <h3
            className={`${TILE_ROW_TITLE} ${
              isDone ? "text-muted" : ""
            }`}
          >
            {card.title}
          </h3>
          {photos.length > 0 && (
            <PhotoThumb photos={photos} className="pointer-events-auto relative mt-0.5 size-10 shrink-0" />
          )}
        </div>

        {/* The next unchecked step */}
        <p className={TILE_ROW_NEXT}>
          <NextLine next={next?.title} stepCount={steps.length} />
        </p>

        {/* Checklist progress */}
        <div className={TILE_ROW_TRACK}>
          <ProgressBar steps={steps} />
        </div>

        {/* Who, when (or "→ Up Next" on a Backlog card), priority, and the note and checklist buttons */}
        <div className={TILE_ROW_BOTTOM}>
          <span className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden text-[12px] font-semibold whitespace-nowrap text-muted">
            <PrivateMark card={card} />
            {card.assignee && <PersonPill who={card.assignee} />}
            {card.status === "someday" && onMoveUpNext ? (
              <button
                type="button"
                draggable={false}
                aria-label={`Move ${card.title} to Up Next`}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onMoveUpNext();
                }}
                className="bg-surface/50 border border-line-soft pointer-events-auto flex h-7 shrink-0 items-center gap-1 rounded-md px-2.5 text-[12px] font-semibold text-ink"
              >
                <ArrowRightIcon className="size-3.5 text-accent" /> Up Next
              </button>
            ) : (
              <When card={card} late={late} />
            )}
            <PriorityBadge priority={card.priority} label={priority?.label} />
            {cart.some((i) => i.price !== null) && <ShoppingChip total={cartTotals.total} left={cartTotals.left} />}
          </span>
          {toBuy > 0 && (
            <span
              role="img"
              title={`Has things to buy (${toBuy} left)`}
              aria-label={`Has things to buy (${toBuy} left)`}
              className="pointer-events-auto flex size-8 shrink-0 items-center justify-center text-[16px] leading-none"
            >
              💲
            </span>
          )}
          {card.obsidian_url && (
            <a
              href={card.obsidian_url}
              aria-label={`Open the Obsidian note for ${card.title}`}
              draggable={false}
              className="bg-surface/50 border border-line-soft pointer-events-auto flex size-8 shrink-0 items-center justify-center rounded-md text-accent active:opacity-70"
            >
              <NoteIcon className="size-4" />
            </a>
          )}
          {steps.length > 0 && (
            <button
              type="button"
              aria-expanded={open}
              aria-label={`${open ? "Hide" : "Show"} steps, ${done} of ${steps.length} done`}
              onClick={() => setOpen(!open)}
              className="bg-surface/50 border border-line-soft pointer-events-auto flex size-8 shrink-0 items-center justify-center rounded-md text-accent active:opacity-70"
            >
              <ChevronDown className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} />
            </button>
          )}
        </div>
      </div>

      {open && steps.length > 0 && (
        <div className="relative mt-3 rounded-lg bg-panel px-3 pt-3 pb-1">
          <p className="px-1 text-[11px] font-semibold tracking-[0.1em] text-muted uppercase">Steps</p>
          <ul className="mt-1">
            {steps.map((step) => (
              <li key={step.id}>
                {/* Tapping a step checks it off; its details are in the open card. */}
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={step.done}
                  onClick={() => actions.updateItem(step.id, { done: !step.done })}
                  className="flex min-h-11 w-full items-start gap-3 rounded-sm px-1 py-2 text-left active:bg-ink/5"
                >
                  <span
                    className={`mt-px flex size-[18px] shrink-0 items-center justify-center rounded-xs border-[1.5px] ${
                      step.done
                        ? "border-accent bg-accent text-accent-ink"
                        : "border-overlay bg-transparent"
                    }`}
                  >
                    {step.done && <CheckIcon className="size-3.5" />}
                  </span>
                  <span
                    className={`min-w-0 flex-1 text-sm leading-snug ${
                      step.done ? "text-muted line-through" : ""
                    }`}
                  >
                    {step.title}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <AddStep onAdd={(title) => actions.createItem(card.id, null, title)} />
        </div>
      )}
    </div>
  );
}

function When({ card, late }: { card: Card; late: number }) {
  return <DueChip status={card.status} due={card.due_date} completedAt={card.completed_at} late={late} />;
}

const avatar = {
  [P1]: { letter: INITIAL1, name: NAME1, color: "bg-[var(--person1-avatar)]" },
  [P2]: { letter: INITIAL2, name: NAME2, color: "bg-[var(--person2-avatar)]" },
};

const PILL: Record<Assignee, string> = {
  [P1]: "bg-[var(--person1-bg)] text-[var(--person1-fg)]",
  [P2]: "bg-[var(--person2-bg)] text-[var(--person2-fg)]",
  both: "bg-[linear-gradient(90deg,var(--person1-bg),var(--person2-bg))] text-ink/80",
};

/** The person's initial (both overlapping for Both) and name, on their light tint. */
export function PersonPill({ who }: { who: Assignee }) {
  const people = who === "both" ? ([P1, P2] as const) : [who];
  return (
    <span
      className={`flex h-7 shrink-0 items-center gap-1.5 rounded-pill py-0.5 pr-2.5 pl-0.5 text-[12px] font-semibold ${PILL[who]}`}
      role="img"
      aria-label={`Assigned to ${who === "both" ? "both" : avatar[who].name}`}
    >
      <span className="flex" aria-hidden>
        {people.map((p, i) => (
          <span
            key={p}
            className={`flex size-6 items-center justify-center rounded-pill text-[11px] font-semibold text-paper ${
              avatar[p].color
            } ${i > 0 ? "-ml-2 ring-2 ring-[var(--person2-bg)]" : ""}`}
          >
            {avatar[p].letter}
          </span>
        ))}
      </span>
      <span aria-hidden>{who === "both" ? "Both" : avatar[who].name}</span>
    </span>
  );
}

/** "+ Add step", which turns into a text box. Enter adds and keeps it open for the next one. */
function AddStep({ onAdd }: { onAdd: (title: string) => void }) {
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState("");

  if (!adding) {
    return (
      <button
        type="button"
        onClick={() => setAdding(true)}
        className="flex min-h-11 w-full items-center gap-3 px-1 text-sm font-semibold text-muted"
      >
        <PlusIcon className="size-[18px]" /> Add step
      </button>
    );
  }
  return (
    <form
      className="pb-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) onAdd(text);
        setText("");
      }}
    >
      <input
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          if (text.trim()) onAdd(text);
          setText("");
          setAdding(false);
        }}
        onKeyDown={(e) => e.key === "Escape" && setAdding(false)}
        placeholder="New step"
        enterKeyHint="done"
        className="w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-base outline-none focus:border-accent"
      />
    </form>
  );
}
