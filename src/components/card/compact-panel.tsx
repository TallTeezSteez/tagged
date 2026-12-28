"use client";

// The compact panel right under an open card's title: due date,
// who it's assigned to, priority, and which column it's in. Icons only, no text labels.

import { P1, P2, NAME1, NAME2, INITIAL1, INITIAL2 } from "@/lib/people";
import { useState } from "react";
import {
  CalendarIcon,
  ChevronLeft,
  ChevronRight,
  FlagIcon,
  UserIcon,
  XIcon,
} from "@/components/icons";
import { addDays, daysFromToday, fromISO, shortDate, toISO, todayISO } from "@/lib/dates";
import { useStore } from "@/lib/store";
import { STATUSES, type Assignee, type Card, type Priority } from "@/lib/types";
import { GlassButton } from "./window";

export function CompactPanel({ card }: { card: Card }) {
  const { actions } = useStore();
  const [picking, setPicking] = useState(false);
  const update = (patch: Parameters<typeof actions.updateCard>[1]) => actions.updateCard(card.id, patch);

  const due = card.due_date;
  const days = due ? daysFromToday(due) : 0;
  // Red only ever means overdue. A Done card is never overdue.
  const overdue = !!due && days < 0 && card.status !== "done";
  const when = !due
    ? null
    : overdue
      ? `${-days}d late`
      : days === 0
        ? "Today"
        : days === 1
          ? "Tomorrow"
          : days > 1
            ? `in ${days} days`
            : null;

  return (
    <section
      aria-label="Card details"
      className={`bg-surface/30 border border-line-soft rounded-2xl px-3 py-1.5 ${overdue ? "outline-[1.5px] outline-err/70 outline-solid" : ""}`}
    >
      {/* Due */}
      <div className="flex min-h-14 items-center gap-2">
        <CalendarIcon className={`mx-1 ${overdue ? "text-err" : "text-muted"}`} />
        <button
          type="button"
          aria-label={due ? `Due ${shortDate(due)}. Change the date` : "Add a due date"}
          aria-expanded={picking}
          onClick={() => setPicking((p) => !p)}
          className="flex min-h-11 min-w-0 flex-1 flex-col justify-center text-left"
        >
          {due ? (
            <>
              <span className={`text-[17px] leading-tight font-semibold ${overdue ? "text-err" : ""}`}>
                {shortDate(due)}
              </span>
              {when && (
                <span className={`text-[12px] font-semibold ${overdue ? "text-err" : "text-muted"}`}>{when}</span>
              )}
            </>
          ) : (
            <span className="text-[16px] font-semibold text-muted">Add a date</span>
          )}
        </button>
        {due && (
          <div className="flex gap-1.5">
            <GlassButton label="One day earlier" onClick={() => update({ due_date: addDays(due, -1) })}>
              <ChevronLeft className="size-[18px]" />
            </GlassButton>
            <GlassButton label="One day later" onClick={() => update({ due_date: addDays(due, 1) })}>
              <ChevronRight className="size-[18px]" />
            </GlassButton>
            <GlassButton label="Clear the due date" onClick={() => update({ due_date: null })}>
              <XIcon className="size-4" />
            </GlassButton>
          </div>
        )}
      </div>
      {picking && (
        <MiniCalendar
          value={due}
          onPick={(iso) => {
            update({ due_date: iso });
            setPicking(false);
          }}
        />
      )}

      {/* Assigned */}
      <div className="flex min-h-14 items-center gap-2 border-t border-line-soft">
        <UserIcon className="mx-1 text-muted" />
        <Track<Assignee>
          label="Assigned to"
          value={card.assignee}
          // Tapping the chosen person again unassigns the card.
          onChange={(who) => update({ assignee: who === card.assignee ? null : who })}
          options={[
            { value: P1, label: <Person who={P1} /> },
            { value: P2, label: <Person who={P2} /> },
            { value: "both", label: <Person who="both" /> },
          ]}
        />
      </div>

      {/* Priority */}
      <div className="flex min-h-14 items-center gap-2 border-t border-line-soft">
        <FlagIcon className="mx-1 text-muted" />
        <Track<Priority | "none">
          label="Priority"
          value={card.priority ?? "none"}
          onChange={(p) => update({ priority: p === "none" ? null : p })}
          options={[
            {
              value: "high",
              // Orange means High (red is only for overdue).
              label: <span className={card.priority === "high" ? "" : "text-peach"}>↑ High</span>,
            },
            { value: "medium", label: "Medium" },
            { value: "low", label: "Low" },
            { value: "none", label: "None" },
          ]}
        />
      </div>

      {/* Column */}
      <div className="border-t border-line-soft pt-1 pb-1.5">
        <ColumnLine card={card} />
      </div>
    </section>
  );
}

/** A frosted track of choices, the chosen one a lens pill. */
function Track<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: React.ReactNode }[];
  value: T | null;
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="bg-well border border-line-soft flex min-w-0 flex-1 rounded-pill p-[3px]">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(o.value)}
            className={`flex min-h-11 min-w-0 flex-1 items-center justify-center rounded-pill px-1 text-[14px] font-semibold whitespace-nowrap ${
              active ? "bg-accent hover:bg-accent-hover text-accent-ink" : "text-ink/80 hover:text-ink"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** W in blue, J in pink, both overlapping for Both. */
export function Avatar({ who, className = "size-5 text-[10px]" }: { who: "one" | "two"; className?: string }) {
  return (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center rounded-pill font-semibold text-paper ring-2 ring-[var(--panel)] ${className}`}
      style={{ background: `var(--${who}-avatar)` }}
    >
      {who === P1 ? INITIAL1 : INITIAL2}
    </span>
  );
}

