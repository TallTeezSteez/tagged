// Web push from the server (daily "due today" alerts). Server code only: it reads the
// VAPID private key (kept in Supabase Vault). Plain file (no "use client"), so API routes can
// import it.
import { APP_URL, P1, P2, TIME_ZONE } from "@/lib/people";
import { checkMap, dueOn, mountainNow, reminderDue, shiftDay, type Habit, type HabitCheck } from "@/lib/habits-math";
import webpush from "web-push";
import type { SupabaseClient } from "@supabase/supabase-js";

export type PushMessage = { title: string; body: string; url: string };

type Keys = { public_key: string | null; private_key: string | null };

/** The web push public key, making and saving the pair in Supabase Vault the first time
 *  (push_keys / push_keys_save). Also gets web-push ready to send. Null if it can't. */
export async function pushKeys(admin: SupabaseClient): Promise<string | null> {
  const read = async () => {
    const { data, error } = await admin.rpc("push_keys");
    if (error) {
      console.error("Push keys", error);
      return null;
    }
    return ((Array.isArray(data) ? data[0] : data) ?? null) as Keys | null;
  };
  let keys = await read();
  if (!keys) return null;
  if (!keys.public_key || !keys.private_key) {
    const made = webpush.generateVAPIDKeys();
    const { error } = await admin.rpc("push_keys_save", { p_public: made.publicKey, p_private: made.privateKey });
    if (error) {
      console.error("Push keys save", error);
      return null;
    }
    keys = await read();
    if (!keys?.public_key || !keys.private_key) return null;
  }
  webpush.setVapidDetails(APP_URL, keys.public_key, keys.private_key);
  return keys.public_key;
}

/** Sends to every device a person turned notifications on for; forgets devices that are gone. */
export async function sendToUser(admin: SupabaseClient, userId: string, message: PushMessage) {
  const { data } = await admin.from("push_subscriptions").select("id, endpoint, p256dh, auth").eq("user_id", userId);
  let sent = 0;
  for (const s of (data ?? []) as { id: string; endpoint: string; p256dh: string; auth: string }[]) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(message), {
        TTL: 60 * 60 * 6,
      });
      sent++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      // 404/410: the phone turned notifications off or the app was removed.
      if (code === 404 || code === 410) await admin.from("push_subscriptions").delete().eq("id", s.id);
      else console.error("Push failed", code, e);
    }
  }
  return sent;
}

/** "3 due today: Furnace filter, Basement Office, +1 more" for one person, or null if nothing. */
export async function dueToday(admin: SupabaseClient, userId: string, ownerId: string): Promise<PushMessage | null> {
  const who = userId === ownerId ? P1 : P2;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(new Date());
  const [cards, maint] = await Promise.all([
    admin
      .from("cards")
      .select("*")
      .is("archived_at", null)
      .in("status", ["todo", "doing", "on_hold", "someday"])
      .lte("due_date", today),
    admin.from("maintenance_items").select("title, next_due").lte("next_due", today),
  ]);
  // A private project (the private_projects migration) only counts for the person it's private to.
  const projects = ((cards.data ?? []) as { title: string; due_date: string; assignee: string | null; private_to?: string | null }[]).filter(
    (c) => (!c.assignee || c.assignee === who || c.assignee === "both") && (!c.private_to || c.private_to === userId),
  );
  const upkeep = (maint.data ?? []) as { title: string; next_due: string }[];
  const all = [
    ...projects.map((c) => ({ title: c.title, late: c.due_date < today })),
    ...upkeep.map((m) => ({ title: m.title, late: m.next_due < today })),
  ];
  if (!all.length) return null;
  const late = all.filter((x) => x.late).length;
  const names = all.slice(0, 3).map((x) => x.title);
  const more = all.length > 3 ? `, +${all.length - 3} more` : "";
  return {
    title: late ? `${all.length} due today (${late} late)` : `${all.length} due today`,
    body: `${names.join(", ")}${more}`,
    url: "/projects?l=today",
  };
}

/** Sends every reminder whose time has come (items not done, not yet sent) and marks them sent.
 *  A project goes to its person (both for Both or nobody), or only to the person it's private
 *  to; a step follows its project; an Area to-do goes to both of you. */
