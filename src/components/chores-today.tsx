"use client";

// Chores on Today and Upcoming (2026-11-14: chores were hidden behind Upkeep's
// switch). Today gets a Chores group like Habits: each chore on today with its circle to check
// it off (Undo). Upcoming lists each coming day's chores quietly, like its habits.

import { P1, P2, NAME1, NAME2, INITIAL1, INITIAL2 } from "@/lib/people";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { GroupLabel, RingCheck } from "@/components/ios";
import { useUndoToast } from "@/components/undo-toast";
import { checkedSet, choresOn } from "@/lib/chores";
import { CHORE_PANE, useOpenInPane, usePaneSingle } from "@/lib/in-pane";
import { todayISO } from "@/lib/dates";
import { useStore } from "@/lib/store";
import type { Assignee, Chore, Person } from "@/lib/types";

/** W and J marks for whose chore it is (both overlapped for Both). */
export function ChoreWho({ who, size = 16 }: { who: Assignee; size?: number }) {
  const people = who === "both" ? ([P1, P2] as const) : ([who] as const);
  return (
    <span className="flex shrink-0" aria-label={who === "both" ? "Both" : who === P1 ? NAME1 : NAME2}>
      {people.map((p, i) => (
        <span
          key={p}
          style={{ width: size, height: size, fontSize: Math.round(size * 0.56) }}
          className={`flex items-center justify-center rounded-pill font-semibold text-paper ${p === P1 ? "bg-[var(--person1-avatar)]" : "bg-[var(--person2-avatar)]"} ${i > 0 ? "-ml-1.5" : ""}`}
        >
          {p === P1 ? INITIAL1 : INITIAL2}
        </span>
      ))}
    </span>
  );
}

/** Today's Chores group (nothing when there are none today). */
export function ChoresToday({ person }: { person: Person | null }) {
  const { chores, choreChecks, actions } = useStore();
  // On a computer one click opens the chore in the right pane.
  const paneSingle = usePaneSingle();
  const openInPane = useOpenInPane();
  // The chore open on the right is highlighted, like a picked project row.
  const openPane = useSearchParams().get("pane");
  const [toast, showToast] = useUndoToast("bottom-[calc(var(--tabbar)+5.5rem)] md:bottom-6 lg:bottom-[68px]");
  const today = todayISO();
  const list = choresOn(chores, today, person);
  if (!list.length) return null;
  const done = checkedSet(choreChecks);
  const isDone = (c: Chore) => done.has(`${c.id}|${today}`);
  const left = list.filter((c) => !isDone(c)).length;
  const toggle = (c: Chore) => {
    const was = isDone(c);
    const undo = actions.toggleChoreCheck(c.id, today);
    showToast(`${c.title} ${was ? "unchecked" : "done"}`, undo);
  };
  return (
    <section aria-label="Today's chores">
      <GroupLabel
        label={`Chores · ${left ? `${left} left` : "all done"}`}
        right={
          <Link href="/maintenance?view=chores" className="text-[14px] font-semibold text-accent">
            Chores ›
          </Link>
        }
      />
      <div className="flex flex-col">
        {list.map((c) => (
          <div
            key={c.id}
            data-row-menu={`chore:${c.id}`}
            // One click anywhere on the row opens it on the right (not just its name).
            onClick={(e) => {
              if (!paneSingle || (e.target as HTMLElement).closest("button, a")) return;
              openInPane(`${CHORE_PANE}${c.id}`);
            }}
            className={`flex h-11 items-center gap-[9px] rounded-sm px-1 lg:h-[35px] ${paneSingle ? "cursor-pointer" : ""} ${openPane === `${CHORE_PANE}${c.id}` ? "bg-surface" : ""}`}
          >
            <span className="flex w-5 shrink-0 justify-center">
              <RingCheck label={isDone(c) ? `Uncheck ${c.title}` : `Check off ${c.title}`} size={19} done={isDone(c)} onClick={() => toggle(c)} />
            </span>
            <Link
              href={`/maintenance?view=chores&pane=${CHORE_PANE}${c.id}`}
              onClick={(e) => {
                if (!paneSingle) return;
                e.preventDefault();
                openInPane(`${CHORE_PANE}${c.id}`);
              }}
              className="flex min-w-0 flex-1 items-center gap-2 self-stretch"
            >
              <span className={`min-w-0 truncate text-[17px] lg:text-[18px] ${isDone(c) ? "text-muted line-through" : ""}`}>{c.title}</span>
              <ChoreWho who={c.assignee} />
            </Link>
          </div>
        ))}
      </div>
      {toast}
    </section>
  );
}

/** The chores on a coming day, for Upcoming's next 7 days (quiet, not checkable yet). */
export function useChoresOn(person: Person | null) {
  const { chores } = useStore();
  return (day: string) => choresOn(chores, day, person);
}
