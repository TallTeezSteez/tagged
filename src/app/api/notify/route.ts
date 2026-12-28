import { createAdminClient } from "@/lib/supabase/admin";
import { dueToday, pushKeys, sendReminders, sendToUser } from "@/lib/push-server";
import { OWNER_ID, TIME_ZONE } from "@/lib/people";

// The daily "due today" alert. An hourly pg_cron job in Supabase (notify_tick) POSTs here with
// the shared secret from Supabase Vault (the database checks it, notify_secret_ok); this sends the alert to everyone whose chosen hour (Mountain time) it is
// and who has notifications on. No login (the secret is the key).
export async function POST(request: Request) {
  const given = request.headers.get("x-notify-secret");
  if (!given) return Response.json({ ok: false }, { status: 401 });
  const admin = createAdminClient();
  const { data: ok } = await admin.rpc("notify_secret_ok", { p_secret: given });
  if (ok !== true) return Response.json({ ok: false }, { status: 401 });
  if (!(await pushKeys(admin))) return Response.json({ ok: false, message: "Push keys aren't ready" }, { status: 500 });

  // Every 5 minutes reminder_tick() asks for the reminders whose time has come.
  const body = (await request.json().catch(() => ({}))) as { kind?: string };
  if (body.kind === "reminders") return Response.json({ ok: true, sent: await sendReminders(admin, OWNER_ID) });

  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, hour: "numeric", hour12: false }).format(new Date())) % 24;
  const { data, error } = await admin.from("user_settings").select("user_id").eq("notify_enabled", true).eq("notify_hour", hour);
  if (error) {
    console.error("Notify: settings", error);
    return Response.json({ ok: false }, { status: 500 });
  }
  let sent = 0;
  for (const { user_id } of (data ?? []) as { user_id: string }[]) {
    const message = await dueToday(admin, user_id, OWNER_ID);
    if (message) sent += await sendToUser(admin, user_id, message);
  }
  return Response.json({ ok: true, hour, sent });
}
