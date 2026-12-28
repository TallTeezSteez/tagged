"use client";

// Shared pieces of the Weekly Review, used by
// Personal's review (projects/review.tsx) and Work's (work/work-review.tsx): the header with
// the week and the progress ring, the "This week" numbers, one card per step with a colored
// icon tile and a check (or its number) on the right, row styles, and Looking ahead.
//
// A step is done when there's nothing left in it (Inbox empty, nothing late), or when you tap
// its number to say you've looked at it. Those taps are kept per device for the week
// (`tagged.review.looked.<scope>.<week>`), like "Finish review" (`tagged.review.last` /
// `tagged.review.work.last`).

import Link from "next/link";
import { useSyncExternalStore, type ReactNode } from "react";
import { addDays, longDate, shortDate, todayISO } from "@/lib/dates";

// ---------- Per-device memory: the last finished review, and the steps looked at this week ----------

const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const read = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {}
  listeners.forEach((l) => l());
};

/** Monday of this week (the review week runs Monday to Sunday). */
export function weekStart(today = todayISO()) {
  const d = new Date(`${today}T12:00:00`);
  return addDays(today, -((d.getDay() + 6) % 7));
}

export function useReviewMemory(scope: "personal" | "work") {
  const lastKey = scope === "work" ? "tagged.review.work.last" : "tagged.review.last";
  const week = weekStart();
  const lookedKey = `tagged.review.looked.${scope}.${week}`;
  const last = useSyncExternalStore(subscribe, () => read(lastKey), () => null);
  const lookedRaw = useSyncExternalStore(subscribe, () => read(lookedKey), () => null);
  const looked: string[] = (() => {
    try {
      return lookedRaw ? (JSON.parse(lookedRaw) as string[]) : [];
    } catch {
      return [];
    }
  })();
  return {
    week,
    last,
    looked,
    toggleLooked: (id: string) =>
      write(lookedKey, JSON.stringify(looked.includes(id) ? looked.filter((x) => x !== id) : [...looked, id])),
    finish: () => write(lastKey, todayISO()),
  };
}

// ---------- Header ----------

export function ReviewHeader({
  week,
  last,
  done,
  total,
  onFinish,
  finishedToday,
}: {
  week: string;
  last: string | null;
  done: number;
  total: number;
  onFinish: () => void;
  finishedToday: boolean;
}) {
  const range = `${shortDate(week)} – ${shortDate(addDays(week, 6))}`;
  return (
    <div className="flex items-center gap-4 px-1 lg:items-end">
      <div className="min-w-0 flex-1">
        <div className="on-bg-muted text-[13px] font-semibold tracking-wide text-muted uppercase">Week of {range}</div>
        <h1 className="on-bg mt-0.5 text-[32px] leading-10 font-semibold lg:text-[34px]">Weekly Review</h1>
        {last && <div className="on-bg-muted mt-0.5 text-[14px] text-muted">Last reviewed {longDate(last)}</div>}
      </div>
      <ProgressRing done={done} total={total} size={64} className="lg:hidden" />
      <button type="button" onClick={onFinish} className="bg-accent hover:bg-accent-hover text-accent-ink min-h-11 rounded-md px-5 text-[15px] font-semibold max-lg:hidden">
        {finishedToday ? "Reviewed today ✓" : "Finish review"}
      </button>
    </div>
  );
}

export function ProgressRing({ done, total, size, className = "" }: { done: number; total: number; size: number; className?: string }) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  const inner = size - 14;
  return (
    <div
      role="img"
      aria-label={`${done} of ${total} steps done`}
      className={`flex shrink-0 items-center justify-center rounded-pill ${className}`}
      style={{ width: size, height: size, background: `conic-gradient(var(--accent) 0 ${pct}%, var(--line) ${pct}% 100%)` }}
    >
      <div className="flex flex-col items-center justify-center rounded-pill bg-surface leading-none" style={{ width: inner, height: inner }}>
        <span className="font-semibold tabular-nums" style={{ fontSize: size > 70 ? 20 : 17 }}>
          {done}/{total}
        </span>
        <span className="mt-0.5 text-[10px] font-semibold text-muted">done</span>
      </div>
    </div>
  );
}

// ---------- This week ----------

export type Stat = { label: string; value: string; tone?: "green" | "red" | "amber" };
const STAT_TONE = { green: "text-ok", red: "text-err", amber: "text-warn" };

