import { P1, NAME1, NAME2 } from "@/lib/people";
import type { LinkedEvent } from "@/lib/linked-events";
import { createAdminClient } from "@/lib/supabase/admin";
import type { EventFields, Person } from "@/lib/types";

// Two-way Google Calendar, for server code only.
// Each of you connects your own Google account once; the long-lived key Google
// gives back is kept in the database and swapped for short-lived access as needed.

const SCOPES = [
  "openid",
  "email",
  "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
  "https://www.googleapis.com/auth/calendar.events",
];

const API = "https://www.googleapis.com/calendar/v3";

export class GoogleError extends Error {
  constructor(
    message: string,
    public status = 500,
  ) {
    super(message);
  }
}

function clientId() {
  const id = process.env.GOOGLE_CLIENT_ID;
  const secret = process.env.GOOGLE_CLIENT_SECRET;
  if (!id || !secret) throw new GoogleError("Google isn't set up yet (missing GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET).");
  return { id, secret };
}

export const redirectUri = (origin: string) => `${origin}/api/google/callback`;

export function authUrl(origin: string, state: string) {
  const params = new URLSearchParams({
    client_id: clientId().id,
    redirect_uri: redirectUri(origin),
    response_type: "code",
    scope: SCOPES.join(" "),
    access_type: "offline", // gives a key that lasts, so it works while the app is closed
    prompt: "consent select_account", // always hand back that key, and let you pick the account
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

type TokenResponse = {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  id_token?: string;
  error?: string;
};

async function tokenRequest(body: Record<string, string>): Promise<TokenResponse> {
  const { id, secret } = clientId();
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: id, client_secret: secret, ...body }),
    cache: "no-store",
  });
  return res.json();
}

/** Finish connecting: trade the one-time code for keys and save them. */
export async function connectAccount(owner: Person, code: string, origin: string) {
  const t = await tokenRequest({
    code,
    grant_type: "authorization_code",
    redirect_uri: redirectUri(origin),
  });
  if (!t.access_token || !t.refresh_token) throw new GoogleError(`Google didn't connect (${t.error ?? "no key"}).`);
  // The id token came straight from Google, so its contents can be read as-is.
  const claims = t.id_token ? JSON.parse(Buffer.from(t.id_token.split(".")[1], "base64url").toString()) : {};

  const admin = createAdminClient();
  const { error } = await admin.from("google_accounts").upsert({
    owner,
    email: claims.email ?? "Google account",
    refresh_token: t.refresh_token,
    access_token: t.access_token,
    access_expires_at: new Date(Date.now() + t.expires_in * 1000).toISOString(),
    connected_at: new Date().toISOString(),
  });
  if (error) throw new GoogleError(error.message);
  forgetAccessToken(owner);
  await syncCalendars(owner);
}

