"use client";

import { APP_URL, NAME2, P1, P2 } from "@/lib/people";
import { AiSettings } from "@/components/ai-settings";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AddInput } from "@/components/add-input";
import { AreaIcon, EmojiSheet } from "@/components/area-icon";
import {
  BackgroundPreview,
  BackgroundSheet,
  BOARD_NAMES,
} from "@/components/board-background";
import { CopyFeedLink, feedUrl } from "@/components/feed-link";
import { LinkCalendarSheet } from "@/components/link-calendar-sheet";
import { Segmented } from "@/components/segmented";
import { Switch } from "@/components/switch";
import { projectsHref } from "@/components/back-link";
import { Scrim } from "@/components/scrim";
import { PlusIcon, TrashIcon, XIcon } from "@/components/icons";
import { LogoutButton } from "@/components/logout-button";
import { DesktopUpdates, WindowTransparency } from "@/components/desktop-settings";
import { WorkSettings } from "@/components/work/work-settings";
import { BackupNote, EmailCaptureSettings, NotificationSettings, RemindersSyncSettings } from "@/components/settings-sync";
import { useIsOwner } from "@/lib/use-is-owner";
import { setProjectsLayout, useProjectsLayout } from "@/lib/projects-view";
import { createClient } from "@/lib/supabase/client";
import { useTheme, type Theme } from "@/lib/preferences";
import { useStore } from "@/lib/store";
import { LOOK_THEMES } from "@/lib/scenes";
import {
  ARCHIVE_PRESETS,
  archiveAfterLabel,
  calendarColor,
  calendarSource,
  personName,
  BOARDS,
  backgroundLabel,
  type Board,
  type Folder,
  type LinkedCalendar,
  type Person,
} from "@/lib/types";

