import { P1, P2 } from "@/lib/people";
import { NextResponse, type NextRequest } from "next/server";
import { isLoggedIn } from "@/lib/api-auth";
import { disconnectAccount, GoogleError, syncCalendars } from "@/lib/google";

// POST { owner, action: "disconnect" | "refresh" }
// Disconnect a Google account, or re-check which calendars it has.
export async function POST(request: NextRequest) {
  if (!(await isLoggedIn())) return NextResponse.json({ error: "Not logged in" }, { status: 401 });
  const { owner, action } = await request.json().catch(() => ({}));
  if (owner !== P1 && owner !== P2) return NextResponse.json({ error: "Bad owner" }, { status: 400 });
  try {
    if (action === "refresh") await syncCalendars(owner);
    else await disconnectAccount(owner);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("Google account change failed", e);
    return NextResponse.json(
      { error: e instanceof GoogleError ? e.message : "That didn't work. Try again." },
      { status: 500 },
    );
  }
}
