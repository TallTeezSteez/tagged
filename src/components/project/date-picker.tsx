"use client";

// The date window. Two tabs:
// **Date** (Today / Tomorrow / Next week / Next month, the month, a time) and **Duration**
// (a start and an end, each a day and a time). Under both: Reminder (On time, 5 or 30 minutes
// early, 1 hour or 1 day early, Custom, and a Constant reminder switch) and Repeat (Daily,
// Weekly, Monthly, Yearly, Every weekday, Custom), then Clear and OK.
// Used by the Matrix's +; `applyDate` saves a value onto a project.
import { useState } from "react";
import { Scrim } from "@/components/scrim";
import { Segmented } from "@/components/segmented";
import { Switch } from "@/components/switch";
import { addDays, addInterval, fromISO, toISO, todayISO } from "@/lib/dates";
import type { useStore } from "@/lib/store";
import type { Card } from "@/lib/types";

type Unit = "days" | "weeks" | "months" | "years";
export type Remind = { offset: number } | { at: string } | null;
export type Repeat = { count: number; unit: Unit; weekdays?: boolean } | null;
export type DateValue = {
  mode: "date" | "duration";
  date: string | null;
  time: string | null; // "HH:MM"
  startDate: string | null;
  startTime: string | null;
  remind: Remind;
  constant: boolean;
  repeat: Repeat;
};

export const EMPTY_DATE: DateValue = { mode: "date", date: null, time: null, startDate: null, startTime: null, remind: null, constant: false, repeat: null };

const OFFSETS: { offset: number; label: string }[] = [
  { offset: 0, label: "On time" },
  { offset: 5, label: "5 minutes early" },
  { offset: 30, label: "30 minutes early" },
  { offset: 60, label: "1 hour early" },
  { offset: 1440, label: "1 day early" },
];
const REPEATS: { label: string; value: Repeat }[] = [
  { label: "Daily", value: { count: 1, unit: "days" } },
  { label: "Weekly", value: { count: 1, unit: "weeks" } },
  { label: "Monthly", value: { count: 1, unit: "months" } },
  { label: "Yearly", value: { count: 1, unit: "years" } },
  { label: "Every weekday", value: { count: 1, unit: "days", weekdays: true } },
];

const time12 = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};
const dayLabel = (iso: string) => {
  const today = todayISO();
  if (iso === today) return "Today";
  if (iso === addDays(today, 1)) return "Tomorrow";
  return fromISO(iso).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: iso.slice(0, 4) === today.slice(0, 4) ? undefined : "numeric" });
};