// Settings is the shared theme's settings window (theme/README.md, "The settings window"), the same
// in every one of the owner's apps: the sections down the left (a strip along the top on a phone) and
// the picked one on the right (?s=<section>). The address is still /settings; closing it goes back
// to Projects.
type SectionKey = "look" | "notifications" | "projects" | "maintenance" | "calendar" | "capture" | "ai" | "work" | "app";
const SECTIONS: { key: SectionKey; label: string; sub: string; icon: React.ReactNode; ownerOnly?: boolean }[] = [
  { key: "look", label: "Look", sub: "Theme, colors, backgrounds", icon: <path d="M12 3a9 9 0 1 0 0 18c1 0 1.6-.8 1.6-1.6 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.2 0-.9.7-1.6 1.6-1.6H16a5 5 0 0 0 5-5C21 6.6 17 3 12 3zM7.5 12a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm3-4a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm5 0a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3z" /> },
  { key: "notifications", label: "Notifications", sub: "Daily alert", icon: <path d="M12 3a6 6 0 0 0-6 6v4l-2 3h16l-2-3V9a6 6 0 0 0-6-6zm-2 15a2 2 0 0 0 4 0z" /> },
  { key: "projects", label: "Projects", sub: "Areas, categories, layout, auto-archive", icon: <path d="M4 5h16v3H4zm0 5.5h16v3H4zM4 16h10v3H4z" /> },
  { key: "maintenance", label: "Upkeep", sub: "Vehicles and pets", icon: <path d="M14.7 6.3a4 4 0 0 0-5.3 5.3L4 17l3 3 5.4-5.4a4 4 0 0 0 5.3-5.3l-2.4 2.4-2.6-2.6z" /> },
  { key: "calendar", label: "Calendar", sub: "Apple, Google, Outlook", icon: <path d="M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zm0 4v10h14V9zM8 3v4m8-4v4" stroke="currentColor" strokeWidth="1.6" /> },
  { key: "capture", label: "Capture & Sync", sub: "Send to Tagged, email, Reminders", icon: <path d="M4 13h4l2 3h4l2-3h4v6H4zm8-10v8m-3.5-3.5L12 11l3.5-3.5" stroke="currentColor" strokeWidth="1.8" fill="none" /> },
  { key: "ai", label: "AI", sub: "AI Assistant and the Claude connection", icon: <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8Z" /> },
  { key: "work", label: "Work", sub: "Owners and Work Areas", ownerOnly: true, icon: <path d="M9 5V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v1h4a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zm2 0h2V5h-2z" /> },
  { key: "app", label: "App", sub: "Home screen, menu & boards, backups, account", icon: <path d="M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm0 3v13h10V5zm4 14.5a1 1 0 1 0 2 0 1 1 0 0 0-2 0z" /> },
];
export default function SettingsPage() {
  return (
    <Suspense>
      <Settings />
    </Suspense>
  );
}

function Settings() {
  const params = useSearchParams();
  const router = useRouter();
  const isOwner = useIsOwner();
  const rows = SECTIONS.filter((x) => !x.ownerOnly || isOwner);
  const section = rows.find((x) => x.key === params.get("s"))?.key ?? "look";
  const info = rows.find((x) => x.key === section);
  const close = () => router.push(projectsHref());

  return (
    <Scrim onClose={close}>
      <div role="dialog" aria-label="Settings" className="dialog settings">
        <header>
          Settings
          <span className="grow" />
          <button type="button" aria-label="Close settings" onClick={close} className="iconbtn">
            <XIcon className="size-4" />
          </button>
        </header>
        <div className="cols">
          <nav aria-label="Settings sections">
            {rows.map((x) => (
              <Link
                key={x.key}
                href={`/settings?s=${x.key}`}
                replace
                title={x.sub}
                aria-current={section === x.key ? "page" : undefined}
                className={`navbtn ${section === x.key ? "on" : ""}`}
              >
                {x.label}
              </Link>
            ))}
          </nav>
          <div className="setpane">
            <h3>{info?.label}</h3>
            <SectionBody section={section} />
          </div>
        </div>
        <footer>
          Changes save as you go
          <span className="grow" />
          <button type="button" onClick={close} className="btn primary">
            Done
          </button>
        </footer>
      </div>
    </Scrim>
  );
}

function SectionBody({ section }: { section: SectionKey }) {
  switch (section) {
    case "look":
      return (
        <>
          <Look />
          <BoardBackgrounds />
        </>
      );
    case "notifications":
      return <NotificationSettings />;
    case "projects":
      return <ProjectsSection />;
    case "maintenance":
      return <MaintenanceSection />;
    case "calendar":
      return <CalendarSection />;
    case "capture":
      return (
        <>
          <CaptureSettings />
          <EmailCaptureSettings />
          <RemindersSyncSettings />
        </>
      );
    case "ai":
      return <AiSettings />;
    case "work":
      return <WorkSettings />;
    case "app":
      return <AppSection />;
  }
}

function ProjectsSection() {
  const { folders, cards, categories, cardCategories, categoriesReady, actions } = useStore();
  return (
    <>
      <ProjectsLayoutSetting />
      <h4>Areas</h4>
      <p className="hint">
        Tap the icon to pick an emoji, or a name to rename it. Deleting an area keeps its cards.
      </p>
      <div>
        {folders.map((f) => (
          <FolderRow
            key={f.id}
            folder={f}
            count={cards.filter((c) => c.folder_id === f.id && !c.archived_at).length}
          />
        ))}
        <div className="field">
          <AddInput buttonClassName="btn soft small" inputClassName="w-full"
            label="New area"
            placeholder="Area name"
            onAdd={(name) => actions.createFolder(name)}
          />
        </div>
      </div>
      {categoriesReady && (
        <>
          <h4 id="categories">Categories</h4>
          <p className="hint">
            Put them on projects (a project&apos;s ••• menu, or swipe left to pick several), then filter any list
            by them. Tap a name to rename it. Deleting one keeps its projects.
          </p>
          <div>
            {categories.map((c) => (
              <NameRow
                key={c.id}
                kind="category"
                name={c.name}
                count={cardCategories.filter((l) => l.category_id === c.id).length}
                onRename={(name) => actions.renameCategory(c.id, name)}
                onDelete={() => actions.deleteCategory(c.id)}
              />
            ))}
            <div className="field">
              <AddInput buttonClassName="btn soft small" inputClassName="w-full" label="New category" placeholder="Category name" onAdd={(name) => actions.createCategory(name)} />
            </div>
          </div>
        </>
      )}
      <AutoArchive />
    </>
  );
}

function MaintenanceSection() {
  const { vehicles, pets, maintenance, actions } = useStore();
  return (
    <>
      <h4 id="vehicles">Vehicles</h4>
      <p className="hint">
        Pick one on vehicle maintenance items. Tap a name to rename it. Deleting a vehicle keeps
        its maintenance items.
      </p>
      <div>
        {vehicles.map((v) => (
          <NameRow
            key={v.id}
            kind="vehicle"
            name={v.name}
            count={maintenance.filter((m) => m.vehicle_ids.includes(v.id)).length}
            onRename={(name) => actions.renameVehicle(v.id, name)}
            onDelete={() => actions.deleteVehicle(v.id)}
          />
        ))}
        <div className="field">
          <AddInput buttonClassName="btn soft small" inputClassName="w-full"
            label="New vehicle"
            placeholder="Vehicle name"
            onAdd={(name) => actions.createVehicle(name)}
          />
        </div>
      </div>

      <h4 id="pets">Pets</h4>
      <p className="hint">
        Pick one on pet maintenance items. Tap a name to rename it. Deleting a pet keeps its
        maintenance items.
      </p>
      <div>
        {pets.map((p) => (
          <NameRow
            key={p.id}
            kind="pet"
            name={p.name}
            count={maintenance.filter((m) => m.pet_ids.includes(p.id)).length}
            onRename={(name) => actions.renamePet(p.id, name)}
            onDelete={() => actions.deletePet(p.id)}
          />
        ))}
        <div className="field">
          <AddInput buttonClassName="btn soft small" inputClassName="w-full"
            label="New pet"
            placeholder="Pet name"
            onAdd={(name) => actions.createPet(name)}
          />
        </div>
      </div>
    </>
  );
}

/** Calendar: subscribe in Apple, Google or Outlook (one place to check), plus the switch that
 *  brings back Tagged's own Calendar tab and, while it's on, the linked calendars. */
function CalendarSection() {
  const { linkedCalendars, settings, calendarSwitchReady, actions } = useStore();
  const [editing, setEditing] = useState<LinkedCalendar | "new" | null>(null);
  const showCalendar = !!settings.show_calendar;
  const steps = "hint list-decimal space-y-1.5 pb-2 pl-5";

  async function addToApple() {
    const token = await actions.feedToken();
    if (!token) return alert("Couldn't get the calendar link. Try again.");
    window.location.href = feedUrl(token).replace(/^https?:/, "webcal:");
  }

  return (
    <>
      <p className="hint">
        Subscribe once and Tagged shows up in your calendar app: project due dates, maintenance and Tagged events, as all-day
        events. It&apos;s read-only there; change dates in Tagged. One private link works for both of you.
      </p>
      <div className="cluster mt-2">
        <button type="button" onClick={addToApple} className="btn primary">
          Add to Apple Calendar
        </button>
        <CopyFeedLink quiet />
      </div>

      <h4>Apple Calendar (iPhone, iPad, Mac)</h4>
      <ol className={`mt-2 ${steps}`}>
        <li>Tap <b>Add to Apple Calendar</b> above, then <b>Subscribe</b>.</li>
        <li>Name it Tagged and pick a color. Tap Add (or Done).</li>
        <li>
          Faster updates on iPhone: Settings app → Apps → Calendar → Calendar Accounts → <b>Fetch New Data</b> →
          every 15 minutes.
        </li>
      </ol>
      <details>
        <summary className="cursor-pointer py-1.5 text-[13px] font-semibold text-accent">If the button doesn&apos;t open Calendar</summary>
        <ol className={steps}>
          <li>Tap <b>Copy calendar link</b> above.</li>
          <li>iPhone Settings app → Apps → Calendar → Calendar Accounts → Add Account → Other → <b>Add Subscribed Calendar</b>.</li>
          <li>Paste the link into Server, tap Next, then Save.</li>
        </ol>
      </details>

      <h4>Google Calendar (PC or any computer)</h4>
      <ol className={`mt-2 ${steps}`}>
        <li>Tap <b>Copy calendar link</b> above.</li>
        <li>Open <b>calendar.google.com</b>. On the left, next to <b>Other calendars</b>, click <b>+</b> → <b>From URL</b>.</li>
        <li>Paste the link and click <b>Add calendar</b>.</li>
        <li>Google refreshes subscribed calendars on its own schedule, so changes can take several hours to show.</li>
      </ol>

      <h4>Outlook (Windows or web)</h4>
      <ol className={`mt-2 ${steps}`}>
        <li>Tap <b>Copy calendar link</b> above.</li>
        <li>
          Outlook on the web (outlook.com): Calendar → <b>Add calendar</b> → <b>Subscribe from web</b> → paste,
          name it Tagged → Import.
        </li>
        <li>
          Outlook on Windows: Calendar → <b>Add calendar</b> → <b>From Internet</b> → paste → OK.
        </li>
        <li>Outlook also refreshes on its own schedule, often every few hours.</li>
      </ol>
      <button
        type="button"
        onClick={async () => {
          if (!confirm("Make a new link? Any calendar using the old link will stop updating, and you'll need to subscribe again with the new one.")) return;
          const token = await actions.feedToken(true);
          if (token) alert(`New link ready. Tap "Copy calendar link" to copy it.\n\n${feedUrl(token)}`);
        }}
        className="btn ghost small"
      >
        Reset link (if it was shared by mistake)
      </button>

      {calendarSwitchReady && (
        <>
          <h4>Calendar in Tagged</h4>
          <div className="field">
            <div className="flabel">
              Show the Calendar tab
              <div className="hint">Off: everything goes to your calendar app instead. For both of you.</div>
            </div>
            <Switch on={showCalendar} label="Show the Calendar tab" onChange={(v) => actions.setShowCalendar(v)} />
          </div>
        </>
      )}

      {showCalendar && (
        <>
          <GoogleAccounts />
          <h4 id="linked">Linked calendars</h4>
          <p className="hint">
            Events show on the Calendar tab next to your projects and maintenance. Calendars from a
            connected Google account can be edited from Tagged. Ones added by a link (like iCloud) are
            view-only; Tagged never changes them.
          </p>
          <div>
            {linkedCalendars.map((c) => (
              <div key={c.id} className="field">
                <span className={`size-3 shrink-0 rounded-pill ${calendarColor(c.color).dot}`} />
                <div className="flabel">
                  <span className="block truncate">{c.name}</span>
                  <div className="hint">{calendarSource(c)}</div>
                </div>
                <button type="button" onClick={() => setEditing(c)} className="btn small">
                  Edit
                </button>
                <Switch on={c.enabled} label={`Show ${c.name}`} onChange={(enabled) => actions.updateLinkedCalendar(c.id, { enabled })} />
              </div>
            ))}
            <div className="field">
              <button type="button" onClick={() => setEditing("new")} className="btn soft small">
                <PlusIcon /> Link a calendar
              </button>
              <span className="hint">Google · iCloud · Outlook</span>
            </div>
          </div>
        </>
      )}
      {editing && <LinkCalendarSheet calendar={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function AppSection() {
  const [email, setEmail] = useState("");
  useEffect(() => {
    createClient()
      .auth.getUser()
      .then(({ data }) => setEmail(data.user?.email ?? ""));
  }, []);
  return (
    <>
      <h4>Put Tagged on your home screen</h4>
      <ol className="hint list-decimal space-y-1.5 pl-5">
        <li>Open Tagged in <b>Safari</b> on your iPhone.</li>
        <li>Tap the <b>Share</b> button (the square with an arrow).</li>
        <li>Tap <b>Add to Home Screen</b>, then <b>Add</b>.</li>
        <li>Open Tagged from the new icon and log in once. It stays logged in after that.</li>
      </ol>

      <BackupNote />

      {/* The computer menu has no BOARDS heading: your own boards
          and the menu's order live here. */}
      <h4>Menu &amp; boards</h4>
      <p className="hint">Move or hide menu items, and make your own boards.</p>
      <Link href="/menu?edit=1" className="btn mt-2 self-start">
        Edit menu &amp; boards ›
      </Link>

      <h4>Account</h4>
      <p className="hint">
        Logged in as <b>{email}</b>
      </p>
      <div className="cluster mt-2">
        <LogoutButton />
      </div>
      <DesktopUpdates />

      <h4>About</h4>
      <p className="hint">
        The look comes from the shared theme, which uses the <a href="https://catppuccin.com" target="_blank" rel="noreferrer" className="font-semibold text-accent">Catppuccin</a>
        colors (MIT license) and the IBM Plex Sans and IBM Plex Mono fonts (SIL Open Font License).
      </p>
      <div className="cluster mt-2">
        <Link href="/privacy" className="btn link">Privacy</Link>
        <Link href="/terms" className="btn link">Terms</Link>
      </div>
    </>
  );
}

function FolderRow({ folder, count }: { folder: Folder; count: number }) {
  const { actions } = useStore();
  const [name, setName] = useState(folder.name);
  const [picking, setPicking] = useState(false);

  return (
    <div className="field">
      <button type="button" aria-label={`Pick an icon for ${folder.name}`} onClick={() => setPicking(true)} className="iconbtn">
        <AreaIcon folder={folder} size={20} className="text-accent" />
      </button>
      {picking && (
        <EmojiSheet
          folder={folder}
          onClose={() => setPicking(false)}
          onSave={(emoji) => actions.setFolderEmoji(folder.id, emoji)}
        />
      )}
      <input
        type="text"
        value={name}
        aria-label="Area name"
        onChange={(e) => setName(e.target.value)}
        onBlur={() => {
          const next = name.trim();
          if (next && next !== folder.name) actions.renameFolder(folder.id, next);
          else setName(folder.name);
        }}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        className="min-w-0 flex-1"
      />
      <span className="muted">{count}</span>
      <button
        type="button"
        aria-label={`Delete ${folder.name}`}
        onClick={() => {
          if (confirm(`Delete the "${folder.name}" area? Its cards will stay, just without an area.`))
            actions.deleteFolder(folder.id);
        }}
        className="iconbtn danger"
      >
        <TrashIcon className="size-4" />
      </button>
    </div>
  );
}

/** Connect each of your Google accounts, so Tagged can add and edit your Google events. */
function GoogleAccounts() {
  const { googleConnections, linkedCalendars } = useStore();
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState<Person | null>(null);

  // Coming back from Google: /settings?google=connected (or an error message).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const result = params.get("google");
    if (!result) return;
    history.replaceState(null, "", `${window.location.pathname}?s=calendar#google`);
    const text = result === "connected" ? "Google is connected. Your Google calendars are listed below." : result;
    const show = setTimeout(() => setMessage(text), 0);
    return () => clearTimeout(show);
  }, []);

  async function change(owner: Person, action: "disconnect" | "refresh") {
    setBusy(owner);
    const res = await fetch("/api/google/account", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ owner, action }),
    }).catch(() => null);
    const data = await res?.json().catch(() => ({}));
    setBusy(null);
    setMessage(
      res?.ok
        ? action === "refresh"
          ? "Calendar list updated."
          : "Google is disconnected."
        : (data?.error ?? "That didn't work. Try again."),
    );
  }

  const hasOldGoogleLink = linkedCalendars.some((c) => !c.google_calendar_id && calendarSource(c) === "Google");

  return (
    <>
      <h4 id="google">Google Calendar</h4>
      <p className="hint">
        Connect a Google account to add, edit, move and delete its events from the Calendar tab.
      </p>
      <div>
        {([P1, P2] as Person[]).map((owner) => {
          const account = googleConnections.find((g) => g.owner === owner);
          return (
            <div key={owner} className="setcard items-center">
              <span className="grow">
                <span className="ptitle block">{personName(owner)}</span>
                <span className="hint block truncate">
                  {account ? account.email : "Not connected"}
                </span>
              </span>
              {account ? (
                <span className="cluster">
                  <button
                    type="button"
                    disabled={busy === owner}
                    onClick={() => change(owner, "refresh")}
                    className="btn small"
                  >
                    Refresh list
                  </button>
                  <button
                    type="button"
                    disabled={busy === owner}
                    onClick={() => {
                      if (confirm(`Disconnect ${personName(owner)}'s Google account? Its calendars leave Tagged; nothing in Google is deleted.`))
                        change(owner, "disconnect");
                    }}
                    className="btn danger small"
                  >
                    Disconnect
                  </button>
                </span>
              ) : (
                <a
                  href={`/api/google/connect?owner=${owner}`}
                  className="btn primary small"
                >
                  Connect Google
                </a>
              )}
            </div>
          );
        })}
      </div>
      {message && <p className="notice mt-2">{message}</p>}
      {hasOldGoogleLink && googleConnections.length > 0 && (
        <p className="hint">
          You also have a Google calendar added by its link. Remove that one below so events
          don&apos;t show twice.
        </p>
      )}
    </>
  );
}

