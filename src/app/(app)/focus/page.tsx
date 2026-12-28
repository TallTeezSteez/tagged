"use client";

// Pomodoro: a Pomo | Stopwatch timer on
// the left, and on the right the Overview (today's and total Pomos and focus time) and the
// Focus record, with + to add one by hand. The timer lives in FocusProvider (src/lib/focus.tsx),
// so it keeps running on other pages; a finished focus saves a record on its own.
import { useState } from "react";
import { FocusPage, TaskPicker } from "@/components/focus/parts";
import { Scrim } from "@/components/scrim";
import { Segmented } from "@/components/segmented";
import { useUndoToast } from "@/components/undo-toast";
import { clock, duration, recordMinutes, useFocus, type FocusRecord, type FocusTask, type Phase } from "@/lib/focus";
import { toISO, todayISO } from "@/lib/dates";

const PHASE_LABEL: Record<Phase, string> = { focus: "Focus", short: "Short break", long: "Long break" };

export default function PomodoroPage() {
  return (
    <FocusPage icon="pomodoro" tone="text-red" title="Pomodoro" right={<ModeSwitch />}>
      <Pomodoro />
    </FocusPage>
  );
}

function ModeSwitch() {
  const { pomo } = useFocus();
  return (
    <Segmented
      options={[
        { value: "pomo", label: "Pomo" },
        { value: "stopwatch", label: "Stopwatch" },
        { value: "timer", label: "Timer" },
      ]}
      value={pomo.timer.mode}
      onChange={(m) => pomo.setMode(m)}
      className={pomo.running ? "pointer-events-none opacity-60" : ""}
    />
  );
}

