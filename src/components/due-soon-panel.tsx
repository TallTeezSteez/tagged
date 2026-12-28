"use client";

import Link from "next/link";
import {
  addInterval,
  daysFromToday,
  maintenanceTone,
  shortDate,
  todayISO,
  type MaintenanceTone,
} from "@/lib/dates";
import { countdown, countdownDate, intervalProgress } from "@/lib/maintenance";
import { type DueRange, useDueRange, usePanelCollapsed } from "@/lib/panels";
import { useStore } from "@/lib/store";
import type { MaintenanceItem } from "@/lib/types";
import { ClockIcon, PanelRightIcon } from "./icons";
import { CategoryIcon, CheckButton } from "./maintenance-row";
import { useUndoToast } from "./undo-toast";

// Looking ahead from today: this week is the next 7 days, and so on.
const RANGES: { value: DueRange; label: string; days: number }[] = [
  { value: "week", label: "This week", days: 7 },
  { value: "month", label: "This month", days: 30 },
  { value: "year", label: "This year", days: 365 },
];

// Right-hand panel on big screens: overdue maintenance, and what's due in the
// chosen range (this week, month, or year).
// It can fold away to a thin strip on the right edge to give the board more room.
// Only on 1440px+ screens: below that, it would leave the board too little space.
export function DueSoonPanel() {
  const { maintenance, actions } = useStore();
  const [toast, showToast] = useUndoToast();
  const [, toggleCollapsed] = usePanelCollapsed("duesoon");
  const [range, setRange] = useDueRange();
  const { days, label } = RANGES.find((r) => r.value === range)!;
  const due = maintenance
    .filter((m) => daysFromToday(m.next_due) < days)
    .sort((a, b) => a.next_due.localeCompare(b.next_due));
  const overdue = due.filter((m) => maintenanceTone(m.next_due) === "overdue").length;
  const soon = due.length - overdue;

  return (
    // A frosted panel floating over the board background, like the left menu.
    <aside className="sticky top-0 z-10 hidden h-dvh w-80 shrink-0 py-3 pr-3 min-[90rem]:block duesoon-collapsed:w-[76px]">
      <div className="bg-panel border border-line-soft no-scrollbar h-full overflow-y-auto rounded-2xl px-4 py-5 duesoon-collapsed:px-2.5">
        {/* Folded: just the open button, and a count of what's due. */}
        <div className="hidden flex-col items-center gap-2 duesoon-collapsed:flex">
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label="Show maintenance due soon"
            title="Show maintenance due soon"
            className="bg-surface/50 border border-line-soft flex size-11 items-center justify-center rounded-md text-accent"
          >
            <PanelRightIcon />
          </button>
          {due.length > 0 && (
            <span
              title={`${due.length} due soon`}
              className={`rounded-pill px-2 text-sm font-semibold ${
                overdue ? "bg-err-soft text-err" : "bg-warn-soft text-warn"
              }`}
            >
              {due.length}
            </span>
          )}
        </div>

        <div className="duesoon-collapsed:hidden">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[22px] leading-tight font-semibold tracking-tight">Due Soon</h2>
            <button
              type="button"
              onClick={toggleCollapsed}
              aria-label="Hide maintenance due soon"
              title="Hide this panel"
              className="bg-surface/50 border border-line-soft flex size-11 shrink-0 items-center justify-center rounded-md text-accent"
            >
              <PanelRightIcon />
            </button>
          </div>
          <div className="mt-1 flex items-center justify-between gap-2">
            <p className="text-[13px] font-semibold">
              {due.length ? (
                <>
                  <span className={overdue ? "text-err" : "text-muted"}>{overdue} overdue</span>
                  <span className="text-muted"> · </span>
                  <span className={soon ? "text-warn" : "text-muted"}>{soon} due</span>
                </>
              ) : (
                <span className="text-muted">Nothing due {label.toLowerCase()}</span>
              )}
            </p>
            <select
              value={range}
              onChange={(e) => setRange(e.target.value as DueRange)}
              aria-label="How far ahead to look"
              className="bg-surface/50 border border-line-soft min-h-10 shrink-0 rounded-md px-3 text-[13px] font-semibold outline-none focus:border-accent"
            >
              {RANGES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>
          {due.length > 0 && (
            <div className="bg-surface/30 border border-line-soft mt-4 overflow-hidden rounded-2xl">
              {due.map((m, i) => (
                <DueRow
                  key={m.id}
                  item={m}
                  first={i === 0}
                  onDone={() => {
                    const next = addInterval(todayISO(), m.interval_count, m.interval_unit);
                    showToast(`Done. Next due ${shortDate(next)}.`, actions.completeMaintenance(m.id));
                  }}
                />
              ))}
            </div>
          )}
          <Link href="/maintenance" className="mt-4 inline-flex min-h-11 items-center px-1 font-semibold text-accent">
            See all maintenance
          </Link>
        </div>
      </div>
      {toast}
    </aside>
  );
}

// The category tile's tint follows how soon it's due (red late, amber this week).
const TILE: Record<MaintenanceTone, string> = {
  overdue: "bg-err-soft text-err",
  soon: "bg-warn-soft text-warn",
  later: "bg-ink/[0.06] text-muted",
};
const DUE_TEXT: Record<MaintenanceTone, string> = {
  overdue: "text-err",
  soon: "text-warn",
  later: "text-muted",
};
const BAR: Record<MaintenanceTone, string> = {
  overdue: "bg-err",
  soon: "bg-warn",
  later: "bg-accent",
};

/** One row, like a Maintenance row: tinted category tile, title, countdown, thin bar, check. */
function DueRow({ item, first, onDone }: { item: MaintenanceItem; first: boolean; onDone: () => void }) {
  const tone = maintenanceTone(item.next_due);
  return (
    <Link
      href={`/maintenance/${item.id}`}
      className={`flex items-center gap-2.5 px-3 py-2.5 ${first ? "" : "border-t border-line-soft"}`}
    >
      <span className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${TILE[tone]}`}>
        <CategoryIcon category={item.category} className="size-[18px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14px] leading-snug font-semibold">{item.title}</span>
        <span className="flex items-center gap-1 text-[12px] font-semibold">
          {tone === "overdue" && <ClockIcon className="size-3 text-err" />}
          <span className={DUE_TEXT[tone]}>{countdown(item.next_due)}</span>
          <span className="truncate text-muted">· {countdownDate(item.next_due, tone)}</span>
        </span>
        <span className="mt-1 block h-[3px] overflow-hidden rounded-pill bg-line" aria-hidden>
          <span
            className={`block h-full rounded-pill ${BAR[tone]}`}
            style={{ width: `${intervalProgress(item) * 100}%` }}
          />
        </span>
      </span>
      <CheckButton done={false} label={item.title} onToggle={onDone} />
    </Link>
  );
}
