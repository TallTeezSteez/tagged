import { NextResponse, type NextRequest } from "next/server";
import { listEvents } from "@/lib/google";
import { fetchCalendarText, parseEvents, type LinkedEvent } from "@/lib/linked-events";
import { createClient } from "@/lib/supabase/server";

// Events from the linked outside calendars, for the Calendar tab.
// GET /api/linked-events?start=<ISO>&end=<ISO>
export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims) return NextResponse.json({ error: "Not logged in" }, { status: 401 });

  const start = new Date(request.nextUrl.searchParams.get("start") ?? "");
  const end = new Date(request.nextUrl.searchParams.get("end") ?? "");
  if (Number.isNaN(+start) || Number.isNaN(+end) || end <= start || +end - +start > 100 * 86_400_000) {
    return NextResponse.json({ error: "Bad date range" }, { status: 400 });
  }

  const { data: calendars } = await supabase
    .from("linked_calendars")
    .select("id, url, owner, google_calendar_id")
    .eq("enabled", true);

  const results = await Promise.allSettled(
    (calendars ?? []).map(async (c) =>
      c.google_calendar_id
        ? listEvents(c.owner, c.id, c.google_calendar_id, start, end)
        : parseEvents(c.id, await fetchCalendarText(c.url), start, end),
    ),
  );

  const events: LinkedEvent[] = [];
  const failed: string[] = [];
  results.forEach((r, i) => {
    if (r.status === "fulfilled") events.push(...r.value);
    else {
      console.error("Linked calendar failed", calendars![i].id, r.reason);
      failed.push(calendars![i].id);
    }
  });
  return NextResponse.json({ events, failed });
}