/** How long Done cards wait before they're archived. Shared by both of you. */
function AutoArchive() {
  const { settings, actions } = useStore();
  const days = settings.auto_archive_days;
  const isPreset = ARCHIVE_PRESETS.some((p) => p.days === days);
  const [custom, setCustom] = useState(!isPreset);
  const [text, setText] = useState(String(days));

  function saveCustom() {
    const n = parseInt(text, 10);
    if (n >= 1 && n <= 3650) {
      if (n !== days) actions.setAutoArchiveDays(n);
    } else {
      setText(String(days));
    }
  }

  return (
    <>
      <h4 id="auto-archive">Auto-archive</h4>
      <div className="field">
        <label htmlFor="archive-after">
          Archive Done cards after
          <div className="hint">
            Now {archiveAfterLabel(days)}. You can restore them anytime. Shared, so it changes for both of you.
          </div>
        </label>
        <select
          id="archive-after"
          value={custom ? "custom" : String(days)}
          onChange={(e) => {
            if (e.target.value === "custom") return setCustom(true);
            const n = Number(e.target.value);
            setCustom(false);
            setText(String(n));
            if (n !== days) actions.setAutoArchiveDays(n);
          }}
        >
          {ARCHIVE_PRESETS.map((p) => (
            <option key={p.days} value={p.days}>
              {p.label}
            </option>
          ))}
          <option value="custom">Custom…</option>
        </select>
      </div>
      {custom && (
        <div className="field">
          <label htmlFor="archive-days">Days in Done, then archive</label>
          <input
            id="archive-days"
            type="text"
            inputMode="numeric"
            value={text}
            autoFocus
            onChange={(e) => setText(e.target.value.replace(/\D/g, "").slice(0, 4))}
            onBlur={saveCustom}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          />
        </div>
      )}
    </>
  );
}

