"use client";

// Focus pages: Pomodoro focus records,
// Habits and their check-ins, and Countdowns, plus the Pomodoro timer itself. Mounted once in
// the app layout, so the timer keeps going while you move around the app. Each person's own,
// unless a habit or countdown is shared (row level security decides). Realtime channel
// "focus". Until the focus_habits_countdowns migration is applied the load fails, `ready`
// stays false, and the pages stay hidden.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { keepUnchanged } from "@/lib/keep-unchanged";
import { shrinkImage, useStore } from "@/lib/store";
import type { Habit, HabitCheck } from "@/lib/habits-math";

export type FocusRecord = {
  id: string;
  owner: string;
  kind: "pomo" | "stopwatch";
  started_at: string;
  ended_at: string;
  pomos: number;
  card_id: string | null;
  item_id: string | null;
  todo_id: string | null;
  habit_id: string | null;
  task_title: string;
  note: string;
  created_at: string;
};
export type Countdown = { id: string; owner: string; name: string; emoji: string; on_date: string; repeat_yearly: boolean; shared: boolean; created_at: string };

/** What a focus session is for. */
export type FocusTask = { kind: "card" | "item" | "todo" | "habit" | "none"; id: string | null; title: string; sub?: string };

type Data = { habits: Habit[]; checks: HabitCheck[]; records: FocusRecord[]; countdowns: Countdown[] };
const EMPTY: Data = { habits: [], checks: [], records: [], countdowns: [] };
const TABLES = ["habits", "habit_checks", "focus_records", "countdowns"] as const;

// ---------- The timer (per device, in local storage, so it survives a reload) ----------

export type Phase = "focus" | "short" | "long";
export type Timer = {
  /** Pomo, Stopwatch, or a plain countdown Timer (2026-11-12; it isn't saved to the Focus record). */
  mode: "pomo" | "stopwatch" | "timer";
  phase: Phase;
  /** Running: when the phase ends (pomo) or started (stopwatch), ms. */
  endsAt: number | null;
  /** Paused or not started: ms left (pomo) or counted so far (stopwatch). */
  left: number;
  /** When this focus session began (for the record). */
  startedAt: number | null;
  /** Focus sessions finished in this round of 4. */
  round: number;
  task: FocusTask;
  minutes: { focus: number; short: number; long: number };
  /** The countdown Timer's length. */
  timerMinutes: number;
};
/** The modes that count down (Pomo and Timer); the Stopwatch counts up. */
const countsDown = (t: Pick<Timer, "mode">) => t.mode !== "stopwatch";
/** A fresh countdown for the mode: this phase's minutes, the Timer's minutes, or 0:00. */
const fullLeft = (t: Timer, mode: Timer["mode"] = t.mode, phase: Phase = t.phase) =>
  mode === "pomo" ? t.minutes[phase] * 60_000 : mode === "timer" ? t.timerMinutes * 60_000 : 0;
const TIMER_KEY = "tagged.pomo.v1";
const DEFAULT_MINUTES = { focus: 25, short: 5, long: 15 };
const NO_TASK: FocusTask = { kind: "none", id: null, title: "" };
function freshTimer(minutes = DEFAULT_MINUTES): Timer {
  return { mode: "pomo", phase: "focus", endsAt: null, left: minutes.focus * 60_000, startedAt: null, round: 0, task: NO_TASK, minutes, timerMinutes: 10 };
}
function readTimer(): Timer {
  try {
    const raw = localStorage.getItem(TIMER_KEY);
    if (raw) return { ...freshTimer(), ...JSON.parse(raw) };
  } catch {}
  return freshTimer();
}

/** A short two-note chime (no sound file), when a phase ends. */
function chime() {
  try {
    const ctx = new AudioContext();
    [880, 660].forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.25);
      g.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + i * 0.25 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.25 + 0.4);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + i * 0.25);
      o.stop(ctx.currentTime + i * 0.25 + 0.45);
    });
  } catch {}
}
function notify(title: string, body: string) {
  try {
    if ("Notification" in window && Notification.permission === "granted") new Notification(title, { body, icon: "/icons/icon-192.png" });
  } catch {}
}

