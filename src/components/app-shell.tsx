"use client";

import { P1, P2 } from "@/lib/people";
import { UpdateReadyNote } from "@/components/desktop-settings";
import { WorkAreaMark } from "@/components/area-icon";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Fragment, Suspense, useRef, useState } from "react";
import { maintenanceTone } from "@/lib/dates";
import { useStore } from "@/lib/store";
import { useFinanceReady } from "@/lib/finance";
import { useMealsReady } from "@/lib/meals";
import { usePanelCollapsed } from "@/lib/panels";
import { MENU_WIDTH_KEY } from "@/lib/boot-scripts";
import { useCardDrag } from "@/lib/use-card-drag";
import { useIsOwner } from "@/lib/use-is-owner";
import { LogoModeMenu } from "./mode-switch";
import { AppRail } from "./app-rail";
import { RowMenuProvider } from "./row-menu";
import { useMode, useRememberModePage } from "@/lib/mode";
import { useMenu } from "@/lib/menu";
import { haptic } from "@/lib/haptic";
import { MenuIcon, MenuTile } from "./menu-list";
import { BoardSheet } from "./boards/board-sheet";
import { useWorkBoard } from "@/lib/work-board";
import { AreaIcon } from "./area-icon";
import { LogoMark } from "./logo";
import { AddInput } from "./add-input";
import { PopMenu } from "./project/pop-menu";
import { QuickFind } from "./quick-find";
import { SidebarLists, SidebarProject, sidebarRow } from "./sidebar-lists";
import { ToolbarBar } from "./desk-toolbar";
import { SidebarTree, WorkSidebarTree } from "./sidebar-tree";
import { WorkSidebarLists } from "./work/work-lists";
import { toggleFoldedArea, useFoldedAreas, useProjectsLayout } from "@/lib/projects-view";
import { ACTIVE_STATUSES } from "@/lib/lists";
import {
  ArchiveIcon,
  ChevronDown,
  BoardIcon,
  CalendarIcon,
  FolderIcon,
  GearIcon,
  HomeIcon,
  PencilIcon,
  PlusIcon,
} from "./icons";

const NAV = [
  { href: "/projects", label: "Projects", Icon: BoardIcon },
  { href: "/maintenance", label: "Upkeep", Icon: HomeIcon },
  { href: "/calendar", label: "Calendar", Icon: CalendarIcon },
];

// Phone: bottom tab bar on the main tabs. Tablet: icon rail. Computer: sidebar.
/** Pomodoro, Habits, Countdowns and Statistics: reached from the phone's Menu tab, which stays lit. */
const FOCUS_PAGES = ["/focus", "/habits", "/countdowns", "/statistics", "/ai"];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const layout = useProjectsLayout();
  // The column boards (your own boards, and Projects / Work in the Board layout) fill the
  // screen down to their scrollbar, so the computer's bottom toolbar stays off them.
  const deskBar = !pathname.startsWith("/boards/") && !(layout === "board" && (pathname.startsWith("/projects") || pathname === "/work"));
  const onMainTab = NAV.some((n) => n.href === pathname) || pathname === "/work" || pathname === "/menu" || (pathname.startsWith("/finance") && !/^\/finance\/(scan|add)/.test(pathname)) || pathname.startsWith("/meals") || pathname.startsWith("/boards/") || FOCUS_PAGES.includes(pathname) || pathname === "/tagged3-gallery";

  return (
    <RowMenuProvider>
    <div className="flex min-h-dvh">
      {/* In the installed app, content scrolls under the clock/notch; cover it. */}
      <div className="fixed inset-x-0 top-0 z-40 h-[env(safe-area-inset-top)] bg-panel" />
      {/* Mocha (the Updraft look): the floating Base panel the page sits in on a computer, and a
          strip of the Mantle page above it. Hidden in the other looks (globals.css). */}
      <div aria-hidden className="shell-panel glass-panel" />
      <div aria-hidden className="shell-panel-top" />
      {/* The desktop app's own title bar: an invisible strip on the
          window's ground you drag the window by; the close, minimize and maximize buttons sit
          over its right end in the look's colors. Only there when the app hides Windows' frame. */}
      <div aria-hidden className="titlebar-drag" />
      <Rail />
      {/* The app bar on a computer (design/Side Bar and Focus Pages, 2026-11-12), then the Tasks menu. */}
      <Suspense>
        <AppRail />
      </Suspense>
      <Suspense>
        <Sidebar />
      </Suspense>
      <div
        className={`shell-content flex min-w-0 flex-1 flex-col pt-[env(safe-area-inset-top)]  ${
          onMainTab ? "pb-[var(--tabbar)] md:pb-0" : ""
        }`}
      >
        {children}
      </div>
      {deskBar && (
        <Suspense>
          <ShellToolbar />
        </Suspense>
      )}
      {onMainTab && <TabBar />}
      <QuickFind />
      <UpdateReadyNote />
    </div>
    </RowMenuProvider>
  );
}

