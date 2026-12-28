"use client";

// The Chores tab of Upkeep: a weekly grid of repeating chores. Each check is
// for one date, so a new week starts empty. Shared by the two people. On a computer it's two
// panes: the chart on the left, and on the right the chore you
// click (`ChoreDetail`, also Today's pane) or, with nothing open, today's chores and the week.

import { P1, P2, NAME1, NAME2, INITIAL1, INITIAL2 } from "@/lib/people";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AutoTextarea } from "@/components/auto-textarea";
import { useIsDesktop } from "@/components/card/window";
import { SplitPane } from "@/components/split-pane";
import { CHORE_PANE } from "@/lib/in-pane";
import { choreCounts, choresOn, mondayOf } from "@/lib/chores";
import { BoardBackdrop } from "@/components/board-background";
import { CheckIcon, PlusIcon } from "@/components/icons";
import { LensTrack } from "@/components/lens-track";
import { PersonFilter } from "@/components/person-filter";
import { Sheet } from "@/components/sheet";
import { addDays, daysFromToday, dayDate, fromISO, shortDate, todayISO } from "@/lib/dates";
import { useStore } from "@/lib/store";
import { useCardDrag } from "@/lib/use-card-drag";
import { personName, type Assignee, type Chore, type Person } from "@/lib/types";

const DAY_LETTERS = ["M", "T", "W", "T", "F", "S", "S"];
const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const UNDO_MS = 6000;
/** The name column, then the seven days; the header and every row share it so the days line up. */
const GRID_COLS = "grid grid-cols-[minmax(7rem,34%)_repeat(7,minmax(0,1fr))]";


type Cell = "done" | "today" | "later" | "missed" | "off";

