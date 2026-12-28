"use client";

// The app bar: a thin bar on the far left
// of a computer screen (1024px and up), always there. Your picture (a menu), Tasks (opens and
// closes the Tasks menu, the old left menu), then the pages, Search, and at the bottom
// Sync and the ? menu (Archive sits at the bottom of the Tasks menu). Hover any icon for its name.
import { NAME1, NAME2, INITIAL1, INITIAL2 } from "@/lib/people";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { createPortal } from "react-dom";
import { clearLinkedEventsCache } from "@/lib/calendar-events";
import { useFinanceReady } from "@/lib/finance";
import { useMealsReady } from "@/lib/meals";
import { useFocusMaybe } from "@/lib/focus";
import { useMode } from "@/lib/mode";
import { usePanelCollapsed } from "@/lib/panels";
import { useShowCalendar, useStore } from "@/lib/store";
import { createClient } from "@/lib/supabase/client";
import { useIsOwner } from "@/lib/use-is-owner";
import { Scrim } from "./scrim";
import { projectsQuery } from "./back-link";

/** The Tagged page on the Draftline site (the ? menu's Home and Help center). */
export const DRAFTLINE_TAGGED = "https://draftlineapps.com/tagged";
/** The Tagged Help Center on Draftline (2026-11-12). */
export const TAGGED_HELP = "https://draftlineapps.com/tagged/help";

const PATHS: Record<string, React.ReactNode> = {
  tasks: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="4" />
      <path d="m8 12 3 3 5-6" />
    </>
  ),
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="3" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </>
  ),
  matrix: (
    <>
      <rect x="3" y="3" width="8" height="8" rx="2" />
      <rect x="13" y="3" width="8" height="8" rx="2" />
      <rect x="3" y="13" width="8" height="8" rx="2" />
      <rect x="13" y="13" width="8" height="8" rx="2" />
    </>
  ),
  dashboard: (
    <>
      <rect x="3" y="3" width="7" height="9" rx="2" />
      <rect x="14" y="3" width="7" height="5" rx="2" />
      <rect x="14" y="12" width="7" height="9" rx="2" />
      <rect x="3" y="16" width="7" height="5" rx="2" />
    </>
  ),
  upkeep: <path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z" />,
  finance: (
    <>
      <rect x="3" y="6" width="18" height="14" rx="3" />
      <path d="M3 10h18M16 15h2" />
    </>
  ),
  meals: <path d="M7 3v8a2 2 0 0 0 4 0V3M9 11v10M16 3c-2 2-2 6 0 8v10" />,
  pomodoro: (
    <>
      <circle cx="12" cy="13" r="8" />
      <path d="M12 9v4l2.5 2.5M9 2h6" />
    </>
  ),
  habits: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="5" />
      <circle cx="12" cy="12" r="1.2" />
    </>
  ),
  countdown: (
    <>
      <path d="M6 3h12M6 21h12" />
      <path d="M7 3c0 6 10 6 10 9s-10 3-10 9" />
      <path d="M17 3c0 6-10 6-10 9s10 3 10 9" />
    </>
  ),
  stats: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  ai: (
    <>
      <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8Z" />
      <path d="M18.5 15.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7Z" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </>
  ),
  archive: (
    <>
      <rect x="3" y="4" width="18" height="5" rx="1.5" />
      <path d="M5 9v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9M10 13h4" />
    </>
  ),
  sync: (
    <>
      <path d="M4 12a8 8 0 0 1 14-5.3L20 9" />
      <path d="M20 4v5h-5" />
      <path d="M20 12a8 8 0 0 1-14 5.3L4 15" />
      <path d="M4 20v-5h5" />
    </>
  ),
  help: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17.5v.01" />
    </>
  ),
};

export function Glyph({ name, className = "size-5" }: { name: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
      {PATHS[name]}
    </svg>
  );
}

const btn = (on: boolean) =>
  `flex size-10 items-center justify-center rounded-md ${on ? "bg-accent-soft text-accent" : "text-muted hover:bg-hover hover:text-ink"}`;

function RailLink({ href, name, label, on, onClick }: { href: string; name: string; label: string; on: boolean; onClick?: () => void }) {
  return (
    <Link href={href} aria-label={label} title={label} className={btn(on)} onClick={onClick}>
      <Glyph name={name} />
    </Link>
  );
}

const Divider = () => <div className="my-1.5 h-px w-7 bg-line-soft" aria-hidden />;

/** A small menu drawn next to the bar (on the page body, so nothing clips it). */
function RailMenu({
  at,
  onClose,
  items,
  header,
}: {
  at: { top?: number; bottom?: number };
  onClose: () => void;
  items: { label: string; hint?: string; danger?: boolean; onClick: () => void }[];
  header?: React.ReactNode;
}) {
  return createPortal(
    <div className="fixed inset-0 z-[70]" onMouseDown={onClose} onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <div
        role="menu"
        className="menu absolute left-[58px] w-64"
        style={at}
        onMouseDown={(e) => e.stopPropagation()}
      >
        {header}
        {items.map((it) => (
          <button
            key={it.label}
            type="button"
            role="menuitem"
            onClick={() => {
              onClose();
              it.onClick();
            }}
            className={`flex h-9 w-full items-center gap-2 rounded-sm px-2.5 text-left hover:bg-hover ${it.danger ? "text-err" : ""}`}
          >
            <span className="flex-1">{it.label}</span>
            {it.hint && <span className="text-[12px] text-muted">{it.hint}</span>}
          </button>
        ))}
      </div>
    </div>,
    document.body,
  );
}

