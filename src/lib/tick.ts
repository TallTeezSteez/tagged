// The timed work: reminders, the daily "due today" alert, and archiving finished projects. Something outside (a timer at Neon,
// see docs/timed-jobs.md) knocks on /api/tick every 5 minutes. Most knocks do nothing and never wake the database: the last
// look left a note saying when the next thing is due, and any change to a reminder throws that note away.
import { onChange, pool, readCache, setCache } from "@/backend/db";
import { mountainNow, type Habit } from "@/lib/habits-math";
import { OWNER_ID, TIME_ZONE } from "@/lib/people";
import { dueToday, pushKeys, sendReminders, sendToUser } from "@/lib/push-server";
import { createAdminClient } from "@/lib/supabase/admin";

const MINUTE = 60_000;
const LONGEST = 6 * 60 * MINUTE;
const MATTERS = new Set(["cards", "checklist_items", "todos", "work_cards", "work_todos", "habits", "user_settings", "app_settings"]);
onChange((tables) => {
  if (tables.some((t) => MATTERS.has(t))) return setCache("next-look", 0, 86_400);
});

/** Milliseconds until this time of day ("07:30") comes round again where the owner lives. */
export function untilTime(target: string, now: Date) {
  const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const wait = (mins(target) - mins(mountainNow(now).time) + 1440) % 1440;
  return (wait || 1440) * MINUTE - (now.getTime() % MINUTE);
}

type Waiting = { at: Date | null; nag: Date | null; hours: number[] | null; habits: Pick<Habit, "reminders" | "constant_reminder">[] | null; nagged: Date | null };
/** When the next thing could be due: never later than 6 hours from now. */
export function nextLook(w: Waiting, now: Date): number {
  const t = now.getTime();
  const times = [t + LONGEST];
  if (w.at) times.push(w.at.getTime());
  const again = (last: Date) => {
    const at = Math.max(t, last.getTime() + 30 * MINUTE);
    const { time } = mountainNow(new Date(at));
    return time >= "07:00" && time < "21:00" ? at : t + untilTime("07:00", now);
  };
  if (w.nag) times.push(again(w.nag));
  if (w.nagged) times.push(again(w.nagged));
  for (const h of w.hours ?? []) times.push(t + untilTime(`${String(h).padStart(2, "0")}:00`, now));
  for (const h of w.habits ?? []) for (const r of h.reminders ?? []) times.push(t + untilTime(r.slice(0, 5), now));
  return Math.min(...times);
}

const WAITING = `select
  (select min(x) from (
    select min(remind_at) x from public.cards where reminded_at is null union all select min(remind_at) from public.checklist_items where reminded_at is null
    union all select min(remind_at) from public.todos where reminded_at is null union all select min(remind_at) from public.work_cards where reminded_at is null
    union all select min(remind_at) from public.work_todos where reminded_at is null) a) as at,
  (select min(x) from (
    select min(reminded_at) x from public.cards where remind_constant and status <> 'done' and archived_at is null
    union all select min(reminded_at) from public.work_cards where remind_constant and status <> 'done' and archived_at is null) b) as nag,
  (select array_agg(distinct notify_hour::int) from public.user_settings where notify_enabled) as hours,
  (select json_agg(json_build_object('reminders', reminders, 'constant_reminder', constant_reminder)) from public.habits where archived_at is null) as habits,
  (select min(last_reminded_at) from public.habits where archived_at is null and constant_reminder and last_reminded_at > now() - interval '12 hours') as nagged`;

export async function tick(now = new Date()) {
  const next = await readCache<number>("next-look");
  if (next && now.getTime() < next) return { ok: true, idle: true };
  // One at a time, so nobody gets the same alert twice.
  const mine = await pool().query(
    "insert into backend.jobs (name, busy_until) values ('tick', now() + interval '3 minutes') on conflict (name) do update set busy_until = excluded.busy_until where backend.jobs.busy_until < now()",
  );
  if (!mine.rowCount) return { ok: true, busy: true };
  try {
    await pool().query("select public.auto_archive_cards(), public.work_auto_archive_cards()");
    const admin = createAdminClient();
    let sent = 0;
    if (await pushKeys(admin)) {
      sent += await sendReminders(admin, OWNER_ID);
      const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, hour: "numeric", hour12: false }).format(now)) % 24;
      const { rows } = await pool().query("select user_id from public.user_settings where notify_enabled and notify_hour = $1", [hour]);
      if (rows.length) {
        const first = await pool().query(
          "insert into backend.jobs (name, ran_for) values ('daily', $1) on conflict (name) do update set ran_for = excluded.ran_for where backend.jobs.ran_for is distinct from excluded.ran_for",
          [`${mountainNow(now).day} ${hour}`],
        );
        for (const { user_id } of first.rowCount ? rows : []) {
          const message = await dueToday(admin, user_id, OWNER_ID);
          if (message) sent += await sendToUser(admin, user_id, message);
        }
      }
    }
    // Put the note back last: sending marks things as sent, which counts as a change.
    const waiting = (await pool().query(WAITING)).rows[0] as Waiting;
    await setCache("next-look", nextLook(waiting, now), 86_400);
    return { ok: true, sent };
  } finally {
    await pool().query("update backend.jobs set busy_until = '-infinity' where name = 'tick'");
  }
}