/** A vehicle or pet: rename in place, see how many items use it, delete it. */
function NameRow({
  kind,
  name: saved,
  count,
  onRename,
  onDelete,
}: {
  kind: "vehicle" | "pet" | "category";
  name: string;
  count: number;
  onRename: (name: string) => void;
  onDelete: () => void;
}) {
  const [name, setName] = useState(saved);

  return (
    <div className="field">
      <input
        type="text"
        value={name}
        aria-label={kind === "vehicle" ? "Vehicle name" : kind === "pet" ? "Pet name" : "Category name"}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => {
          const next = name.trim();
          if (next && next !== saved) onRename(next);
          else setName(saved);
        }}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        className="min-w-0 flex-1"
      />
      <span className="muted">{count}</span>
      <button
        type="button"
        aria-label={`Delete ${saved}`}
        onClick={() => {
          if (
            confirm(
              kind === "category"
                ? `Delete "${saved}"? Its projects stay, just without this category.`
                : `Delete "${saved}"? Its maintenance items will stay, just without a ${kind}.`,
            )
          )
            onDelete();
        }}
        className="iconbtn danger"
      >
        <TrashIcon className="size-4" />
      </button>
    </div>
  );
}

const THEMES: { value: Theme; label: string }[] = [
  { value: "system", label: "Match this device" },
  { value: "mocha", label: "Mocha" },
  { value: "latte", label: "Latte" },
  { value: "dark", label: "Dark" },
  { value: "black", label: "Black" },
];