export function remindLabel(r: Remind) {
  if (!r) return "None";
  if ("at" in r) return new Date(r.at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  return OFFSETS.find((o) => o.offset === r.offset)?.label ?? `${r.offset} minutes early`;
}
export function repeatLabel(r: Repeat) {
  if (!r) return "None";
  if (r.weekdays) return "Every weekday";
  const named = REPEATS.find((x) => x.value && !x.value.weekdays && x.value.unit === r.unit && x.value.count === r.count);
  if (named) return named.label;
  return `Every ${r.count} ${r.count === 1 ? r.unit.slice(0, -1) : r.unit}`;
}

/** "Fri, Nov 13, 2:30 PM" / "Nov 13 – Nov 15" for a value, or "" when it has no date. */
export function dateValueLabel(v: DateValue) {
  if (!v.date) return "";
  const end = `${dayLabel(v.date)}${v.time ? `, ${time12(v.time)}` : ""}`;
  if (v.mode === "duration" && v.startDate) return `${dayLabel(v.startDate)}${v.startTime ? `, ${time12(v.startTime)}` : ""} – ${end}`;
  return end;
}

/** When the reminder goes off, from the due day and time (9 AM when there's no time). */
export function remindAt(v: DateValue): string | null {
  if (!v.remind || !v.date) return null;
  if ("at" in v.remind) return new Date(v.remind.at).toISOString();
  const base = v.mode === "duration" && v.startDate ? new Date(`${v.startDate}T${v.startTime ?? "09:00"}`) : new Date(`${v.date}T${v.time ?? "09:00"}`);
  return new Date(base.getTime() - v.remind.offset * 60_000).toISOString();
}

/** Saves a value onto a project: due day and time, start (Duration), reminder, repeat. */
/** What the window's value saves as: the day and repeat (old columns), then the time,
 *  Duration, Constant reminder and Every weekday (matrix_and_dates / work_matrix_and_dates),
 *  and the reminder time. Projects and Work cards share the same column names. */
export function dateFields(v: DateValue) {
  const dur = v.mode === "duration" && !!v.date && !!v.startDate;
  return {
    base: {
      due_date: v.date,
      repeat_count: v.repeat ? v.repeat.count : null,
      repeat_unit: v.repeat ? v.repeat.unit : null,
    },
    extra: {
      due_time: v.date && v.time ? v.time : null,
      start_date: dur ? v.startDate : null,
      start_time: dur ? v.startTime : null,
      remind_constant: !!v.remind && v.constant,
      repeat_weekdays: !!v.repeat?.weekdays,
    },
    remindAt: remindAt(v),
  };
}

export function applyDate(cardId: string, v: DateValue, actions: ReturnType<typeof useStore>["actions"]) {
  // Two saves, so the day and repeat still save before the matrix_and_dates migration
  // (which adds the time, Duration, Constant reminder and Every weekday columns).
  const f = dateFields(v);
  actions.updateCard(cardId, f.base);
  actions.updateCard(cardId, f.extra);
  actions.setReminder("cards", cardId, f.remindAt);
}

/** The date columns a project or a Work card has. */
export type DatedRow = Pick<Card, "due_date" | "due_time" | "start_date" | "start_time" | "remind_at" | "remind_constant" | "repeat_count" | "repeat_unit" | "repeat_weekdays">;

/** A project's (or Work card's) saved date, as a value for the window. */
export function dateValueOf(c: DatedRow): DateValue {
  const remind: Remind = c.remind_at ? { at: c.remind_at } : null;
  return {
    mode: c.start_date ? "duration" : "date",
    date: c.due_date,
    time: c.due_time ? c.due_time.slice(0, 5) : null,
    startDate: c.start_date ?? null,
    startTime: c.start_time ? c.start_time.slice(0, 5) : null,
    remind,
    constant: !!c.remind_constant,
    repeat: c.repeat_count && c.repeat_unit ? { count: c.repeat_count, unit: c.repeat_unit, weekdays: !!c.repeat_weekdays } : null,
  };
}

const QUICK_ICONS: Record<string, React.ReactNode> = {
  today: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4" />
    </>
  ),
  tomorrow: (
    <>
      <path d="M4 18h16M7 18a5 5 0 0 1 10 0" />
      <path d="M12 5v4M5.6 9.6l1.4 1.4M18.4 9.6 17 11" />
    </>
  ),
  week: (
    <>
      <rect x="3.5" y="5" width="17" height="15" rx="2" />
      <path d="M3.5 10h17M8 3v4M16 3v4M10 15h4" />
    </>
  ),
  month: (
    <>
      <rect x="3.5" y="5" width="17" height="15" rx="2" />
      <path d="M3.5 10h17M8 3v4M16 3v4M9 14l2 2 4-4" />
    </>
  ),
};