/** Forget an account: tell Google, and remove its calendars from Tagged. */
export async function disconnectAccount(owner: Person) {
  const admin = createAdminClient();
  const { data } = await admin.from("google_accounts").select("refresh_token").eq("owner", owner).maybeSingle();
  if (data) {
    await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(data.refresh_token)}`, {
      method: "POST",
    }).catch(() => {});
  }
  await admin.from("google_accounts").delete().eq("owner", owner);
  forgetAccessToken(owner);
  await admin.from("linked_calendars").delete().eq("owner", owner).not("google_calendar_id", "is", null);
}

// Access keys already looked up, so several calendars in one account (and requests
// close together) share one lookup and one renewal instead of each doing their own.
const keys = new Map<Person, Promise<{ token: string; until: number }>>();

/** A working access key for one person's Google account. */
async function accessToken(owner: Person) {
  let key = keys.get(owner);
  if (key) {
    const known = await key.catch(() => null);
    if (known && known.until > Date.now()) return known.token;
    if (keys.get(owner) === key) keys.delete(owner);
    return accessToken(owner);
  }
  key = loadAccessToken(owner);
  keys.set(owner, key);
  key.catch(() => keys.get(owner) === key && keys.delete(owner));
  return (await key).token;
}

/** Forget a remembered key, so the next call reads it fresh. */
function forgetAccessToken(owner: Person) {
  keys.delete(owner);
}

async function loadAccessToken(owner: Person) {
  const admin = createAdminClient();
  const { data } = await admin.from("google_accounts").select("*").eq("owner", owner).maybeSingle();
  if (!data) throw new GoogleError("That Google account isn't connected.", 400);
  const expires = new Date(data.access_expires_at).getTime();
  if (data.access_token && expires > Date.now() + 60_000) {
    return { token: data.access_token as string, until: expires - 60_000 };
  }
  const t = await tokenRequest({ refresh_token: data.refresh_token, grant_type: "refresh_token" });
  if (!t.access_token) {
    throw new GoogleError("Google needs you to connect again. Go to Settings → Google Calendar.", 401);
  }
  await admin
    .from("google_accounts")
    .update({
      access_token: t.access_token,
      access_expires_at: new Date(Date.now() + t.expires_in * 1000).toISOString(),
    })
    .eq("owner", owner);
  return { token: t.access_token, until: Date.now() + (t.expires_in - 60) * 1000 };
}

/** Call the Google Calendar API as one of you. */
async function google<T>(owner: Person, path: string, init: RequestInit = {}, retry = true): Promise<T> {
  const token = await accessToken(owner);
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...init.headers },
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (res.status === 204) return undefined as T;
  // A remembered key Google no longer accepts (say, after reconnecting): read it fresh once.
  if (res.status === 401 && retry) {
    forgetAccessToken(owner);
    return google(owner, path, init, false);
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = body?.error?.message ?? `Google returned ${res.status}`;
    throw new GoogleError(
      res.status === 403 ? `Google won't allow that change: ${message}` : message,
      res.status,
    );
  }
  return body as T;
}

type GoogleCalendar = {
  id: string;
  summary: string;
  summaryOverride?: string;
  primary?: boolean;
  selected?: boolean;
  accessRole: "owner" | "writer" | "reader" | "freeBusyReader";
};

const COLORS = ["blue", "pink", "purple", "teal", "green", "orange", "brown", "gray"] as const;

/** Add each calendar in a Google account to the linked calendars (and drop ones that are gone). */
export async function syncCalendars(owner: Person) {
  const list = await google<{ items: GoogleCalendar[] }>(owner, "/users/me/calendarList");
  const calendars = list.items.filter((c) => c.accessRole !== "freeBusyReader");

  const admin = createAdminClient();
  const { data: existing } = await admin.from("linked_calendars").select("id, owner, google_calendar_id, color");
  const mine = new Map(
    (existing ?? [])
      .filter((c) => c.owner === owner && c.google_calendar_id)
      .map((c) => [c.google_calendar_id as string, c]),
  );

  // New calendars get a color nobody's using yet, starting with the owner's usual one.
  const used = new Set((existing ?? []).map((c) => c.color));
  const start = owner === P1 ? 0 : 1;
  const nextColor = () => {
    const free = [...COLORS.slice(start), ...COLORS.slice(0, start)].find((c) => !used.has(c)) ?? COLORS[start];
    used.add(free);
    return free;
  };

  const primaryFirst = [...calendars].sort((a, b) => Number(!!b.primary) - Number(!!a.primary));
  for (const c of primaryFirst) {
    const known = mine.get(c.id);
    const google_can_edit = c.accessRole === "owner" || c.accessRole === "writer";
    const { error } = known
      ? await admin.from("linked_calendars").update({ google_can_edit }).eq("id", known.id)
      : await admin.from("linked_calendars").insert({
          owner,
          google_calendar_id: c.id,
          google_can_edit,
          name: c.primary ? `${owner === P1 ? NAME1 : NAME2}'s Google` : (c.summaryOverride ?? c.summary),
          color: nextColor(),
          enabled: !!c.selected,
          url: null,
        });
    if (error) throw new GoogleError(error.message);
  }
  const gone = [...mine.keys()].filter((id) => !calendars.some((c) => c.id === id));
  if (gone.length) {
    await admin.from("linked_calendars").delete().eq("owner", owner).in("google_calendar_id", gone);
  }
}

