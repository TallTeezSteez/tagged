"use client";

// The shared pieces of a board card.
// The Projects and Work boards both build their cards from these, so the
// look can't drift apart. The shell and row heights are in src/lib/card-size.ts.
import type { ReactNode } from "react";
import { AlertIcon, ArrowRightIcon, ArrowUpIcon, CalendarIcon, CartIcon, CheckIcon } from "@/components/icons";
import { shortDate, shortTimestamp } from "@/lib/dates";
import { money } from "@/lib/shopping";
import type { Priority } from "@/lib/types";

// Past this many steps the progress bar is one long bar instead of a segment per step.
const MAX_SEGMENTS = 12;

/** The Area slot at the left of the top row: a tile (icon or dot) and the name in small capitals. */
export function AreaSlot({ tile, name }: { tile?: ReactNode; name?: string }) {
  return (
    <span className="flex min-w-0 flex-1 items-center gap-2 text-[11px] font-semibold tracking-[0.1em] text-muted uppercase">
      {name !== undefined && (
        <>
          {tile && (
            <span className="bg-surface/30 border border-line-soft flex size-6 shrink-0 items-center justify-center rounded-xs">{tile}</span>
          )}
          <span className="truncate">{name}</span>
        </>
      )}
    </span>
  );
}

/** "→ Next: …", or "All steps done" when every step is checked. */
export function NextLine({ next, stepCount }: { next?: string; stepCount: number }) {
  if (next) {
    return (
      <>
        <ArrowRightIcon className="size-3.5 shrink-0 text-accent" />
        <span className="truncate">
          <span className="font-semibold">Next:</span> <span className="text-ink/75">{next}</span>
        </span>
      </>
    );
  }
  if (stepCount > 0) {
    return (
      <>
        <CheckIcon className="size-3.5 text-accent" />
        <span className="text-ink/75">All steps done</span>
      </>
    );
  }
  return null;
}

/** The segmented progress bar (a plain bar past 12 steps) and "3 of 7". */
export function ProgressBar({ steps }: { steps: { id: string; done: boolean }[] }) {
  if (steps.length === 0) return null;
  const done = steps.filter((s) => s.done).length;
  return (
    <>
      <span className="flex flex-1 gap-1">
        {steps.length <= MAX_SEGMENTS ? (
          steps.map((s, i) => (
            <span key={s.id} className={`h-1.5 flex-1 rounded-pill ${i < done ? "bg-accent" : "bg-line"}`} />
          ))
        ) : (
          <span className="h-1.5 flex-1 overflow-hidden rounded-pill bg-line">
            <span className="block h-full rounded-pill bg-accent" style={{ width: `${(done / steps.length) * 100}%` }} />
          </span>
        )}
      </span>
      <span className="text-xs font-semibold text-muted tabular-nums">
        {done} of {steps.length}
      </span>
    </>
  );
}

/** The person / owner / agent pill in the bottom row's first spot. `tone` picks the tint. */
export function BoardPill({
  children,
  className = "bg-hover text-ink/85",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`flex h-7 min-w-0 shrink-0 items-center gap-1.5 rounded-pill py-0.5 pr-2.5 pl-0.5 text-[12px] font-semibold ${className}`}
    >
      {children}
    </span>
  );
}

/** When it was done, a solid red "5 days late", an amber chip when due within 7 days
 * (or today), or the plain due date. `late` is days past due (negative = days left). */
export function DueChip({
  status,
  due,
  completedAt,
  late,
}: {
  status: string;
  due: string | null;
  completedAt: string | null;
  late: number;
}) {
  if (status === "done") {
    return completedAt ? (
      <span className="flex shrink-0 items-center gap-1 text-ok">
        <CheckIcon className="size-3.5" /> Done {shortTimestamp(completedAt)}
      </span>
    ) : null;
  }
  if (!due) return null;
  if (late > 0) {
    return (
      <span className="flex h-6 shrink-0 items-center gap-1 rounded-pill bg-err px-2 text-accent-ink">
        <AlertIcon className="size-3.5" /> {late} day{late === 1 ? "" : "s"} late
      </span>
    );
  }
  const days = -late;
  const label = days === 0 ? "Today" : days === 1 ? "Tomorrow" : shortDate(due);
  if (days < 7) {
    return (
      <span className="flex h-6 shrink-0 items-center gap-1 rounded-pill bg-warn-soft px-2 text-warn">
        <CalendarIcon className="size-3.5" /> {label}
      </span>
    );
  }
  return (
    <span className="flex shrink-0 items-center gap-1 px-0.5 font-semibold">
      <CalendarIcon className="size-3.5" /> {label}
    </span>
  );
}

/** The orange "↑ High" badge, or plain "Medium" / "Low", nothing for none. */
export function PriorityBadge({ priority, label }: { priority: Priority | null | undefined; label?: string }) {
  if (!priority) return null;
  if (priority === "high") {
    return (
      <span className="flex h-6 shrink-0 items-center gap-0.5 rounded-pill bg-peach px-2 text-[12px] font-semibold text-accent-ink">
        <ArrowUpIcon className="size-3.5" /> High
      </span>
    );
  }
  return <span className="truncate px-0.5 font-semibold">{label ?? (priority === "medium" ? "Medium" : "Low")}</span>;
}

/** A green pill with the cart and total, like "$120", for a card's shopping list total. Projects cards only; it sits in
 * the bottom row's existing space, so the card height doesn't change. */
export function ShoppingChip({ total, left }: { total: number; left: number }) {
  return (
    <span
      title={`Shopping: ${money(total)} total, ${money(left)} left to buy`}
      className="flex h-6 shrink-0 items-center gap-1 rounded-pill border border-[color-mix(in_srgb,var(--ok)_45%,transparent)] bg-[color-mix(in_srgb,var(--ok)_24%,transparent)] px-2 text-[13px] font-semibold text-[var(--cal-green-fg)] backdrop-blur-sm"
    >
      <CartIcon className="size-4" /> {money(total)}
    </span>
  );
}