function Pomodoro() {
  const { pomo } = useFocus();
  const { timer, shown, running } = pomo;
  const [editTimes, setEditTimes] = useState(false);
  const [toast, showToast] = useUndoToast("bottom-[calc(var(--tabbar)+1.5rem)] lg:bottom-[68px]");
  const total = timer.mode === "pomo" ? timer.minutes[timer.phase] * 60_000 : timer.mode === "timer" ? timer.timerMinutes * 60_000 : 60 * 60_000;
  const frac = timer.mode === "stopwatch" ? (shown % total) / total : 1 - shown / total;
  const R = 146;
  const C = 2 * Math.PI * R;
  const ringTone = timer.mode === "timer" ? "var(--blue)" : timer.phase === "focus" ? "var(--red)" : "var(--green)";

  return (
    <div className="mt-2 flex flex-col gap-10 lg:flex-row lg:items-start">
      <section className="flex min-w-0 flex-1 flex-col items-center pt-4">
        {timer.mode === "pomo" && (
          <div className="flex flex-wrap justify-center gap-1.5 text-[13px]">
            {(["focus", "short", "long"] as const).map((p) => (
              <button
                key={p}
                type="button"
                disabled={running}
                onClick={() => pomo.setPhase(p)}
                className={`rounded-pill px-3 py-1 font-semibold ${timer.phase === p ? "bg-accent-soft text-accent" : "text-muted hover:text-ink"}`}
              >
                {PHASE_LABEL[p]} {timer.minutes[p]}
              </button>
            ))}
            {!running && (
              <button type="button" onClick={() => setEditTimes(!editTimes)} className="rounded-pill px-3 py-1 text-overlay hover:text-ink">
                {editTimes ? "Done" : "Times…"}
              </button>
            )}
          </div>
        )}
        {timer.mode === "timer" && (
          <div className="flex flex-wrap items-center justify-center gap-1.5 text-[13px]">
            {[5, 10, 15, 20, 30, 45, 60].map((m) => (
              <button
                key={m}
                type="button"
                disabled={running}
                onClick={() => pomo.setTimerMinutes(m)}
                className={`rounded-pill px-3 py-1 font-semibold ${timer.timerMinutes === m ? "bg-accent-soft text-accent" : "text-muted hover:text-ink"}`}
              >
                {m < 60 ? `${m} min` : "1 hr"}
              </button>
            ))}
            <label className="flex items-center gap-1.5 text-muted">
              <input
                type="number"
                min={1}
                max={600}
                disabled={running}
                value={timer.timerMinutes}
                onChange={(e) => pomo.setTimerMinutes(Math.max(1, Math.min(600, Number(e.target.value) || 1)))}
                aria-label="Timer minutes"
                className="h-8 w-16 text-center"
              />
              min
            </label>
          </div>
        )}
        {editTimes && timer.mode === "pomo" && (
          <div className="mt-3 flex flex-wrap justify-center gap-3 text-[13px] text-muted">
            {(["focus", "short", "long"] as const).map((p) => (
              <label key={p} className="flex items-center gap-1.5">
                {PHASE_LABEL[p]}
                <input
                  type="number"
                  min={1}
                  max={180}
                  value={timer.minutes[p]}
                  onChange={(e) => {
                    const n = Math.max(1, Math.min(180, Number(e.target.value) || 1));
                    pomo.setMinutes({ ...timer.minutes, [p]: n });
                  }}
                  className="h-8 w-16 text-center"
                />
                min
              </label>
            ))}
          </div>
        )}
        <div className="relative mt-6 size-[280px] sm:size-[320px]">
          <svg viewBox="0 0 320 320" className="size-full" aria-hidden>
            <circle cx="160" cy="160" r={R} fill="none" stroke="var(--well)" strokeWidth="12" />
            <circle
              cx="160"
              cy="160"
              r={R}
              fill="none"
              stroke={ringTone}
              strokeWidth="12"
              strokeLinecap="round"
              strokeDasharray={C}
              strokeDashoffset={C * (1 - Math.max(0, Math.min(1, frac)))}
              transform="rotate(-90 160 160)"
              style={{ transition: "stroke-dashoffset 0.5s linear" }}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <div className="text-[56px] font-semibold tabular-nums sm:text-[64px]" aria-live="off">
              {clock(shown)}
            </div>
            <div className="mt-1 text-muted">
              {timer.mode === "stopwatch" ? "Stopwatch" : timer.mode === "timer" ? "Timer" : timer.phase === "focus" ? `Focus ${(timer.round % 4) + 1} of 4` : PHASE_LABEL[timer.phase]}
            </div>
          </div>
        </div>
        <div className="mt-6 flex w-full max-w-[460px] items-center gap-2">
          <span className="shrink-0 text-muted">Working on</span>
          <div className="min-w-0 flex-1">
            <TaskPicker value={timer.task} onPick={pomo.setTask} compact />
          </div>
        </div>
        <div className="mt-7 flex items-center gap-3.5">
          {timer.mode !== "stopwatch" ? (
            <>
              <button type="button" aria-label="Reset" title="Reset" onClick={pomo.reset} className="flex size-11 items-center justify-center rounded-pill border border-line-soft bg-well hover:text-ink">
                <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden>
                  <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                  <path d="M3 3v5h5" />
                </svg>
              </button>
              <button type="button" onClick={running ? pomo.pause : pomo.start} className="btn primary h-12 min-w-36 rounded-pill px-9 text-[16px]">
                {running ? "Pause" : shown < total && timer.startedAt ? "Resume" : "Start"}
              </button>
              {timer.mode === "pomo" && (
              <button type="button" aria-label="Skip" title={timer.phase === "focus" ? "Skip to the break" : "Skip the break"} onClick={pomo.skip} className="flex size-11 items-center justify-center rounded-pill border border-line-soft bg-well hover:text-ink">
                <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" aria-hidden>
                  <path d="M5 4v16l10-8zM19 5v14" />
                </svg>
              </button>
              )}
            </>
          ) : (
            <>
              <button type="button" onClick={running ? pomo.pause : pomo.start} className="btn primary h-12 min-w-36 rounded-pill px-9 text-[16px]">
                {running ? "Pause" : shown > 0 ? "Resume" : "Start"}
              </button>
              {shown > 0 && (
                <button type="button" onClick={pomo.finish} className="btn h-12 rounded-pill px-7 text-[16px]">
                  Finish
                </button>
              )}
            </>
          )}
        </div>
        <p className="mt-6 max-w-[420px] text-center text-[12.5px] text-overlay">
          {timer.mode === "pomo" ? "A finished focus saves itself to your Focus record. The timer keeps going on other pages." : timer.mode === "timer" ? "A plain countdown: it chimes when it's done and keeps going on other pages. It isn't saved to your Focus record." : "Finish saves what you counted to your Focus record (a minute or more)."}
        </p>
      </section>
      <FocusPane onToast={showToast} />
      {toast}
    </div>
  );
}

