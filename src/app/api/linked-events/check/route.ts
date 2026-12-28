import { NextResponse, type NextRequest } from "next/server";
import { fetchCalendarText, normalizeCalendarUrl, parseEvents } from "@/lib/linked-events";
import { createClient } from "@/lib/supabase/server";

// Tries a calendar link before saving it, so a bad paste is caught right away.
// POST { url }  →  { ok: true, upcoming: number } or { ok: false, error }
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims) return NextResponse.json({ ok: false, error: "Not logged in" }, { status: 401 });

  const { url } = await request.json().catch(() => ({ url: "" }));
  const link = normalizeCalendarUrl(String(url ?? ""));
  if (!/^https:\/\//i.test(link)) {
    return NextResponse.json({ ok: false, error: "That doesn't look like a calendar link." });
  }
  try {
    const now = new Date();
    const events = parseEvents("check", await fetchCalendarText(link), now, new Date(+now + 60 * 86_400_000));
    return NextResponse.json({ ok: true, url: link, upcoming: events.length });
  } catch {
    return NextResponse.json({ ok: false, error: "Couldn't read a calendar at that link." });
  }
}
