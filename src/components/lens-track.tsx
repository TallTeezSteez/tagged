"use client";

/**
 * A row of choices sitting right on a board, the chosen one picked out: the shared theme's
 * segmented control (theme: .segmented). Used by the Upkeep tabs, the Projects column tabs on
 * a phone, and the Calendar's Day / Week / Month switch.
 */
export function LensTrack<T extends string>({
  label,
  options,
  value,
  onChange,
  className = "",
}: {
  label: string;
  options: { value: T; label: React.ReactNode; icon?: React.ReactNode; ariaLabel?: string }[];
  value: T;
  onChange: (value: T) => void;
  /** Kept so older callers still compile; the theme sets the size. */
  small?: boolean;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={`segmented no-scrollbar flex overflow-x-auto ${className}`}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          aria-label={o.ariaLabel}
          onClick={() => onChange(o.value)}
          className={`shrink-0 whitespace-nowrap ${o.value === value ? "on" : ""}`}
        >
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  );
}