export async function sendReminders(admin: SupabaseClient, ownerId: string): Promise<number> {
  const now = new Date().toISOString();
  const [cards, items, todos, people] = await Promise.all([
    admin.from("cards").select("*").lte("remind_at", now).is("reminded_at", null),
    admin.from("checklist_items").select("id, title, card_id, done").lte("remind_at", now).is("reminded_at", null),
    admin.from("todos").select("id, title, folder_id, done").lte("remind_at", now).is("reminded_at", null),
    admin.from("push_subscriptions").select("user_id"),
  ]);
  const everyone = [...new Set(((people.data ?? []) as { user_id: string }[]).map((p) => p.user_id))];
  type Who = { assignee: string | null; private_to?: string | null };
  const forAssignee = ({ assignee: a, private_to }: Who) =>
    private_to
      ? everyone.filter((u) => u === private_to)
      : a === P1
        ? everyone.filter((u) => u === ownerId)
        : a === P2
          ? everyone.filter((u) => u !== ownerId)
          : everyone;
  const stepCards = new Map<string, { title: string } & Who>();
  const stepRows = (items.data ?? []) as { id: string; title: string; card_id: string; done: boolean }[];
  if (stepRows.length) {
    const { data } = await admin.from("cards").select("*").in("id", [...new Set(stepRows.map((s) => s.card_id))]);
    for (const c of (data ?? []) as ({ id: string; title: string } & Who)[]) stepCards.set(c.id, c);
  }
  let sent = 0;
  const send = async (users: string[], message: PushMessage) => {
    for (const u of users) sent += await sendToUser(admin, u, message);
  };
  for (const c of (cards.data ?? []) as ({ id: string; title: string; status: string } & Who)[]) {
    if (c.status !== "done") await send(forAssignee(c), { title: "Reminder", body: c.title, url: `/projects/${c.id}` });
    await admin.from("cards").update({ reminded_at: now }).eq("id", c.id);
  }
  for (const s of stepRows) {
    const card = stepCards.get(s.card_id);
    if (!s.done && card) await send(forAssignee(card), { title: "Reminder", body: `${s.title} · ${card.title}`, url: `/projects/${s.card_id}` });
    await admin.from("checklist_items").update({ reminded_at: now }).eq("id", s.id);
  }
  for (const t of (todos.data ?? []) as { id: string; title: string; folder_id: string; done: boolean }[]) {
    if (!t.done) await send(everyone, { title: "Reminder", body: t.title, url: `/projects?l=area&f=${t.folder_id}` });
    await admin.from("todos").update({ reminded_at: now }).eq("id", t.id);
  }
  // A constant reminder (matrix_and_dates migration) comes back every 30 minutes until the
  // project is done, from 7 AM to 9 PM Mountain. Before the migration the query fails quietly.
  const hour = Number(new Date().toLocaleString("en-US", { timeZone: TIME_ZONE, hour: "numeric", hour12: false }));
  if (hour >= 7 && hour < 21) {
    const again = new Date(Date.now() - 30 * 60_000).toISOString();
    const nag = await admin.from("cards").select("*").eq("remind_constant", true).not("reminded_at", "is", null).lte("reminded_at", again).neq("status", "done").is("archived_at", null);
    for (const c of (nag.data ?? []) as ({ id: string; title: string } & Who)[]) {
      await send(forAssignee(c), { title: "Reminder", body: c.title, url: `/projects/${c.id}` });
      await admin.from("cards").update({ reminded_at: now }).eq("id", c.id);
    }
  }
  // Work cards and Work Area to-dos (the work_reminders migration) are the owner's alone. Before
  // that migration the queries just fail and nothing is sent.
  const one = everyone.filter((u) => u === ownerId);
  const [workCards, workTodos] = await Promise.all([
    admin.from("work_cards").select("id, title, status, archived_at").lte("remind_at", now).is("reminded_at", null),
    admin.from("work_todos").select("id, title, area_id, done").lte("remind_at", now).is("reminded_at", null),
  ]);
  for (const c of (workCards.data ?? []) as { id: string; title: string; status: string; archived_at: string | null }[]) {
    if (c.status !== "done" && !c.archived_at) await send(one, { title: "Reminder", body: c.title, url: `/work?c=${c.id}` });
    await admin.from("work_cards").update({ reminded_at: now }).eq("id", c.id);
  }
  // A constant reminder on a Work card (the work_matrix_and_dates migration) comes back every 30
  // minutes until it's done, from 7 AM to 9 PM Mountain, like a project's. Before the migration
  // the query fails quietly.
  if (hour >= 7 && hour < 21) {
    const again = new Date(Date.now() - 30 * 60_000).toISOString();
    const nag = await admin.from("work_cards").select("id, title").eq("remind_constant", true).not("reminded_at", "is", null).lte("reminded_at", again).neq("status", "done").is("archived_at", null);
    for (const c of (nag.data ?? []) as { id: string; title: string }[]) {
      await send(one, { title: "Reminder", body: c.title, url: `/work?c=${c.id}` });
      await admin.from("work_cards").update({ reminded_at: now }).eq("id", c.id);
    }
  }
  for (const t of (workTodos.data ?? []) as { id: string; title: string; area_id: string; done: boolean }[]) {
    if (!t.done) await send(one, { title: "Reminder", body: t.title, url: `/work?l=area&a=${t.area_id}` });
    await admin.from("work_todos").update({ reminded_at: now }).eq("id", t.id);
  }
  // Habits (the focus_habits_countdowns migration): a reminder time that's passed today, on a
  // day it's on and not checked in yet, to its owner (and the other person when it's shared).
  // A constant reminder repeats every 30 minutes until it's checked in. Before the migration
  // the query fails and nothing is sent.
  const habitsQ = await admin.from("habits").select("*").is("archived_at", null);
  const habits = ((habitsQ.data ?? []) as (Habit & { reminded_key: string | null; last_reminded_at: string | null })[]).filter((h) => h.reminders?.length);
  if (habits.length) {
    const { day } = mountainNow(new Date());
    const { data: checks } = await admin
      .from("habit_checks")
      .select("*")
      .in("habit_id", habits.map((h) => h.id))
      .gte("day", shiftDay(day, -7));
    const map = checkMap((checks ?? []) as HabitCheck[]);
    for (const h of habits) {
      const due = reminderDue(h, new Date());
      if (!due || !dueOn(h, map, day)) continue;
      const users = h.shared ? everyone : everyone.filter((u) => u === h.owner);
      await send(users, { title: "Habit", body: `${h.icon_path ? "" : `${h.icon} `}${h.name}`, url: `/habits?h=${h.id}` });
      await admin.from("habits").update({ reminded_key: due.key, last_reminded_at: now }).eq("id", h.id);
    }
  }
  return sent;
}
