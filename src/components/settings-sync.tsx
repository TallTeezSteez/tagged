"use client";

// Settings sections for the Tagged 3 brief's extras: the daily alert (web push), Reminders sync
// (an iPhone Shortcut that copies what's due into Apple Reminders), email capture (Cloudflare),
// and where the nightly backup lives.
import { APP_URL } from "@/lib/people";
import { useIsOwner } from "@/lib/use-is-owner";
import { useEffect, useState } from "react";
import { Switch } from "@/components/switch";
import { useStore } from "@/lib/store";
import { deviceSubscribed, pushSupport, subscribeDevice, unsubscribeDevice } from "@/lib/push";

const hourLabel = (h: number) => `${h % 12 === 0 ? 12 : h % 12}:00 ${h < 12 ? "AM" : "PM"}`;

/** Settings → Notifications: a daily "3 due today" alert at the hour you pick. */
export function NotificationSettings() {
  const { mine, actions } = useStore();
  const [here, setHere] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const ready = mine.notify_enabled !== undefined;
  const support = typeof window === "undefined" ? "unsupported" : pushSupport();

  useEffect(() => {
    let live = true;
    deviceSubscribed()
      .then((v) => live && setHere(v))
      .catch(() => live && setHere(false));
    return () => {
      live = false;
    };
  }, []);

  if (!ready) return null;
  const on = !!mine.notify_enabled;
  const hour = mine.notify_hour ?? 7;

  async function turn(next: boolean) {
    setBusy(true);
    setNote("");
    if (next) {
      const problem = await subscribeDevice();
      if (problem) {
        setNote(problem);
        setBusy(false);
        return;
      }
      setHere(true);
      await actions.setNotify({ notify_enabled: true, notify_hour: hour });
      setNote("On. This phone gets the alert.");
    } else {
      await unsubscribeDevice().catch(() => {});
      setHere(false);
      await actions.setNotify({ notify_enabled: false, notify_hour: hour });
    }
    setBusy(false);
  }

  return (
    <>
      <h4 id="notifications">Notifications</h4>
      <p className="hint">
        Once a day, a note with what&apos;s due today or late: your projects, Both and unassigned ones, and maintenance. Just for you.
      </p>
      <div className="field">
        <div className="flabel">Daily alert</div>
        <Switch on={on && here !== false} onChange={(v) => !busy && turn(v)} label="Daily alert" />
      </div>
      <div className="field">
        <label htmlFor="notify-hour">Time</label>
        <select id="notify-hour" value={hour} onChange={(e) => actions.setNotify({ notify_enabled: on, notify_hour: Number(e.target.value) })}>
          {Array.from({ length: 18 }, (_, i) => i + 5).map((h) => (
            <option key={h} value={h}>
              {hourLabel(h)}
            </option>
          ))}
        </select>
      </div>
      {on && (
        <div className="field">
          <div className="flabel">
            Test it
            <div className="hint">Sends the alert to your devices right now.</div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const res = await fetch("/api/notify/test", { method: "POST" }).then((r) => r.json()).catch(() => null);
              setNote(res?.message ?? "Couldn't send. Try again.");
              setBusy(false);
            }}
            className="btn small"
          >
            Send a test now
          </button>
        </div>
      )}
      {note && <p className="notice mt-2">{note}</p>}
      {on && here === false && (
        <p className="hint">On for your account, but not on this device. Turn it off and on here to add this one.</p>
      )}
      {support === "not-installed" && (
        <p className="hint">
          On an iPhone, notifications only work in the home-screen app: open Tagged from its icon, then turn this on.
        </p>
      )}
    </>
  );
}

