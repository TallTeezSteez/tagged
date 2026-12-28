import { NextResponse, type NextRequest } from "next/server";
import {
  createEvent,
  deleteEvent,
  GoogleError,
  moveEvent,
  updateEvent,
} from "@/lib/google";
import { createClient } from "@/lib/supabase/server";
import type { EventFields, LinkedCalendar } from "@/lib/types";

type Ref = { calendarId: string; eventId: string; recurring?: boolean };

// Change events in a connected Google calendar. Calendar ids are Tagged's linked calendar ids.
// POST { action: "save", calendarId, fields, timeZone, from?: Ref }
//   No "from": a new event. "from" in the same calendar: an edit.
//   "from" in another Google calendar: moved there, then edited.
// POST { action: "delete", from: Ref }
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims) return NextResponse.json({ error: "Not logged in" }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const { data: calendars } = await supabase.from("linked_calendars").select("*");
  const find = (id: unknown) =>
    (calendars as LinkedCalendar[] | null)?.find((c) => c.id === id && c.google_calendar_id && c.google_can_edit);

  try {
    const from = body.from as Ref | undefined;
    const source = from && find(from.calendarId);
    if (from && !source) throw new GoogleError("That calendar can't be changed from Tagged.", 400);

    if (body.action === "delete") {
      if (!source) throw new GoogleError("Nothing to delete.", 400);
      await deleteEvent(source.owner, source.google_calendar_id!, from!.eventId);
      return NextResponse.json({ ok: true });
    }

    const target = find(body.calendarId);
    const fields = body.fields as EventFields;
    const timeZone = String(body.timeZone || "UTC");
    if (!target) throw new GoogleError("That calendar can't be changed from Tagged.", 400);
    if (!fields?.title?.trim() || !fields.start || !fields.end) throw new GoogleError("Missing details.", 400);

    if (!source) {
      await createEvent(target.owner, target.google_calendar_id!, fields, timeZone);
    } else if (source.id === target.id) {
      await updateEvent(target.owner, target.google_calendar_id!, from!.eventId, fields, timeZone);
    } else if (source.owner === target.owner && !from!.recurring) {
      const id = await moveEvent(source.owner, source.google_calendar_id!, from!.eventId, target.google_calendar_id!);
      await updateEvent(target.owner, target.google_calendar_id!, id, fields, timeZone);
    } else {
      // Across accounts, or one repeat of a repeating event: copy it over, then remove the original.
      await createEvent(target.owner, target.google_calendar_id!, fields, timeZone);
      await deleteEvent(source.owner, source.google_calendar_id!, from!.eventId);
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("Google event change failed", e);
    const message = e instanceof GoogleError ? e.message : "That didn't save. Try again.";
    return NextResponse.json({ error: message }, { status: e instanceof GoogleError ? e.status : 500 });
  }
}
