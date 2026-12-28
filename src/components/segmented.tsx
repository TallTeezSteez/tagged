"use client";

// The shared theme's segmented control (theme: .segmented), like Up Next / Doing / Done.
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  className = "",
}: {
  options: { value: T; label: React.ReactNode }[];
  value: T | null;
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div className={`segmented flex ${className}`}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          aria-pressed={o.value === value}
          className={`min-w-0 whitespace-nowrap ${o.value === value ? "on" : ""}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
