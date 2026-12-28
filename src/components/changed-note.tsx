"use client";

// For an editor that holds a record open while the other person may be changing it too
// (bills, cards and loans, savings goals, recipes). `useOpened` remembers the record as it was
// when the editor opened: saving sends only the fields that differ from it, so their change
// isn't undone. `ChangedNote` says so when the record did change underneath.
import { P1, NAME1, NAME2 } from "@/lib/people";
import { personForUser } from "@/lib/files";
import { useState } from "react";

/** The record as it was when the editor opened, and whether it has changed (or gone) since. */
export function useOpened<T>(row: T | null) {
  const [base] = useState(row);
  const gone = base !== null && row === null;
  const changed = base !== null && row !== null && JSON.stringify(row) !== JSON.stringify(base);
  return { base, changed, gone };
}

export function ChangedNote({ what, onRefresh }: { /** "bill", "recipe"… */ what: string; onRefresh?: () => void }) {
  return (
    <p role="status" className="flex items-center gap-2.5 rounded-lg bg-warn-soft px-3.5 py-2.5 text-[14px] leading-[19px]">
      <span className="min-w-0 flex-1">
        <b>This {what} was changed on another device</b> while you had it open. Saving only changes what you edited here.
      </span>
      {onRefresh && (
        <button type="button" onClick={onRefresh} className="shrink-0 text-[14px] font-semibold text-accent">
          Show latest
        </button>
      )}
    </p>
  );
}

/** "Last changed by the other person · Nov 21, 2:14 PM", from the row's updated_by / updated_at (filled
 *  in by the database). Nothing when the row has neither. */
export function LastChanged({ at, by }: { at?: string | null; by?: string | null }) {
  if (!at) return null;
  const who = by ? personForUser(by) : null;
  const when = new Date(at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  return (
    <p className="px-1 text-[12px] text-muted">
      Last changed{who ? ` by ${who === P1 ? NAME1 : NAME2}` : ""} · {when}
    </p>
  );
}

