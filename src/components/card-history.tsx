"use client";

import { P1, P2, INITIAL1, INITIAL2 } from "@/lib/people";
import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { historyTimestamp, shortDate, toISO } from "@/lib/dates";
import { historyLine } from "@/lib/history";
import type { Card, CardActivity } from "@/lib/types";
import { SectionLabel } from "./card/window";

/**
 * Loads one card's History rows straight from card_activity (not the shared store —
 * this table can grow large across every card, so it's only fetched for the card
 * that's actually open, a page at a time), and keeps them live with a Realtime
 * subscription scoped to just this card. If the query fails — e.g. the migration
 * hasn't been applied yet and the table doesn't exist — it quietly falls back to no
 * rows instead of blocking the rest of the page.
 */
function useCardActivity(cardId: string, limit: number) {
  const [rows, setRows] = useState<CardActivity[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const loggedError = useRef(false);

  useEffect(() => {
    let cancelled = false;
    const supabase = createClient();

    async function load() {
      // One extra row, just to know whether "Show more" has anything left to show.
      const { data, error } = await supabase
        .from("card_activity")
        .select("*")
        .eq("card_id", cardId)
        .order("updated_at", { ascending: false })
        .limit(limit + 1);
      if (cancelled) return;
      if (error) {
        if (!loggedError.current) {
          loggedError.current = true;
          console.error(error);
        }
        setRows([]);
        setHasMore(false);
        return;
      }
      const page = (data ?? []) as CardActivity[];
      setHasMore(page.length > limit);
      setRows(page.slice(0, limit));
    }

    load();

    const channel = supabase
      .channel(`card-activity-${cardId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "card_activity", filter: `card_id=eq.${cardId}` },
        load,
      )
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [cardId, limit]);

  return { rows, hasMore };
}

/**
 * The card's activity log, latest edit first: who did what and when. Cards made
 * before this feature shipped (or before the migration is applied) have no rows, so
 * once everything's loaded and there's still no "created" row, one is filled in from
 * the card itself (we don't know who made it, only when).
 */
export function CardHistory({ card, shown, ios = false }: { card: Card; shown: number; /** Tagged 3's flat look. */ ios?: boolean }) {
  // "Show more" adds 10 at a time after the first few.
  const [more, setMore] = useState(0);
  const limit = shown + more;
  const { rows: activity, hasMore } = useCardActivity(card.id, limit);

  const hasCreatedEntry = activity.some((a) => a.action === "created");
  const showFallbackCreated = !hasMore && !hasCreatedEntry;
  const rows: CardActivity[] = showFallbackCreated
    ? [
        ...activity,
        {
          id: "created-fallback",
          card_id: card.id,
          actor: null,
          actor_person: null,
          action: "created",
          details: {},
          created_at: card.created_at,
          updated_at: card.created_at,
        },
      ]
    : activity;

  // When the "created" row above is a stand-in, anything before it simply wasn't
  // recorded. Note that, but only if there's a real gap worth explaining.
  const oldestReal = showFallbackCreated && activity.length > 0 ? activity[activity.length - 1] : null;
  const historyStartNote = oldestReal
    ? `History started ${shortDate(toISO(new Date(oldestReal.updated_at)))}`
    : null;

  return (
    <section aria-label="History">
      {ios ? <h2 className="px-1.5 pt-[18px] pb-1.5 text-[15px] font-semibold">History</h2> : <SectionLabel>History</SectionLabel>}
      <ul className={ios ? "bg-surface/30 border border-line-soft rounded-lg px-3.5 py-1" : "bg-surface/30 border border-line-soft rounded-2xl px-3.5"}>
        {rows.map((a) => (
          <li key={a.id} className={ios ? "border-b border-line-soft last:border-b-0" : "border-b border-line-soft last:border-b-0"}>
            <div className={`flex items-baseline justify-between gap-3 text-[14px] ${ios ? "py-2" : "py-2.5"}`}>
              {ios && (
                <span
                  aria-hidden
                  className="flex size-[22px] shrink-0 items-center justify-center self-center rounded-pill text-[11px] font-semibold text-paper"
                  style={{ background: a.actor_person === P2 ? "var(--pink)" : a.actor_person === P1 ? "var(--blue)" : "var(--muted)" }}
                >
                  {a.actor_person === P2 ? INITIAL2 : a.actor_person === P1 ? INITIAL1 : "·"}
                </span>
              )}
              <span className="min-w-0 flex-1 text-ink/80">{historyLine(a)}</span>
              <span className="shrink-0 text-[12px] font-semibold text-muted">{historyTimestamp(a.updated_at)}</span>
            </div>
            {a.action === "created" && historyStartNote && (
              <p className="pb-2.5 text-[12px] text-muted">{historyStartNote}</p>
            )}
          </li>
        ))}
      </ul>
      {hasMore && (
        <button
          type="button"
          onClick={() => setMore((n) => n + 10)}
          className={`${ios ? "bg-surface" : "bg-surface/50 border border-line-soft"} mt-2.5 min-h-11 rounded-md px-5 text-[14px] font-semibold text-ink`}
        >
          Show more
        </button>
      )}
    </section>
  );
}
