"use client";

import { useState } from "react";
import {
  fromISO,
  parseTyped,
  toISO,
  todayISO,
  typedDate,
} from "@/lib/dates";
import { ChevronLeft, ChevronRight } from "./icons";
import { Sheet } from "./sheet";

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];

// Rendered only while open, so its state starts fresh each time.
export function DateSheet({
  value,
  onClose,
  onSave,
}: {
  value: string | null;
  onClose: () => void;
  onSave: (value: string | null) => void;
}) {
  const [picked, setPicked] = useState<string | null>(value);
  const [typed, setTyped] = useState(value ? typedDate(value) : "");
  const [typedBad, setTypedBad] = useState(false);
  const start = fromISO(value ?? todayISO());
  const [month, setMonth] = useState({ y: start.getFullYear(), m: start.getMonth() });

  function pick(iso: string) {
    setPicked(iso);
    setTyped(typedDate(iso));
    setTypedBad(false);
    const d = fromISO(iso);
    setMonth({ y: d.getFullYear(), m: d.getMonth() });
  }

  function shiftMonth(delta: number) {
    const d = new Date(month.y, month.m + delta, 1);
    setMonth({ y: d.getFullYear(), m: d.getMonth() });
  }

  const first = new Date(month.y, month.m, 1);
  const daysInMonth = new Date(month.y, month.m + 1, 0).getDate();
  const blanks = first.getDay();
  const today = todayISO();

  return (
    <Sheet
      open
      onClose={onClose}
      title="Due date"
      action={
        <button
          type="button"
          onClick={() => pick(today)}
          className="bg-surface/50 border border-line-soft min-h-11 rounded-md px-4 font-semibold text-ink"
        >
          Today
        </button>
      }
    >
      <label className="mb-1.5 block text-sm font-semibold text-muted">Type it in</label>
      <input
        value={typed}
        inputMode="numeric"
        placeholder="MM/DD/YYYY"
        onChange={(e) => {
          setTyped(e.target.value);
          const iso = parseTyped(e.target.value);
          setTypedBad(false);
          if (iso) pick(iso);
        }}
        onBlur={() => setTypedBad(typed.trim() !== "" && !parseTyped(typed))}
        className="w-full rounded-lg border border-line bg-panel px-4 py-3.5 text-lg outline-none focus:border-accent"
      />
      {typedBad && (
        <p className="mt-1 text-sm text-err">Use month/day/year, like 10/10/2026.</p>
      )}

      <div className="mt-4 flex items-center justify-between">
        <button
          type="button"
          aria-label="Previous month"
          onClick={() => shiftMonth(-1)}
          className="bg-surface/50 border border-line-soft flex size-12 items-center justify-center rounded-md text-accent"
        >
          <ChevronLeft />
        </button>
        <div className="text-lg font-semibold">
          {first.toLocaleDateString("en-US", { month: "long", year: "numeric" })}
        </div>
        <button
          type="button"
          aria-label="Next month"
          onClick={() => shiftMonth(1)}
          className="bg-surface/50 border border-line-soft flex size-12 items-center justify-center rounded-md text-accent"
        >
          <ChevronRight />
        </button>
      </div>

      <div className="mt-3 grid grid-cols-7 text-center">
        {WEEKDAYS.map((d, i) => (
          <div key={i} className="pb-2 text-xs font-semibold text-muted">
            {d}
          </div>
        ))}
        {Array.from({ length: blanks }, (_, i) => (
          <div key={`b${i}`} />
        ))}
        {Array.from({ length: daysInMonth }, (_, i) => {
          const iso = toISO(new Date(month.y, month.m, i + 1));
          const selected = iso === picked;
          return (
            <button
              key={iso}
              type="button"
              onClick={() => pick(iso)}
              className={`mx-auto flex size-11 items-center justify-center rounded-lg text-[17px] ${
                selected
                  ? "bg-accent font-semibold text-accent-ink"
                  : iso === today
                    ? "font-semibold text-accent"
                    : ""
              }`}
            >
              {i + 1}
            </button>
          );
        })}
      </div>

      <div className="mt-4 flex gap-3">
        <button
          type="button"
          onClick={() => {
            onSave(null);
            onClose();
          }}
          className="bg-surface/50 border border-line-soft min-h-13 flex-1 rounded-md font-semibold text-ink"
        >
          No due date
        </button>
        <button
          type="button"
          onClick={() => {
            onSave(picked);
            onClose();
          }}
          className="bg-accent hover:bg-accent-hover text-accent-ink min-h-13 flex-[1.6] rounded-md font-semibold"
        >
          Done
        </button>
      </div>
    </Sheet>
  );
}