type GoogleTime = { date?: string; dateTime?: string; timeZone?: string };
type GoogleEvent = {
  id: string;
  status?: string;
  summary?: string;
  location?: string;
  description?: string;
  start: GoogleTime;
  end: GoogleTime;
  recurringEventId?: string;
};

/** Google notes can be HTML; show them as plain text. */
function plainText(html: string) {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .trim();
}

/** Events in one Google calendar between two dates, with repeats spelled out. */
export async function listEvents(
  owner: Person,
  linkedId: string,
  googleCalendarId: string,
  start: Date,
  end: Date,
): Promise<LinkedEvent[]> {
  const out: LinkedEvent[] = [];
  let pageToken: string | undefined;
  do {
    const params = new URLSearchParams({
      timeMin: start.toISOString(),
      timeMax: end.toISOString(),
      singleEvents: "true",
      maxResults: "2500",
    });
    if (pageToken) params.set("pageToken", pageToken);
    const page = await google<{ items: GoogleEvent[]; nextPageToken?: string }>(
      owner,
      `/calendars/${encodeURIComponent(googleCalendarId)}/events?${params}`,
    );
    for (const e of page.items) {
      if (e.status === "cancelled") continue;
      const allDay = !!e.start.date;
      out.push({
        calendarId: linkedId,
        eventId: e.id,
        recurring: !!e.recurringEventId,
        title: e.summary || "(No title)",
        allDay,
        start: allDay ? e.start.date! : new Date(e.start.dateTime!).toISOString(),
        end: allDay ? e.end.date! : new Date(e.end.dateTime!).toISOString(),
        location: e.location ?? "",
        notes: plainText(e.description ?? ""),
      });
    }
    pageToken = page.nextPageToken;
  } while (pageToken);
  return out;
}

function googleBody(f: EventFields, timeZone: string) {
  const time = (value: string): GoogleTime => (f.allDay ? { date: value } : { dateTime: value, timeZone });
  return {
    summary: f.title.trim(),
    location: f.location.trim(),
    description: f.notes.trim(),
    start: time(f.start),
    end: time(f.end),
  };
}

const eventsPath = (calendarId: string) => `/calendars/${encodeURIComponent(calendarId)}/events`;

export async function createEvent(owner: Person, calendarId: string, f: EventFields, timeZone: string) {
  const e = await google<GoogleEvent>(owner, eventsPath(calendarId), {
    method: "POST",
    body: JSON.stringify(googleBody(f, timeZone)),
  });
  return e.id;
}

/** Edits a single event. For a repeating event, only this one repeat changes. */
export async function updateEvent(owner: Person, calendarId: string, eventId: string, f: EventFields, timeZone: string) {
  await google(owner, `${eventsPath(calendarId)}/${encodeURIComponent(eventId)}`, {
    method: "PATCH",
    body: JSON.stringify(googleBody(f, timeZone)),
  });
}

/** For a repeating event, only this one repeat is deleted. */
export async function deleteEvent(owner: Person, calendarId: string, eventId: string) {
  try {
    await google(owner, `${eventsPath(calendarId)}/${encodeURIComponent(eventId)}`, { method: "DELETE" });
  } catch (e) {
    if (e instanceof GoogleError && e.status === 410) return; // already gone
    throw e;
  }
}

/** Move an event to another calendar in the same Google account (keeps guests and reminders). */
export async function moveEvent(owner: Person, fromCalendarId: string, eventId: string, toCalendarId: string) {
  const params = new URLSearchParams({ destination: toCalendarId });
  const e = await google<GoogleEvent>(
    owner,
    `${eventsPath(fromCalendarId)}/${encodeURIComponent(eventId)}/move?${params}`,
    { method: "POST" },
  );
  return e.id;
}
