import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { dueToday, pushKeys, sendToUser } from "@/lib/push-server";
import { OWNER_ID } from "@/lib/people";

// Settings → Notifications → Send a test: sends today's alert (or a hello) to your own devices now.
export async function POST() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return Response.json({ ok: false, message: "Log in first." }, { status: 401 });
  const admin = createAdminClient();
  if (!(await pushKeys(admin))) return Response.json({ ok: false, message: "Notifications aren't set up on the server yet." }, { status: 500 });
  const message = (await dueToday(admin, auth.user.id, OWNER_ID)) ?? {
    title: "Tagged notifications are on",
    body: "Nothing is due today. You'll get a note on days something is.",
    url: "/projects?l=today",
  };
  const sent = await sendToUser(admin, auth.user.id, message);
  return Response.json({
    ok: sent > 0,
    message: sent ? `Sent to ${sent} ${sent === 1 ? "device" : "devices"}.` : "No device is signed up yet. Turn notifications on first.",
  });
}