export function ChoresBoard({ switcher }: { switcher: React.ReactNode }) {
  const { chores, choreChecks, maintenance, loading, actions } = useStore();
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const desktop = useIsDesktop();
  const pane = params.get("pane");
  const openId = pane?.startsWith(CHORE_PANE) ? pane.slice(CHORE_PANE.length) : null;
  const openChore = chores.find((c) => c.id === openId) ?? null;
  const setPane = (id: string | null) => {
    const q = new URLSearchParams(params.toString());
    if (id) q.set("pane", `${CHORE_PANE}${id}`);
    else q.delete("pane");
    router.push(`${path}?${q}`, { scroll: false });
  };
  const [person, setPerson] = useState<Person | null>(null);
  const [weekStart, setWeekStart] = useState(() => mondayOf(todayISO()));
  // `?new=1` (the right-click menu's New Chore, from any page) opens a new chore right away.
  const [editing, setEditing] = useState<Chore | "new" | null>(() => (params.get("new") === "1" ? "new" : null));
  useEffect(() => {
    if (params.get("new") !== "1") return;
    const q = new URLSearchParams(params.toString());
    q.delete("new");
    router.replace(`${path}?${q}`, { scroll: false });
  }, [params, path, router]);
  const [banner, setBanner] = useState<{ message: string; undo: () => void } | null>(null);
  const bannerTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(bannerTimer.current), []);

  const today = todayISO();
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const shown = chores.filter((c) => !person || c.assignee === person || c.assignee === "both");
  const checked = new Set(choreChecks.map((k) => `${k.chore_id}|${k.done_on}`));
  // Press and hold a chore (or press and move with a mouse), then drag, to reorder the list.
  // The order is shared, so it moves for both of us.
  const { ref: dragRef, target: drag } = useCardDrag<string>({
    place: (_id, _list, index) => index,
    onDrop(to) {
      const before = shown.filter((c) => c.id !== to.id)[to.index]?.id ?? null;
      actions.placeChore(to.id, before, shown);
    },
  });
  const rows = shown.filter((c) => c.id !== drag?.id);
  const slot = drag && <div style={{ height: drag.height }} className="drop-slot rounded-lg" />;

  function cellState(c: Chore, i: number): Cell {
    if (!c.weekdays.includes(i)) return "off";
    const day = days[i];
    if (checked.has(`${c.id}|${day}`)) return "done";
    return day === today ? "today" : day > today ? "later" : "missed";
  }

  let missed = 0;
  let leftToday = 0;
  let done = 0;
  let planned = 0;
  for (const c of shown) {
    for (let i = 0; i < 7; i++) {
      const s = cellState(c, i);
      if (s === "off") continue;
      planned++;
      if (s === "done") done++;
      if (s === "missed") missed++;
      if (s === "today") leftToday++;
    }
  }

  function toggle(c: Chore, i: number) {
    const day = days[i];
    const wasDone = checked.has(`${c.id}|${day}`);
    const undo = actions.toggleChoreCheck(c.id, day);
    clearTimeout(bannerTimer.current);
    setBanner({ message: `${c.title} ${wasDone ? "unchecked" : "done"} · ${dayDate(day)}`, undo });
    bannerTimer.current = setTimeout(() => setBanner(null), UNDO_MS);
  }

  const upcoming = maintenance
    .filter((m) => m.next_due >= today && daysFromToday(m.next_due) <= 30)
    .sort((a, b) => a.next_due.localeCompare(b.next_due))
    .slice(0, 6);

  const rangeLabel = `${shortDate(days[0])} – ${shortDate(days[6])}`;

  // The overview always shows today, whatever week the chart is on.
  const todaysAll = choresOn(chores, today);
  const overview = (
    <ChoresOverview
      todays={todaysAll}
      isDone={(c) => checked.has(`${c.id}|${today}`)}
      onToggle={(c) => {
        const was = checked.has(`${c.id}|${today}`);
        const undo = actions.toggleChoreCheck(c.id, today);
        clearTimeout(bannerTimer.current);
        setBanner({ message: `${c.title} ${was ? "unchecked" : "done"}`, undo });
        bannerTimer.current = setTimeout(() => setBanner(null), UNDO_MS);
      }}
      onOpen={(c) => setPane(c.id)}
      upcoming={upcoming}
      week={{ from: days[0], to: days[6] }}
    />
  );
  const board = (
    <main className="relative mx-auto w-full max-w-2xl px-4 pt-3 md:px-6 md:pt-8 lg:max-w-[1320px] lg:pr-6">
        <div className="flex items-center gap-3 px-1">
          <h1 className="on-bg flex-1 text-[32px] leading-10 font-semibold">Upkeep</h1>
          <div className="hidden lg:block">{switcher}</div>
          <button
            type="button"
            aria-label="Add chore"
            data-shortcut="new"
            onClick={() => setEditing("new")}
            className="bg-accent hover:bg-accent-hover text-accent-ink flex size-10 shrink-0 items-center justify-center rounded-md lg:h-9 lg:w-auto lg:gap-1.5 lg:px-4 lg:text-[14px] lg:font-semibold"
          >
            <PlusIcon className="size-[18px] lg:size-4" />
            <span className="hidden lg:inline">Add chore</span>
          </button>
        </div>
        <div className="mt-2.5 lg:hidden">{switcher}</div>
        {!loading && (
          <div className="mt-2.5 flex flex-wrap gap-1.5 lg:mt-3.5">
            {missed > 0 && <span className="flex h-7 items-center rounded-pill bg-err-soft px-2.5 text-[13px] font-semibold text-err">{missed} missed</span>}
            {leftToday > 0 && <span className="flex h-7 items-center rounded-pill bg-warn-soft px-2.5 text-[13px] font-semibold text-warn">{leftToday} left today</span>}
            <span className="on-bg-muted flex h-7 items-center px-1.5 text-[13px] text-muted">
              {done} of {planned} this week
            </span>
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <PersonFilter value={person} onChange={setPerson} label="Whose chores to show" />
          <div className="bg-surface/50 border border-line-soft ml-auto flex items-center rounded-pill p-[3px]">
            <button type="button" aria-label="Previous week" onClick={() => setWeekStart(addDays(weekStart, -7))} className="min-h-10 min-w-10 rounded-pill text-[18px] font-semibold">
              ‹
            </button>
            <button
              type="button"
              onClick={() => setWeekStart(mondayOf(today))}
              className="min-h-10 px-2 text-[14px] font-semibold"
              aria-label="Back to this week"
            >
              {rangeLabel}
            </button>
            <button type="button" aria-label="Next week" onClick={() => setWeekStart(addDays(weekStart, 7))} className="min-h-10 min-w-10 rounded-pill text-[18px] font-semibold">
              ›
            </button>
          </div>
        </div>

        {loading ? (
          <p className="on-bg-muted mt-8 text-center text-muted">Loading…</p>
        ) : (
          <div className="pb-28 md:pb-10">
            <div className="min-w-0 flex-1">
              {shown.length === 0 ? (
                <p className="bg-panel border border-line-soft mt-5 rounded-2xl p-6 text-center text-muted">
                  {chores.length === 0 ? "No chores yet. Tap + to add one." : "No chores for that person."}
                </p>
              ) : (
                <div className="bg-panel border border-line-soft mt-4 overflow-x-auto rounded-2xl p-2 md:p-3">
                  <div className="min-w-[26rem]" role="table" aria-label="Chores this week">
                    <div className={GRID_COLS} role="row">
                      <span role="columnheader" />
                      {days.map((d, i) => (
                        <span key={d} role="columnheader" className={`px-0.5 pb-2 text-center ${d === today ? "rounded-t-lg bg-ink/5" : ""}`}>
                          <span className={`inline-flex min-w-9 flex-col items-center rounded-md px-1.5 py-1 text-[11px] leading-tight font-semibold ${d === today ? "bg-accent hover:bg-accent-hover text-accent-ink" : "text-muted"}`}>
                            <span className="uppercase">{DAY_NAMES[i]}</span>
                            <span className="text-[13px]">{fromISO(d).getDate()}</span>
                          </span>
                        </span>
                      ))}
                    </div>
                    <div ref={dragRef} data-column="chores" role="rowgroup">
                      {shown.map((c) => {
                        const row = rows.indexOf(c);
                        const hidden = c.id === drag?.id;
                        const line = row > 0 ? "border-t border-line-soft" : "";
                        return (
                          <div key={c.id}>
                            {drag && !hidden && row === drag.index && slot}
                            <div
                              data-card-id={c.id}
                              data-row-menu={`chore:${c.id}`}
                              role="row"
                              className={`${GRID_COLS} select-none [-webkit-touch-callout:none] ${hidden ? "hidden" : ""}`}
                            >
                              <span role="rowheader" className={`flex items-center py-1.5 pr-2 pl-1 ${line}`}>
                                <button
                                  type="button"
                                  onClick={() => (desktop ? setPane(c.id) : setEditing(c))}
                                  className={`block w-full min-w-0 rounded-sm text-left ${openId === c.id ? "bg-surface" : ""}`}
                                >
                                  <span className="block truncate text-[15px] leading-tight font-semibold">{c.title}</span>
                                  <span className="mt-0.5 flex items-center gap-1 text-[12px] font-semibold text-muted">
                                    <WhoBadge who={c.assignee} />
                                    {c.assignee === "both" ? "Both" : personName(c.assignee)}
                                  </span>
                                </button>
                              </span>
                              {days.map((d, i) => (
                                <span
                                  key={d}
                                  role="cell"
                                  className={`px-0.5 py-1 text-center ${line} ${d === today ? "bg-ink/5" : ""} ${d === today && row === rows.length - 1 ? "rounded-b-lg" : ""}`}
                                >
                                  <GridCell state={cellState(c, i)} label={`${c.title}, ${DAY_NAMES[i]}`} onClick={() => toggle(c, i)} />
                                </span>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                      {drag && drag.index >= rows.length && slot}
                    </div>
                  </div>
                </div>
              )}
            </div>

          </div>
        )}

        {banner && (
          <div
            role="status"
            className="bg-surface border border-line-soft fixed inset-x-3 bottom-[calc(var(--tabbar)+0.75rem)] z-40 mx-auto flex max-w-md items-center gap-3 rounded-2xl py-2 pr-2 pl-4 md:inset-x-auto md:right-6 md:bottom-6 md:w-[360px]"
          >
            <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{banner.message}</span>
            <button
              type="button"
              onClick={() => {
                banner.undo();
                setBanner(null);
              }}
              className="bg-accent hover:bg-accent-hover text-accent-ink min-h-11 shrink-0 rounded-md px-5 font-semibold"
            >
              Undo
            </button>
          </div>
        )}
      </main>
  );

  return (
    <BoardBackdrop board="maintenance" className="min-h-[calc(100dvh-env(safe-area-inset-top))]">
      {desktop ? (
        <SplitPane left={board} empty={!openChore} onClose={() => setPane(null)} widthKey="tagged.upkeep.listWidth" normalWidth={620} max={900} menu="upkeep">
          {openChore ? <ChoreDetail key={openChore.id} chore={openChore} onClose={() => setPane(null)} /> : overview}
        </SplitPane>
      ) : (
        board
      )}

      {editing && <ChoreSheet chore={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      {/* A chore link from Today on a phone opens its sheet here. */}
      {!desktop && openChore && !editing && <ChoreSheet key={openChore.id} chore={openChore} onClose={() => setPane(null)} />}
    </BoardBackdrop>
  );
}

/** The right pane with no chore open: today's chores to check off, each person's week, and the
 *  maintenance due in the next 30 days. */
function ChoresOverview({
  todays,
  isDone,
  onToggle,
  onOpen,
  upcoming,
  week,
}: {
  todays: Chore[];
  isDone: (c: Chore) => boolean;
  onToggle: (c: Chore) => void;
  onOpen: (c: Chore) => void;
  upcoming: { id: string; title: string; next_due: string }[];
  week: { from: string; to: string };
}) {
  const { chores, choreChecks } = useStore();
  const today = todayISO();
  const people = [
    [NAME1, choreCounts(chores, choreChecks, week.from, week.to, today, P1), "bg-[var(--person1-avatar)]", P1],
    [NAME2, choreCounts(chores, choreChecks, week.from, week.to, today, P2), "bg-[var(--person2-avatar)]", P2],
  ] as const;
  const left = todays.filter((c) => !isDone(c)).length;
  return (
    <div className="px-6 pt-8 pb-16">
      <div className="text-[13px] font-semibold tracking-[0.6px] text-muted uppercase">Today · {dayDate(today)}</div>
      <h2 className="mt-1 text-[24px] font-semibold">{todays.length ? (left ? `${left} ${left === 1 ? "chore" : "chores"} left` : "All done today") : "No chores today"}</h2>
      <div className="mt-3 flex flex-col">
        {todays.map((c) => (
          <div key={c.id} className="flex min-h-12 items-center gap-3 border-b border-line-soft">
            <GridCell state={isDone(c) ? "done" : "today"} label={c.title} onClick={() => onToggle(c)} />
            <button type="button" onClick={() => onOpen(c)} className={`min-w-0 flex-1 truncate text-left text-[16px] ${isDone(c) ? "text-muted line-through" : ""}`}>
              {c.title}
            </button>
            <WhoBadge who={c.assignee} />
          </div>
        ))}
      </div>

      <div className="mt-8 text-[13px] font-semibold tracking-[0.6px] text-muted uppercase">This week</div>
      {people.map(([name, c, tone, who]) => (
        <div key={name} className="mt-3 flex items-center gap-3">
          <WhoBadge who={who} />
          <span className="w-12 text-[15px]">{name}</span>
          <span className="h-2 flex-1 overflow-hidden rounded-pill bg-line">
            <span className={`block h-full rounded-pill ${tone}`} style={{ width: `${c.planned ? (c.done / c.planned) * 100 : 0}%` }} />
          </span>
          <span className="w-14 text-right text-[13px] text-muted tabular-nums">
            {c.done} of {c.planned}
          </span>
        </div>
      ))}

      <div className="mt-8 text-[13px] font-semibold tracking-[0.6px] text-muted uppercase">Maintenance · next 30 days</div>
      <div className="mt-2 flex flex-col">
        {upcoming.length === 0 && <p className="py-2 text-[14px] text-muted">Nothing due in the next 30 days.</p>}
        {upcoming.map((m) => (
          <Link key={m.id} href={`/maintenance?view=maintenance&pane=maint:${m.id}`} className="flex min-h-11 items-center gap-2 border-b border-line-soft">
            <span className="min-w-0 flex-1 truncate text-[15px] capitalize">{m.title}</span>
            <span className="text-[13px] text-muted">{shortDate(m.next_due)}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}

/** One chore, opened in a right pane (Upkeep's Chores tab, and Today's): its name, who, which
 *  days, this week's checks and its notes. Everything saves as you go. */
export function ChoreDetail({ chore, onClose }: { chore: Chore; onClose: () => void }) {
  const { choreChecks, actions } = useStore();
  const [title, setTitle] = useState(chore.title);
  const [confirming, setConfirming] = useState(false);
  const [banner, setBanner] = useState<{ message: string; undo: () => void } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const today = todayISO();
  const monday = mondayOf(today);
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const checked = new Set(choreChecks.filter((k) => k.chore_id === chore.id).map((k) => k.done_on));
  const state = (i: number): Cell => {
    if (!chore.weekdays.includes(i)) return "off";
    if (checked.has(days[i])) return "done";
    return days[i] === today ? "today" : days[i] > today ? "later" : "missed";
  };
  const toggle = (i: number) => {
    const was = checked.has(days[i]);
    const undo = actions.toggleChoreCheck(chore.id, days[i]);
    clearTimeout(timer.current);
    setBanner({ message: `${was ? "Unchecked" : "Done"} · ${dayDate(days[i])}`, undo });
    timer.current = setTimeout(() => setBanner(null), UNDO_MS);
  };
  const setDays = (weekdays: number[]) => weekdays.length && actions.updateChore(chore.id, { weekdays });
  const toggleDay = (i: number) => setDays(chore.weekdays.includes(i) ? chore.weekdays.filter((d) => d !== i) : [...chore.weekdays, i].sort());
  const same = (a: number[]) => a.length === chore.weekdays.length && a.every((d) => chore.weekdays.includes(d));
  const label = "text-[13px] font-semibold tracking-[0.6px] text-muted uppercase";
  return (
    <div className="px-6 pt-6 pb-16">
      <div className="pr-12 text-[13px] text-muted">Chore</div>
      <input
        aria-label="Chore name"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onBlur={() => title.trim() && title.trim() !== chore.title && actions.updateChore(chore.id, { title: title.trim() })}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        className="bare mt-1 w-full bg-transparent text-[28px] leading-9 font-semibold outline-none"
      />

      <div className={`${label} mt-6`}>This week</div>
      <div className="mt-2 grid grid-cols-7 text-center">
        {days.map((d, i) => (
          <div key={d}>
            <div className={`text-[12px] font-semibold ${d === today ? "text-accent" : "text-muted"}`}>{DAY_NAMES[i]}</div>
            <div className="text-[12px] text-muted">{fromISO(d).getDate()}</div>
            <GridCell state={state(i)} label={`${chore.title}, ${DAY_NAMES[i]}`} onClick={() => toggle(i)} />
          </div>
        ))}
      </div>

      <div className={`${label} mt-6`}>Who</div>
      <LensTrack
        label="Who"
        className="mt-2"
        options={[
          { value: P1, label: NAME1 },
          { value: P2, label: NAME2 },
          { value: "both", label: "Both" },
        ]}
        value={chore.assignee}
        onChange={(assignee) => actions.updateChore(chore.id, { assignee })}
      />

      <div className={`${label} mt-6`}>Which days</div>
      <div className="mt-2 flex gap-1.5" role="group" aria-label="Which days">
        {DAY_LETTERS.map((l, i) => (
          <button
            key={i}
            type="button"
            aria-pressed={chore.weekdays.includes(i)}
            aria-label={DAY_NAMES[i]}
            onClick={() => toggleDay(i)}
            className={`size-10 rounded-md text-[15px] font-semibold ${chore.weekdays.includes(i) ? "bg-accent text-accent-ink" : "bg-surface/50 border border-line-soft"}`}
          >
            {l}
          </button>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {PRESETS.map((p) => (
          <button
            key={p.label}
            type="button"
            aria-pressed={same(p.days)}
            onClick={() => setDays(p.days)}
            className={`min-h-9 rounded-md px-3.5 text-[13px] font-semibold ${same(p.days) ? "bg-accent text-accent-ink" : "bg-surface/50 border border-line-soft"}`}
          >
            {p.label}
          </button>
        ))}
      </div>

      <div className={`${label} mt-6`}>Notes</div>
      <div className="bg-surface/30 border border-line-soft mt-2 rounded-lg px-4 py-3">
        <AutoTextarea
          ariaLabel="Notes"
          value={chore.notes}
          placeholder="How it's done, where things are…"
          onSave={(notes) => actions.updateChore(chore.id, { notes })}
          className="min-h-16 text-[16px] leading-relaxed"
        />
      </div>

      <div className="mt-8">
        {confirming ? (
          <div className="flex gap-2">
            <button type="button" onClick={() => setConfirming(false)} className="btn">
              Keep it
            </button>
            <button
              type="button"
              onClick={() => {
                actions.deleteChore(chore.id);
                onClose();
              }}
              className="btn text-err"
            >
              Yes, delete
            </button>
          </div>
        ) : (
          <button type="button" onClick={() => setConfirming(true)} className="btn text-err">
            Delete chore
          </button>
        )}
      </div>

      {banner && (
        <div role="status" className="toast fixed right-6 bottom-6 z-40 flex items-center gap-3">
          <span className="text-[14px] font-semibold">{banner.message}</span>
          <button
            type="button"
            onClick={() => {
              banner.undo();
              setBanner(null);
            }}
            className="btn primary"
          >
            Undo
          </button>
        </div>
      )}
    </div>
  );
}

function WhoBadge({ who }: { who: Assignee }) {
  const people = who === "both" ? ([P1, P2] as const) : ([who] as const);
  return (
    <span className="flex" aria-hidden>
      {people.map((p, i) => (
        <span
          key={p}
          className={`flex size-4 items-center justify-center rounded-pill text-[9px] font-semibold text-paper ${
            p === P1 ? "bg-[var(--person1-avatar)]" : "bg-[var(--person2-avatar)]"
          } ${i > 0 ? "-ml-1.5" : ""}`}
        >
          {p === P1 ? INITIAL1 : INITIAL2}
        </span>
      ))}
    </span>
  );
}

/** One round day button: done (green check), due today (ring in the button color),
 * later (plain ring), missed (red ring), or a small dot when it isn't scheduled. */
function GridCell({ state, label, onClick }: { state: Cell; label: string; onClick: () => void }) {
  if (state === "off") {
    return (
      <span className="inline-flex size-10 items-center justify-center" aria-hidden>
        <span className="size-1.5 rounded-pill bg-ink/20" />
      </span>
    );
  }
  const ring =
    state === "done"
      ? "bg-ok text-accent-ink"
      : state === "today"
        ? "bg-surface/50 outline-2 -outline-offset-2 outline-accent outline-solid"
        : state === "missed"
          ? "bg-surface/50 outline-2 -outline-offset-2 outline-err outline-solid"
          : "bg-surface/50 border border-line-soft";
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={state === "done"}
      aria-label={label}
      onClick={onClick}
      className="inline-flex size-10 items-center justify-center"
    >
      <span className={`flex size-8 items-center justify-center rounded-pill ${ring}`}>
        {state === "done" && <CheckIcon className="size-4" />}
      </span>
    </button>
  );
}

const PRESETS: { label: string; days: number[] }[] = [
  { label: "Every day", days: [0, 1, 2, 3, 4, 5, 6] },
  { label: "Weekdays", days: [0, 1, 2, 3, 4] },
  { label: "Weekends", days: [5, 6] },
];

function ChoreSheet({ chore, onClose }: { chore: Chore | null; onClose: () => void }) {
  const { actions } = useStore();
  const [title, setTitle] = useState(chore?.title ?? "");
  const [who, setWho] = useState<Assignee>(chore?.assignee ?? "both");
  const [weekdays, setWeekdays] = useState<number[]>(chore?.weekdays ?? [0, 1, 2, 3, 4, 5, 6]);
  const [notes, setNotes] = useState(chore?.notes ?? "");
  const [confirming, setConfirming] = useState(false);
  const ready = title.trim().length > 0 && weekdays.length > 0;

  const toggleDay = (i: number) =>
    setWeekdays((w) => (w.includes(i) ? w.filter((d) => d !== i) : [...w, i].sort()));
  const sameDays = (a: number[]) => a.length === weekdays.length && a.every((d) => weekdays.includes(d));

  function save() {
    if (!ready) return;
    const fields = { title: title.trim(), assignee: who, weekdays, notes: notes.trim() };
    if (chore) actions.updateChore(chore.id, fields);
    else actions.createChore(fields);
    onClose();
  }

  return (
    <Sheet open onClose={onClose} title={chore ? "Edit chore" : "Add chore"}>
      <div className="flex flex-col gap-4">
        <label className="block">
          <span className="text-[13px] font-semibold text-muted">Chore</span>
          <input
            autoFocus={!chore}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Take out the trash"
            className="bg-well border border-line-soft mt-1 min-h-12 w-full rounded-lg px-4 text-[16px] font-semibold outline-none"
          />
        </label>

        <div>
          <span className="text-[13px] font-semibold text-muted">Who</span>
          <LensTrack
            label="Who"
            className="mt-1"
            options={[
              { value: P1, label: NAME1 },
              { value: P2, label: NAME2 },
              { value: "both", label: "Both" },
            ]}
            value={who}
            onChange={setWho}
          />
        </div>

        <div>
          <span className="text-[13px] font-semibold text-muted">Which days</span>
          <div className="mt-1 flex justify-between gap-1" role="group" aria-label="Which days">
            {DAY_LETTERS.map((l, i) => {
              const on = weekdays.includes(i);
              return (
                <button
                  key={i}
                  type="button"
                  aria-pressed={on}
                  aria-label={DAY_NAMES[i]}
                  onClick={() => toggleDay(i)}
                  className={`size-11 rounded-md text-[15px] font-semibold ${on ? "bg-accent hover:bg-accent-hover text-accent-ink" : "bg-surface/50 border border-line-soft"}`}
                >
                  {l}
                </button>
              );
            })}
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                aria-pressed={sameDays(p.days)}
                onClick={() => setWeekdays(p.days)}
                className={`min-h-9 rounded-md px-3.5 text-[13px] font-semibold ${sameDays(p.days) ? "bg-accent hover:bg-accent-hover text-accent-ink" : "bg-surface/50 border border-line-soft"}`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <label className="block">
          <span className="text-[13px] font-semibold text-muted">Notes</span>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={3}
            className="bg-well border border-line-soft mt-1 w-full rounded-lg px-4 py-3 text-[16px] outline-none"
          />
        </label>

        <button type="button" disabled={!ready} onClick={save} className="bg-accent hover:bg-accent-hover text-accent-ink min-h-12 rounded-md text-[16px] font-semibold">
          {chore ? "Save" : "Add chore"}
        </button>

        {chore &&
          (confirming ? (
            <div className="flex gap-2">
              <button type="button" onClick={() => setConfirming(false)} className="bg-surface/50 border border-line-soft min-h-11 flex-1 rounded-md font-semibold">
                Keep it
              </button>
              <button
                type="button"
                onClick={() => {
                  actions.deleteChore(chore.id);
                  onClose();
                }}
                className="bg-surface/50 border border-line-soft min-h-11 flex-1 rounded-md font-semibold text-err"
              >
                Yes, delete
              </button>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirming(true)} className="bg-surface/50 border border-line-soft min-h-11 rounded-md font-semibold text-err">
              Delete chore
            </button>
          ))}
      </div>
    </Sheet>
  );
}
