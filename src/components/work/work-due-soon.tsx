"use client";

import { daysFromToday, shortDate } from "@/lib/dates";
import { useDueRange, usePanelCollapsed, type DueRange } from "@/lib/panels";
import { useWorkBoard, workColor, workStatusLabel, type WorkCard } from "@/lib/work-board";
import { PanelRightIcon } from "@/components/icons";

// Looking ahead from today: this week is the next 7 days, and so on.
const RANGES: { value: DueRange; label: string; days: number }[] = [
  { value: "week", label: "This week", days: 7 },
  { value: "month", label: "This month", days: 30 },
  { value: "year", label: "This year", days: 365 },
];

/**
 * The Work board's right-hand panel (1440px and up): Work cards only, late or due in the
 * chosen range. Folds to a thin strip like the Projects one (the same remembered setting).
 */
export function WorkDueSoon({ onOpen }: { onOpen: (id: string) => void }) {
  const { cards, areas, people } = useWorkBoard();
  const [, toggleCollapsed] = usePanelCollapsed("duesoon");
  const [range, setRange] = useDueRange();
  const { days, label } = RANGES.find((r) => r.value === range)!;
  const due = cards
    .filter((c) => !c.archived_at && c.status !== "done" && c.due_date && daysFromToday(c.due_date) < days)
    .sort((a, b) => a.due_date!.localeCompare(b.due_date!));
  const late = due.filter((c) => daysFromToday(c.due_date!) < 0).length;

  const badge = (c: WorkCard) => {
    const d = daysFromToday(c.due_date!);
    if (d < 0) return { text: `${-d} day${d === -1 ? "" : "s"} late`, cls: "bg-err-soft text-err" };
    if (d <= 2) return { text: d === 0 ? "Today" : `In ${d} day${d === 1 ? "" : "s"}`, cls: "bg-warn-soft text-warn" };
    return { text: shortDate(c.due_date!), cls: "text-muted" };
  };

  return (
    <aside className="sticky top-0 hidden h-dvh w-80 shrink-0 overflow-y-auto border-l border-line px-5 py-8 min-[90rem]:block duesoon-collapsed:w-16 duesoon-collapsed:px-2.5">
      {/* Folded: just the open button, and a count of what's due. */}
      <div className="hidden flex-col items-center gap-2 duesoon-collapsed:flex">
        <button
          type="button"
          onClick={toggleCollapsed}
          aria-label="Show Work due soon"
          title="Show Work due soon"
          className="bg-surface/50 border border-line-soft flex size-11 items-center justify-center rounded-md text-accent"
        >
          <PanelRightIcon />
        </button>
        {due.length > 0 && (
          <span
            title={`${due.length} due soon`}
            className={`rounded-sm px-2 text-sm font-semibold ${late ? "bg-err-soft text-err" : "bg-warn-soft text-warn"}`}
          >
            {due.length}
          </span>
        )}
      </div>

      <div className="duesoon-collapsed:hidden">
        <div className="flex items-start justify-between gap-2">
          <h2 className="text-lg font-semibold">Due soon</h2>
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label="Hide Work due soon"
            title="Hide this panel"
            className="bg-surface/50 border border-line-soft -mt-2.5 -mr-2 flex size-11 shrink-0 items-center justify-center rounded-md text-accent"
          >
            <PanelRightIcon />
          </button>
        </div>
        <select
          value={range}
          onChange={(e) => setRange(e.target.value as DueRange)}
          aria-label="How far ahead to look"
          className="mt-2 min-h-11 rounded-lg border border-line bg-surface px-3 font-semibold outline-none focus:border-accent"
        >
          {RANGES.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </select>
        <p className="mt-2 text-sm text-muted">
          Work only · {due.length ? `${late} late · ${due.length - late} due ${label.toLowerCase()}` : `nothing due ${label.toLowerCase()}`}
        </p>
        <div className="mt-4 flex flex-col gap-2.5">
          {due.map((c) => {
            const area = areas.find((a) => a.id === c.area_id);
            const owner = people.find((p) => p.id === c.owner_id);
            const b = badge(c);
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => onOpen(c.id)}
                style={{ borderLeftColor: workColor(area?.color ?? "gray") }}
                className="flex items-center gap-3 rounded-lg border border-l-4 border-line bg-surface py-2.5 pr-2.5 pl-3 text-left"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold capitalize">{c.title}</span>
                  <span className="block truncate text-[12.5px] text-muted">
                    {c.status === "waiting" && owner ? `Waiting on ${owner.name}` : `${area?.name ?? "No Area"} · ${workStatusLabel(c.status)}`}
                  </span>
                </span>
                <span className={`shrink-0 rounded-sm px-2 py-0.5 text-xs font-semibold ${b.cls}`}>{b.text}</span>
              </button>
            );
          })}
        </div>
      </div>
    </aside>
  );
}
