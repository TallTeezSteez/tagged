"use client";

import { CheckIcon } from "./icons";

export function CheckCircle({
  done,
  onToggle,
  size = "md",
  label,
}: {
  done: boolean;
  onToggle: () => void;
  size?: "md" | "lg";
  label: string;
}) {
  const box = size === "lg" ? "size-14" : "size-7";
  const icon = size === "lg" ? "size-7" : "size-4";
  return (
    // Invisible padding keeps the tap target at least 44px.
    <button
      type="button"
      role="checkbox"
      aria-checked={done}
      aria-label={label}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onToggle();
      }}
      className="-m-2 shrink-0 p-2"
    >
      {/* A round lens; checked off it turns into a green lens (like Maintenance's check). */}
      <span
        className={`flex ${box} items-center justify-center rounded-pill transition-colors ${
          done ? "bg-ok text-accent-ink" : size === "lg" ? "bg-surface/50 border border-line-soft text-ink" : "bg-surface/50 border border-line-soft text-muted"
        }`}
      >
        <CheckIcon className={`${icon} ${done ? "" : "opacity-70"}`} />
      </span>
    </button>
  );
}