/** A color, gradient, or photo behind each board and the Calendar. Just for you. */
function BoardBackgrounds() {
  const { mine, actions } = useStore();
  const [picking, setPicking] = useState<Board | null>(null);
  // The Work board is the owner's alone, so only his Settings lists its background.
  const isOwner = useIsOwner();

  return (
    <>
      <h4 id="backgrounds">Backgrounds</h4>
      <p className="hint">
        A color, gradient, or photo behind each board and the Calendar. Just yours: it
        follows you to every device and doesn&rsquo;t change the other person&rsquo;s.
      </p>
      <div>
        {BOARDS.filter((board) => board !== "work" || isOwner).map((board) => {
          const bg = mine[`${board}_background`];
          return (
            <div key={board} className="field">
              <BackgroundPreview bg={bg} className="h-8 w-12 shrink-0" />
              <div className="flabel">
                {BOARD_NAMES[board]}
                <div className="hint">{backgroundLabel(bg)}</div>
              </div>
              <button type="button" onClick={() => setPicking(board)} className="btn small">
                Change
              </button>
            </div>
          );
        })}
        <div className="field">
          <div className="flabel">
            Blur my photos
            <div className="hint">Softens any photo you use as a background.</div>
          </div>
          <Switch on={!!mine.photo_blur} onChange={actions.setPhotoBlur} label="Blur my photos" />
        </div>
      </div>
      {picking && <BackgroundSheet board={picking} onClose={() => setPicking(null)} />}
    </>
  );
}