function TabBar() {
  const pathname = usePathname();
  const menu = useMenu();
  const { mode, toggle, canSwitch } = useMode();
  const financeReady = useFinanceReady();
  const mealsReady = useMealsReady();
  // Double-tap the Projects tab to flip Personal / Work (the owner only). The first tap still opens
  // Projects as usual; a second tap within 350ms switches modes instead.
  const lastTap = useRef(0);
  const onProjectsTap = (e: React.MouseEvent) => {
    if (!canSwitch) return;
    const now = Date.now();
    if (now - lastTap.current < 350) {
      e.preventDefault();
      lastTap.current = 0;
      haptic();
      toggle();
      return;
    }
    lastTap.current = now;
  };
  // Finance and Meals, in Personal mode only;
  // each hidden until it's there for this login.
  const extras = [
    ...(financeReady && mode === "personal" ? [{ href: "/finance", id: "finance", label: "Finance" }] : []),
    ...(mealsReady && mode === "personal" ? [{ href: "/meals", id: "meals", label: "Meals" }] : []),
  ];
  // The phone's bar has the pages you haven't hidden, plus Menu (your boards, Edit menu, Settings).
  const tabs: { href: string; id: string; label: string }[] = [
    ...menu.visiblePages.map((e) => ({ href: e.href, id: e.id, label: e.label })),
    // Boards you pinned in Edit menu (even ones hidden from the menu), while the bar has room (6 tabs).
    ...menu.pinnedBoards.slice(0, Math.max(0, 5 - menu.visiblePages.length - extras.length)).map((e) => ({ href: e.href, id: e.id, label: e.label })),
    ...extras,
    { href: "/menu", id: "menu", label: "Menu" },
  ];
  return (
    // A floating frosted capsule (since 2026-10-09); the chosen tab sits in a soft accent pill.
    // Same total height as before (--tabbar), so nothing above it moves.
    <nav className="bg-ground border border-line fixed inset-x-3 bottom-[var(--tabbar-pad)] z-30 flex h-14 items-center rounded-pill px-1.5 md:hidden">
      {tabs.map((tab) => {
        const { href, label } = tab;
        // A board you opened from Menu keeps Menu lit.
        const pinnedHere = tabs.some((t) => t.id.startsWith("board:") && pathname === t.href);
        const active = pathname.startsWith(href) || (tab.id === "menu" && ((pathname.startsWith("/boards") && !pinnedHere) || FOCUS_PAGES.includes(pathname)));
        return (
          <Link
            key={tab.id}
            href={href}
            onClick={tab.id === "projects" || tab.id === "work" ? onProjectsTap : undefined}
            aria-current={active ? "page" : undefined}
            className={`flex h-11 min-w-0 flex-1 touch-manipulation flex-col items-center justify-center rounded-pill text-[10.5px] leading-tight transition-colors ${
              active ? "bg-accent-soft font-semibold text-accent" : "font-semibold text-muted"
            }`}
          >
            <MenuIcon id={tab.id} className="size-[22px]" />
            <span className="max-w-full truncate px-1">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

/** The computer's bottom toolbar on every page, so it never comes
 *  and goes between tabs: the lists, project and Work pages draw their own on top of this one
 *  (same spot and size); everywhere else + is New To-Do in the Inbox and 🔍 is Quick Find. */
function ShellToolbar() {
  const router = useRouter();
  const { mode } = useMode();
  return (
    <ToolbarBar
      base
      newLabel="New To-Do"
      onNew={() => router.push(mode === "work" ? "/work?l=inbox&add=capture" : "/projects?l=inbox&add=capture")}
    />
  );
}

/** The tablet rail has no room for the name, so just the mark. */
function RailLogo() {
  return <LogoMark size={40} />;
}

function Rail() {
  const pathname = usePathname();
  const router = useRouter();
  const menu = useMenu();
  const [adding, setAdding] = useState(false);
  const itemClass = (active: boolean) =>
    `flex w-[72px] flex-col items-center gap-1 rounded-lg py-2.5 text-[11px] font-semibold ${
      active ? "bg-accent-soft text-accent" : "text-muted"
    }`;
  return (
    <aside className="sticky top-0 z-10 hidden h-dvh w-[88px] shrink-0 flex-col items-center gap-2 overflow-y-auto border-r border-line bg-surface pt-[max(1.25rem,env(safe-area-inset-top))] pb-5 md:flex lg:hidden">
      <LogoModeMenu logo={<RailLogo />} showChevron={false} />
      <div className="h-3" />
      {menu.visiblePages.map((e) => (
        <Link key={e.id} href={e.href} className={itemClass(pathname.startsWith(e.href))}>
          <MenuIcon id={e.id} className="size-5" />
          {e.label}
        </Link>
      ))}
      {menu.visibleBoards.map((e) => (
        <Link key={e.id} href={e.href} className={itemClass(pathname === e.href)}>
          <MenuIcon id={e.id} className="size-5" />
          <span className="w-full truncate text-center">{e.label}</span>
        </Link>
      ))}
      <div className="flex gap-1.5">
        <Link href="/menu?edit=1" aria-label="Edit menu" title="Edit menu" className="bg-surface/50 border border-line-soft flex size-10 items-center justify-center rounded-md text-accent">
          <PencilIcon className="size-4" />
        </Link>
        <button type="button" aria-label="New board" onClick={() => setAdding(true)} className="bg-surface/50 border border-line-soft flex size-10 items-center justify-center rounded-md text-accent">
          <PlusIcon className="size-4" />
        </button>
      </div>
      {adding && (
        <BoardSheet
          onClose={() => setAdding(false)}
          onCreated={(id) => {
            setAdding(false);
            router.push(`/boards/${id}`);
          }}
        />
      )}
      <Link
        href="/archive"
        className={itemClass(pathname === "/archive")}
      >
        <ArchiveIcon className="size-5" />
        Archive
      </Link>
      <Link
        href="/settings"
        aria-label="Settings"
        className="bg-surface/50 border border-line-soft mt-auto flex size-12 items-center justify-center rounded-md text-accent"
      >
        <GearIcon />
      </Link>
    </aside>
  );
}

function Sidebar() {
  const pathname = usePathname();
  // Switching Personal / Work goes back to the last page you were on in that mode.
  useRememberModePage();
  const router = useRouter();
  const params = useSearchParams();
  const { folders, cards, items, maintenance, inbox, inboxReady, privateReady, actions } = useStore();
  const financeReady = useFinanceReady();
  const layout = useProjectsLayout();
  const foldedAreas = useFoldedAreas();
  const work = useWorkBoard();
  const menu = useMenu();
  const [, toggleCollapsed] = usePanelCollapsed("menu");
  // Work is the owner's alone, so only his menu shows it.
  const isOwner = useIsOwner();
  // Areas can be dragged up and down the list; the order is saved for both of you.
  const { ref: dragRef, target: drag } = useCardDrag<"areas">({
    place: (_id, _list, index) => index,
    onDrop(to) {
      const before = folders.filter((f) => f.id !== to.id)[to.index]?.id ?? null;
      actions.moveFolder(to.id, before);
    },
  });
  const otherAreas = drag ? folders.filter((f) => f.id !== drag.id) : folders;
  const overdue = maintenance.filter((m) => maintenanceTone(m.next_due) === "overdue").length;
  const live = cards.filter((c) => !c.archived_at);
  const onProjects = pathname === "/projects";
  const currentFolder = onProjects ? params.get("f") : undefined;
  const status = params.get("s");
  const person = onProjects ? params.get("p") : null;
  const lists = layout === "lists";
  const { mode } = useMode();
  const listParam = onProjects ? (params.get("l") ?? (currentFolder ? "area" : "home")) : null;
  // A saved filter lights its own row (`filter:<id>`).
  const currentList = listParam === "filter" ? `filter:${params.get("id") ?? ""}` : listParam;
  // A project open in the pane beside a list (?pane=) lights in the menu too.
  const paneCard = params.get("pane");
  const openCard = pathname.startsWith("/projects/") ? pathname.split("/")[2] : paneCard && !paneCard.startsWith("in:") ? paneCard : null;
  const personFilter = person === P1 || person === P2 ? person : null;
  const activeIn = (folderId: string) =>
    live
      .filter(
        (c) =>
          c.folder_id === folderId &&
          ACTIVE_STATUSES.includes(c.status) &&
          (!personFilter || c.assignee === personFilter || c.assignee === "both"),
      )
      .sort((a, b) => a.position - b.position);

  // Switching Areas keeps the column and person filter you're on.
  const folderHref = (id: string | null) => {
    const q = new URLSearchParams();
    if (id) q.set("f", id);
    if (status) q.set("s", status);
    if (person) q.set("p", person);
    const qs = q.toString();
    return `/projects${qs ? `?${qs}` : ""}`;
  };

  // Folded in, the menu shows icons only; hover one for its name. (Tagged 3 look: flat rows.)
  const item = sidebarRow;
  // Each Area (and All, and Archive) gets a small rounded icon tile.
  const tile = (icon: React.ReactNode) => (
    <span className="flex size-[23px] shrink-0 items-center justify-center rounded-xs bg-well text-muted">{icon}</span>
  );
  // The Lists replace these pages in the Personal menu (Maintenance and Calendar are lists there).
  // The same top of the menu (search and lists) on every Personal page, the Calendar
  // included, so nothing shifts when you move between them; only AREAS changes.
  const listsMenu = lists && mode !== "work" && pathname !== "/work";
  const hideWhenFolded = "menu-collapsed:hidden";
  // The Lists menu's AREAS part is the SidebarTree (the same checks as the render below;
  // listsMenu already rules out Work mode).
  // Work mode in the Lists layout (the owner only): Work's lists, then Work's cards and Areas in
  // one list, like Personal.
  const workListsMenu = lists && isOwner === true && mode === "work";
  const treeMenu =
    (listsMenu && !(pathname === "/work" && isOwner)) || (workListsMenu && !pathname.startsWith("/boards"));
  const heading = (text: string) => (
    <>
      <div className={`mt-5 mb-1.5 px-2.5 text-[12px] font-semibold tracking-[0.6px] text-muted uppercase ${hideWhenFolded}`}>
        {text}
      </div>
      <div className="mx-2 my-4 hidden h-px bg-line menu-collapsed:block" />
    </>
  );

  return (
    // A flat column.
    // Its width is --side-w: 260px (290px from 1280px), or what you dragged it to (per device).
    <aside className="sticky top-0 z-10 hidden h-dvh w-[var(--menu-w)] shrink-0 bg-transparent lg:block">
      <MenuResizer />
      {/* The Tasks menu slides in and out: the aside's width follows
          --menu-w (animated in globals.css), and the menu inside keeps its own width, pinned to
          the right edge, so it slides out behind the app bar instead of squeezing. */}
      <div className="absolute inset-0 overflow-hidden">
      <div className="tasks-menu absolute inset-y-0 right-0 flex w-[var(--side-w)] flex-col transition-[opacity,visibility] duration-200 menu-collapsed:invisible menu-collapsed:opacity-0 motion-reduce:transition-none [&_.inbox-row]:mr-7">
      {/* A thin line between the app bar and the Tasks menu. It
          slides and fades with the menu. */}
      <span aria-hidden className="pointer-events-none absolute inset-y-3 left-0 w-px rounded-pill bg-line-soft" />
      {/* Hide the Tasks menu: a small chevron at the top right, in line with Inbox (2026-11-12). */}
      <button
        type="button"
        onClick={toggleCollapsed}
        aria-label="Hide Tasks menu"
        title="Hide menu"
        className="absolute top-[31px] right-2 z-[1] flex size-[26px] items-center justify-center rounded-sm text-muted hover:bg-well hover:text-ink"
      >
        <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M15 6l-6 6 6 6" />
        </svg>
      </button>
      {/* Nothing in the menu shrinks to fit: a long menu scrolls instead of squeezing rows. */}
      <div className="no-scrollbar flex min-h-0 flex-1 flex-col overflow-y-auto px-3 pt-[22px] pb-4 [&>*]:shrink-0">
        {/* No logo row at the top, like Things: the Personal / Work
            switch is in the app bar's picture menu, and the chevron by Inbox hides the menu. */}
        {/* One top section for both modes (search, the lists, a hairline): only what's in it
            changes, so switching Personal / Work keeps the same box, sizes and spacing, with
            nothing torn down or jumping. */}
        {lists && (
          <>
            {workListsMenu ? (
              <WorkSidebarLists current={pathname === "/work" ? (params.get("l") ?? "home") : null} folded={hideWhenFolded} />
            ) : (
              <SidebarLists
                cards={cards}
                items={items}
                maintenance={maintenance}
                person={personFilter}
                current={currentList}
                folded={hideWhenFolded}
                inbox={inboxReady ? inbox.length : null}
                bar
              />
            )}
            {/* Space under the lists, like Things (no hairline since 2026-10-23). */}
            <div className="h-4" aria-hidden />
          </>
        )}

        {/* The menu: pages, then your own boards, in your own order (Edit menu is in Settings → App).
            In the Lists menu, Home and Calendar aren't repeated (Home removed 2026-10-09, the owner's
            pick: the lists are the way around, like Things on a Mac). */}
        {/* Dashboard, Upkeep, Finance, Meals, Calendar and Archive live on the app bar (2026-11-12). */}
        {menu.visiblePages
          // The Calendar lives on the app bar in both modes, not in the Tasks menu (2026-11-16).
          .filter((e) => !listsMenu && !(workListsMenu && (e.id === "work" || e.id === "calendar")))
          .map((e) => {
            const active = pathname.startsWith(e.href);
            return (
              <Link
                key={e.id}
                href={e.href}
                title={e.label}
                className={`relative ${sidebarRow(active && !(listsMenu && e.id === "projects" && currentList !== "home"))}`}
              >
                <MenuTile id={e.id} flat />
                <span className="flex-1 menu-collapsed:hidden">{e.id === "projects" && listsMenu ? "Home" : e.label}</span>
                {e.id === "maintenance" && overdue > 0 && (
                  <span className="rounded-sm bg-err-soft px-1.5 text-[12px] font-semibold text-err menu-collapsed:absolute menu-collapsed:top-0.5 menu-collapsed:right-0.5 menu-collapsed:px-1.5 menu-collapsed:text-xs">
                    {overdue}
                  </span>
                )}
              </Link>
            );
          })}

        {/* Your own boards show as plain rows; making boards and Edit menu live in Settings → App, so there's no BOARDS heading with a pencil and + here. */}
        {menu.visibleBoards.map((e) => (
          <Link key={e.id} href={e.href} title={e.label} className={`relative ${sidebarRow(pathname === e.href)}`}>
            <MenuTile id={e.id} flat />
            <span className="flex-1 truncate menu-collapsed:hidden">{e.label}</span>
            {e.board?.shared && <span className="text-[11px] font-semibold text-muted menu-collapsed:hidden">Shared</span>}
          </Link>
        ))}

        {/* Always here (even on the Calendar tab), so Area dragging can hook onto it. Not around
            the Lists tree, which has its own drag: nested, both would start on one press (two
            ghosts, and this one's drop would call moveFolder with a tree row's key). */}
        <div ref={treeMenu ? undefined : dragRef} className="flex flex-col">
          {pathname.startsWith("/boards") && mode === "work" ? null : workListsMenu ? (
            <>
              {/* A hairline between the lists and pages above and the Areas below. */}
              <div className={`flex h-7 items-center px-2 ${hideWhenFolded}`} aria-hidden><div className="h-px flex-1 bg-line-soft" /></div>
              <WorkSidebarTree
                folded={foldedAreas}
                openCard={pathname === "/work" ? params.get("c") : null}
                currentArea={pathname === "/work" && params.get("l") === "area" ? params.get("a") : null}
                hide={hideWhenFolded}
              />
            </>
          ) : pathname === "/work" && isOwner ? (
            <>
              {heading("Areas")}
              {[{ id: null as string | null, name: "All areas", color: null as string | null, emoji: null as string | null }, ...work.areas].map((a) => {
                const q = new URLSearchParams();
                if (a.id) q.set("a", a.id);
                for (const key of ["s", "o"]) {
                  const v = params.get(key);
                  if (v) q.set(key, v);
                }
                const count = work.cards.filter((c) => !c.archived_at && (!a.id || c.area_id === a.id)).length;
                const active = (params.get("a") ?? null) === a.id;
                return (
                  <Link key={a.id ?? "all"} href={`/work${q.toString() ? `?${q}` : ""}`} title={a.name} className={item(active)}>
                    {tile(
                      a.color ? (
                        <WorkAreaMark area={{ color: a.color, emoji: a.emoji }} size={18} />
                      ) : (
                        <FolderIcon className="size-4.5" />
                      ),
                    )}
                    <span className={`flex-1 truncate ${hideWhenFolded}`}>{a.name}</span>
                    <span className={`text-sm text-muted ${hideWhenFolded}`}>{count}</span>
                  </Link>
                );
              })}
            </>
          ) : listsMenu ? (
            <>
              {/* Space stands in for the AREAS label (like Things); then one list like the phone Home. */}
              {/* A hairline between the lists and pages above and the Areas below. */}
              <div className={`flex h-7 items-center px-2 ${hideWhenFolded}`} aria-hidden><div className="h-px flex-1 bg-line-soft" /></div>
              <SidebarTree
                folders={folders}
                cards={live.filter(
                  (c) => ACTIVE_STATUSES.includes(c.status) && (!personFilter || c.assignee === personFilter || c.assignee === "both"),
                )}
                items={items}
                folded={foldedAreas}
                openCard={openCard}
                currentArea={currentList === "area" ? (currentFolder ?? null) : null}
                areaHref={(id) => `/projects?f=${id}${personFilter ? `&p=${personFilter}` : ""}`}
                hide={hideWhenFolded}
              />
            </>
          ) : (
            <>
              {!listsMenu && heading("Areas")}
              {!listsMenu && (
              <Link
                  href={lists ? `/projects?l=all${personFilter ? `&p=${personFilter}` : ""}` : folderHref(null)}
                  title={lists ? "All projects" : "All"}
                  className={item(lists ? currentList === "all" : onProjects && !currentFolder)}
                >
                  {tile(<FolderIcon className="size-4.5" />)}
                  <span className={`flex-1 ${hideWhenFolded}`}>{lists ? "All projects" : "All"}</span>
                  <span className={`text-sm text-muted ${hideWhenFolded}`}>{live.length}</span>
                </Link>
              )}
              <div data-column="areas" className="flex flex-col">
                {folders.map((f) => {
                  const slotHere = drag && f.id === otherAreas[drag.index]?.id;
                  const shut = foldedAreas.includes(f.id);
                  const projects = lists && !drag && !shut ? activeIn(f.id) : [];
                  const areaHref = lists
                    ? `/projects?f=${f.id}${personFilter ? `&p=${personFilter}` : ""}`
                    : folderHref(f.id);
                  return (
                    <Fragment key={f.id}>
                      {/* A shorter hairline between Areas than the one above them, like the phone. */}
                      {lists && folders.indexOf(f) > 0 && f.id !== drag?.id && (
                        <div className={`mx-5 my-1.5 border-t border-line-soft ${hideWhenFolded}`} aria-hidden />
                      )}
                      {slotHere && <AreaSlot height={drag.height} />}
                      <div data-card-id={f.id} className={`relative ${f.id === drag?.id ? "hidden" : ""}`}>
                        {lists && (
                          <button
                            type="button"
                            aria-label={`${shut ? "Show" : "Hide"} ${f.name} projects`}
                            aria-expanded={!shut}
                            onClick={() => toggleFoldedArea(f.id)}
                            className={`absolute top-1/2 left-0 z-10 flex size-6 -translate-y-1/2 items-center justify-center rounded-pill text-muted ${hideWhenFolded}`}
                          >
                            <ChevronDown className={`size-[11px] transition-transform ${shut ? "-rotate-90" : ""}`} />
                          </button>
                        )}
                        <Link
                          href={areaHref}
                          title={f.name}
                          className={`${item(currentFolder === f.id && currentList === "area")} ${lists ? "pl-6 text-[13px] font-semibold menu-collapsed:pl-0" : ""}`}
                        >
                          {lists ? (
                            f.emoji ? (
                              <AreaIcon folder={f} size={14} />
                            ) : (
                              <span className="size-2.5 shrink-0 rounded-xs" style={{ background: `var(--area-${folders.indexOf(f) % 4})` }} />
                            )
                          ) : (
                            tile(<AreaIcon folder={f} size={18} />)
                          )}
                          <span className={`flex-1 truncate ${hideWhenFolded}`}>{f.name}</span>
                          {!lists && (
                            <span className={`text-sm text-muted ${hideWhenFolded}`}>
                              {live.filter((c) => c.folder_id === f.id).length}
                            </span>
                          )}
                        </Link>
                      </div>
                      {projects.length > 0 && (
                        <div className={`mb-1 flex flex-col ${hideWhenFolded}`}>
                          {projects.map((c) => (
                            <SidebarProject key={c.id} card={c} items={items} active={openCard === c.id} />
                          ))}
                        </div>
                      )}
                    </Fragment>
                  );
                })}
                {drag && drag.index >= otherAreas.length && <AreaSlot height={drag.height} />}
              </div>
              <AddInput
                label="New area"
                placeholder="Area name"
                onAdd={(name) => actions.createFolder(name)}
                className={`px-3 text-[15px] ${hideWhenFolded}`}
              />
            </>
          )}
        </div>


      </div>
      {/* Pinned to the bottom of the screen: only the rows above scroll. */}
      {/* Like Things' "+ New List" bar: a quiet + New on the left, Settings on the right; 52px,
          the same height as the page's bottom toolbar so their top lines meet. */}
      <div className="flex h-[52px] shrink-0 flex-row-reverse items-center justify-between gap-2 px-3 menu-collapsed:justify-center menu-collapsed:px-1">
        {/* Personal / Work, folding and Settings moved off this bar:
            the picture menu on the app bar switches modes and opens Settings, and the chevron at
            the top of the menu hides it. + New on the left, Archive on the right. */}
        <Link
          href="/archive"
          aria-label="Archive"
          title="Archive"
          className={`flex size-[34px] items-center justify-center rounded-sm hover:bg-well hover:text-ink ${pathname === "/archive" ? "bg-accent-soft text-accent" : "text-muted"}`}
        >
          <ArchiveIcon className="size-[18px]" />
        </Link>
        {(listsMenu || workListsMenu) && (
          // The same New menu as the phone's + (like Things' "+ New List"); in Work mode it's
          // Work's (Inbox, Card, Area), since 2026-10-13.
          <div className={hideWhenFolded}>
            <PopMenu
              label="New"
              align="left"
              buttonClassName="flex h-[34px] items-center gap-2 rounded-sm px-2.5 text-[15px] font-medium text-muted hover:bg-well hover:text-ink"
              items={workListsMenu ? [
                { label: "New to Inbox", onClick: () => router.push("/work?l=inbox&add=capture") },
                { label: "New Card", onClick: () => router.push("/work?new=1") },
                { label: "New Area", onClick: () => router.push("/work?add=area") },
              ] : [
                { label: "New to Inbox", onClick: () => router.push("/projects?l=inbox&add=capture") },
                { label: "New Project", onClick: () => router.push(`/projects?l=all&new=1${personFilter ? `&p=${personFilter}` : ""}`) },
                ...(privateReady ? [{ label: "New Private Project", onClick: () => router.push("/projects?l=all&new=private") }] : []),
                { label: "New from Template", onClick: () => router.push("/projects?l=all&new=template") },
                { label: "New Filter", onClick: () => router.push("/projects?l=filter&new=filter") },
                { label: "New Area", onClick: () => router.push("/projects?add=area") },
                ...(financeReady
                  ? [
                      { label: "Scan Receipt", onClick: () => router.push("/finance/scan") },
                      { label: "New Expense", onClick: () => router.push("/finance/add") },
                    ]
                  : []),
              ]}
            >
              <span className="text-[19px] leading-none font-light">+</span> New
            </PopMenu>
          </div>
        )}
      </div>
      </div>
      </div>
    </aside>
  );
}

/** The dashed space where a dragged Area will land. */
function AreaSlot({ height }: { height: number }) {
  return (
    <div
      style={{ height }}
      className="rounded-lg drop-slot"
    />
  );
}

/** The menu's search box: searches projects, notes and steps on the Projects page. It keeps
 * what's typed itself and writes ?q= quietly (a navigation per letter can drop letters); off
 * the Projects page, the first letter opens Projects Home with the search. */

/** Drag the menu's edge to make it wider or narrower, like Things:
 *  hover the line on its right, press and drag. Kept per device (MENU_WIDTH_KEY, put back
 *  before the page draws by the panels script); a double click goes back to the normal width. */
function MenuResizer() {
  const set = (w: number | null) => {
    const r = document.documentElement.style;
    if (w === null) r.removeProperty("--side-w-user");
    else r.setProperty("--side-w-user", `${w}px`);
  };
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Drag to resize the menu"
      title="Drag to resize · double-click for the normal width"
      onDoubleClick={() => {
        set(null);
        try {
          localStorage.removeItem(MENU_WIDTH_KEY);
        } catch {}
      }}
      onPointerDown={(e) => {
        e.preventDefault();
        const left = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect().left;
        let width: number | null = null;
        const move = (ev: PointerEvent) => {
          width = Math.round(Math.min(420, Math.max(200, ev.clientX - left)));
          set(width);
        };
        const up = () => {
          document.removeEventListener("pointermove", move);
          document.removeEventListener("pointerup", up);
          document.documentElement.classList.remove("menu-resizing");
          if (width !== null)
            try {
              localStorage.setItem(MENU_WIDTH_KEY, String(width));
            } catch {}
        };
        document.documentElement.classList.add("menu-resizing");
        document.addEventListener("pointermove", move);
        document.addEventListener("pointerup", up);
      }}
      className="group absolute top-0 -right-1.5 z-30 flex h-full w-3 cursor-col-resize justify-center menu-collapsed:hidden"
    >
      <span className="h-full w-[3px] rounded-pill bg-transparent transition-colors group-hover:bg-accent/60 group-active:bg-accent" aria-hidden />
    </div>
  );
}
