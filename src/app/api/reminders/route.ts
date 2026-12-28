import { createClient } from "@supabase/supabase-js";

// Reminders sync (Tagged 3 brief): the iPhone Shortcut "Tagged to Reminders" reads this every
// morning and copies what's due into Apple Reminders (Apple doesn't let web apps write there).
// No login: the person's private capture key (Settings → Send to your Inbox) is the key, and
// the database checks it (reminders_feed). Returns their projects (theirs, Both and
// unassigned) and maintenance due in the next `days` days (default 14), late ones included.
//
// GET /api/reminders?key=…&days=14 → JSON [{ title, due, notes, list, link }]

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const key = params.get("key") ?? "";
  const days = Math.min(90, Math.max(0, Number(params.get("days") ?? 14) || 14));
  if (!key) return Response.json({ ok: false, message: "Missing key." }, { status: 401 });

  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false },
  });
  const { data, error } = await supabase.rpc("reminders_feed", { capture_key: key, p_days: days });
  if (error) {
    const bad = error.code === "28000";
    if (!bad) console.error("Reminders feed failed", error);
    return Response.json(
      { ok: false, message: bad ? "That key isn't right. Copy it again from Settings." : "Couldn't load. Try again." },
      { status: bad ? 401 : 500 },
    );
  }
  const origin = new URL(request.url).origin;
  const rows = (data ?? []) as { kind: string; id: string; title: string; due: string; notes: string }[];
  const items = rows.map((r) => ({
    title: r.title,
    due: r.due,
    notes: [r.notes?.trim(), `${origin}/${r.kind === "project" ? "projects" : "maintenance"}/${r.id}`].filter(Boolean).join("\n\n"),
    list: r.kind === "project" ? "Projects" : "Maintenance",
    link: `${origin}/${r.kind === "project" ? "projects" : "maintenance"}/${r.id}`,
  }));
  return Response.json(items, { headers: { "Cache-Control": "no-store" } });
}
