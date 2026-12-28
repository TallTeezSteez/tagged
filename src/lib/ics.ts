import type { TaggedEvent } from "@/lib/types";

// Builds the .ics file that Apple Calendar (or Google) subscribes to.

export type FeedEvent = {
  kind: "card" | "maintenance";
  id: string;
  title: string;
  day: string; // "YYYY-MM-DD"
  details: string;
};

function escapeText(text: string) {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

// Calendar files wrap long lines at 75 bytes; continuation lines start with a space.
function fold(line: string) {
  const encoder = new TextEncoder();
  const parts: string[] = [];
  let current = "";
  let bytes = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (bytes + size > (parts.length ? 74 : 75)) {
      parts.push(current);
      current = "";
      bytes = 0;
    }
    current += char;
    bytes += size;
  }
  parts.push(current);
  return parts.join("\r\n ");
}

const compactDate = (iso: string) => iso.replace(/-/g, "");

function nextDay(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

/** "2026-10-10T15:30:00.000Z" → "20261010T153000Z" */
const utcStamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");

export function buildFeed(events: FeedEvent[], taggedEvents: TaggedEvent[], appUrl: string) {
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Tagged//Tagged//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:Tagged",
    "X-WR-CALDESC:Projects and home maintenance",
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    "X-PUBLISHED-TTL:PT1H",
  ];

  for (const e of events) {
    const isCard = e.kind === "card";
    const path = isCard ? `/projects/${e.id}` : `/maintenance/${e.id}`;
    const description = isCard
      ? `Project${e.details ? ` · ${e.details}` : ""}`
      : `Maintenance · ${e.details}`;
    lines.push(
      "BEGIN:VEVENT",
      `UID:${e.kind}-${e.id}@tagged`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${compactDate(e.day)}`,
      `DTEND;VALUE=DATE:${compactDate(nextDay(e.day))}`,
      `SUMMARY:${escapeText(isCard ? e.title : `🔧 ${e.title}`)}`,
      `DESCRIPTION:${escapeText(`${description}\n${appUrl}${path}`)}`,
      `URL:${appUrl}${path}`,
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    );
  }

  for (const e of taggedEvents) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:event-${e.id}@tagged`,
      `DTSTAMP:${stamp}`,
      ...(e.all_day
        ? [`DTSTART;VALUE=DATE:${compactDate(e.start_date!)}`, `DTEND;VALUE=DATE:${compactDate(e.end_date!)}`]
        : [`DTSTART:${utcStamp(e.starts_at!)}`, `DTEND:${utcStamp(e.ends_at!)}`]),
      `SUMMARY:${escapeText(e.title)}`,
      ...(e.location ? [`LOCATION:${escapeText(e.location)}`] : []),
      ...(e.notes ? [`DESCRIPTION:${escapeText(e.notes)}`] : []),
      "END:VEVENT",
    );
  }

  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
