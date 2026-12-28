"use client";

// A row of choices (the shared theme's .segmented), used by the Work and your-own-board card windows.

import type { Priority } from "@/lib/types";

/** A row of choices, the chosen one picked out. */
export function ChoiceTrack<T extends string>({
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
    <div role="group" aria-label={label} className="segmented flex min-w-0 flex-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={`min-w-0 whitespace-nowrap ${o.value === value ? "on" : ""}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export const PRIORITY_CHOICES: { value: Priority | "none"; label: React.ReactNode }[] = [
  { value: "high", label: "↑ High" },
  { value: "medium", label: "Medium" },
  { value: "low", label: "Low" },
  { value: "none", label: "None" },
];
