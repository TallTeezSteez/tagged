"use client";

// Small pieces shared by the Work board's screens: owner avatars, the column dots, and
// the Open-card sections that don't depend on a single card.

import { WORK_COLUMNS, workColor, type WorkPerson, type WorkStatus } from "@/lib/work-board";

/** A round avatar with the owner's initials, in the color picked for them in Settings. */
export function OwnerAvatar({ person, className = "size-5 text-[9px]" }: { person: WorkPerson; className?: string }) {
  return (
    <span
      aria-hidden
      style={{ background: workColor(person.color) }}
      className={`flex shrink-0 items-center justify-center rounded-pill font-semibold text-paper ${className}`}
    >
      {person.initials}
    </span>
  );
}

/** Backlog → Up Next → Doing → Waiting → Done, as a line of dots. One tap moves the card. */
export function WorkColumnDots({ status, onMove }: { status: WorkStatus; onMove: (status: WorkStatus) => void }) {
  const at = WORK_COLUMNS.findIndex((c) => c.value === status);
  return (
    <div role="group" aria-label="Column" className="relative grid grid-cols-5">
      <div className="absolute top-[22px] right-[10%] left-[10%] h-[3px] -translate-y-1/2 rounded-pill bg-line" />
      <div
        className="absolute top-[22px] left-[10%] h-[3px] -translate-y-1/2 rounded-pill bg-accent"
        style={{ width: `${(at / (WORK_COLUMNS.length - 1)) * 80}%` }}
      />
      {WORK_COLUMNS.map((s, i) => {
        const current = i === at;
        return (
          <button
            key={s.value}
            type="button"
            aria-label={current ? `In ${s.label}` : `Move to ${s.label}`}
            aria-current={current ? "step" : undefined}
            onClick={() => !current && onMove(s.value)}
            className="relative flex flex-col items-center"
          >
            <span className="flex h-11 items-center justify-center">
              {current ? (
                <span className="bg-accent hover:bg-accent-hover text-accent-ink size-[30px] rounded-md" />
              ) : (
                <span className={`size-3 rounded-pill ${i < at ? "bg-accent" : "bg-ink/20"}`} />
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