/** The phone's strip of numbers under the header. */
export function StatStrip({ stats }: { stats: Stat[] }) {
  return (
    <div className="bg-surface/30 border border-line-soft rounded-lg grid py-3.5 lg:hidden" style={{ gridTemplateColumns: `repeat(${stats.length}, minmax(0, 1fr))` }}>
      {stats.map((s, i) => (
        <div key={s.label} className={`flex flex-col items-center gap-0.5 ${i > 0 ? "border-l border-line-soft" : ""}`}>
          <span className={`text-[22px] font-semibold tabular-nums ${s.tone ? STAT_TONE[s.tone] : ""}`}>{s.value}</span>
          <span className="text-[12px] text-muted">{s.label}</span>
        </div>
      ))}
    </div>
  );
}

/** The computer's "This week" card in the right column. */
export function StatList({ stats }: { stats: Stat[] }) {
  return (
    <SideCard title="This week">
      {stats.map((s, i) => (
        <div key={s.label} className={`flex min-h-10 items-center justify-between text-[15px] ${i < stats.length - 1 ? "border-b border-line-soft" : ""}`}>
          <span>{s.label}</span>
          <span className={`font-semibold tabular-nums ${s.tone ? STAT_TONE[s.tone] : ""}`}>{s.value}</span>
        </div>
      ))}
    </SideCard>
  );
}

export function SideCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="bg-surface/30 border border-line-soft rounded-lg px-4 pt-1.5 pb-2">
      <h2 className="mt-2.5 mb-1 text-[13px] font-semibold tracking-wide text-muted uppercase">{title}</h2>
      {children}
    </div>
  );
}

// ---------- Steps ----------

export const STEP_TONE = {
  blue: "bg-[color-mix(in_srgb,var(--blue)_12%,transparent)] text-blue",
  red: "bg-err-soft text-err",
  amber: "bg-warn-soft text-warn",
  purple: "bg-[color-mix(in_srgb,var(--mauve)_13%,transparent)] text-mauve",
  tan: "bg-[color-mix(in_srgb,var(--flamingo)_18%,transparent)] text-flamingo",
  green: "bg-ok-soft text-ok",
  teal: "bg-[color-mix(in_srgb,var(--area-2)_14%,transparent)] text-[var(--area-2)]",
} as const;

export type StepIcon = "inbox" | "clock" | "wrench" | "arrow" | "box" | "money" | "hourglass";

