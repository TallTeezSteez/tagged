"use client";

// Habits: the list with the last 7 days
// (today on the right), the picked habit's numbers, month calendar and log, Create / Edit habit
// with its goal, and the ••• Settings and Export. Shared parts (the check-in, the done circle)
// are used by Today too.
import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Scrim } from "@/components/scrim";
import { Segmented } from "@/components/segmented";
import { Switch } from "@/components/switch";
import { PopMenu } from "@/components/project/pop-menu";
import { Dots } from "@/components/ios";
import { FocusTitle } from "@/components/focus/parts";
import { useUndoToast } from "@/components/undo-toast";
import { useFocus } from "@/lib/focus";
import { HABITS_IN_TODAY, HABITS_SORT_STATUS, useDeviceFlag, useDeviceValue } from "@/lib/device-flag";
import {
  SECTIONS,
  WEEKDAYS,
  checkMap,
  fmtAmount,
  goalLabel,
  isDone,
  isScheduled,
  monthStats,
  scheduleLabel,
  shiftDay,
  streak,
  totalDone,
  weekFull,
  weekday,
  type Habit,
  type HabitCheck,
} from "@/lib/habits-math";
import { todayISO } from "@/lib/dates";
import { NAME1, NAME2, OWNER_ID } from "@/lib/people";
import { useIsDesktop } from "@/components/card/window";

type Toast = (label: string, undo: () => void) => void;

/** A habit's icon: its emoji, or its uploaded picture. */
export function HabitIcon({ habit, size = 22 }: { habit: Pick<Habit, "icon" | "icon_path">; size?: number }) {
  const { actions } = useFocus();
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!habit.icon_path) return;
    let live = true;
    void actions.photoUrl(habit.icon_path).then((u) => live && setUrl(u));
    return () => {
      live = false;
    };
  }, [habit.icon_path, actions]);
  if (habit.icon_path && url) return <img src={url} alt="" className="shrink-0 rounded-sm object-cover" style={{ width: size + 4, height: size + 4 }} />;
  return (
    <span className="shrink-0 leading-none" style={{ fontSize: size }} aria-hidden>
      {habit.icon || "😊"}
    </span>
  );
}

/** Checking a habit in for a day, by its goal: one tap for "Achieve it all"; for an amount,
 *  Auto adds the step each tap, Complete all fills it, Manual asks. A done day taps back to
 *  nothing. Returns a function to call with a day (Manual opens `onAsk`). */
export function useCheckIn(onToast: Toast, onAsk?: (h: Habit, day: string) => void) {
  const { checks, actions } = useFocus();
  return (h: Habit, day: string) => {
    const old = checks.find((c) => c.habit_id === h.id && c.day === day);
    let undo: () => void;
    let label: string;
    if (old?.done) {
      undo = actions.setCheck(h.id, day, null, checks);
      label = `${h.name}: unchecked`;
    } else if (h.goal_kind === "all") {
      undo = actions.setCheck(h.id, day, { amount: 1, done: true }, checks);
      label = `${h.name} checked in`;
    } else if (h.check_mode === "manual") {
      onAsk?.(h, day);
      return;
    } else {
      const amount = h.check_mode === "all" ? h.goal_amount : Math.min(h.goal_amount * 100, (old?.amount ?? 0) + h.record_step);
      const done = amount >= h.goal_amount;
      undo = actions.setCheck(h.id, day, { amount, done }, checks);
      label = done ? `${h.name} checked in` : `${h.name}: ${fmtAmount(amount)} of ${fmtAmount(h.goal_amount)}${h.goal_unit ? ` ${h.goal_unit}` : ""}`;
    }
    onToast(label, undo);
  };
}

/** Manual check-in: type what you did. */
export function AmountDialog({ habit, day, onClose, onToast }: { habit: Habit; day: string; onClose: () => void; onToast: Toast }) {
  const { checks, actions } = useFocus();
  const old = checks.find((c) => c.habit_id === habit.id && c.day === day);
  const [value, setValue] = useState(String(old?.amount ?? habit.record_step));
  const save = () => {
    const amount = Math.max(0, Number(value) || 0);
    const done = amount >= habit.goal_amount;
    onToast(done ? `${habit.name} checked in` : `${habit.name}: ${fmtAmount(amount)} of ${fmtAmount(habit.goal_amount)}`, actions.setCheck(habit.id, day, { amount, done }, checks));
    onClose();
  };
  return (
    <Scrim onClose={onClose}>
      <div className="dialog narrow" role="dialog" aria-label={`Check in ${habit.name}`}>
        <header>
          {habit.name}
          <span className="grow" />
          <button type="button" className="iconbtn" aria-label="Close" onClick={onClose}>
            ✕
          </button>
        </header>
        <div className="bodypad">
          <label className="flex items-center gap-2">
            <input type="number" min={0} value={value} onChange={(e) => setValue(e.target.value)} autoFocus className="h-10 w-28 text-center" onKeyDown={(e) => e.key === "Enter" && save()} />
            <span className="text-muted">
              of {fmtAmount(habit.goal_amount)} {habit.goal_unit}
            </span>
          </label>
        </div>
        <footer>
          <span className="grow" />
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn primary" onClick={save}>
            OK
          </button>
        </footer>
      </div>
    </Scrim>
  );
}

/** One day's circle: done (the habit's icon or a check on green), today (ringed), missed (red
 *  ring), open (plain ring), or a dot when it isn't on that day. */
