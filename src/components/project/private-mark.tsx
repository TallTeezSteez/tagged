"use client";

// A small gray lock on a private project's rows: only the person
// who made it private sees the project at all, so the lock just reminds them it's hidden from
// the other one. The private_projects migration.
import type { Card } from "@/lib/types";

export function LockGlyph({ className = "size-3.5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="5" y="10.5" width="14" height="10" rx="2.5" />
      <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
    </svg>
  );
}

export function PrivateMark({ card }: { card: Pick<Card, "private_to"> }) {
  if (!card.private_to) return null;
  return (
    <span className="shrink-0 text-muted" title="Private: only you see this" aria-label="Private">
      <LockGlyph className="size-3.5" />
    </span>
  );
}
