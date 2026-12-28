"use client";

// Repeating Projects cards (Tagged 3 brief): every N days, weeks, months or years. When a
// repeating card is marked Done, the store makes the next one (repeatCard in store.tsx).

import { useState } from "react";
import { Sheet } from "@/components/sheet";

type Unit = "days" | "weeks" | "months" | "years";
const UNITS: Unit[] = ["days", "weeks", "months", "years"];

export function repeatLabel(count: number, unit: Unit) {
  const one = unit.slice(0, -1);
  return count === 1 ? `Repeats every ${one}` : `Repeats every ${count} ${unit}`;
}

export function RepeatIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className={className ?? "size-5"} aria-hidden>
      <path d="M17 2.5l3 3-3 3" />
      <path d="M4 11.5v-1a5 5 0 0 1 5-5h11" />
      <path d="M7 21.5l-3-3 3-3" />
      <path d="M20 12.5v1a5 5 0 0 1-5 5H4" />
    </svg>
  );
}

export function RepeatSheet({
  count,
  unit,
  onClose,
  onSave,
  note,
}: {
  count: number | null;
  unit: Unit | null;
  /** The line under the title (a to-do repeats differently from a project). */
  note?: string;
  onClose: () => void;
  onSave: (count: number | null, unit: Unit | null) => void;
}) {
  const [n, setN] = useState(String(count ?? 1));
  const [u, setU] = useState<Unit>(unit ?? "months");
  const num = Math.max(1, Math.min(999, parseInt(n, 10) || 1));
  return (
    <Sheet open onClose={onClose} title="Repeat">
      <p className="text-[15px] text-muted">
        {note ?? "When it's marked done, a fresh copy shows up in Up Next, due one repeat later, with its steps unchecked."}
      </p>
      <div className="mt-4 flex items-center gap-2">
        <span className="text-[16px] font-semibold">Every</span>
        <input
          value={n}
          onChange={(e) => setN(e.target.value.replace(/\D/g, ""))}
          inputMode="numeric"
          aria-label="How many"
          className="bg-field border border-line w-20 rounded-md px-4 py-2.5 text-center text-lg font-semibold outline-none"
        />
      </div>
      <div className="mt-3 grid grid-cols-4 gap-1.5">
        {UNITS.map((x) => (
          <button
            key={x}
            type="button"
            aria-pressed={u === x}
            onClick={() => setU(x)}
            className={`min-h-11 rounded-md text-[15px] font-semibold capitalize ${u === x ? "bg-accent hover:bg-accent-hover text-accent-ink" : "bg-surface/50 border border-line-soft text-ink"}`}
          >
            {x}
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={() => {
          onSave(num, u);
          onClose();
        }}
        className="bg-accent hover:bg-accent-hover text-accent-ink mt-5 min-h-13 w-full rounded-md text-lg font-semibold"
      >
        {repeatLabel(num, u)}
      </button>
      {count && (
        <button
          type="button"
          onClick={() => {
            onSave(null, null);
            onClose();
          }}
          className="bg-surface/50 border border-line-soft mt-2 min-h-12 w-full rounded-md text-[15px] font-semibold text-err"
        >
          Don&apos;t repeat
        </button>
      )}
    </Sheet>
  );
}