export function DayDot({
  habit,
  day,
  today,
  map,
  size = 22,
  onClick,
}: {
  habit: Habit;
  day: string;
  today: string;
  map: Map<string, HabitCheck>;
  size?: number;
  onClick?: () => void;
}) {
  const check = map.get(`${habit.id}|${day}`);
  const done = !!check?.done;
  const on = isScheduled(habit, day) && !(habit.frequency === "weekly" && !done && weekFull(habit, map, day));
  const part = !done && check && check.amount > 0 ? Math.min(1, check.amount / habit.goal_amount) : 0;
  const style = { width: size, height: size };
  let inner: React.ReactNode;
  if (done)
    inner = (
      <span className="flex items-center justify-center rounded-pill bg-green text-shade" style={{ ...style, fontSize: size * 0.6 }}>
        {habit.checkin_style === "icon" && !habit.icon_path ? (
          habit.icon || "😊"
        ) : (
          <svg viewBox="0 0 24 24" className="size-[60%]" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="m5 12 5 5 9-10" />
          </svg>
        )}
      </span>
    );
  else if (!on)
    inner = (
      <span className="flex items-center justify-center" style={style}>
        <span className="size-1 rounded-pill bg-line" />
      </span>
    );
  else {
    const tone = day === today ? "border-accent" : day < today && habit.frequency !== "weekly" ? "border-red opacity-70" : "border-line";
    inner = (
      <span className={`relative block rounded-pill border-2 ${tone}`} style={style}>
        {part > 0 && <span className="absolute inset-[3px] rounded-pill bg-green opacity-40" style={{ clipPath: `inset(${100 - part * 100}% 0 0 0)` }} />}
      </span>
    );
  }
  if (!onClick || day > today) return inner;
  return (
    <button type="button" onClick={onClick} aria-label={`${habit.name}, ${day}: ${done ? "done, tap to undo" : "tap to check in"}`} className="rounded-pill">
      {inner}
    </button>
  );
}

function Ring({ done, total, today }: { done: number; total: number; today: boolean }) {
  const r = 13;
  const c = 2 * Math.PI * r;
  const f = total ? done / total : 0;
  return (
    <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden>
      <circle cx="16" cy="16" r={r} fill="none" stroke="var(--line)" strokeWidth="3" />
      {total > 0 && (
        <circle cx="16" cy="16" r={r} fill="none" stroke={today ? "var(--accent)" : "var(--green)"} strokeWidth="3" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - f)} transform="rotate(-90 16 16)" />
      )}
      <text x="16" y="19.5" textAnchor="middle" fontSize="9.5" fontWeight="600" fill="var(--ink)">
        {total ? `${done}/${total}` : "–"}
      </text>
    </svg>
  );
}

const sectionOrder = (s: string) => {
  const i = SECTIONS.indexOf(s);
  return i < 0 ? SECTIONS.length - 1 + 0.5 : i;
};