function useFocusData(preview?: Data) {
  const [supabase] = useState(() => createClient());
  const { mine } = useStore();
  const me = mine.user_id;
  const [data, setData] = useState<Data>(preview ?? EMPTY);
  const [ready, setReady] = useState(!!preview);
  const [loading, setLoading] = useState(!preview);

  const reload = useMemo(
    () => async () => {
      const since = new Date(Date.now() - 400 * 86_400_000).toISOString().slice(0, 10);
      const [habits, checks, records, countdowns] = await Promise.all([
        supabase.from("habits").select("*").order("position"),
        supabase.from("habit_checks").select("*").gte("day", since),
        supabase.from("focus_records").select("*").order("started_at", { ascending: false }).limit(3000),
        supabase.from("countdowns").select("*").order("on_date"),
      ]);
      const error = habits.error ?? checks.error ?? records.error ?? countdowns.error;
      setLoading(false);
      if (error) return setReady(false);
      setReady(true);
      setData((d) =>
        keepUnchanged(d, {
          habits: (habits.data as Habit[]).map((h) => ({ ...h, goal_amount: Number(h.goal_amount), record_step: Number(h.record_step) })),
          checks: (checks.data as HabitCheck[]).map((c) => ({ ...c, amount: Number(c.amount) })),
          records: records.data as FocusRecord[],
          countdowns: countdowns.data as Countdown[],
        }),
      );
    },
    [supabase],
  );

  useEffect(() => {
    if (!me || preview) return;
    const first = setTimeout(reload, 0);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(reload, 250);
    };
    let channel = supabase.channel("focus");
    for (const table of TABLES) channel = channel.on("postgres_changes", { event: "*", schema: "public", table }, soon);
    channel.subscribe();
    const onVisible = () => document.visibilityState === "visible" && soon();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(first);
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      supabase.removeChannel(channel);
    };
  }, [supabase, reload, me, preview]);

  const actions = useMemo(() => {
    const now = () => new Date().toISOString();
    async function save(change: (d: Data) => Data, write: () => PromiseLike<{ error: unknown }>) {
      setData(change);
      // The local preview page (fake data) keeps changes on the screen only.
      if (preview) return true;
      const { error } = await write();
      if (error) {
        console.error(error);
        alert("That didn't save. Check your connection and try again.");
        await reload();
        return false;
      }
      return true;
    }
    const api = {
      // Habits
      addHabit(fields: Partial<Habit> & { name: string }, all: Habit[]) {
        const row = {
          ...fields,
          id: crypto.randomUUID(),
          owner: me,
          position: all.length ? Math.max(...all.map((h) => h.position)) + 1 : 1,
          created_at: now(),
        } as Habit;
        save((d) => ({ ...d, habits: [...d.habits, row] }), () => supabase.from("habits").insert(row));
        return row;
      },
      updateHabit(id: string, patch: Partial<Habit>) {
        return save((d) => ({ ...d, habits: d.habits.map((h) => (h.id === id ? { ...h, ...patch } : h)) }), () => supabase.from("habits").update(patch).eq("id", id));
      },
      deleteHabit(id: string) {
        return save(
          (d) => ({ ...d, habits: d.habits.filter((h) => h.id !== id), checks: d.checks.filter((c) => c.habit_id !== id) }),
          () => supabase.from("habits").delete().eq("id", id),
        );
      },
      /** Sets a day's check-in (amount, done, note), or clears it with null. */
      setCheck(habitId: string, day: string, value: { amount: number; done: boolean; note?: string } | null, all: HabitCheck[]) {
        const old = all.find((c) => c.habit_id === habitId && c.day === day) ?? null;
        if (!value) {
          save(
            (d) => ({ ...d, checks: d.checks.filter((c) => !(c.habit_id === habitId && c.day === day)) }),
            () => supabase.from("habit_checks").delete().eq("habit_id", habitId).eq("day", day),
          );
        } else {
          const row: HabitCheck = { habit_id: habitId, day, amount: value.amount, done: value.done, note: value.note ?? old?.note ?? "", by_user: me || null, updated_at: now() };
          save(
            (d) => ({ ...d, checks: [...d.checks.filter((c) => !(c.habit_id === habitId && c.day === day)), row] }),
            () => supabase.from("habit_checks").upsert(row),
          );
        }
        // Undo puts back what was there.
        return () => {
          api.setCheck(habitId, day, old ? { amount: old.amount, done: old.done, note: old.note } : null, []);
        };
      },
      async uploadHabitIcon(file: File) {
        const blob = await shrinkImage(file, 256, 0.85);
        const path = `habits/${me}/${crypto.randomUUID()}.jpg`;
        const { error } = await supabase.storage.from("photos").upload(path, blob, { contentType: "image/jpeg" });
        if (error) {
          alert("That picture didn't upload. Try again.");
          return null;
        }
        return path;
      },
      async photoUrl(path: string) {
        const { data: d } = await supabase.storage.from("photos").createSignedUrl(path, 60 * 60);
        return d?.signedUrl ?? null;
      },

      // Focus records
      addRecord(fields: Omit<FocusRecord, "id" | "owner" | "created_at">) {
        const row: FocusRecord = { ...fields, id: crypto.randomUUID(), owner: me, created_at: now() };
        save((d) => ({ ...d, records: [row, ...d.records] }), () => supabase.from("focus_records").insert(row));
        return row;
      },
      updateRecord(id: string, patch: Partial<FocusRecord>) {
        return save((d) => ({ ...d, records: d.records.map((r) => (r.id === id ? { ...r, ...patch } : r)) }), () => supabase.from("focus_records").update(patch).eq("id", id));
      },
      deleteRecord(row: FocusRecord) {
        save((d) => ({ ...d, records: d.records.filter((r) => r.id !== row.id) }), () => supabase.from("focus_records").delete().eq("id", row.id));
        return () => save((d) => ({ ...d, records: [row, ...d.records] }), () => supabase.from("focus_records").insert(row));
      },

      // Countdowns
      addCountdown(fields: Pick<Countdown, "name" | "emoji" | "on_date" | "repeat_yearly" | "shared">) {
        const row: Countdown = { ...fields, id: crypto.randomUUID(), owner: me, created_at: now() };
        save((d) => ({ ...d, countdowns: [...d.countdowns, row] }), () => supabase.from("countdowns").insert(row));
        return row;
      },
      updateCountdown(id: string, patch: Partial<Countdown>) {
        return save((d) => ({ ...d, countdowns: d.countdowns.map((c) => (c.id === id ? { ...c, ...patch } : c)) }), () => supabase.from("countdowns").update(patch).eq("id", id));
      },
      deleteCountdown(row: Countdown) {
        save((d) => ({ ...d, countdowns: d.countdowns.filter((c) => c.id !== row.id) }), () => supabase.from("countdowns").delete().eq("id", row.id));
        return () => save((d) => ({ ...d, countdowns: [...d.countdowns, row] }), () => supabase.from("countdowns").insert(row));
      },
    };
    return api;
  }, [supabase, reload, me, preview]);

  return { ...data, ready, loading, me, actions };
}