export function StepIconSvg({ icon }: { icon: StepIcon }) {
  const p = { viewBox: "0 0 24 24", className: "size-[18px]", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
  switch (icon) {
    case "inbox":
      return (
        <svg {...p}>
          <path d="M22 12h-6l-2 3h-4l-2-3H2" />
          <path d="M5.5 5h13L22 12v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-6z" />
        </svg>
      );
    case "clock":
      return (
        <svg {...p}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </svg>
      );
    case "wrench":
      return (
        <svg {...p}>
          <path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.5-.5-.5-2.5z" />
        </svg>
      );
    case "arrow":
      return (
        <svg {...p}>
          <path d="M5 12h14" />
          <path d="M13 6l6 6-6 6" />
        </svg>
      );
    case "box":
      return (
        <svg {...p}>
          <path d="M3 7l9-4 9 4v10l-9 4-9-4z" />
          <path d="M3 7l9 4 9-4M12 11v10" />
        </svg>
      );
    case "money":
      return (
        <svg {...p}>
          <path d="M12 2v20M17 6.5c0-1.9-2.2-3-5-3s-5 1.1-5 3.2c0 4.8 10 2.4 10 7.4 0 2.1-2.2 3.4-5 3.4s-5-1.2-5-3.2" />
        </svg>
      );
    case "hourglass":
      return (
        <svg {...p}>
          <path d="M6 3h12M6 21h12M7 3c0 5 10 5 10 9s-10 4-10 9M17 3c0 5-10 5-10 9s10 4 10 9" />
        </svg>
      );
  }
}

/** One review step: the icon tile, title and status line, and on the right a green check when
 *  it's done or its number (tap it to mark the step looked at). Rows go in `children`. */
export function ReviewStep({
  index,
  icon,
  tone,
  title,
  sub,
  subTone,
  done,
  auto,
  onToggle,
  children,
}: {
  index: number;
  icon: StepIcon;
  tone: keyof typeof STEP_TONE;
  title: string;
  sub?: string;
  subTone?: "red" | "amber";
  /** Shows the green check. */
  done: boolean;
  /** Done because there's nothing left in it (the check can't be tapped off). */
  auto: boolean;
  onToggle: () => void;
  children?: ReactNode;
}) {
  return (
    <section className="bg-surface/30 border border-line-soft rounded-lg overflow-hidden">
      <div className="flex items-center gap-3 px-3.5 py-3 lg:px-4">
        <span className={`flex size-[34px] shrink-0 items-center justify-center rounded-md lg:size-9 ${STEP_TONE[tone]}`}>
          <StepIconSvg icon={icon} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[16px] font-semibold">{title}</div>
          {sub && (
            <div className={`text-[13px] ${subTone === "red" ? "font-semibold text-err" : subTone === "amber" ? "font-semibold text-warn" : "text-muted"}`}>{sub}</div>
          )}
        </div>
        {done ? (
          <button
            type="button"
            disabled={auto}
            onClick={onToggle}
            aria-label={auto ? "Done" : `Done. Tap to open step ${index} again`}
            className="flex size-[26px] shrink-0 items-center justify-center rounded-pill bg-ok text-accent-ink disabled:opacity-100"
          >
            <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M5 12l5 5 9-10" />
            </svg>
          </button>
        ) : (
          <button
            type="button"
            onClick={onToggle}
            aria-label={`Mark step ${index} looked at`}
            className="flex size-[26px] shrink-0 items-center justify-center rounded-pill border-2 border-accent text-[13px] font-semibold text-accent"
          >
            {index}
          </button>
        )}
      </div>
      {children && <div className="ml-[60px] border-t border-line-soft pr-3.5 lg:ml-16 lg:pr-4">{children}</div>}
    </section>
  );
}

export const reviewRow = "flex min-h-11 items-center gap-2.5 border-b border-line-soft last:border-b-0";
export const reviewChip = "min-h-8 shrink-0 rounded-pill bg-well px-3 text-[13px] font-semibold";
export const reviewMore = "flex min-h-11 items-center text-[15px] font-semibold text-accent";

/** A round check for a row (Upkeep), like the lists' checks. */
export function RowCheck({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className="flex size-11 shrink-0 items-center justify-center -mr-2.5">
      <span className="size-6 rounded-pill border-[1.5px] border-overlay" />
    </button>
  );
}

// ---------- Looking ahead ----------

export type AheadRow = { id: string; date: string; title: string; href?: string; onOpen?: () => void; badge?: ReactNode };

export function LookingAhead({ rows, phone }: { rows: AheadRow[]; phone: boolean }) {
  if (!rows.length) return null;
  const list = rows.map((r) => {
    const inner = (
      <>
        <span className="w-12 shrink-0 text-[12px] font-semibold text-muted uppercase">{shortDate(r.date)}</span>
        <span className="min-w-0 flex-1 truncate text-[15px] capitalize">{r.title}</span>
        {r.badge}
      </>
    );
    const cls = `${reviewRow} gap-3 w-full text-left`;
    return r.href ? (
      <Link key={r.id} href={r.href} className={cls}>
        {inner}
      </Link>
    ) : (
      <button key={r.id} type="button" onClick={r.onOpen} className={cls}>
        {inner}
      </button>
    );
  });
  if (!phone) return <SideCard title="Looking ahead · 3 weeks">{list}</SideCard>;
  return (
    <section className="flex flex-col gap-1.5">
      <h2 className="on-bg-muted mx-1 mt-2 text-[13px] font-semibold tracking-wide text-muted uppercase">Looking ahead · next 3 weeks</h2>
      <div className="bg-surface/30 border border-line-soft rounded-lg px-3.5">{list}</div>
    </section>
  );
}

/** The phone's big Finish review button and the line under it. */
export function FinishButton({ left, onFinish, finishedToday }: { left: number; onFinish: () => void; finishedToday: boolean }) {
  return (
    <div className="flex flex-col gap-2 lg:hidden">
      <button type="button" onClick={onFinish} className="bg-accent hover:bg-accent-hover text-accent-ink mt-2 min-h-[52px] rounded-md text-[17px] font-semibold">
        {finishedToday ? "Reviewed today ✓" : "Finish review"}
      </button>
      <p className="on-bg-muted text-center text-[13px] text-muted">
        {left > 0 ? `${left} step${left === 1 ? "" : "s"} left · you can finish anytime` : "Every step is done"}
      </p>
    </div>
  );
}

/** Phone: one column (`steps`, which holds the phone-only parts too). Computer: the steps on
 *  the left and `side` in a 300–340px column on the right (hidden on a phone). */
export function ReviewLayout({ steps, side }: { steps: ReactNode; side: ReactNode }) {
  return (
    <div className="mt-4 flex flex-col gap-3 lg:flex-row lg:items-start lg:gap-5">
      <div className="flex min-w-0 flex-1 flex-col gap-3">{steps}</div>
      <aside className="flex flex-col gap-3 max-lg:hidden lg:w-[300px] lg:shrink-0 xl:w-[340px]">{side}</aside>
    </div>
  );
}

export { todayISO };