export function HabitsScreen() {
  const { habits, checks, me } = useFocus();
  const params = useSearchParams();
  const router = useRouter();
  const desktop = useIsDesktop();
  const picked = params.get("h");
  const [view, setView] = useDeviceValue("tagged.habits.view", "list");
  const [sortStatus] = useDeviceFlag(HABITS_SORT_STATUS, false);
  const [showArchived, setShowArchived] = useState(false);
  const [dialog, setDialog] = useState<"new" | "settings" | Habit | null>(null);
  const [ask, setAsk] = useState<{ habit: Habit; day: string } | null>(null);
  const [toast, showToast] = useUndoToast("bottom-[calc(var(--tabbar)+1.5rem)] lg:bottom-[68px]");
  const [width, setWidth] = useState(() => {
    try {
      return Math.min(760, Math.max(380, Number(localStorage.getItem("tagged.habits.listWidth")) || 520));
    } catch {
      return 520;
    }
  });
  const checkIn = useCheckIn(showToast, (habit, day) => setAsk({ habit, day }));
  const today = todayISO();
  const map = useMemo(() => checkMap(checks), [checks]);
  const live = habits.filter((h) => !h.archived_at);
  const archived = habits.filter((h) => h.archived_at);
  const trail = Array.from({ length: 7 }, (_, i) => shiftDay(today, i - 6));
  const dueToday = live.filter((h) => isScheduled(h, today) && !weekFull(h, map, today));
  const doneToday = dueToday.filter((h) => isDone(map, h.id, today)).length;
  let weekDue = 0;
  let weekDone = 0;
  for (const d of trail)
    for (const h of live) {
      if (isScheduled(h, d) && (isDone(map, h.id, d) || !weekFull(h, map, d))) weekDue++;
      if (isDone(map, h.id, d)) weekDone++;
    }
  const best = live.reduce((n, h) => Math.max(n, streak(h, map, today)), 0);
  const sections = [...new Set(live.map((h) => h.section))].sort((a, b) => sectionOrder(a) - sectionOrder(b) || a.localeCompare(b));
  const open = (id: string | null) => {
    const q = new URLSearchParams(params.toString());
    if (id) q.set("h", id);
    else q.delete("h");
    router.push(`/habits${q.toString() ? `?${q}` : ""}`, { scroll: false });
  };
  const current = habits.find((h) => h.id === picked) ?? (desktop ? live[0] : undefined);
  const other = me === OWNER_ID ? NAME2 : NAME1;

  const row = (h: Habit) => {
    const on = current?.id === h.id;
    const st = streak(h, map, today);
    const sub = [scheduleLabel(h), goalLabel(h), h.shared ? (h.owner === me ? `Shared with ${other}` : `From ${other}`) : ""].filter(Boolean).join(" · ");
    return (
      <div key={h.id} className={`flex items-center gap-3 rounded-lg p-2.5 ${on ? "bg-accent-soft" : "hover:bg-surface"}`}>
        <button type="button" onClick={() => open(h.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
          <HabitIcon habit={h} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-medium">{h.name}</span>
            <span className="block truncate text-[12.5px] text-muted">{sub}</span>
          </span>
        </button>
        <div className="flex gap-1">
          {trail.map((d) => (
            <DayDot key={d} habit={h} day={d} today={today} map={map} size={20} onClick={() => checkIn(h, d)} />
          ))}
        </div>
        <div className="w-[66px] shrink-0 text-right">
          <div className="text-[13px] font-semibold text-peach">🔥 {st}</div>
          <div className="text-[11.5px] text-overlay">{totalDone(checks, h.id)} total</div>
        </div>
      </div>
    );
  };
  const cardTile = (h: Habit) => (
    <div key={h.id} className={`flex flex-col gap-2 rounded-lg border bg-surface p-3.5 ${current?.id === h.id ? "border-accent" : "border-line-soft"}`}>
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => open(h.id)} aria-label={`Open ${h.name}`}>
          <HabitIcon habit={h} size={26} />
        </button>
        <span className="flex-1" />
        <DayDot habit={h} day={today} today={today} map={map} size={30} onClick={() => checkIn(h, today)} />
      </div>
      <button type="button" onClick={() => open(h.id)} className="text-left">
        <div className="font-semibold">{h.name}</div>
        <div className="text-[12px] text-muted">{scheduleLabel(h)}</div>
      </button>
      <div className="flex gap-3.5 text-[12.5px]">
        <span>
          <b>{totalDone(checks, h.id)}</b> <span className="text-muted">check-ins</span>
        </span>
        <span className="text-peach">
          <b>🔥 {streak(h, map, today)}</b> <span className="text-muted">streak</span>
        </span>
      </div>
    </div>
  );
  const sorted = (list: Habit[]) => (sortStatus ? [...list].sort((a, b) => Number(isDone(map, a.id, today)) - Number(isDone(map, b.id, today)) || a.position - b.position) : list);

  const list = (
    <div>
      <FocusTitle
        icon="habits"
        tone="text-green"
        title="Habits"
        right={
          <div className="flex items-center gap-0.5">
            <button type="button" className="iconbtn" title={view === "list" ? "Card view" : "List view"} aria-label={view === "list" ? "Card view" : "List view"} onClick={() => setView(view === "list" ? "card" : "list")}>
              {view === "list" ? (
                <svg viewBox="0 0 24 24" className="size-[17px]" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden>
                  <rect x="3" y="3" width="7" height="7" rx="1.5" />
                  <rect x="14" y="3" width="7" height="7" rx="1.5" />
                  <rect x="3" y="14" width="7" height="7" rx="1.5" />
                  <rect x="14" y="14" width="7" height="7" rx="1.5" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" className="size-[17px]" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden>
                  <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />
                </svg>
              )}
            </button>
            <button type="button" className="iconbtn" title="Create habit" aria-label="Create habit" data-shortcut="new" onClick={() => setDialog("new")}>
              +
            </button>
            <PopMenu
              label="More: settings and export"
              align="right"
              buttonClassName="iconbtn"
              items={[
                { label: "Settings", onClick: () => setDialog("settings") },
                { label: "Export", onClick: () => exportCsv(habits, checks) },
                ...(archived.length ? [{ label: showArchived ? "Hide archived habits" : `Show archived habits (${archived.length})`, divider: true, onClick: () => setShowArchived(!showArchived) }] : []),
              ]}
            >
              <Dots width={16} />
            </PopMenu>
          </div>
        }
      />
      <div className="mt-3.5 mb-3.5 flex flex-wrap gap-2 px-1 text-[13px]">
        <span className="rounded-pill bg-surface px-3 py-1">
          <b className="text-green">
            {doneToday} of {dueToday.length}
          </b>{" "}
          done today
        </span>
        <span className="rounded-pill bg-surface px-3 py-1">
          <b>
            {weekDone} of {weekDue}
          </b>{" "}
          this week
        </span>
        {best > 0 && (
          <span className="rounded-pill bg-surface px-3 py-1 text-peach">
            <b>{best} day</b> best streak going
          </span>
        )}
      </div>
      <div aria-label="Last 7 days, today on the right" className="mb-1.5 grid grid-cols-7 gap-1 rounded-lg bg-surface p-1.5">
        {trail.map((d, i) => {
          const isToday = i === 6;
          const due = live.filter((h) => isScheduled(h, d) && (isDone(map, h.id, d) || !weekFull(h, map, d)));
          return (
            <div key={d} className={`flex flex-col items-center gap-0.5 rounded-md py-1.5 ${isToday ? "bg-accent-soft" : ""}`}>
              <span className={`text-[11.5px] font-semibold ${isToday ? "text-accent" : "text-muted"}`}>{isToday ? "Today" : WEEKDAYS[weekday(d)]}</span>
              <span className="text-[13px]">{Number(d.slice(8))}</span>
              <Ring done={due.filter((h) => isDone(map, h.id, d)).length} total={due.length} today={isToday} />
            </div>
          );
        })}
      </div>
      {live.length === 0 && (
        <div className="mt-8 text-center text-muted">
          <p>No habits yet.</p>
          <button type="button" className="btn primary mt-3" onClick={() => setDialog("new")}>
            + Create habit
          </button>
        </div>
      )}
      {sections.map((s) => {
        const hs = sorted(live.filter((h) => h.section === s));
        return (
          <div key={s}>
            <div className="mx-1 mt-3 mb-1 text-[12px] font-semibold tracking-wide text-muted uppercase">{s}</div>
            {view === "card" ? <div className="grid grid-cols-2 gap-2.5">{hs.map(cardTile)}</div> : hs.map(row)}
          </div>
        );
      })}
      {showArchived && archived.length > 0 && (
        <div className="opacity-70">
          <div className="mx-1 mt-4 mb-1 text-[12px] font-semibold tracking-wide text-muted uppercase">Archived</div>
          {archived.map(row)}
        </div>
      )}
    </div>
  );

  const dialogs = (
    <>
      {dialog === "settings" && <HabitSettings onClose={() => setDialog(null)} />}
      {(dialog === "new" || (dialog && typeof dialog === "object")) && (
        <HabitDialog habit={dialog === "new" ? null : dialog} sections={sections} onClose={() => setDialog(null)} onSaved={(id) => open(id)} />
      )}
      {ask && <AmountDialog habit={ask.habit} day={ask.day} onClose={() => setAsk(null)} onToast={showToast} />}
      {toast}
    </>
  );

  // Phone and tablet: the list, or the picked habit on its own.
  if (!desktop)
    return (
      <div className="mx-auto w-full max-w-[760px] px-4 pt-3 pb-28 md:px-6 md:pt-8">
        {current ? (
          <>
            <div className="flex h-11 items-center">
              <button type="button" onClick={() => open(null)} className="text-accent">
                ‹ Habits
              </button>
            </div>
            <HabitDetail habit={current} onEdit={() => setDialog(current)} onToast={showToast} checkIn={checkIn} />
          </>
        ) : (
          list
        )}
        {dialogs}
      </div>
    );

  return (
    <div className="flex min-h-[calc(100dvh-env(safe-area-inset-top))]">
      <section className="min-w-0 shrink-0 pt-8 pr-4 pb-24 pl-[60px]" style={{ width }}>
        {list}
      </section>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Drag to resize"
        title="Drag to resize · double-click for the normal width"
        onDoubleClick={() => {
          setWidth(520);
          try {
            localStorage.removeItem("tagged.habits.listWidth");
          } catch {}
        }}
        onPointerDown={(e) => {
          e.preventDefault();
          const left = (e.currentTarget.previousElementSibling as HTMLElement).getBoundingClientRect().left;
          let w = width;
          const move = (ev: PointerEvent) => {
            w = Math.round(Math.min(760, Math.max(380, ev.clientX - left)));
            setWidth(w);
          };
          const up = () => {
            document.removeEventListener("pointermove", move);
            document.removeEventListener("pointerup", up);
            try {
              localStorage.setItem("tagged.habits.listWidth", String(w));
            } catch {}
          };
          document.addEventListener("pointermove", move);
          document.addEventListener("pointerup", up);
        }}
        className="group sticky top-0 flex h-dvh w-[9px] shrink-0 cursor-col-resize items-center justify-center"
      >
        <span className="absolute inset-y-4 left-1 w-px bg-line-soft" aria-hidden />
        <span className="relative h-9 w-[5px] rounded-pill bg-line group-hover:bg-accent/60" aria-hidden />
      </div>
      <section className="min-w-0 flex-1 pt-8 pr-10 pb-24 pl-7">
        {current ? <HabitDetail habit={current} onEdit={() => setDialog(current)} onToast={showToast} checkIn={checkIn} /> : <p className="mt-16 text-center text-muted">Pick a habit to see how it&apos;s going.</p>}
      </section>
      {dialogs}
    </div>
  );
}

function HabitDetail({ habit: h, onEdit, onToast, checkIn }: { habit: Habit; onEdit: () => void; onToast: Toast; checkIn: (h: Habit, day: string) => void }) {
  const { checks, actions, me, pomo } = useFocus();
  const router = useRouter();
  const today = todayISO();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [allLog, setAllLog] = useState(false);
  const [noteFor, setNoteFor] = useState<string | null>(null);
  const map = useMemo(() => checkMap(checks), [checks]);
  const mine = h.owner === me;
  const thisMonth = monthStats(h, map, today.slice(0, 7), today);
  const st = streak(h, map, today);
  const doneNow = isDone(map, h.id, today);
  const todayCheck = map.get(`${h.id}|${today}`);
  const startFocus = (mode: "pomo" | "stopwatch") => {
    pomo.startOn({ kind: "habit", id: h.id, title: h.name }, mode);
    router.push("/focus");
  };
  const archive = () => {
    const was = h.archived_at;
    actions.updateHabit(h.id, { archived_at: was ? null : new Date().toISOString() });
    onToast(was ? `${h.name} back` : `${h.name} archived`, () => actions.updateHabit(h.id, { archived_at: was }));
  };
  // The month's calendar, Monday first.
  const first = `${month}-01`;
  const pad = weekday(first);
  const days: string[] = [];
  for (let d = first; d.startsWith(month); d = shiftDay(d, 1)) days.push(d);
  const [y, m] = month.split("-").map(Number);
  const monthName = new Date(y, m - 1, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });
  const step = (n: number) => {
    const d = new Date(y, m - 1 + n, 1);
    setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  };
  const log = checks.filter((c) => c.habit_id === h.id && c.day.startsWith(month) && (c.done || c.amount > 0)).sort((a, b) => b.day.localeCompare(a.day));
  const goalDay = h.goal_days ? Math.max(0, Math.min(h.goal_days, totalDone(checks, h.id))) : null;
  const tile = (v: React.ReactNode, l: string, tone = "") => (
    <div className="rounded-lg bg-surface px-3.5 py-3">
      <div className={`text-[22px] font-semibold tabular-nums ${tone}`}>{v}</div>
      <div className="text-[12px] text-muted">{l}</div>
    </div>
  );
  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <HabitIcon habit={h} size={30} />
        <div className="min-w-0 flex-1">
          <h2 className="text-[24px] font-semibold">{h.name}</h2>
          <div className="text-[13px] text-muted">
            {[scheduleLabel(h), goalLabel(h), h.section, `since ${new Date(`${h.start_date}T12:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`, h.goal_days ? `${h.goal_days} days` : "Forever"]
              .filter(Boolean)
              .join(" · ")}
          </div>
        </div>
        {!h.archived_at && isScheduled(h, today) && (
          <button type="button" onClick={() => checkIn(h, today)} className={`btn ${doneNow ? "" : "primary"}`} style={doneNow ? { background: "var(--green)", color: "var(--crust)", borderColor: "transparent" } : undefined}>
            {doneNow
              ? `${h.checkin_style === "icon" && !h.icon_path ? h.icon : "✓"} Checked in today`
              : h.goal_kind === "amount" && todayCheck?.amount
                ? `+ ${fmtAmount(h.record_step)} (${fmtAmount(todayCheck.amount)}/${fmtAmount(h.goal_amount)})`
                : "Check in today"}
          </button>
        )}
        <PopMenu
          label="More"
          align="right"
          buttonClassName="iconbtn"
          items={[
            ...(mine ? [{ label: "Edit", onClick: onEdit }] : []),
            { label: "Start Pomo", hint: "🍅", divider: mine, onClick: () => startFocus("pomo") },
            { label: "Start stopwatch", hint: "⏱", onClick: () => startFocus("stopwatch") },
            ...(mine
              ? [
                  { label: "Check-in style: Check mark", divider: true, checked: h.checkin_style === "check", onClick: () => actions.updateHabit(h.id, { checkin_style: "check" }) },
                  { label: "Check-in style: Habit icon", checked: h.checkin_style === "icon", onClick: () => actions.updateHabit(h.id, { checkin_style: "icon" }) },
                  { label: h.archived_at ? "Unarchive" : "Archive", divider: true, onClick: archive },
                  {
                    label: "Delete",
                    danger: true,
                    onClick: () => {
                      if (!confirm(`Delete "${h.name}" and all its check-ins? This can't be undone. (Archive keeps them.)`)) return;
                      void actions.deleteHabit(h.id);
                      router.push("/habits");
                    },
                  },
                ]
              : []),
          ]}
        >
          <Dots width={16} />
        </PopMenu>
      </div>
      <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {tile(thisMonth.done, "Monthly check-ins")}
        {tile(totalDone(checks, h.id), "Total check-ins")}
        {tile(`${thisMonth.rate}%`, "Monthly check-in rate", "text-teal")}
        {tile(`🔥 ${st}`, "Current streak", "text-peach")}
      </div>
      {goalDay !== null && (
        <div className="mt-3 max-w-[520px]">
          <div className="mb-1 flex text-[12.5px] text-muted">
            <span className="flex-1">Goal: {h.goal_days} days</span>
            {goalDay} of {h.goal_days}
          </div>
          <div className="h-2 rounded-pill bg-surface">
            <div className="h-full rounded-pill bg-green" style={{ width: `${(goalDay / h.goal_days!) * 100}%` }} />
          </div>
        </div>
      )}
      <div className="mt-4 max-w-[520px] rounded-lg bg-surface p-4">
        <div className="mb-2.5 flex items-center">
          <button type="button" aria-label="Previous month" className="iconbtn" onClick={() => step(-1)}>
            ‹
          </button>
          <span className="flex-1 text-center font-semibold">{monthName}</span>
          <button type="button" aria-label="Next month" className="iconbtn" onClick={() => step(1)}>
            ›
          </button>
        </div>
        <div className="mb-1.5 grid grid-cols-7 gap-1.5 text-center text-[12px] text-muted">
          {WEEKDAYS.map((d) => (
            <span key={d}>{d}</span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {Array.from({ length: pad }, (_, i) => (
            <span key={`p${i}`} />
          ))}
          {days.map((d) => (
            <div key={d} className="flex flex-col items-center gap-0.5">
              <DayDot habit={h} day={d} today={today} map={map} size={30} onClick={() => checkIn(h, d)} />
              <span className={`text-[10.5px] ${d === today ? "font-semibold text-accent" : "text-overlay"}`}>{Number(d.slice(8))}</span>
            </div>
          ))}
        </div>
        <p className="mt-2.5 text-[12px] text-overlay">Tap a day to check it in or out.</p>
      </div>
      <div className="mt-4 max-w-[520px]">
        <div className="mb-1 flex items-center">
          <span className="flex-1 font-semibold">Habit log · {new Date(y, m - 1, 1).toLocaleDateString("en-US", { month: "long" })}</span>
          <span className="text-[12.5px] text-muted">
            {log.filter((c) => c.done).length} check-in{log.filter((c) => c.done).length === 1 ? "" : "s"}
          </span>
        </div>
        {log.length === 0 && <p className="py-2 text-[13px] text-muted">Nothing checked in this month yet.</p>}
        {(allLog ? log : log.slice(0, 6)).map((c) => (
          <div key={c.day} className="flex min-h-8 items-center gap-2.5 border-b border-line-soft py-1 text-[13.5px]">
            <span className="w-5 text-center">{c.done ? (h.checkin_style === "icon" && !h.icon_path ? h.icon : "✓") : "·"}</span>
            <span className="w-[96px] shrink-0 text-muted">{new Date(`${c.day}T12:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}</span>
            <span className="min-w-0 flex-1">
              {h.goal_kind === "amount" ? `${fmtAmount(c.amount)} ${h.goal_unit}` : "Done"}
              {noteFor === c.day ? (
                <input
                  autoFocus
                  defaultValue={c.note}
                  aria-label="Note"
                  className="ml-2 h-7 w-[60%]"
                  onBlur={(e) => {
                    actions.setCheck(h.id, c.day, { amount: c.amount, done: c.done, note: e.target.value.slice(0, 500) }, checks);
                    setNoteFor(null);
                  }}
                  onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                />
              ) : (
                <button type="button" onClick={() => setNoteFor(c.day)} className="ml-1 text-muted hover:text-ink">
                  {c.note ? ` · ${c.note}` : <span className="text-overlay"> · add a note</span>}
                </button>
              )}
            </span>
          </div>
        ))}
        {!allLog && log.length > 6 && (
          <button type="button" className="btn link mt-1.5" onClick={() => setAllLog(true)}>
            Show all {log.length}
          </button>
        )}
      </div>
    </div>
  );
}

const EMOJIS = ["😊", "💧", "🏋️", "📖", "🐕", "🧘", "🏃", "🚶", "🥗", "🍎", "💤", "🦷", "💊", "🧹", "📝", "🎯", "💰", "🙏", "📵", "🎸", "🦌", "🏹", "🎣", "🛠️", "🌱", "☀️", "🌙", "❤️"];

/** Create habit / Edit habit. */
function HabitDialog({ habit, sections, onClose, onSaved }: { habit: Habit | null; sections: string[]; onClose: () => void; onSaved: (id: string) => void }) {
  const { habits, actions, me } = useFocus();
  const today = todayISO();
  const other = me === OWNER_ID ? NAME2 : NAME1;
  const [icon, setIcon] = useState(habit?.icon ?? "😊");
  const [iconPath, setIconPath] = useState<string | null>(habit?.icon_path ?? null);
  const [picker, setPicker] = useState(false);
  const [name, setName] = useState(habit?.name ?? "");
  const [frequency, setFrequency] = useState<Habit["frequency"]>(habit?.frequency ?? "daily");
  const [days, setDays] = useState<number[]>(habit?.days ?? [0, 1, 2, 3, 4, 5, 6]);
  const [perWeek, setPerWeek] = useState(habit?.per_week ?? 3);
  const [every, setEvery] = useState(habit?.every_days ?? 2);
  const [goal, setGoal] = useState({
    kind: habit?.goal_kind ?? ("all" as Habit["goal_kind"]),
    amount: habit?.goal_amount ?? 1,
    unit: habit?.goal_unit ?? "",
    mode: habit?.check_mode ?? ("auto" as Habit["check_mode"]),
    step: habit?.record_step ?? 1,
  });
  const [goalOpen, setGoalOpen] = useState(false);
  const [start, setStart] = useState(habit?.start_date ?? today);
  const [goalDays, setGoalDays] = useState<number | null>(habit?.goal_days ?? null);
  const [customDays, setCustomDays] = useState(![null, 7, 21, 30, 100, 365].includes(habit?.goal_days ?? null));
  const [section, setSection] = useState(habit?.section ?? "Others");
  const [newSection, setNewSection] = useState<string | null>(null);
  const [reminders, setReminders] = useState<string[]>(habit?.reminders ?? []);
  const [constant, setConstant] = useState(habit?.constant_reminder ?? false);
  const [shared, setShared] = useState(habit?.shared ?? false);
  const allSections = [...new Set([...SECTIONS, ...sections, section])];
  const ok = name.trim().length > 0 && (frequency !== "daily" || days.length > 0);
  const save = () => {
    const fields: Partial<Habit> & { name: string } = {
      name: name.trim().slice(0, 200),
      icon: icon || "😊",
      icon_path: iconPath,
      frequency,
      days: [...days].sort(),
      per_week: perWeek,
      every_days: every,
      goal_kind: goal.kind,
      goal_amount: goal.kind === "amount" ? Math.max(0.01, goal.amount) : 1,
      goal_unit: goal.kind === "amount" ? goal.unit.trim().slice(0, 30) : "",
      check_mode: goal.mode,
      record_step: Math.max(0.01, goal.step),
      start_date: start,
      goal_days: goalDays,
      section: (newSection?.trim() || section).slice(0, 40),
      reminders: [...new Set(reminders.filter(Boolean))].sort().slice(0, 10),
      constant_reminder: constant,
      shared,
    };
    if (habit) {
      void actions.updateHabit(habit.id, fields);
      onSaved(habit.id);
    } else {
      const row = actions.addHabit({ checkin_style: "icon", archived_at: null, ...fields }, habits);
      onSaved(row.id);
    }
    onClose();
  };
  const row = (label: string, inner: React.ReactNode, top = false) => (
    <div className={`grid grid-cols-[110px_1fr] gap-3 py-1.5 ${top ? "items-start" : "items-center"}`}>
      <span className={`text-muted ${top ? "pt-2" : ""}`}>{label}</span>
      {inner}
    </div>
  );
  const stepper = (value: number, set: (n: number) => void, min: number, max: number, suffix: string) => (
    <div className="flex items-center gap-2">
      <button type="button" className="iconbtn" aria-label="Less" onClick={() => set(Math.max(min, value - 1))}>
        −
      </button>
      <span className="min-w-6 text-center font-semibold">{value}</span>
      <button type="button" className="iconbtn" aria-label="More" onClick={() => set(Math.min(max, value + 1))}>
        +
      </button>
      <span className="text-muted">{suffix}</span>
    </div>
  );
  return (
    <Scrim onClose={onClose}>
      <div className="dialog" role="dialog" aria-label={habit ? "Edit habit" : "Create habit"}>
        <header>
          {habit ? "Edit habit" : "Create habit"}
          <span className="grow" />
          <button type="button" className="iconbtn" aria-label="Close" onClick={onClose}>
            ✕
          </button>
        </header>
        <div className="bodypad">
          <div className="relative flex gap-2">
            <button
              type="button"
              onClick={() => setPicker(!picker)}
              aria-label="Pick an icon, emoji or picture"
              title="Icon, emoji or upload a picture"
              className="flex size-11 shrink-0 items-center justify-center rounded-md border border-dashed border-line bg-well text-[22px]"
            >
              <HabitIcon habit={{ icon, icon_path: iconPath }} size={22} />
            </button>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Drink 100 oz of water" aria-label="Habit name" autoFocus className="h-11 min-w-0 flex-1 text-[15px]" />
            {picker && (
              <div className="absolute top-12 left-0 z-20 w-[300px] rounded-lg border border-line bg-panel p-2 shadow-pop">
                <div className="grid grid-cols-7 gap-1">
                  {EMOJIS.map((e) => (
                    <button
                      key={e}
                      type="button"
                      onClick={() => {
                        setIcon(e);
                        setIconPath(null);
                        setPicker(false);
                      }}
                      className="flex h-9 items-center justify-center rounded-sm text-[20px] hover:bg-surface"
                    >
                      {e}
                    </button>
                  ))}
                </div>
                <div className="mt-2 flex gap-1.5">
                  <input
                    placeholder="Or type one"
                    aria-label="Type an emoji"
                    className="h-8 min-w-0 flex-1"
                    onChange={(e) => {
                      if (e.target.value.trim()) {
                        setIcon(e.target.value.trim().slice(0, 8));
                        setIconPath(null);
                      }
                    }}
                  />
                  <label className="btn cursor-pointer">
                    Upload a picture
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        const path = await actions.uploadHabitIcon(f);
                        if (path) {
                          setIconPath(path);
                          setPicker(false);
                        }
                      }}
                    />
                  </label>
                </div>
              </div>
            )}
          </div>
          {row(
            "Frequency",
            <div className="flex flex-col gap-2">
              <Segmented
                options={[
                  { value: "daily", label: "Daily" },
                  { value: "weekly", label: "Weekly" },
                  { value: "interval", label: "Interval" },
                ]}
                value={frequency}
                onChange={setFrequency}
                className="self-start"
              />
              {frequency === "daily" && (
                <div className="flex gap-1.5">
                  {WEEKDAYS.map((d, i) => {
                    const on = days.includes(i);
                    return (
                      <button
                        key={d}
                        type="button"
                        aria-pressed={on}
                        aria-label={d}
                        onClick={() => setDays(on ? days.filter((x) => x !== i) : [...days, i])}
                        className={`flex size-9 items-center justify-center rounded-pill text-[12.5px] font-semibold ${on ? "bg-accent text-accent-ink" : "border border-line text-muted"}`}
                      >
                        {d[0]}
                      </button>
                    );
                  })}
                </div>
              )}
              {frequency === "weekly" && stepper(perWeek, setPerWeek, 1, 7, "times a week")}
              {frequency === "interval" && stepper(every, setEvery, 1, 365, every === 1 ? "day" : "days apart")}
            </div>,
            true,
          )}
          {row(
            "Goal",
            <button type="button" onClick={() => setGoalOpen(true)} className="flex h-9 items-center justify-between rounded-md border border-line-soft bg-well px-3 text-left">
              {goal.kind === "all" ? "Achieve it all" : `Reach a certain amount · ${fmtAmount(goal.amount)}${goal.unit ? ` ${goal.unit}` : ""} daily`}
              <span className="text-muted">▾</span>
            </button>,
          )}
          {row("Start date", <input type="date" value={start} onChange={(e) => setStart(e.target.value || today)} aria-label="Start date" className="h-9 justify-self-start" />)}
          {row(
            "Goal days",
            <div className="flex items-center gap-2">
              <select
                value={customDays ? "custom" : String(goalDays ?? "forever")}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === "custom") {
                    setCustomDays(true);
                    setGoalDays(goalDays ?? 60);
                  } else {
                    setCustomDays(false);
                    setGoalDays(v === "forever" ? null : Number(v));
                  }
                }}
                aria-label="Goal days"
                className="h-9"
              >
                <option value="forever">Forever</option>
                {[7, 21, 30, 100, 365].map((n) => (
                  <option key={n} value={n}>
                    {n} days
                  </option>
                ))}
                <option value="custom">Custom…</option>
              </select>
              {customDays && (
                <input type="number" min={1} max={3650} value={goalDays ?? 60} onChange={(e) => setGoalDays(Math.max(1, Math.min(3650, Number(e.target.value) || 1)))} aria-label="Custom goal days" className="h-9 w-24 text-center" />
              )}
            </div>,
          )}
          {row(
            "Section",
            newSection !== null ? (
              <div className="flex gap-1.5">
                <input value={newSection} onChange={(e) => setNewSection(e.target.value)} placeholder="Section name" aria-label="New section" autoFocus className="h-9 min-w-0 flex-1" />
                <button type="button" className="btn" onClick={() => setNewSection(null)}>
                  Cancel
                </button>
              </div>
            ) : (
              <select value={section} onChange={(e) => (e.target.value === "__add" ? setNewSection("") : setSection(e.target.value))} aria-label="Section" className="h-9 justify-self-start">
                {allSections.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
                <option value="__add">Add section…</option>
              </select>
            ),
          )}
          {row(
            "Reminders",
            <div className="flex flex-wrap items-center gap-1.5">
              {reminders.map((t, i) => (
                <span key={i} className="flex items-center gap-1 rounded-md border border-line-soft bg-well pr-1 pl-1">
                  <input
                    type="time"
                    value={t}
                    aria-label={`Reminder ${i + 1}`}
                    onChange={(e) => setReminders(reminders.map((x, j) => (j === i ? e.target.value : x)))}
                    className="bare h-8 w-[110px]"
                  />
                  <button type="button" aria-label="Remove reminder" className="text-overlay hover:text-err" onClick={() => setReminders(reminders.filter((_, j) => j !== i))}>
                    ✕
                  </button>
                </span>
              ))}
              {reminders.length < 10 && (
                <button type="button" className="iconbtn" aria-label="Add a reminder" onClick={() => setReminders([...reminders, reminders.length ? "12:00" : "07:00"])}>
                  +
                </button>
              )}
              <span className="text-[12px] text-overlay">Up to 10. Sent to your phone in the home-screen app.</span>
            </div>,
            true,
          )}
          {row(
            "Constant reminder",
            <div className="flex items-start gap-3">
              <Switch on={constant} onChange={setConstant} label="Constant reminder" />
              <span className="text-[12.5px] text-muted">Important things deserve more than one reminder. It keeps reminding you every 30 minutes until you check in.</span>
            </div>,
            true,
          )}
          {row(
            `Share with ${other}`,
            <div className="flex items-start gap-3">
              <Switch on={shared} onChange={setShared} label={`Share with ${other}`} />
              <span className="text-[12.5px] text-muted">{other} sees it and can check it in too. Only you can change it.</span>
            </div>,
            true,
          )}
        </div>
        <footer>
          <span className="grow" />
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn primary" disabled={!ok} onClick={save}>
            OK
          </button>
        </footer>
      </div>
      {goalOpen && <GoalDialog value={goal} onClose={() => setGoalOpen(false)} onSave={(g) => setGoal(g)} />}
    </Scrim>
  );
}

type Goal = { kind: Habit["goal_kind"]; amount: number; unit: string; mode: Habit["check_mode"]; step: number };

function GoalDialog({ value, onClose, onSave }: { value: Goal; onClose: () => void; onSave: (g: Goal) => void }) {
  const [g, setG] = useState(value);
  const radio = (kind: Goal["kind"], label: string) => (
    <label className="flex h-9 cursor-pointer items-center gap-2.5">
      <input type="radio" name="goal" checked={g.kind === kind} onChange={() => setG({ ...g, kind })} />
      {label}
    </label>
  );
  return (
    <Scrim onClose={onClose}>
      <div className="dialog narrow" role="dialog" aria-label="Goal">
        <header>
          Goal<span className="grow" />
          <button type="button" className="iconbtn" aria-label="Close" onClick={onClose}>
            ✕
          </button>
        </header>
        <div className="bodypad">
          {radio("all", "Achieve it all")}
          {radio("amount", "Reach a certain amount")}
          {g.kind === "amount" && (
            <div className="ml-7 flex flex-col gap-2.5 py-2">
              <div className="flex items-center gap-2">
                <span className="text-muted">Daily</span>
                <input type="number" min={0} value={g.amount} onChange={(e) => setG({ ...g, amount: Number(e.target.value) || 0 })} aria-label="Amount" className="h-9 w-20 text-center" />
                <input value={g.unit} onChange={(e) => setG({ ...g, unit: e.target.value.slice(0, 30) })} placeholder="Count" aria-label="Unit" className="h-9 w-24" />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="w-[110px] text-muted">When checking</span>
                <Segmented
                  options={[
                    { value: "auto", label: "Auto" },
                    { value: "manual", label: "Manual" },
                    { value: "all", label: "Complete all" },
                  ]}
                  value={g.mode}
                  onChange={(mode) => setG({ ...g, mode })}
                />
              </div>
              {g.mode === "auto" && (
                <div className="flex items-center gap-2">
                  <span className="w-[110px] text-muted">Record ({g.unit || "count"})</span>
                  <button type="button" className="iconbtn" aria-label="Less" onClick={() => setG({ ...g, step: Math.max(1, g.step - 1) })}>
                    −
                  </button>
                  <input type="number" min={0} value={g.step} onChange={(e) => setG({ ...g, step: Number(e.target.value) || 1 })} aria-label="Record amount" className="h-9 w-16 text-center" />
                  <button type="button" className="iconbtn" aria-label="More" onClick={() => setG({ ...g, step: g.step + 1 })}>
                    +
                  </button>
                </div>
              )}
              <p className="hint">
                Auto: each tap adds {fmtAmount(g.step)} and it checks in at {fmtAmount(g.amount)}. Manual: type what you did. Complete all: one tap fills it.
              </p>
            </div>
          )}
        </div>
        <footer>
          <span className="grow" />
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn primary"
            disabled={g.kind === "amount" && !(g.amount > 0)}
            onClick={() => {
              onSave(g);
              onClose();
            }}
          >
            OK
          </button>
        </footer>
      </div>
    </Scrim>
  );
}

function HabitSettings({ onClose }: { onClose: () => void }) {
  const [inToday, setInToday] = useDeviceFlag(HABITS_IN_TODAY, true);
  const [sortStatus, setSortStatus] = useDeviceFlag(HABITS_SORT_STATUS, false);
  return (
    <Scrim onClose={onClose}>
      <div className="dialog narrow" role="dialog" aria-label="Habit settings">
        <header>
          Habit settings<span className="grow" />
          <button type="button" className="iconbtn" aria-label="Close" onClick={onClose}>
            ✕
          </button>
        </header>
        <div className="bodypad">
          <div className="field">
            <span className="flabel">
              Show in Today and Next 7 days
              <div className="hint">Today&apos;s habits show on your Today and Upcoming lists so you can check them in there.</div>
            </span>
            <Switch on={inToday} onChange={setInToday} label="Show in Today and Next 7 days" />
          </div>
          <div className="field">
            <span className="flabel">
              Sort by check-in status
              <div className="hint">If enabled, unchecked habits will be shown on top of the list.</div>
            </span>
            <Switch on={sortStatus} onChange={setSortStatus} label="Sort by check-in status" />
          </div>
          <p className="hint mt-2">These are saved on this device.</p>
        </div>
        <footer>
          <span className="grow" />
          <button type="button" className="btn primary" onClick={onClose}>
            Done
          </button>
        </footer>
      </div>
    </Scrim>
  );
}

/** Export: every habit and check-in as a spreadsheet file (CSV). */
function exportCsv(habits: Habit[], checks: HabitCheck[]) {
  const q = (v: unknown) => {
    const s = String(v ?? "");
    const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const name = new Map(habits.map((h) => [h.id, h.name]));
  const lines = [
    ["Habit", "Day", "Done", "Amount", "Unit", "Note"].join(","),
    ...checks
      .filter((c) => name.has(c.habit_id))
      .sort((a, b) => a.day.localeCompare(b.day))
      .map((c) => {
        const h = habits.find((x) => x.id === c.habit_id)!;
        return [q(h.name), c.day, c.done ? "yes" : "no", c.amount, q(h.goal_unit), q(c.note)].join(",");
      }),
  ];
  const blob = new Blob([lines.join("\n")], { type: "text/csv" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `habits-${todayISO()}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