function useTimer(addRecord: ReturnType<typeof useFocusData>["actions"]["addRecord"], ready: boolean) {
  const [timer, setTimerState] = useState<Timer>(freshTimer);
  const [now, setNow] = useState(() => Date.now());
  const loaded = useRef(false);
  // The latest timer, so the buttons work out the next one (and save a record) once, outside
  // React's state updates.
  const ref = useRef(timer);
  const set = useCallback((next: Timer | ((t: Timer) => Timer)) => {
    const v = typeof next === "function" ? next(ref.current) : next;
    ref.current = v;
    try {
      localStorage.setItem(TIMER_KEY, JSON.stringify(v));
    } catch {}
    setTimerState(v);
  }, []);
  // Read the saved timer once the page is up (the server has no device storage).
  useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    const saved = readTimer();
    ref.current = saved;
    const t = setTimeout(() => setTimerState(saved), 0);
    return () => clearTimeout(t);
  }, []);
  const running = timer.endsAt !== null;
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [running]);

  const saveFocus = useCallback(
    (t: Timer, endedAt: number, pomos: number) => {
      if (!ready || !t.startedAt) return;
      const minutes = (endedAt - t.startedAt) / 60_000;
      if (minutes < 1) return;
      addRecord({
        kind: t.mode === "pomo" ? "pomo" : "stopwatch",
        started_at: new Date(t.startedAt).toISOString(),
        ended_at: new Date(endedAt).toISOString(),
        pomos,
        card_id: t.task.kind === "card" ? t.task.id : null,
        item_id: t.task.kind === "item" ? t.task.id : null,
        todo_id: t.task.kind === "todo" ? t.task.id : null,
        habit_id: t.task.kind === "habit" ? t.task.id : null,
        task_title: t.task.title,
        note: "",
      });
    },
    [addRecord, ready],
  );

  // A pomo phase reaching zero: save a finished focus, chime, and move to the next phase.
  // The Timer reaching zero just chimes and starts over at its length.
  useEffect(() => {
    if (timer.mode === "stopwatch" || timer.endsAt === null || now < timer.endsAt) return;
    const t = timer;
    const id = setTimeout(() => {
      if (ref.current.endsAt !== t.endsAt) return;
      if (t.mode === "timer") {
        set({ ...t, endsAt: null, startedAt: null, left: t.timerMinutes * 60_000 });
        notify("Timer done", t.task.title || `${t.timerMinutes} minutes are up.`);
      } else if (t.phase === "focus") {
        saveFocus(t, t.endsAt!, 1);
        const round = t.round + 1;
        const phase: Phase = round % 4 === 0 ? "long" : "short";
        set({ ...t, phase, round, endsAt: null, left: t.minutes[phase] * 60_000, startedAt: null });
        notify("Focus done", `Time for a ${phase === "long" ? "long" : "short"} break.`);
      } else {
        set({ ...t, phase: "focus", endsAt: null, left: t.minutes.focus * 60_000, startedAt: null });
        notify("Break over", "Ready for the next focus?");
      }
      chime();
    }, 0);
    return () => clearTimeout(id);
  }, [now, timer, saveFocus, set]);

  const controls = useMemo(
    () => ({
      start() {
        try {
          if ("Notification" in window && Notification.permission === "default") void Notification.requestPermission();
        } catch {}
        set((t) => {
          const n = Date.now();
          const startedAt = t.phase === "focus" || t.mode === "stopwatch" ? (t.startedAt ?? n) : null;
          return countsDown(t) ? { ...t, endsAt: n + t.left, startedAt } : { ...t, endsAt: n - t.left, startedAt };
        });
        setNow(Date.now());
      },
      pause() {
        set((t) => (t.endsAt === null ? t : { ...t, endsAt: null, left: countsDown(t) ? Math.max(0, t.endsAt - Date.now()) : Date.now() - t.endsAt }));
      },
      /** Back to the start of this phase (pomo) or 0:00 (stopwatch); nothing is saved. */
      reset() {
        set((t) => ({ ...t, endsAt: null, startedAt: null, left: fullLeft(t) }));
      },
      /** Skip to the next phase; a focus skipped part way saves the minutes done, as 0 pomos. */
      skip() {
        set((t) => {
          if (t.phase === "focus") {
            if (t.startedAt) saveFocus(t, Date.now(), 0);
            const round = t.round + 1;
            const phase: Phase = round % 4 === 0 ? "long" : "short";
            return { ...t, phase, round, endsAt: null, startedAt: null, left: t.minutes[phase] * 60_000 };
          }
          return { ...t, phase: "focus", endsAt: null, startedAt: null, left: t.minutes.focus * 60_000 };
        });
      },
      /** Stopwatch: stop and save what was counted. */
      finish() {
        set((t) => {
          const counted = t.endsAt !== null ? Date.now() - t.endsAt : t.left;
          if (t.startedAt && counted >= 60_000) saveFocus({ ...t, startedAt: Date.now() - counted }, Date.now(), 0);
          return { ...t, endsAt: null, startedAt: null, left: 0 };
        });
      },
      setMode(mode: Timer["mode"]) {
        set((t) => (t.mode === mode || t.endsAt !== null ? t : { ...t, mode, phase: "focus", startedAt: null, left: fullLeft(t, mode, "focus") }));
      },
      /** The Timer's length (while it isn't running). */
      setTimerMinutes(n: number) {
        set((t) => (t.endsAt !== null ? t : { ...t, timerMinutes: n, left: t.mode === "timer" ? n * 60_000 : t.left }));
      },
      setPhase(phase: Phase) {
        set((t) => (t.endsAt !== null ? t : { ...t, phase, startedAt: null, left: t.minutes[phase] * 60_000 }));
      },
      setMinutes(minutes: Timer["minutes"]) {
        set((t) => ({ ...t, minutes, left: t.endsAt === null && t.mode === "pomo" ? minutes[t.phase] * 60_000 : t.left }));
      },
      setTask(task: FocusTask) {
        set((t) => ({ ...t, task }));
      },
      /** Start right away on a task (a habit's ••• → Start focus). */
      startOn(task: FocusTask, mode: Timer["mode"]) {
        set((t) => {
          const n = Date.now();
          const left = fullLeft(t, mode, "focus");
          return { ...t, mode, phase: "focus", task, startedAt: n, left, endsAt: mode === "stopwatch" ? n : n + left };
        });
        setNow(Date.now());
      },
    }),
    [set, saveFocus],
  );

  // What the clock shows, in ms: left (pomo) or counted (stopwatch).
  const shown = timer.endsAt === null ? timer.left : countsDown(timer) ? Math.max(0, timer.endsAt - now) : now - timer.endsAt;
  return { timer, shown, running, ...controls };
}

