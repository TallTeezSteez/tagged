"use client";

import { NAME1, NAME2, P1, P2 } from "@/lib/people";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { CALENDAR_COLORS, type CalendarColor, type LinkedCalendar, type Person } from "@/lib/types";
import { CheckIcon } from "./icons";
import { Segmented } from "./segmented";
import { Sheet } from "./sheet";

const OWNERS: { value: Person; label: string }[] = [
  { value: P1, label: NAME1 },
  { value: P2, label: NAME2 },
];

/** Add a new linked calendar, or edit/remove an existing one. */
export function LinkCalendarSheet({
  calendar,
  onClose,
}: {
  calendar?: LinkedCalendar;
  onClose: () => void;
}) {
  const { actions } = useStore();
  const [name, setName] = useState(calendar?.name ?? "");
  const [owner, setOwner] = useState<Person>(calendar?.owner ?? P1);
  const [url, setUrl] = useState(calendar?.url ?? "");
  // New calendars start blue for the owner, pink for the other person, until a color is picked.
  const [picked, setPicked] = useState<CalendarColor | null>(calendar?.color ?? null);
  const color = picked ?? (owner === P1 ? "blue" : "pink");
  const [status, setStatus] = useState<{ busy?: boolean; error?: string }>({});
  // Calendars from a connected Google account have no link; only the name and color change here.
  const fromGoogle = !!calendar?.google_calendar_id;

  const input =
    "w-full rounded-lg border border-line bg-panel px-4 py-3.5 text-base outline-none focus:border-accent";

  async function save() {
    if (!name.trim()) return setStatus({ error: `Give it a name, like “${NAME1}'s calendar”.` });
    if (fromGoogle) {
      actions.updateLinkedCalendar(calendar.id, { name: name.trim(), color });
      return onClose();
    }
    let link = url.trim();
    if (!calendar || link !== (calendar.url ?? "")) {
      // Make sure the link really is a calendar before saving it.
      setStatus({ busy: true });
      const res = await fetch("/api/linked-events/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: link }),
      })
        .then((r) => r.json())
        .catch(() => ({ ok: false, error: "Couldn't check that link. Try again." }));
      if (!res.ok) return setStatus({ error: res.error });
      link = res.url;
    }
    const fields = { name: name.trim(), owner, url: link, color };
    if (calendar) actions.updateLinkedCalendar(calendar.id, fields);
    else actions.createLinkedCalendar({ ...fields, google_calendar_id: null, google_can_edit: false });
    onClose();
  }

  return (
    <Sheet open onClose={onClose} title={calendar ? "Edit linked calendar" : "Link a calendar"}>
      <label className="mb-1.5 block text-sm font-semibold text-muted" htmlFor="cal-name">
        Name
      </label>
      <input
        id="cal-name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder={`${NAME1}'s calendar`}
        className={input}
      />

      {!fromGoogle && (
        <>
          <span className="mt-4 mb-1.5 block text-sm font-semibold text-muted">Whose is it?</span>
          <Segmented value={owner} onChange={setOwner} options={OWNERS} />
        </>
      )}

      <span className="mt-4 mb-1.5 block text-sm font-semibold text-muted">
        Color <span className="font-normal">(changes it for both of you)</span>
      </span>
      <div className="grid grid-cols-4 gap-y-2">
        {CALENDAR_COLORS.map((c) => (
          <button
            key={c.value}
            type="button"
            aria-label={c.label}
            aria-pressed={color === c.value}
            onClick={() => setPicked(c.value)}
            className="flex min-h-12 items-center justify-center"
          >
            <span
              className={`flex size-11 items-center justify-center rounded-pill ${c.dot} ${
                color === c.value ? "ring-2 ring-ink ring-offset-2 ring-offset-surface" : ""
              }`}
            >
              {color === c.value && <CheckIcon className="size-5 text-surface" />}
            </span>
          </button>
        ))}
      </div>

      {!fromGoogle && (
        <>
          <label className="mt-4 mb-1.5 block text-sm font-semibold text-muted" htmlFor="cal-url">
            Calendar link
          </label>
          <input
            id="cal-url"
            value={url}
            inputMode="url"
            autoCapitalize="none"
            autoCorrect="off"
            onChange={(e) => setUrl(e.target.value)}
            placeholder="Paste the link here"
            className={input}
          />

          <details className="mt-3 text-[15px]">
            <summary className="min-h-11 cursor-pointer py-2 font-semibold text-accent">
              How do I get this link?
            </summary>
            <div className="space-y-3 pb-2 text-muted">
              <p>
                <b className="text-ink">Google:</b> to edit events from Tagged, use{" "}
                <b>Connect Google</b> in Settings instead. For view-only, on a computer, open Google Calendar →
                ⚙️ Settings → click your calendar under “Settings for my calendars” → scroll to
                “Integrate calendar” → copy <b>Secret address in iCal format</b>.
              </p>
              <p>
                <b className="text-ink">iCloud:</b> on iPhone, open the Calendar app → tap
                Calendars → tap ⓘ next to your calendar → turn on <b>Public Calendar</b> → tap
                Share Link → Copy. (Anyone with this link could view that calendar, so don&apos;t
                share it anywhere else.)
              </p>
              <p>
                <b className="text-ink">Outlook:</b> on a computer, open Outlook.com → ⚙️
                Settings → Calendar → Shared calendars → under “Publish a calendar,” pick your
                calendar and <b>Can view all details</b> → Publish → copy the <b>ICS</b> link. (Anyone
                with this link could view that calendar, so don&apos;t share it anywhere else.)
              </p>
            </div>
          </details>
        </>
      )}

      {status.error && <p className="mt-2 text-err">{status.error}</p>}

      <button
        type="button"
        onClick={save}
        disabled={status.busy}
        className="bg-accent hover:bg-accent-hover text-accent-ink mt-4 min-h-13 w-full rounded-md text-lg font-semibold"
      >
        {status.busy ? "Checking the link…" : calendar ? "Save" : "Link calendar"}
      </button>

      {calendar && !fromGoogle && (
        <button
          type="button"
          onClick={() => {
            if (!confirm(`Remove "${calendar.name}" from Tagged? Your actual calendar isn't touched.`)) return;
            actions.deleteLinkedCalendar(calendar.id);
            onClose();
          }}
          className="mt-2 min-h-12 w-full font-semibold text-err"
        >
          Remove from Tagged
        </button>
      )}
    </Sheet>
  );
}