/** The window. `onOK` gets the value; Clear gives back an empty one. */
export function DatePicker({ value, onOK, onClose }: { value: DateValue; onOK: (v: DateValue) => void; onClose: () => void }) {
  const today = todayISO();
  const [v, setV] = useState<DateValue>(value);
  const [panel, setPanel] = useState<"main" | "remind" | "repeat">("main");
  // Duration: which end the calendar is setting.
  const [editing, setEditing] = useState<"start" | "end">("start");
  const shown = v.mode === "duration" ? (editing === "start" ? v.startDate : v.date) : v.date;
  const [month, setMonth] = useState(() => (shown ?? today).slice(0, 7));
  const set = (patch: Partial<DateValue>) => setV((x) => ({ ...x, ...patch }));

  const pickDay = (iso: string) => {
    if (v.mode === "date") return set({ date: iso });
    if (editing === "start") {
      set({ startDate: iso, date: !v.date || v.date < iso ? iso : v.date });
      setEditing("end");
    } else set({ date: iso, startDate: !v.startDate || v.startDate > iso ? iso : v.startDate });
  };
  const quick = [
    { key: "today", label: "Today", iso: today },
    { key: "tomorrow", label: "Tomorrow", iso: addDays(today, 1) },
    { key: "week", label: "Next week", iso: addDays(today, ((8 - fromISO(today).getDay()) % 7) || 7) },
    { key: "month", label: "Next month", iso: addInterval(today, 1, "months") },
  ];

  const first = fromISO(`${month}-01`);
  const lead = first.getDay();
  const count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const shift = (d: number) => setMonth(toISO(new Date(first.getFullYear(), first.getMonth() + d, 1)).slice(0, 7));

  return (
    <Scrim onClose={onClose}>
      <div role="dialog" aria-label="Date" className="dialog w-[340px] max-w-[calc(100vw-24px)]">
        {panel === "remind" ? (
          <RemindPanel value={v} onDone={(patch) => (patch && set(patch), setPanel("main"))} />
        ) : panel === "repeat" ? (
          <RepeatPanel value={v.repeat} onDone={(r) => (r !== undefined && set({ repeat: r }), setPanel("main"))} />
        ) : (
          <div className="flex flex-col gap-3 p-3.5">
            <Segmented
              className="w-full"
              options={[
                { value: "date", label: "Date" },
                { value: "duration", label: "Duration" },
              ]}
              value={v.mode}
              onChange={(mode) => {
                set({ mode, ...(mode === "duration" && !v.startDate ? { startDate: v.date ?? today, date: v.date ?? today } : {}) });
                setEditing("start");
              }}
            />
            {v.mode === "date" ? (
              <div className="grid grid-cols-4 gap-1.5">
                {quick.map((q) => (
                  <button
                    key={q.key}
                    type="button"
                    title={`${q.label} · ${dayLabel(q.iso)}`}
                    onClick={() => {
                      set({ date: q.iso });
                      setMonth(q.iso.slice(0, 7));
                    }}
                    className={`flex flex-col items-center gap-1 rounded-md py-1.5 text-[11.5px] ${v.date === q.iso ? "bg-accent-soft text-accent" : "text-muted hover:bg-surface hover:text-ink"}`}
                  >
                    <svg viewBox="0 0 24 24" className="size-[22px]" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      {QUICK_ICONS[q.key]}
                    </svg>
                    {q.label}
                  </button>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-1.5">
                {(["start", "end"] as const).map((k) => {
                  const d = k === "start" ? v.startDate : v.date;
                  const t = k === "start" ? v.startTime : v.time;
                  return (
                    <div key={k} className={`rounded-md border px-2 py-1.5 ${editing === k ? "border-accent bg-accent-soft" : "border-line-soft"}`}>
                      <button type="button" onClick={() => (setEditing(k), d && setMonth(d.slice(0, 7)))} className="block w-full text-left">
                        <span className="block text-[11px] font-semibold text-muted uppercase">{k === "start" ? "Start" : "End"}</span>
                        <span className="block text-[13.5px] font-semibold">{d ? dayLabel(d) : "Pick a day"}</span>
                      </button>
                      <input
                        type="time"
                        aria-label={`${k === "start" ? "Start" : "End"} time`}
                        value={t ?? ""}
                        onChange={(e) => set(k === "start" ? { startTime: e.target.value || null } : { time: e.target.value || null })}
                        className="mt-1 h-7 w-full px-1 text-[13px]"
                      />
                    </div>
                  );
                })}
              </div>
            )}

            <div>
              <div className="mb-1 flex items-center">
                <span className="flex-1 text-[14px] font-semibold">{first.toLocaleDateString("en-US", { month: "long", year: "numeric" })}</span>
                <button type="button" aria-label="Previous month" onClick={() => shift(-1)} className="iconbtn">
                  ‹
                </button>
                <button type="button" aria-label="This month" onClick={() => setMonth(today.slice(0, 7))} className="iconbtn text-[11px]">
                  ●
                </button>
                <button type="button" aria-label="Next month" onClick={() => shift(1)} className="iconbtn">
                  ›
                </button>
              </div>
              <div className="grid grid-cols-7 text-center text-[11px] font-semibold text-muted">
                {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
                  <span key={i}>{d}</span>
                ))}
              </div>
              <div className="grid grid-cols-7 text-center">
                {Array.from({ length: lead }, (_, i) => (
                  <span key={`b${i}`} />
                ))}
                {Array.from({ length: count }, (_, i) => {
                  const iso = toISO(new Date(first.getFullYear(), first.getMonth(), i + 1));
                  const inRange = v.mode === "duration" && v.startDate && v.date && iso >= v.startDate && iso <= v.date;
                  const picked = iso === (v.mode === "duration" ? (editing === "start" ? v.startDate : v.date) : v.date) || (v.mode === "duration" && (iso === v.startDate || iso === v.date));
                  return (
                    <button
                      key={iso}
                      type="button"
                      onClick={() => pickDay(iso)}
                      className={`mx-auto my-0.5 flex size-8 items-center justify-center rounded-pill text-[13.5px] ${
                        picked ? "bg-accent font-semibold text-accent-ink" : inRange ? "bg-accent-soft" : iso === today ? "font-semibold text-accent" : iso < today ? "text-muted" : "hover:bg-surface"
                      }`}
                    >
                      {i + 1}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col divide-y divide-line-soft rounded-md border border-line-soft">
              {v.mode === "date" && (
                <label className="flex h-11 items-center gap-2 px-3 text-[14px]">
                  <span className="flex-1">Time</span>
                  <input type="time" aria-label="Time" value={v.time ?? ""} onChange={(e) => set({ time: e.target.value || null })} className="h-8 w-[118px] px-1.5 text-[13.5px]" />
                  {v.time && (
                    <button type="button" aria-label="No time" onClick={() => set({ time: null })} className="text-muted hover:text-ink">
                      ✕
                    </button>
                  )}
                </label>
              )}
              <button type="button" onClick={() => setPanel("remind")} className="flex h-11 items-center gap-2 px-3 text-left text-[14px]">
                <span className="flex-1">Reminder</span>
                <span className="text-muted">
                  {remindLabel(v.remind)}
                  {v.remind && v.constant ? " · constant" : ""}
                </span>
                <span className="text-overlay">›</span>
              </button>
              <button type="button" onClick={() => setPanel("repeat")} className="flex h-11 items-center gap-2 px-3 text-left text-[14px]">
                <span className="flex-1">Repeat</span>
                <span className="text-muted">{repeatLabel(v.repeat)}</span>
                <span className="text-overlay">›</span>
              </button>
            </div>

            <div className="flex gap-2">
              <button type="button" onClick={() => onOK(EMPTY_DATE)} className="btn flex-1">
                Clear
              </button>
              <button type="button" onClick={() => onOK(v)} className="btn primary flex-1">
                OK
              </button>
            </div>
          </div>
        )}
      </div>
    </Scrim>
  );
}

function RemindPanel({ value, onDone }: { value: DateValue; onDone: (patch?: Partial<DateValue>) => void }) {
  const [remind, setRemind] = useState<Remind>(value.remind);
  const [constant, setConstant] = useState(value.constant);
  const custom = !!remind && "at" in remind;
  const localAt = (iso: string) => {
    const d = new Date(iso);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  };
  const row = (label: string, on: boolean, pick: () => void) => (
    <button key={label} type="button" role="menuitemradio" aria-checked={on} onClick={pick} className="flex h-10 items-center px-3 text-left text-[14px] hover:bg-surface">
      <span className="flex-1">{label}</span>
      {on && <span className="text-accent">✓</span>}
    </button>
  );
  return (
    <div className="flex flex-col gap-2.5 p-3.5">
      <div className="text-[15px] font-semibold">Reminder</div>
      <div className="flex flex-col rounded-md border border-line-soft py-1">
        {row("None", !remind, () => setRemind(null))}
        {OFFSETS.map((o) => row(o.label, !!remind && "offset" in remind && remind.offset === o.offset, () => setRemind({ offset: o.offset })))}
        {row("Custom", custom, () => setRemind({ at: new Date(`${value.date ?? todayISO()}T${value.time ?? "09:00"}`).toISOString() }))}
        {custom && (
          <input
            type="datetime-local"
            aria-label="Remind me at"
            value={localAt((remind as { at: string }).at)}
            onChange={(e) => e.target.value && setRemind({ at: new Date(e.target.value).toISOString() })}
            className="mx-3 my-1.5 h-8 px-1.5 text-[13.5px]"
          />
        )}
      </div>
      <div className="flex items-center gap-2 px-1">
        <span className="min-w-0 flex-1">
          <span className="block text-[14px]">Constant reminder</span>
          <span className="block text-[12px] text-muted">Every 30 minutes until it&apos;s done (7 AM to 9 PM)</span>
        </span>
        <Switch on={constant} onChange={setConstant} label="Constant reminder" />
      </div>
      {!value.date && remind && <p className="text-[12px] text-warn">Pick a day first; a reminder needs one.</p>}
      <div className="flex gap-2">
        <button type="button" onClick={() => onDone()} className="btn flex-1">
          Cancel
        </button>
        <button type="button" onClick={() => onDone({ remind, constant })} className="btn primary flex-1">
          OK
        </button>
      </div>
    </div>
  );
}

function RepeatPanel({ value, onDone }: { value: Repeat; onDone: (r?: Repeat) => void }) {
  const isNamed = !value || REPEATS.some((x) => x.value && x.value.unit === value.unit && x.value.count === value.count && !!x.value.weekdays === !!value.weekdays);
  const [custom, setCustom] = useState(!isNamed);
  const [count, setCount] = useState(value?.count ?? 2);
  const [unit, setUnit] = useState<Unit>(value?.unit ?? "weeks");
  const same = (r: Repeat) => !!value && !!r && value.unit === r.unit && value.count === r.count && !!value.weekdays === !!r.weekdays;
  return (
    <div className="flex flex-col gap-2.5 p-3.5">
      <div className="text-[15px] font-semibold">Repeat</div>
      <div className="flex flex-col rounded-md border border-line-soft py-1">
        {[{ label: "None", value: null as Repeat }, ...REPEATS].map((r) => (
          <button key={r.label} type="button" onClick={() => onDone(r.value)} className="flex h-10 items-center px-3 text-left text-[14px] hover:bg-surface">
            <span className="flex-1">{r.label}</span>
            {!custom && (r.value ? same(r.value) : !value) && <span className="text-accent">✓</span>}
          </button>
        ))}
        <button type="button" onClick={() => setCustom(true)} className="flex h-10 items-center px-3 text-left text-[14px] hover:bg-surface">
          <span className="flex-1">Custom</span>
          {custom && <span className="text-accent">✓</span>}
        </button>
        {custom && (
          <div className="flex items-center gap-1.5 px-3 pb-2 text-[14px]">
            Every
            <input type="number" min={1} max={999} aria-label="How many" value={count} onChange={(e) => setCount(Math.max(1, Math.min(999, Number(e.target.value) || 1)))} className="h-8 w-16 px-1.5" />
            <select aria-label="Unit" value={unit} onChange={(e) => setUnit(e.target.value as Unit)} className="h-8 px-1.5">
              <option value="days">days</option>
              <option value="weeks">weeks</option>
              <option value="months">months</option>
              <option value="years">years</option>
            </select>
          </div>
        )}
      </div>
      <div className="flex gap-2">
        <button type="button" onClick={() => onDone()} className="btn flex-1">
          Cancel
        </button>
        <button type="button" disabled={!custom} onClick={() => onDone({ count, unit })} className="btn primary flex-1">
          OK
        </button>
      </div>
    </div>
  );
}