function dayLabel(day: string) {
  const today = todayISO();
  const y = new Date();
  y.setDate(y.getDate() - 1);
  if (day === today) return "Today";
  if (day === toISO(y)) return "Yesterday";
  return new Date(`${day}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}
const timeOf = (ts: string) => new Date(ts).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

/** Overview and Focus record. */
function FocusPane({ onToast }: { onToast: (label: string, undo: () => void) => void }) {
  const { records, actions, me } = useFocus();
  const [adding, setAdding] = useState(false);
  const [shown, setShown] = useState(30);
  const mine = records.filter((r) => r.owner === me);
  const today = todayISO();
  const todays = mine.filter((r) => toISO(new Date(r.started_at)) === today);
  const pomos = (rs: FocusRecord[]) => rs.reduce((n, r) => n + r.pomos, 0);
  const mins = (rs: FocusRecord[]) => rs.reduce((n, r) => n + recordMinutes(r), 0);
  const tile = (label: string, value: string) => (
    <div className="rounded-lg bg-surface px-3.5 py-3">
      <div className="text-[12px] text-muted">{label}</div>
      <div className="mt-0.5 text-[20px] font-semibold tabular-nums">{value}</div>
    </div>
  );
  const groups = new Map<string, FocusRecord[]>();
  for (const r of mine.slice(0, shown)) {
    const d = toISO(new Date(r.started_at));
    groups.set(d, [...(groups.get(d) ?? []), r]);
  }
  return (
    <aside aria-label="Focus overview" className="w-full shrink-0 lg:sticky lg:top-6 lg:w-[340px] lg:border-l lg:border-line-soft lg:pl-6">
      <div className="mb-3 text-[16px] font-semibold">Overview</div>
      <div className="grid grid-cols-2 gap-2.5">
        {tile("Today's Pomo", String(pomos(todays)))}
        {tile("Today's focus", duration(mins(todays)))}
        {tile("Total Pomo", String(pomos(mine)))}
        {tile("Total focus duration", duration(mins(mine)))}
      </div>
      <div className="mt-6 mb-1 flex items-center">
        <span className="flex-1 text-[16px] font-semibold">Focus record</span>
        <button type="button" aria-label="Add focus record" title="Add focus record" onClick={() => setAdding(true)} className="iconbtn">
          +
        </button>
      </div>
      {mine.length === 0 && <p className="py-3 text-[13px] text-muted">Finished focus sessions show here.</p>}
      {[...groups].map(([day, rs]) => (
        <div key={day}>
          <div className="mt-3 text-[12px] font-semibold tracking-wide text-muted uppercase">{dayLabel(day)}</div>
          {rs.map((r) => (
            <div key={r.id} className="group flex gap-2.5 border-b border-line-soft py-2.5">
              <span className="text-[15px]" aria-hidden>
                {r.kind === "pomo" ? "🍅" : "⏱"}
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{r.task_title || (r.kind === "pomo" ? "Focus" : "Stopwatch")}</div>
                <div className="text-[12.5px] text-muted">
                  {timeOf(r.started_at)} – {timeOf(r.ended_at)}
                  {r.kind === "pomo" && r.pomos > 1 ? ` · ${r.pomos} Pomos` : ""}
                </div>
                {r.note && <div className="mt-0.5 text-[12.5px] text-muted">{r.note}</div>}
              </div>
              <span className="text-[13px] whitespace-nowrap text-muted">{duration(recordMinutes(r))}</span>
              <button
                type="button"
                aria-label="Delete this record"
                title="Delete"
                onClick={() => onToast("Focus record deleted", actions.deleteRecord(r))}
                className="text-overlay opacity-0 group-hover:opacity-100 hover:text-err focus:opacity-100"
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      ))}
      {mine.length > shown && (
        <button type="button" onClick={() => setShown(shown + 50)} className="btn link mt-2">
          Show more
        </button>
      )}
      {adding && <AddRecordDialog onClose={() => setAdding(false)} />}
    </aside>
  );
}

function hhmm(d: Date) {
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** Add focus record: task, start and end, Pomo or Stopwatch, how many Pomos, a note. */
function AddRecordDialog({ onClose }: { onClose: () => void }) {
  const { actions } = useFocus();
  const end0 = new Date();
  const start0 = new Date(end0.getTime() - 25 * 60_000);
  const [task, setTask] = useState<FocusTask>({ kind: "none", id: null, title: "" });
  const [startDay, setStartDay] = useState(toISO(start0));
  const [startTime, setStartTime] = useState(hhmm(start0));
  const [endDay, setEndDay] = useState(toISO(end0));
  const [endTime, setEndTime] = useState(hhmm(end0));
  const [kind, setKind] = useState<"pomo" | "stopwatch">("pomo");
  const [pomos, setPomos] = useState(1);
  const [note, setNote] = useState("");
  const start = new Date(`${startDay}T${startTime}`);
  const end = new Date(`${endDay}T${endTime}`);
  const minutes = (end.getTime() - start.getTime()) / 60_000;
  const ok = Number.isFinite(minutes) && minutes >= 1 && minutes <= 24 * 60;
  const row = (label: string, inner: React.ReactNode) => (
    <div className="grid grid-cols-[100px_1fr] items-center gap-3 py-1.5">
      <span className="text-muted">{label}</span>
      {inner}
    </div>
  );
  return (
    <Scrim onClose={onClose}>
      <div className="dialog" role="dialog" aria-label="Add focus record">
        <header>
          Add focus record<span className="grow" />
          <button type="button" className="iconbtn" aria-label="Close" onClick={onClose}>
            ✕
          </button>
        </header>
        <div className="bodypad">
          {row("Task", <TaskPicker value={task} onPick={setTask} compact inline />)}
          {row(
            "Start time",
            <div className="flex gap-1.5">
              <input type="date" value={startDay} onChange={(e) => setStartDay(e.target.value)} className="h-9 min-w-0 flex-1" aria-label="Start day" />
              <input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} className="h-9 w-32" aria-label="Start time" />
            </div>,
          )}
          {row(
            "End time",
            <div className="flex gap-1.5">
              <input type="date" value={endDay} onChange={(e) => setEndDay(e.target.value)} className="h-9 min-w-0 flex-1" aria-label="End day" />
              <input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} className="h-9 w-32" aria-label="End time" />
            </div>,
          )}
          {row(
            "Type",
            <Segmented
              options={[
                { value: "pomo", label: "Pomo" },
                { value: "stopwatch", label: "Stopwatch" },
              ]}
              value={kind}
              onChange={setKind}
              className="justify-self-start"
            />,
          )}
          {kind === "pomo"
            ? row(
                "Pomos",
                <div className="flex items-center gap-2">
                  <button type="button" aria-label="One less" className="iconbtn" onClick={() => setPomos(Math.max(1, pomos - 1))}>
                    −
                  </button>
                  <span className="min-w-6 text-center font-semibold">{pomos}</span>
                  <button type="button" aria-label="One more" className="iconbtn" onClick={() => setPomos(Math.min(20, pomos + 1))}>
                    +
                  </button>
                </div>,
              )
            : row("Duration", <span className="font-semibold tabular-nums">{ok ? duration(minutes) : "—"}</span>)}
          {row("Focus note", <textarea value={note} onChange={(e) => setNote(e.target.value.slice(0, 2000))} rows={2} aria-label="Focus note" className="resize-none" />)}
          {!ok && <p className="hint text-err">The end needs to be at least a minute after the start.</p>}
        </div>
        <footer>
          <span className="grow" />
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn primary"
            disabled={!ok}
            onClick={() => {
              actions.addRecord({
                kind,
                started_at: start.toISOString(),
                ended_at: end.toISOString(),
                pomos: kind === "pomo" ? pomos : 0,
                card_id: task.kind === "card" ? task.id : null,
                item_id: task.kind === "item" ? task.id : null,
                todo_id: task.kind === "todo" ? task.id : null,
                habit_id: task.kind === "habit" ? task.id : null,
                task_title: task.title,
                note: note.trim(),
              });
              onClose();
            }}
          >
            Save
          </button>
        </footer>
      </div>
    </Scrim>
  );
}

