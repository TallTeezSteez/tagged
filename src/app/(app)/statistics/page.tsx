"use client";

// Statistics:
// Overview | Tasks | Focus for this week, last week, this month, last month or this year.
// Projects and Area to-dos count by the day they were finished; Upkeep by its last done day;
// focus from the Focus record; habits by their check-ins; chores by their checks (2026-11-14).
import { P1, P2, NAME1, NAME2 } from "@/lib/people";
import { useMemo, useState } from "react";
import { Glyph } from "@/components/app-rail";
import { BackPill } from "@/components/ios";
import { Segmented } from "@/components/segmented";
import { useStore } from "@/lib/store";
import { duration, recordMinutes, useFocusMaybe } from "@/lib/focus";
import { checkMap, isDone, isScheduled, shiftDay, streak } from "@/lib/habits-math";
import { toISO, todayISO } from "@/lib/dates";
import { choreCounts } from "@/lib/chores";
import { priorityRank } from "@/lib/types";

type Period = "week" | "lastweek" | "month" | "lastmonth" | "year";
const PERIODS: { value: Period; label: string }[] = [
  { value: "week", label: "This week" },
  { value: "lastweek", label: "Last week" },
  { value: "month", label: "This month" },
  { value: "lastmonth", label: "Last month" },
  { value: "year", label: "This year" },
];

function range(p: Period, today: string): [string, string] {
  const d = new Date(`${today}T12:00:00`);
  const mon = shiftDay(today, -((d.getDay() + 6) % 7));
  if (p === "week") return [mon, shiftDay(mon, 6)];
  if (p === "lastweek") return [shiftDay(mon, -7), shiftDay(mon, -1)];
  if (p === "month") return [`${today.slice(0, 7)}-01`, today];
  if (p === "lastmonth") {
    const m = new Date(d.getFullYear(), d.getMonth() - 1, 1);
    const last = new Date(d.getFullYear(), d.getMonth(), 0);
    return [toISO(m), toISO(last)];
  }
  return [`${today.slice(0, 4)}-01-01`, today];
}
const dayOf = (ts: string | null | undefined) => (ts ? toISO(new Date(ts)) : "");