/** What changed lately, for the ? menu's What's new. Newest first. */
const CHANGES: { date: string; text: string }[] = [
  { date: "Dec 28", text: "First public version: the same Tagged, now open source." },
];

export function AppRail() {
  const pathname = usePathname();
  const params = useSearchParams();
  const router = useRouter();
  const [tasksHidden, toggleTasks] = usePanelCollapsed("menu");
  const { mode, canSwitch, toggle: toggleMode } = useMode();
  const isOwner = useIsOwner();
  const showCalendar = useShowCalendar();
  const { actions } = useStore();
  const financeReady = useFinanceReady();
  const mealsReady = useMealsReady();
  const focus = useFocusMaybe();
  const [menu, setMenu] = useState<"me" | "help" | null>(null);
  const [whatsNew, setWhatsNew] = useState(false);
  const work = mode === "work";
  const list = pathname === "/projects" ? params.get("l") : null;
  // Tasks is either open or not: any other button on the bar closes
  // the Tasks menu and takes its place, so only one is ever picked.
  const tasksOpen = !tasksHidden;
  // The button just pressed lights up at once, before the new page arrives, so the light
  // doesn't flick back to the old button for a moment (2026-11-12). It's dropped as soon as the
  // address changes, and the page itself decides again.
  const route = `${pathname}?${params.toString()}`;
  const [pick, setPick] = useState<{ name: string; route: string } | null>(null);
  const pending = pick && pick.route === route ? pick.name : null;
  const lit = (name: string, computed: boolean) => (pending ? pending === name : computed);
  const leaveTasks = (name?: string) => {
    if (name) setPick({ name, route });
    if (tasksOpen) toggleTasks();
  };
  const openTasks = () => {
    if (tasksOpen) {
      setPick(null);
      return toggleTasks();
    }
    setPick({ name: "tasks", route });
    toggleTasks();
    // Opening Tasks from another page goes back to the list you were last on.
    const onTasks = (pathname === "/projects" && list !== "matrix" && list) || pathname.startsWith("/projects/") || (work && pathname === "/work" && params.get("l") !== "matrix");
    const last = projectsQuery();
    if (!onTasks) router.push(work ? "/work" : last && !last.includes("l=matrix") ? `/projects?${last}` : "/projects?l=today");
  };

  const signOut = async () => {
    await createClient().auth.signOut({ scope: "local" });
    clearLinkedEventsCache();
    window.location.replace("/login");
  };

  return (
    <nav
      aria-label="App bar"
      className="app-rail sticky top-0 z-20 hidden h-dvh w-[var(--rail-w)] shrink-0 flex-col items-center gap-1 pt-3.5 pb-3 lg:flex"
    >
      <button
        type="button"
        onClick={() => setMenu("me")}
        aria-label={`${isOwner === false ? NAME2 : NAME1}: Personal / Work, Settings, Sign out`}
        title="You"
        className={`mb-2.5 flex size-9 items-center justify-center rounded-pill border-2 border-line text-[15px] font-semibold text-accent-ink ${isOwner === false ? "bg-pink" : "bg-blue"}`}
      >
        {isOwner === false ? INITIAL2 : INITIAL1}
      </button>

      <button
        type="button"
        onClick={openTasks}
        data-shortcut="fold-menu"
        aria-label={tasksOpen ? "Hide Tasks" : "Show Tasks"}
        aria-pressed={tasksOpen}
        title="Tasks"
        className={btn(lit("tasks", tasksOpen))}
      >
        <Glyph name="tasks" />
      </button>
      {/* The Calendar in both modes since 2026-11-16 (Work mode shows Work cards on it). */}
      <button
        type="button"
        aria-label="Calendar"
        title="Calendar"
        onClick={() => {
          // The Calendar was switched off for both of you; the bar's button turns it back on.
          if (!showCalendar) actions.setShowCalendar(true);
          leaveTasks("calendar");
          router.push("/calendar");
        }}
        className={btn(lit("calendar", !tasksOpen && pathname.startsWith("/calendar")))}
      >
        <Glyph name="calendar" />
      </button>
      {/* The Matrix in both modes since 2026-11-16. */}
      <RailLink
        href={work ? "/work?l=matrix" : "/projects?l=matrix"}
        name="matrix"
        label="Eisenhower Matrix"
        on={lit("matrix", !tasksOpen && (work ? pathname === "/work" && params.get("l") === "matrix" : list === "matrix"))}
        onClick={() => leaveTasks("matrix")}
      />
      {focus?.ready && (
        <>
          <span className="relative">
            <RailLink href="/focus" name="pomodoro" label="Pomodoro" on={lit("pomodoro", !tasksOpen && pathname === "/focus")} onClick={() => leaveTasks("pomodoro")} />
            {/* A dot while the timer is running, from any page. */}
            {focus.pomo.running && <span className="pointer-events-none absolute top-1.5 right-1.5 size-2 rounded-pill bg-red" aria-label="Timer running" />}
          </span>
          <RailLink href="/habits" name="habits" label="Habits" on={lit("habits", !tasksOpen && pathname === "/habits")} onClick={() => leaveTasks("habits")} />
          <RailLink href="/countdowns" name="countdown" label="Countdowns" on={lit("countdown", !tasksOpen && pathname === "/countdowns")} onClick={() => leaveTasks("countdown")} />
        </>
      )}
      <Divider />
      {/* No Dashboard in either mode (Personal's went 2026-11-14, Work's 2026-11-16). */}
      {!work && (
        <>
          <RailLink href="/maintenance" name="upkeep" label="Upkeep" on={lit("upkeep", !tasksOpen && pathname.startsWith("/maintenance"))} onClick={() => leaveTasks("upkeep")} />
          {financeReady && <RailLink href="/finance" name="finance" label="Finance" on={lit("finance", !tasksOpen && pathname.startsWith("/finance"))} onClick={() => leaveTasks("finance")} />}
          {mealsReady && <RailLink href="/meals" name="meals" label="Meals" on={lit("meals", !tasksOpen && pathname.startsWith("/meals"))} onClick={() => leaveTasks("meals")} />}
          <Divider />
        </>
      )}
      <button
        type="button"
        aria-label="Search"
        title="Search"
        onClick={() => document.getElementById("quick-find-input")?.focus()}
        className={btn(false)}
      >
        <Glyph name="search" />
      </button>
      <RailLink href="/ai" name="ai" label="AI Assistant" on={lit("ai", !tasksOpen && pathname === "/ai")} onClick={() => leaveTasks("ai")} />

      <div className="flex-1" />
      <button type="button" aria-label="Sync" title="Sync (reload)" onClick={() => window.location.reload()} className={btn(false)}>
        <Glyph name="sync" />
      </button>
      <button type="button" aria-label="Help and more" title="More" onClick={() => setMenu("help")} className={btn(menu === "help")}>
        <Glyph name="help" />
      </button>

      {menu === "me" && (
        <RailMenu
          at={{ top: 12 }}
          onClose={() => setMenu(null)}
          header={
            <div className="flex items-center gap-2.5 border-b border-line-soft px-2 pt-1.5 pb-2.5 mb-1">
              <span className={`flex size-9 items-center justify-center rounded-pill font-semibold text-accent-ink ${isOwner === false ? "bg-pink" : "bg-blue"}`}>
                {isOwner === false ? INITIAL2 : INITIAL1}
              </span>
              <span>
                <span className="block font-semibold">{isOwner === false ? NAME2 : NAME1}</span>
                <span className="block text-[12px] text-muted">{work ? "Work" : "Personal"}</span>
              </span>
            </div>
          }
          items={[
            {
              label: "Statistics",
              onClick: () => {
                leaveTasks("stats");
                router.push("/statistics");
              },
            },
            ...(canSwitch ? [{ label: work ? "Switch to Personal" : "Switch to Work", onClick: toggleMode }] : []),
            { label: "Settings", onClick: () => router.push("/settings") },
            { label: "Sign out", danger: true, onClick: signOut },
          ]}
        />
      )}
      {menu === "help" && (
        <RailMenu
          at={{ bottom: 12 }}
          onClose={() => setMenu(null)}
          items={[
            { label: "Home", hint: "Draftline ↗", onClick: () => window.open(DRAFTLINE_TAGGED, "_blank", "noopener") },
            { label: "Keyboard shortcuts", hint: "?", onClick: () => window.dispatchEvent(new Event("tagged:shortcuts")) },
            { label: "Help center", hint: "↗", onClick: () => window.open(TAGGED_HELP, "_blank", "noopener") },
            { label: "Send feedback", hint: "to your Inbox", onClick: () => router.push(work ? "/work?l=inbox&add=capture" : "/projects?l=inbox&add=capture") },
            { label: "What's new", onClick: () => setWhatsNew(true) },
          ]}
        />
      )}
      {whatsNew && (
        <Scrim onClose={() => setWhatsNew(false)}>
          <div role="dialog" aria-modal="true" aria-label="What's new" className="dialog narrow">
            <header>
              What&apos;s new
              <span className="grow" />
              <button type="button" aria-label="Close" onClick={() => setWhatsNew(false)} className="iconbtn">
                ✕
              </button>
            </header>
            <ul className="bodypad space-y-3">
              {CHANGES.map((c) => (
                <li key={c.text} className="flex gap-3">
                  <span className="w-14 shrink-0 text-[13px] text-muted">{c.date}</span>
                  <span>{c.text}</span>
                </li>
              ))}
            </ul>
          </div>
        </Scrim>
      )}
    </nav>
  );
}