function Person({ who }: { who: Assignee }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      {who === "both" ? (
        <span className="flex">
          <Avatar who={P1} />
          <Avatar who={P2} className="-ml-1.5 size-5 text-[10px]" />
        </span>
      ) : (
        <Avatar who={who} />
      )}
      <span className="truncate">{who === P1 ? NAME1 : who === P2 ? NAME2 : "Both"}</span>
    </span>
  );
}

/** Backlog → Up Next → Doing → On Hold → Done, as a line of dots. One tap moves the card. */
function ColumnLine({ card }: { card: Card }) {
  const { actions } = useStore();
  const at = STATUSES.findIndex((s) => s.value === card.status);
  return (
    <div role="group" aria-label="Column" className="relative grid grid-cols-5">
      {/* The line runs between the first and last dots, filled up to this card's column. */}
      <div className="absolute top-[22px] right-[10%] left-[10%] h-[3px] -translate-y-1/2 rounded-pill bg-line" />
      <div
        className="absolute top-[22px] left-[10%] h-[3px] -translate-y-1/2 rounded-pill bg-accent"
        style={{ width: `${(at / (STATUSES.length - 1)) * 80}%` }}
      />
      {STATUSES.map((s, i) => {
        const current = i === at;
        return (
          <button
            key={s.value}
            type="button"
            aria-label={current ? `In ${s.label}` : `Move to ${s.label}`}
            aria-current={current ? "step" : undefined}
            onClick={() => !current && actions.moveCard(card.id, s.value)}
            className="relative flex flex-col items-center"
          >
            <span className="flex h-11 items-center justify-center">
              {current ? (
                <span className="bg-accent hover:bg-accent-hover text-accent-ink size-[30px] rounded-md" />
              ) : (
                <span
                  className={`size-3 rounded-pill ${i < at ? "bg-accent" : "bg-ink/20"}`}
                />
              )}
            </span>
            <span
              className={`-mt-1 text-[11px] whitespace-nowrap ${
                current ? "font-semibold text-ink" : "font-semibold text-muted"
              }`}
            >
              {s.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];

/** An inline month calendar with Today / Tomorrow / Next Mon shortcuts (or others passed
 * in). Picking a day saves it. Days after `max` can't be picked. */
export function MiniCalendar({
  value,
  onPick,
  max,
  shortcuts,
}: {
  value: string | null;
  onPick: (iso: string) => void;
  max?: string;
  shortcuts?: { label: string; iso: string }[];
}) {
  const today = todayISO();
  const start = fromISO(value ?? today);
  const [month, setMonth] = useState({ y: start.getFullYear(), m: start.getMonth() });
  const dow = fromISO(today).getDay();
  const quick = shortcuts ?? [
    { label: "Today", iso: today },
    { label: "Tomorrow", iso: addDays(today, 1) },
    { label: "Next Mon", iso: addDays(today, (8 - dow) % 7 || 7) },
  ];

  const first = new Date(month.y, month.m, 1);
  const daysInMonth = new Date(month.y, month.m + 1, 0).getDate();
  const shift = (delta: number) => {
    const d = new Date(month.y, month.m + delta, 1);
    setMonth({ y: d.getFullYear(), m: d.getMonth() });
  };

  return (
    <div className="border-t border-line-soft pt-2.5 pb-2">
      <div className="flex gap-2">
        {quick.map((q) => (
          <button
            key={q.label}
            type="button"
            onClick={() => onPick(q.iso)}
            aria-pressed={value === q.iso}
            className={`min-h-11 flex-1 rounded-pill text-[14px] font-semibold ${
              value === q.iso ? "bg-accent hover:bg-accent-hover text-accent-ink" : "bg-surface/50 border border-line-soft text-ink"
            }`}
          >
            {q.label}
          </button>
        ))}
      </div>
      <div className="mt-2.5 flex items-center justify-between">
        <GlassButton label="Previous month" onClick={() => shift(-1)}>
          <ChevronLeft className="size-[18px]" />
        </GlassButton>
        <span className="font-semibold">
          {first.toLocaleDateString("en-US", { month: "long", year: "numeric" })}
        </span>
        <GlassButton label="Next month" onClick={() => shift(1)}>
          <ChevronRight className="size-[18px]" />
        </GlassButton>
      </div>
      <div className="mt-1 grid grid-cols-7 text-center">
        {WEEKDAYS.map((d, i) => (
          <span key={i} className="py-1 text-[11px] font-semibold text-muted">
            {d}
          </span>
        ))}
        {Array.from({ length: first.getDay() }, (_, i) => (
          <span key={`b${i}`} />
        ))}
        {Array.from({ length: daysInMonth }, (_, i) => {
          const iso = toISO(new Date(month.y, month.m, i + 1));
          const picked = iso === value;
          return (
            <button
              key={iso}
              type="button"
              aria-label={shortDate(iso)}
              aria-pressed={picked}
              disabled={!!max && iso > max}
              onClick={() => onPick(iso)}
              className="flex h-11 items-center justify-center disabled:opacity-30"
            >
              <span
                className={`flex size-9 items-center justify-center rounded-pill text-[15px] ${
                  picked ? "bg-accent hover:bg-accent-hover text-accent-ink font-semibold" : iso === today ? "font-semibold text-accent" : ""
                }`}
              >
                {i + 1}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