export default function StatisticsPage() {
  const { cards, todos, maintenance, folders, chores, choreChecks } = useStore();
  const focus = useFocusMaybe();
  const [tab, setTab] = useState<"overview" | "tasks" | "focus">("overview");
  const [period, setPeriod] = useState<Period>("week");
  const today = todayISO();
  const [from, to] = range(period, today);
  const inRange = (day: string) => day >= from && day <= to;

  const s = useMemo(() => {
    const doneCards = cards.filter((c) => c.completed_at && inRange(dayOf(c.completed_at)));
    const doneTodos = todos.filter((t) => t.done && t.completed_at && inRange(dayOf(t.completed_at)));
    const upkeep = maintenance.filter((m) => m.last_done && inRange(m.last_done));
    const lateCards = cards.filter((c) => !c.archived_at && c.status !== "done" && c.due_date && c.due_date < today);
    const lateUpkeep = maintenance.filter((m) => m.next_due && m.next_due < today);
    const records = focus?.ready ? focus.records.filter((r) => r.owner === focus.me && inRange(dayOf(r.started_at))) : [];
    const habits = focus?.ready ? focus.habits.filter((h) => !h.archived_at) : [];
    const map = checkMap(focus?.checks ?? []);
    let due = 0;
    let kept = 0;
    for (let d = from; d <= to && d <= today; d = shiftDay(d, 1))
      for (const h of habits)
        if (isScheduled(h, d) && h.frequency !== "weekly") {
          due++;
          if (isDone(map, h.id, d)) kept++;
        }
    const bestHabit = habits.reduce((n, h) => Math.max(n, streak(h, map, today)), 0);
    // Days in a row with something done (a project, a to-do, Upkeep, a habit or a focus).
    const active = new Set<string>([
      ...cards.map((c) => dayOf(c.completed_at)),
      ...todos.filter((t) => t.done).map((t) => dayOf(t.completed_at)),
      ...maintenance.map((m) => m.last_done ?? ""),
      ...(focus?.checks ?? []).filter((c) => c.done).map((c) => c.day),
      ...(focus?.records ?? []).map((r) => dayOf(r.started_at)),
      ...choreChecks.map((k) => k.done_on),
    ]);
    let dayStreak = 0;
    for (let d = active.has(today) ? today : shiftDay(today, -1); active.has(d); d = shiftDay(d, -1)) dayStreak++;
    // Chores up to today in the range: all of them, and each person's (theirs and Both).
    const end = to < today ? to : today;
    const choreAll = choreCounts(chores, choreChecks, from, end, today);
    const choreW = choreCounts(chores, choreChecks, from, end, today, P1);
    const choreJ = choreCounts(chores, choreChecks, from, end, today, P2);
    return { doneCards, doneTodos, upkeep, lateCards, lateUpkeep, records, due, kept, bestHabit, dayStreak, habits, choreAll, choreW, choreJ };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cards, todos, maintenance, chores, choreChecks, focus, from, to, today]);

  // The bars: each day for a week or month, each month for the year.
  const byMonth = period === "year";
  const buckets: { key: string; label: string }[] = [];
  if (byMonth) for (let m = 1; m <= Number(today.slice(5, 7)); m++) buckets.push({ key: `${today.slice(0, 4)}-${String(m).padStart(2, "0")}`, label: new Date(Number(today.slice(0, 4)), m - 1, 1).toLocaleDateString("en-US", { month: "short" }) });
  else
    for (let d = from; d <= to; d = shiftDay(d, 1))
      buckets.push({ key: d, label: to.slice(0, 7) === from.slice(0, 7) && period !== "week" && period !== "lastweek" ? String(Number(d.slice(8))) : new Date(`${d}T12:00`).toLocaleDateString("en-US", { weekday: "short" }) });
  const bucketOf = (day: string) => (byMonth ? day.slice(0, 7) : day);
  const doneDays = [...s.doneCards.map((c) => dayOf(c.completed_at)), ...s.doneTodos.map((t) => dayOf(t.completed_at))];
  const doneBars = buckets.map((b) => doneDays.filter((d) => bucketOf(d) === b.key).length);
  const focusBars = buckets.map((b) => Math.round(s.records.filter((r) => bucketOf(dayOf(r.started_at)) === b.key).reduce((n, r) => n + recordMinutes(r), 0)));
  const pomos = s.records.reduce((n, r) => n + r.pomos, 0);
  const focusMin = s.records.reduce((n, r) => n + recordMinutes(r), 0);
  const doneTotal = s.doneCards.length + s.doneTodos.length;

  const areaRows = [
    ...folders.map((f) => ({ name: `${f.emoji ? `${f.emoji} ` : ""}${f.name}`, n: s.doneCards.filter((c) => c.folder_id === f.id).length + s.doneTodos.filter((t) => t.folder_id === f.id).length })),
    { name: "🔧 Upkeep", n: s.upkeep.length },
    { name: "No Area", n: s.doneCards.filter((c) => !c.folder_id).length },
  ].filter((r) => r.n > 0);
  const areaMax = Math.max(1, ...areaRows.map((r) => r.n));

  const tile = (num: React.ReactNode, label: string, tone: string, sub = "") => (
    <div className="rounded-xl bg-surface px-4 py-3.5">
      <div className={`text-[28px] font-semibold tabular-nums ${tone}`}>{num}</div>
      <div className="font-medium">{label}</div>
      {sub && <div className="text-[12.5px] text-muted">{sub}</div>}
    </div>
  );
  const bars = (values: number[], fmt: (n: number) => string, tone: string) => {
    const max = Math.max(1, ...values);
    return (
      <div className="flex h-[200px] items-end gap-1">
        {values.map((v, i) => (
          <div key={buckets[i].key} className="flex min-w-0 flex-1 flex-col items-center gap-1.5" title={`${buckets[i].label}: ${fmt(v)}`}>
            <span className="text-[11px] text-overlay">{v ? fmt(v) : ""}</span>
            <div className={`w-full max-w-7 rounded-t-sm ${tone}`} style={{ height: `${(v / max) * 150}px`, minHeight: v ? 3 : 0 }} />
            <span className="truncate text-[11px] text-muted">{buckets[i].label}</span>
          </div>
        ))}
      </div>
    );
  };
  const card = (title: string, children: React.ReactNode) => (
    <div className="rounded-xl bg-surface p-4">
      <div className="mb-3 font-semibold">{title}</div>
      {children}
    </div>
  );
  const finished = [...s.doneCards].sort((a, b) => (b.completed_at ?? "").localeCompare(a.completed_at ?? ""));

  return (
    <div className="min-h-[calc(100dvh-env(safe-area-inset-top))] w-full">
      <main className="mx-auto w-full max-w-[1320px] px-4 pt-3 pb-28 md:px-6 md:pt-8 lg:pr-12 lg:pl-[102px]">
        <div className="flex h-11 items-center lg:hidden">
          <BackPill href="/menu" label="Menu" />
        </div>
        <div className="flex flex-wrap items-center gap-2.5 px-1">
          <span className="text-blue">
            <Glyph name="stats" className="size-7" />
          </span>
          <h1 className="min-w-0 flex-1 text-[28px] leading-9 font-semibold">Statistics</h1>
          <select value={period} onChange={(e) => setPeriod(e.target.value as Period)} aria-label="Period" className="h-9">
            {PERIODS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </div>
        <Segmented
          options={[
            { value: "overview", label: "Overview" },
            { value: "tasks", label: "Tasks" },
            { value: "focus", label: "Focus" },
          ]}
          value={tab}
          onChange={setTab}
          className="mt-4 inline-flex"
        />

        {tab === "overview" && (
          <>
            <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
              {tile(doneTotal, "Done", "text-green", "Projects and Area to-dos")}
              {tile(s.lateCards.length + s.lateUpkeep.length, "Late right now", "text-red", `${s.lateCards.length} ${s.lateCards.length === 1 ? "project" : "projects"} · ${s.lateUpkeep.length} Upkeep`)}
              {focus?.ready && tile(`🍅 ${pomos}`, "Focus sessions", "text-red", `${duration(focusMin)} focused`)}
              {focus?.ready && s.habits.length > 0 && tile(s.due ? `${Math.round((s.kept / s.due) * 100)}%` : "–", "Habits kept", "text-teal", s.bestHabit ? `Best streak going ${s.bestHabit} days` : "")}
              {chores.length > 0 &&
                tile(s.choreAll.planned ? `${s.choreAll.done}/${s.choreAll.planned}` : "–", "Chores done", "text-mauve", s.choreAll.missed ? `${s.choreAll.missed} missed` : "None missed")}
              {tile(s.dayStreak, "Day streak", "text-peach", "Days in a row with something done")}
            </div>
            <div className="mt-4 grid gap-4 lg:grid-cols-[1.2fr_1fr]">
              {card(byMonth ? "Done each month" : "Done each day", bars(doneBars, String, "bg-accent"))}
              {card(
                "By Area",
                areaRows.length ? (
                  <div className="flex flex-col gap-1">
                    {areaRows.map((r) => (
                      <div key={r.name} className="grid grid-cols-[150px_1fr_60px] items-center gap-3">
                        <span className="truncate">{r.name}</span>
                        <div className="h-2 rounded-pill bg-well">
                          <div className="h-full rounded-pill bg-blue" style={{ width: `${(r.n / areaMax) * 100}%` }} />
                        </div>
                        <span className="text-right text-[13px] text-muted">{r.n} done</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-muted">Nothing finished yet.</p>
                ),
              )}
            </div>
            <div className={`mt-4 grid gap-4 md:grid-cols-2 ${chores.length ? "xl:grid-cols-3" : ""}`}>
              {card(
                "Finished projects",
                finished.length ? (
                  <p className="text-[13.5px] text-muted">
                    {finished
                      .slice(0, 12)
                      .map((c) => `${c.title} · ${new Date(c.completed_at!).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`)
                      .join("  ·  ")}
                  </p>
                ) : (
                  <p className="text-muted">None finished yet.</p>
                ),
              )}
              {card("Upkeep", <p className="text-[13.5px] text-muted">{s.upkeep.length} Upkeep items checked off ({s.lateUpkeep.length} late right now).</p>)}
              {chores.length > 0 &&
                card(
                  "Chores",
                  <div className="flex flex-col gap-2">
                    {([
                      [NAME1, s.choreW, "bg-[var(--person1-avatar)]"],
                      [NAME2, s.choreJ, "bg-[var(--person2-avatar)]"],
                    ] as const).map(([name, c, tone]) => (
                      <div key={name} className="grid grid-cols-[60px_1fr_70px] items-center gap-3">
                        <span>{name}</span>
                        <div className="h-2 rounded-pill bg-well">
                          <div className={`h-full rounded-pill ${tone}`} style={{ width: `${c.planned ? (c.done / c.planned) * 100 : 0}%` }} />
                        </div>
                        <span className="text-right text-[13px] text-muted">
                          {c.done} of {c.planned}
                        </span>
                      </div>
                    ))}
                    <p className="text-[12.5px] text-muted">Their own chores and the ones for Both, up to today.</p>
                  </div>,
                )}
            </div>
          </>
        )}

        {tab === "tasks" && (
          <>
            <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
              {tile(s.doneCards.length, "Projects finished", "text-green")}
              {tile(s.doneTodos.length, "To-dos done", "text-green")}
              {tile(s.lateCards.length, "Projects late", "text-red")}
              {tile((doneTotal / Math.max(1, buckets.length)).toFixed(1), byMonth ? "Done a month" : "Done a day", "text-blue", "On average")}
            </div>
            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              {card(byMonth ? "Done each month" : "Done each day", bars(doneBars, String, "bg-accent"))}
              {card(
                "Late right now",
                s.lateCards.length ? (
                  <div className="flex flex-col">
                    {[...s.lateCards]
                      .sort((a, b) => priorityRank(a) - priorityRank(b) || (a.due_date ?? "").localeCompare(b.due_date ?? ""))
                      .slice(0, 12)
                      .map((c) => (
                        <div key={c.id} className="flex items-center gap-2 border-b border-line-soft py-1.5 text-[14px]">
                          <span className="min-w-0 flex-1 truncate">{c.title}</span>
                          <span className="text-[12.5px] text-err">due {new Date(`${c.due_date}T12:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>
                        </div>
                      ))}
                  </div>
                ) : (
                  <p className="text-muted">Nothing late. 🎉</p>
                ),
              )}
            </div>
            <div className="mt-4">
              {card(
                "Finished",
                doneTotal ? (
                  <div className="flex flex-col">
                    {[
                      ...s.doneCards.map((c) => ({ id: c.id, title: c.title, at: c.completed_at!, kind: "Project" })),
                      ...s.doneTodos.map((t) => ({ id: t.id, title: t.title, at: t.completed_at!, kind: "To-do" })),
                    ]
                      .sort((a, b) => b.at.localeCompare(a.at))
                      .slice(0, 40)
                      .map((x) => (
                        <div key={x.id} className="flex items-center gap-2 border-b border-line-soft py-1.5 text-[14px]">
                          <span className="text-green">✓</span>
                          <span className="min-w-0 flex-1 truncate">{x.title}</span>
                          <span className="text-[12px] text-overlay">{x.kind}</span>
                          <span className="w-[70px] text-right text-[12.5px] text-muted">{new Date(x.at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>
                        </div>
                      ))}
                  </div>
                ) : (
                  <p className="text-muted">Nothing finished yet.</p>
                ),
              )}
            </div>
          </>
        )}

        {tab === "focus" &&
          (!focus?.ready ? (
            <p className="mt-6 text-muted">Focus numbers show once the Pomodoro is set up.</p>
          ) : (
            <>
              <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
                {tile(`🍅 ${pomos}`, "Pomos", "text-red")}
                {tile(duration(focusMin), "Focus time", "text-red")}
                {tile(s.records.length, "Sessions", "text-blue")}
                {tile(duration(focusMin / Math.max(1, buckets.length)), byMonth ? "A month" : "A day", "text-blue", "On average")}
              </div>
              <div className="mt-4 grid gap-4 lg:grid-cols-[1.2fr_1fr]">
                {card(byMonth ? "Focus each month" : "Focus each day", bars(focusBars, (n) => duration(n), "bg-red"))}
                {card(
                  "What you focused on",
                  (() => {
                    const by = new Map<string, number>();
                    for (const r of s.records) by.set(r.task_title || "No task", (by.get(r.task_title || "No task") ?? 0) + recordMinutes(r));
                    const rows = [...by].sort((a, b) => b[1] - a[1]).slice(0, 10);
                    const max = Math.max(1, ...rows.map((r) => r[1]));
                    return rows.length ? (
                      <div className="flex flex-col gap-1">
                        {rows.map(([t, m]) => (
                          <div key={t} className="grid grid-cols-[150px_1fr_64px] items-center gap-3">
                            <span className="truncate">{t}</span>
                            <div className="h-2 rounded-pill bg-well">
                              <div className="h-full rounded-pill bg-red" style={{ width: `${(m / max) * 100}%` }} />
                            </div>
                            <span className="text-right text-[13px] text-muted">{duration(m)}</span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-muted">No focus sessions yet.</p>
                    );
                  })(),
                )}
              </div>
            </>
          ))}
      </main>
    </div>
  );
}