type FocusValue = ReturnType<typeof useFocusData> & { pomo: ReturnType<typeof useTimer> };
const FocusContext = createContext<FocusValue | null>(null);

export type FocusPreview = Data;

export function FocusProvider({ children, preview }: { children: React.ReactNode; preview?: Data }) {
  const data = useFocusData(preview);
  const pomo = useTimer(data.actions.addRecord, data.ready);
  return <FocusContext.Provider value={{ ...data, pomo }}>{children}</FocusContext.Provider>;
}

/** The focus data, or null outside the app (the local preview page). */
export function useFocusMaybe() {
  return useContext(FocusContext);
}

export function useFocus() {
  const v = useContext(FocusContext);
  if (!v) throw new Error("useFocus outside FocusProvider");
  return v;
}

/** "25:00" or "1:02:05". */
export function clock(ms: number) {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
}
/** "1h 40m" or "25m". */
export function duration(minutes: number) {
  const m = Math.round(minutes);
  const h = Math.floor(m / 60);
  return h ? `${h}h ${m % 60}m` : `${m}m`;
}
export function recordMinutes(r: FocusRecord) {
  return (new Date(r.ended_at).getTime() - new Date(r.started_at).getTime()) / 60_000;
}

/** The next date a countdown counts to: this year's or next year's for a yearly one. */
export function nextDate(c: Pick<Countdown, "on_date" | "repeat_yearly">, today: string) {
  if (!c.repeat_yearly || c.on_date >= today) return c.on_date;
  const md = c.on_date.slice(5);
  const y = Number(today.slice(0, 4));
  const thisYear = `${y}-${md}`;
  return thisYear >= today ? thisYear : `${y + 1}-${md}`;
}