/**
 * Settings → Look → Board landscapes: one tap puts the same blurred landscape behind every board.
 * Just yours. "None" takes the landscapes away again and leaves your own photos and colors.
 */
function LookThemes() {
  const { mine, actions } = useStore();
  const current = mine.look_theme ?? null;
  return (
    <>
      <div className="field">
        <label htmlFor="theme">
          Board landscape
          <div className="hint">A blurred landscape behind every board. Just yours. You can still change any one board below.</div>
        </label>
        <select id="theme" value={current ?? ""} onChange={(e) => actions.setLookTheme(e.target.value || null)}>
          <option value="">None (plain)</option>
          {LOOK_THEMES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
      </div>
    </>
  );
}

/** The look (this device only): one of the shared theme's four, the same as the owner's other apps. */
function Look() {
  const { theme, setTheme } = useTheme();
  return (
    <>
      <div className="field">
        <label htmlFor="look">
          Look
          <div className="hint">Just this device. Match this device is Latte by day and Mocha by night.</div>
        </label>
        <select id="look" value={theme} onChange={(e) => setTheme(e.target.value as Theme)}>
          {THEMES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
      </div>
      <WindowTransparency />
      <LookThemes />
    </>
  );
}

// Settings → Projects layout: the Lists layout or the
// old column board. Saved on this device only.
function ProjectsLayoutSetting() {
  const layout = useProjectsLayout();
  return (
    <div className="field">
      <div className="flabel" id="projects-layout">
        Projects layout
        <div className="hint">Lists, or the old column board. Just this device.</div>
      </div>
      <Segmented
        value={layout}
        onChange={setProjectsLayout}
        options={[
          { value: "lists", label: "Lists" },
          { value: "board", label: "Board" },
        ]}
      />
    </div>
  );
}

// Settings → Capture: your private capture key, and how to send
// things to the Inbox from an iPhone Shortcut (share sheet) or the Send to Tagged Brave
// extension (extension/brave in the repo, downloaded from /send-to-tagged.zip).
function CaptureSettings() {
  const { actions, inboxReady } = useStore();
  const isOwner = useIsOwner();
  const [copied, setCopied] = useState<"" | "shortcut" | "brave" | "work">("");
  if (!inboxReady) return null;
  const origin = typeof window !== "undefined" ? window.location.origin : APP_URL;

  async function copy(kind: "shortcut" | "brave" | "work") {
    const key = await actions.captureKey();
    if (!key) return alert("Couldn't get your capture key. Try again.");
    const text = kind === "shortcut" ? `${origin}/api/capture?key=${key}` : kind === "work" ? `${origin}/api/capture?key=${key}&to=work` : key;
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
      <h4 id="capture">Send to your Inbox</h4>
      <p className="hint">
        Share a link or a thought from your iPhone or Brave and it lands in the Inbox on Projects, marked with who sent it.
        Your link and key are private, so don&apos;t share them.
      </p>
      <div className="cluster mt-2">
        <button type="button" onClick={() => copy("shortcut")} className="btn primary">
          {copied === "shortcut" ? "Copied!" : "Copy iPhone Shortcut link"}
        </button>
        <button type="button" onClick={() => copy("brave")} className="btn">
          {copied === "brave" ? "Copied!" : "Copy key for Brave"}
        </button>
      </div>
      <details>
        <summary className="cursor-pointer py-1.5 text-[13px] font-semibold text-accent">How to set up the iPhone share sheet (iOS 27)</summary>
        <ol className="hint list-decimal space-y-1.5 pb-2 pl-5">
          <li>Tap <b>Copy iPhone Shortcut link</b> above.</li>
          <li>Open <b>Shortcuts</b> and tap <b>+</b>. On <b>Describe a Shortcut</b>, paste the text below and put your link where it says PASTE LINK HERE.</li>
          <li>Check it&apos;s on for sharing: open the Shortcut → its name at the top → <b>Details</b> → <b>Show in Share Sheet</b> on.</li>
          <li>In Safari tap <b>Share</b>. If <b>Send to Tagged</b> isn&apos;t listed, scroll down → <b>Edit Actions…</b> → tap its green +.</li>
          <li>Share a page, then check the Inbox on Projects.</li>
        </ol>
        <p className="hint pb-2">The link holds your private key, so keep it to yourself. If it ever gets out, use Reset key below.</p>
        <p className="card mb-2 text-[13px] select-all">
          Name this shortcut &quot;Send to Tagged&quot; and show it in the Share Sheet for URLs, text and Safari web pages. When I share something, send a
          POST request to PASTE LINK HERE with a JSON body with three fields: &quot;title&quot; set to the shared item, &quot;url&quot; set to the shared item,
          and &quot;source&quot; set to &quot;iphone&quot;. Then show a notification that says &quot;Saved to Tagged&quot;.
        </p>
        <p className="hint pb-2">
          No Describe screen (older iPhones)? In the editor add Get Contents of URL with the link, Method POST, Request Body JSON, and fields title and url
          (both Shortcut Input) and source = iphone. Then turn on Show in Share Sheet in Details.
        </p>
      </details>
      {isOwner && (
        <details>
          <summary className="cursor-pointer py-1.5 text-[13px] font-semibold text-accent">Send to your Work Inbox from the share sheet</summary>
          <button type="button" onClick={() => copy("work")} className="btn primary">
            {copied === "work" ? "Copied!" : "Copy Work Shortcut link"}
          </button>
          <ol className="hint list-decimal space-y-1.5 pb-2 pl-5">
            <li>Tap <b>Copy Work Shortcut link</b> above.</li>
            <li>Open <b>Shortcuts</b> and tap <b>+</b>. On <b>Describe a Shortcut</b>, paste the text below and put the link where it says PASTE LINK HERE.</li>
            <li>Open the Shortcut → its name at the top → <b>Details</b> → <b>Show in Share Sheet</b> on.</li>
            <li>In Safari tap <b>Share</b> → <b>Send to Work</b> (or Edit Actions… → its green + if it isn&apos;t listed).</li>
            <li>Switch Tagged to Work and check the Inbox.</li>
          </ol>
          <p className="card mb-2 text-[13px] select-all">
            Name this shortcut &quot;Send to Work&quot; and show it in the Share Sheet for URLs, text and Safari web pages. When I share something, send a POST
            request to PASTE LINK HERE with a JSON body with two fields: &quot;title&quot; set to the shared item and &quot;url&quot; set to the shared item.
            Then show a notification that says &quot;Saved to Work&quot;.
          </p>
          <p className="hint pb-2">
            It uses the same private key as the Inbox link, so Reset key below means copying this link again too. Only your login&apos;s key works here.
          </p>
        </details>
      )}
      <details>
        <summary className="cursor-pointer py-1.5 text-[13px] font-semibold text-accent">How to add the Brave extension (Windows or Mac)</summary>
        <ol className="hint list-decimal space-y-1.5 pb-2 pl-5">
          <li>
            <a href="/send-to-tagged.zip" download className="btn link">Download Send to Tagged</a> on the computer, then unzip it (right-click →{" "}
            <b>Extract All</b> on Windows; double-click on a Mac). Keep the folder somewhere it won&apos;t get deleted, like Documents.
          </li>
          <li>In Brave, go to <b>brave://extensions</b> and turn on <b>Developer mode</b> (top right).</li>
          <li>Click <b>Load unpacked</b> and pick the <b>send-to-tagged</b> folder.</li>
          <li>
            Its setup page opens. Type this address, <b>{APP_URL}</b>, then tap <b>Copy key for Brave</b> above, paste it there, and press{" "}
            <b>Send a test</b>.
          </li>
          <li>Click the puzzle piece in Brave&apos;s toolbar and pin <b>Send to Tagged</b>.</li>
          <li>
            On any page press <b>Alt+Shift+S</b> for your Inbox (and <b>Alt+Shift+W</b> for the Work Inbox), or click the button to pick one and add a note.
            A green ✓ (or purple W for Work) means it&apos;s saved. Right-click a page, link or highlighted text to send just that. Change the keys at{" "}
            <b>brave://extensions/shortcuts</b>. {NAME2}: turn off <b>Show Work Inbox</b> on the extension&apos;s setup page.
          </li>
          <li>
            <b>Updating it</b>: download it again, unzip it over the old send-to-tagged folder, then click the round reload arrow on Send to Tagged in{" "}
            <b>brave://extensions</b>. Your key stays saved.
          </li>
        </ol>
      </details>
      <button
        type="button"
        onClick={async () => {
          if (!confirm("Make a new key? Your Shortcut, email link and Brave extension stop working until you copy and paste the new one.")) return;
          const key = await actions.captureKey(true);
          if (key) alert(isOwner ? "New key ready. Copy the Shortcut links (Inbox and Work) and the key for Brave again." : "New key ready. Copy the Shortcut link and the key for Brave again.");
        }}
        className="btn ghost small"
      >
        Reset key (if it was shared by mistake)
      </button>
    </>
  );
}