/** Settings → Reminders sync: the link and steps for the "Tagged to Reminders" Shortcut. */
export function RemindersSyncSettings() {
  const { actions, inboxReady } = useStore();
  const [copied, setCopied] = useState(false);
  if (!inboxReady) return null;
  const origin = typeof window !== "undefined" ? window.location.origin : APP_URL;

  async function copy() {
    const key = await actions.captureKey();
    if (!key) return alert("Couldn't get your key. Try again.");
    const text = `${origin}/api/reminders?days=14&key=${key}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      prompt("Copy this:", text);
    }
  }

  return (
    <>
      <h4 id="reminders-sync">Reminders sync</h4>
      <p className="hint">
        Every morning your iPhone copies what&apos;s due in the next two weeks into Apple Reminders, with a link back to Tagged. Apple doesn&apos;t let
        apps write to Reminders directly, so a Shortcut does it. It uses the same private key as Send to your Inbox.
      </p>
      <button type="button" onClick={copy} className="btn primary mt-2">
        {copied ? "Copied!" : "Copy Reminders sync link"}
      </button>
      <details>
        <summary className="cursor-pointer py-1.5 text-[13px] font-semibold text-accent">How to set up the Shortcut (iOS 27, about 3 minutes)</summary>
        <ol className="hint list-decimal space-y-1.5 pb-2 pl-5">
          <li>In Reminders, make a list named <b>Tagged</b>.</li>
          <li>Tap <b>Copy Reminders sync link</b> above.</li>
          <li>Open <b>Shortcuts</b> and tap <b>+</b>. On the <b>Describe a Shortcut</b> screen, paste the text below and put your link where it says PASTE LINK HERE.</li>
          <li>Run it once and check the Tagged list in Reminders.</li>
          <li>
            Make sure it runs <b>every day</b>: open the Shortcut and check that a <b>Time of Day</b> trigger
            (6:30 AM, Daily) sits at the top. If there isn&apos;t one, add it there. On older iOS, use the <b>Automation</b> tab →{" "}
            <b>+</b> → Time of Day 6:30 AM, Daily, <b>Run Immediately</b> → pick Tagged to Reminders.
          </li>
        </ol>
        <p className="card mb-2 text-[13px] select-all">
          Every day at 6:30 AM, get the contents of PASTE LINK HERE. It&apos;s a list of items. For each item, get its title, due and notes. Look in
          my Reminders list named &quot;Tagged&quot; for an incomplete reminder with that title. If there isn&apos;t one, add a new reminder to the
          &quot;Tagged&quot; list with that title, due date, and notes.
        </p>
        <p className="hint pb-2">
          No Describe screen (older iPhones)? In the editor add: Get Contents of URL (the link), Repeat with Each, Get Dictionary Value for title,
          due and notes, Find Reminders (list Tagged, that title, not completed, limit 1), and If no value → Add New Reminder. Then set the daily run as in the last step above.
        </p>
      </details>
    </>
  );
}

/** Settings → Send by email: forwarding emails into the Inbox through a free Cloudflare Email Worker. */
export function EmailCaptureSettings() {
  const { actions, inboxReady } = useStore();
  const isOwner = useIsOwner();
  const [copied, setCopied] = useState<"" | "inbox" | "work">("");
  if (!inboxReady) return null;
  const origin = typeof window !== "undefined" ? window.location.origin : APP_URL;
  async function copy(kind: "inbox" | "work") {
    const key = await actions.captureKey();
    if (!key) return alert("Couldn't get your key. Try again.");
    const text = `${origin}/api/capture?source=email&key=${key}${kind === "work" ? "&to=work" : ""}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(kind);
      setTimeout(() => setCopied(""), 2500);
    } catch {
      prompt("Copy this:", text);
    }
  }
  return (
    <>
      <h4 id="email-capture">Send by email</h4>
      <p className="hint">
        Forward an email to an address like <b>tagged@yourdomain.com</b> and it lands in your Inbox (subject as the title). It needs a
        domain you own on Cloudflare (free plan; a domain is about $10 a year). Each of you uses your own link.
      </p>
      <div className="cluster mt-2">
        <button type="button" onClick={() => copy("inbox")} className="btn">
          {copied === "inbox" ? "Copied!" : "Copy email capture link"}
        </button>
        {isOwner && (
          <button type="button" onClick={() => copy("work")} className="btn">
            {copied === "work" ? "Copied!" : "Copy Work email link"}
          </button>
        )}
      </div>
      <details>
        <summary className="cursor-pointer py-1.5 text-[13px] font-semibold text-accent">How to set it up in Cloudflare</summary>
        <ol className="hint list-decimal space-y-1.5 pb-2 pl-5">
          <li>In Cloudflare, open your domain → <b>Email</b> → <b>Email Routing</b> → Get started (it adds the mail records).</li>
          <li>Go to <b>Workers &amp; Pages</b> → Create → Worker. Name it <b>tagged-email</b>, then Edit code.</li>
          <li>Paste the code from the repo file <b>docs/email-capture-worker.js</b> (or ask a Claude chat for it), replacing everything. Deploy.</li>
          <li>In the Worker&apos;s Settings → Variables, add <b>CAPTURE_URL</b> and paste the link you copied above. Save (mark it Encrypted).</li>
          <li>Back in Email Routing → Routing rules: Custom address <b>tagged</b>, Action <b>Send to a Worker</b>, Destination tagged-email. Save.</li>
          <li>Forward any email to that address and check the Inbox.</li>
          {isOwner && (
            <li>
              For the Work Inbox: in the Worker&apos;s Variables add <b>WORK_CAPTURE_URL</b> with the{" "}
              <b>Copy Work email link</b> link (Encrypted), then add a second routing rule: Custom address{" "}
              <b>work</b>, Send to a Worker, tagged-email. Mail to work@ lands in the Work Inbox.
            </li>
          )}
        </ol>
      </details>
    </>
  );
}

/** Where the backups are. There's no free way to read the home server's last run from here. */
export function BackupNote() {
  return (
    <>
      <h4 id="backups">Backups</h4>
      <p className="hint">
        Everything in Tagged (projects, maintenance, calendar, settings) is copied every night at <b>3:45 AM</b> to the home
        server and kept for <b>30 days</b>. Photos and files stay in Supabase storage. To restore, ask a Claude chat with the home
        server connected.
      </p>
    </>
  );
}
