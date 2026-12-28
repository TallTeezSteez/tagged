"use client";

// Upkeep: Chores | Maintenance tabs, opening on the one used last
// on this device (Today's list already does "what's due now"). On a computer both are two
// panes: the list on the left, and on the right what you click (here the item's editor, notes
// and all) or, with nothing open, what's due and what was done lately. The Maintenance tab is
// the board: the title with a round +,
// the tabs, late / this week chips, category pills, and the
// list in Late / This week / Coming up. On a computer the chips and pills share a row and a
// right column shows the picked item (click a row; double-click or its title opens it) and
// what was recently done. Scheduling only: no costs, mileage, or
// service history.

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { maintenanceQuery, rememberMaintenanceView } from "@/components/back-link";
import { BoardBackdrop } from "@/components/board-background";
import { HOME_INFO_COLOR, HomeInfoGlyph } from "@/components/home-info";
import { BoxIcon, CheckIcon, ChevronRight, GridIcon, HomeIcon, PawIcon, PlusIcon, TruckIcon } from "@/components/icons";
import { GroupLabel, IosSegmented, RingCheck } from "@/components/ios";
import { useIsDesktop } from "@/components/card/window";
import { CategoryIcon, useItemNames } from "@/components/maintenance-row";
import { intervalProgress, intervalWord } from "@/lib/maintenance";
import { ChoresBoard } from "@/components/chores-view";
import { ItemWindow } from "@/components/maintenance-window";
import { SplitPane } from "@/components/split-pane";
import { MAINT_PANE } from "@/lib/in-pane";
import { LensTrack } from "@/components/lens-track";
import { addDays, addInterval, daysFromToday, maintenanceTone, shortDate, todayISO, type MaintenanceTone } from "@/lib/dates";
import { personForUser } from "@/lib/files";
import { weekdayDate } from "@/lib/maintenance";
import { useStore } from "@/lib/store";
import { personName, type MaintenanceCategory, type MaintenanceItem } from "@/lib/types";

const GROUPS: { tone: MaintenanceTone; label: string; color: string }[] = [
  { tone: "overdue", label: "Late", color: "text-err" },
  { tone: "soon", label: "This week", color: "text-warn" },
  { tone: "later", label: "Coming up", color: "text-muted" },
];

/** On a phone, Coming up shows this many before "Show N more". */
const PHONE_PREVIEW = 3;
/** How long the "done" banner (and its Undo) stays up. */
const UNDO_MS = 6000;

type Tab = "all" | MaintenanceCategory;

const TABS: { value: Tab; label: string; icon: React.ReactNode }[] = [
  { value: "all", label: "All", icon: <GridIcon className="size-4" /> },
  { value: "house", label: "House", icon: <HomeIcon className="size-4" /> },
  { value: "vehicle", label: "Vehicles", icon: <TruckIcon className="size-4" /> },
  { value: "pet", label: "Pets", icon: <PawIcon className="size-4" /> },
  { value: "other", label: "Other", icon: <BoxIcon className="size-4" /> },
];

export default function MaintenanceBoard() {
  return (
    <Suspense>
      <Maintenance />
    </Suspense>
  );
}

/** A check-off that just happened: the row stays where it was, showing "Done today",
 * until the banner goes away. */
type JustDone = { tone: MaintenanceTone; due: string; undo: () => void };
type Banner = { id: string; title: string; next: string; undo: () => void };

function Maintenance() {
  const router = useRouter();
  const live = useSearchParams();
  // While an item is open on top (/maintenance/<id>), keep showing the view it was
  // opened from; the item's address doesn't carry the tab.
  const onBoard = usePathname() === "/maintenance";
  const params = onBoard ? live : new URLSearchParams(maintenanceQuery());
  const { maintenance, vehicles, pets, homeInfo, homeInfoReady, loading, actions } = useStore();
  const [justDone, setJustDone] = useState<Record<string, JustDone>>({});
  const [banner, setBanner] = useState<Banner | null>(null);
  // The newest check-off from this device, so "Recently done" can offer Undo on it.
  const [lastCheck, setLastCheck] = useState<{ id: string; undo: () => void } | null>(null);
  const [showAll, setShowAll] = useState(false);
  const desktop = useIsDesktop();
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const bannerTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    const all = timers.current;
    return () => {
      Object.values(all).forEach(clearTimeout);
      clearTimeout(bannerTimer.current);
    };
  }, []);

  // "Other" only gets a tab when something is in it.
  const hasOther = maintenance.some((m) => m.category === "other");
  const tabs = TABS.filter((t) => t.value !== "other" || hasOther);
  const requested = params.get("c") as Tab | null;
  const tab = tabs.find((t) => t.value === requested)?.value ?? "all";
  // On the Vehicles or Pets tab, optionally just one vehicle or pet.
  // With exactly two, "Both" shows only the items that are for both of them.
  const choices = tab === "vehicle" ? vehicles : tab === "pet" ? pets : [];
  const which = params.get("w");
  const both = choices.length === 2 && which === "both";
  const picked = choices.find((c) => c.id === which);
  const linked = (m: MaintenanceItem) => (tab === "vehicle" ? m.vehicle_ids : m.pet_ids);
  if (onBoard) rememberMaintenanceView(params.toString());

  function setTab(next: Tab, whichId?: string | null) {
    const q = new URLSearchParams({ view: "maintenance" });
    const open = params.get("pane");
    if (open) q.set("pane", open);
    if (next !== "all") q.set("c", next);
    if (whichId) q.set("w", whichId);
    router.replace(`/maintenance${q.size ? `?${q}` : ""}`, { scroll: false });
  }

  // A just-checked item keeps its old place until the banner goes.
  const dueOf = (m: MaintenanceItem) => justDone[m.id]?.due ?? m.next_due;
  const toneOf = (m: MaintenanceItem) => justDone[m.id]?.tone ?? maintenanceTone(m.next_due);
  const shown = maintenance
    .filter(
      (m) =>
        (tab === "all" || m.category === tab) &&
        (!picked || linked(m).includes(picked.id)) &&
        (!both || choices.every((c) => linked(m).includes(c.id))),
    )
    .sort((a, b) => dueOf(a).localeCompare(dueOf(b)));

  // The summary always covers everything, so nothing overdue hides behind another tab.
  const toneCount = (tone: string) => maintenance.filter((m) => maintenanceTone(m.next_due) === tone).length;
  const overdue = toneCount("overdue");
  const soon = toneCount("soon");

  const forget = useCallback((id: string) => {
    clearTimeout(timers.current[id]);
    delete timers.current[id];
    setJustDone((j) => {
      const rest = { ...j };
      delete rest[id];
      return rest;
    });
  }, []);

  function checkOff(item: MaintenanceItem) {
    const next = addInterval(todayISO(), item.interval_count, item.interval_unit);
    const restore = actions.completeMaintenance(item.id);
    let undone = false;
    const undo = () => {
      if (undone) return;
      undone = true;
      restore();
      forget(item.id);
      setBanner((b) => (b?.id === item.id ? null : b));
      setLastCheck((l) => (l?.id === item.id ? null : l));
    };

    clearTimeout(timers.current[item.id]);
    setJustDone((j) => ({ ...j, [item.id]: { tone: maintenanceTone(item.next_due), due: item.next_due, undo } }));
    timers.current[item.id] = setTimeout(() => forget(item.id), UNDO_MS);
    setLastCheck({ id: item.id, undo });
    setBanner({ id: item.id, title: item.title, next, undo });
    clearTimeout(bannerTimer.current);
    bannerTimer.current = setTimeout(() => setBanner(null), UNDO_MS);
  }

  // Chores | Maintenance. Plain
  // /maintenance opens the tab used last on this device, Chores the first time.
  const asked = params.get("view");
  const view = asked === "maintenance" || (!asked && params.get("c")) ? "maintenance" : asked === "chores" ? "chores" : null;
  useEffect(() => {
    if (!onBoard || view) return;
    let last = "chores";
    try {
      last = localStorage.getItem(VIEW_KEY) === "maintenance" ? "maintenance" : "chores";
    } catch {}
    router.replace(`/maintenance?view=${last}`, { scroll: false });
  }, [onBoard, view, router]);
  const switcher = (
    <IosSegmented
      label="View"
      className="w-full md:w-[260px]"
      options={[
        ["chores", "Chores"],
        ["maintenance", "Maintenance"],
      ]}
      value={view ?? "chores"}
      onChange={(v) => {
        try {
          localStorage.setItem(VIEW_KEY, v);
        } catch {}
        router.replace(`/maintenance?view=${v}`, { scroll: false });
      }}
    />
  );
  if (view !== "maintenance") return <ChoresBoard switcher={switcher} />;

  // The item open in the right pane on a computer (?pane=maint:<id>).
  const pane = params.get("pane");
  const openId = pane?.startsWith(MAINT_PANE) ? pane.slice(MAINT_PANE.length) : null;
  const openItem = maintenance.find((m) => m.id === openId) ?? null;
  const setPane = (id: string | null) => {
    const q = new URLSearchParams(params.toString());
    if (id) q.set("pane", `${MAINT_PANE}${id}`);
    else q.delete("pane");
    router.push(`/maintenance?${q}`, { scroll: false });
  };

  const chip = "flex h-7 shrink-0 items-center rounded-pill px-2.5 text-[13px]";
  const chips = !loading && (
    <div className="flex flex-wrap gap-1.5">
      {overdue > 0 && <span className={`${chip} bg-err-soft font-semibold text-err`}>{overdue} late</span>}
      {soon > 0 && <span className={`${chip} bg-warn-soft font-semibold text-warn`}>{soon} this week</span>}
      {!overdue && !soon && maintenance.length > 0 && <span className={`${chip} bg-ok-soft font-semibold text-ok`}>All caught up</span>}
      <span className={`${chip} on-bg-muted px-1.5 text-muted`}>
        {maintenance.length} {maintenance.length === 1 ? "item" : "items"}
      </span>
    </div>
  );
  const filters = (
    <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
      {tabs.map((t) => (
        <button
          key={t.value}
          type="button"
          aria-pressed={tab === t.value}
          onClick={() => setTab(t.value)}
          className={`h-8 shrink-0 rounded-md px-3.5 text-[14px] ${tab === t.value ? "bg-accent hover:bg-accent-hover text-accent-ink font-semibold" : "bg-surface font-semibold"}`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );

  const board = (
      <main className="relative mx-auto w-full max-w-2xl px-4 pt-3 md:px-6 md:pt-8 lg:max-w-[1320px] lg:pr-6">
        <div className="flex items-center gap-3 px-1">
          <h1 className="on-bg flex-1 text-[32px] leading-10 font-semibold">Upkeep</h1>
          <div className="hidden lg:block">{switcher}</div>
          <Link
            href="/maintenance/new"
            aria-label="Add item"
            data-shortcut="new"
            className="bg-accent hover:bg-accent-hover text-accent-ink flex size-10 shrink-0 items-center justify-center rounded-md lg:h-9 lg:w-auto lg:gap-1.5 lg:px-4 lg:text-[14px] lg:font-semibold"
          >
            <PlusIcon className="size-[18px] lg:size-4" />
            <span className="hidden lg:inline">Add item</span>
          </Link>
        </div>
        <div className="mt-2.5 lg:hidden">{switcher}</div>
        <div className="mt-2.5 lg:hidden">{chips}</div>
        <div className="mt-2.5 lg:hidden">{filters}</div>
        <div className="mt-3.5 hidden flex-col gap-3 lg:flex">
          {chips}
          {filters}
        </div>

        {loading ? (
          <p className="on-bg-muted mt-8 text-center text-muted">Loading…</p>
        ) : maintenance.length === 0 ? (
          <p className="bg-surface/30 border border-line-soft rounded-lg mt-5 p-6 text-center text-muted">
            No maintenance items yet. Add things like furnace filters, smoke detector tests, or oil changes.
          </p>
        ) : (
          <div className="pb-28 md:pb-10">
            {tab === "vehicle" && choices.length > 0 && (
              <div className="mt-2.5">
                <VehicleFilter vehicles={choices} value={both ? "both" : (picked?.id ?? "")} onChange={(v) => setTab(tab, v || null)} />
              </div>
            )}
            {tab === "pet" && choices.length > 0 && (
              <div className="mt-2.5">
                <LensTrack
                  small
                  label="Which pet"
                  options={[
                    { value: "", label: "All pets" },
                    ...choices.map((c) => ({ value: c.id, label: c.name })),
                    ...(choices.length === 2 ? [{ value: "both", label: "Both" }] : []),
                  ]}
                  value={both ? "both" : (picked?.id ?? "")}
                  onChange={(v) => setTab(tab, v || null)}
                  className="max-w-full"
                />
              </div>
            )}

            <div>
              <div className="min-w-0">
                {shown.length === 0 && (
                  <p className="bg-surface/30 border border-line-soft rounded-lg mt-5 p-6 text-center text-muted">
                    Nothing{" "}
                    {both
                      ? `for both ${tab === "pet" ? "pets" : "vehicles"}`
                      : picked
                        ? `for ${picked.name}`
                        : `in ${tabs.find((t) => t.value === tab)!.label}`}{" "}
                    yet.
                  </p>
                )}

                {GROUPS.map(({ tone, label, color }) => {
                  const list = shown.filter((m) => toneOf(m) === tone);
                  if (!list.length) return null;
                  // On a phone, Coming up starts short so the page stays short.
                  const fold = tone === "later" && !showAll && list.length > PHONE_PREVIEW;
                  return (
                    <section key={tone} aria-label={label}>
                      <GroupLabel label={label} tone={color} />
                      <div className="bg-surface/30 border border-line-soft rounded-lg divide-y divide-line-soft overflow-hidden">
                        {list.map((m, i) => (
                          <div key={m.id} data-row-menu={`maint:${m.id}`} className={fold && i >= PHONE_PREVIEW ? "hidden lg:block" : ""}>
                            <MaintRow
                              item={m}
                              selected={desktop && openId === m.id}
                              justDone={!!justDone[m.id]}
                              onSelect={desktop ? () => setPane(m.id) : undefined}
                              onToggle={() => (justDone[m.id] ? justDone[m.id].undo() : checkOff(m))}
                            />
                          </div>
                        ))}
                      </div>
                      {fold && (
                        <button
                          type="button"
                          onClick={() => setShowAll(true)}
                          className="mt-2.5 flex min-h-11 w-full items-center justify-center rounded-pill bg-surface text-[15px] font-semibold text-accent lg:hidden"
                        >
                          Show {list.length - PHONE_PREVIEW} more
                        </button>
                      )}
                    </section>
                  );
                })}
                {homeInfoReady && (
                  <Link href="/home-info" className="bg-surface/30 border border-line-soft rounded-lg mt-5 flex min-h-[46px] items-center gap-3 px-3.5">
                    <span className="flex size-[26px] items-center justify-center rounded-sm" style={{ background: HOME_INFO_COLOR }}>
                      <HomeInfoGlyph size={14} />
                    </span>
                    <span className="flex-1 text-[16px] font-semibold">Home Info</span>
                    <span className="text-[14px] text-muted">{homeInfo.length || ""}</span>
                    <ChevronRight className="size-4 text-muted" />
                  </Link>
                )}
              </div>

            </div>
          </div>
        )}

        {banner && <DoneBanner banner={banner} />}
      </main>
  );

  return (
    <BoardBackdrop board="maintenance" className="min-h-[calc(100dvh-env(safe-area-inset-top))]">
      {desktop ? (
        <SplitPane left={board} empty={!openItem} onClose={() => setPane(null)} widthKey="tagged.upkeep.listWidth" normalWidth={620} max={900} menu="upkeep">
          {openItem ? (
            <ItemWindow key={openItem.id} item={openItem} desktop pane onClose={() => setPane(null)} />
          ) : (
            <MaintOverview items={maintenance} lastCheck={lastCheck} onOpen={setPane} onCheck={checkOff} />
          )}
        </SplitPane>
      ) : (
        board
      )}
    </BoardBackdrop>
  );
}

const VIEW_KEY = "tagged.upkeep.view";

/** The right pane with no item open: what's late and due this week (check them off right
 *  there), the rest of the next 30 days, and what was done lately. */
function MaintOverview({
  items,
  lastCheck,
  onOpen,
  onCheck,
}: {
  items: MaintenanceItem[];
  lastCheck: { id: string; undo: () => void } | null;
  onOpen: (id: string) => void;
  onCheck: (m: MaintenanceItem) => void;
}) {
  const sorted = [...items].sort((a, b) => a.next_due.localeCompare(b.next_due));
  const now = sorted.filter((m) => maintenanceTone(m.next_due) !== "later");
  const later = sorted.filter((m) => maintenanceTone(m.next_due) === "later" && daysFromToday(m.next_due) <= 30);
  const label = "text-[13px] font-semibold tracking-[0.6px] text-muted uppercase";
  const line = (m: MaintenanceItem, check: boolean) => (
    <div key={m.id} className="flex min-h-12 items-center gap-3 border-b border-line-soft">
      {check && <RingCheck label={`Check off ${m.title}`} size={24} onClick={() => onCheck(m)} />}
      <span className="flex size-7 shrink-0 items-center justify-center rounded-sm text-paper" style={{ background: TILE[m.category] }}>
        <CategoryIcon category={m.category} className="size-3.5" />
      </span>
      <button type="button" onClick={() => onOpen(m.id)} className="min-w-0 flex-1 truncate text-left text-[16px] capitalize">
        {m.title}
      </button>
      <span className={`text-[13px] ${WHEN_TONE[maintenanceTone(m.next_due)]}`}>{whenText(m.next_due)}</span>
    </div>
  );
  return (
    <div className="px-6 pt-8 pb-16">
      <div className={label}>Due now</div>
      <h2 className="mt-1 text-[24px] font-semibold">{now.length ? `${now.length} to do this week` : "All caught up"}</h2>
      <div className="mt-3 flex flex-col">{now.map((m) => line(m, true))}</div>
      {later.length > 0 && (
        <>
          <div className={`${label} mt-8`}>Next 30 days</div>
          <div className="mt-2 flex flex-col">{later.map((m) => line(m, false))}</div>
        </>
      )}
      <div className="mt-8">
        <RecentlyDone items={items} lastCheck={lastCheck} />
      </div>
      <p className="mt-6 text-[13px] text-muted">Click an item to open it here.</p>
    </div>
  );
}

const TILE: Record<MaintenanceCategory, string> = {
  house: "var(--blue)",
  vehicle: "var(--teal)",
  pet: "var(--peach)",
  other: "var(--subtle)",
};
const WHEN_TONE: Record<MaintenanceTone, string> = {
  overdue: "font-semibold text-err",
  soon: "font-semibold text-warn",
  later: "text-muted",
};
const BAR_TONE: Record<MaintenanceTone, string> = { overdue: "bg-err", soon: "bg-warn", later: "bg-accent" };

function whenText(nextDue: string) {
  const d = daysFromToday(nextDue);
  if (d < -1) return `${-d} days late`;
  if (d === -1) return "1 day late";
  if (d === 0) return "Today";
  if (d === 1) return "Tomorrow";
  if (d < 7) return `In ${d} days`;
  return shortDate(nextDue);
}

/** One maintenance row: category tile, title, "Every 3 months ·
 * Furnace", when, a round check, and a thin bar for how far through the interval it is. */
function MaintRow({
  item,
  selected,
  justDone,
  onSelect,
  onToggle,
}: {
  item: MaintenanceItem;
  selected: boolean;
  justDone: boolean;
  onSelect?: () => void;
  onToggle: () => void;
}) {
  const router = useRouter();
  const tone = maintenanceTone(item.next_due);
  const who = useItemNames(item);
  const progress = justDone ? 0 : intervalProgress(item);
  const body = (
    <>
      <span className="flex size-9 shrink-0 items-center justify-center rounded-md text-paper lg:size-8" style={{ background: TILE[item.category] }}>
        <CategoryIcon category={item.category} className="size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block truncate text-[16px] font-semibold capitalize ${justDone ? "text-muted" : ""}`}>{item.title}</span>
        <span className="block truncate text-[13px] text-muted">
          Every {intervalWord(item.interval_count, item.interval_unit)}
          {who ? ` · ${who}` : ""}
        </span>
      </span>
      <span className="hidden h-1 w-40 shrink-0 overflow-hidden rounded-pill bg-line lg:block" aria-hidden>
        <span className={`block h-full rounded-pill ${BAR_TONE[tone]}`} style={{ width: `${progress * 100}%` }} />
      </span>
      <span className={`shrink-0 text-right text-[13px] lg:w-[90px] ${justDone ? "font-semibold text-ok" : WHEN_TONE[tone]}`}>
        {justDone ? "Done today" : whenText(item.next_due)}
      </span>
    </>
  );
  return (
    <div className={`px-3.5 py-2.5 lg:py-0 ${selected ? "bg-surface" : ""}`}>
      <div className="flex items-center gap-3 lg:min-h-[52px]">
        {onSelect ? (
          <button
            type="button"
            onClick={onSelect}
            onDoubleClick={() => router.push(`/maintenance/${item.id}`)}
            className="flex min-w-0 flex-1 items-center gap-3 text-left"
          >
            {body}
          </button>
        ) : (
          <Link href={`/maintenance/${item.id}`} className="flex min-w-0 flex-1 items-center gap-3">
            {body}
          </Link>
        )}
        <RingCheck label={justDone ? `Undo ${item.title}` : `Check off ${item.title}`} size={28} done={justDone} onClick={onToggle} />
      </div>
      <span className="mt-2 ml-12 block h-[3px] overflow-hidden rounded-pill bg-line lg:hidden" aria-hidden>
        <span className={`block h-full rounded-pill ${BAR_TONE[tone]}`} style={{ width: `${progress * 100}%` }} />
      </span>
    </div>
  );
}


/** "Furnace filter done · Next due Tue, Oct 27" with Undo, for about 6 seconds. */
function DoneBanner({ banner }: { banner: Banner }) {
  return (
    <div
      role="status"
      className="fixed inset-x-3 bottom-[calc(var(--tabbar)+0.75rem)] z-40 mx-auto flex max-w-md items-center gap-3 rounded-lg bg-ink py-2 pr-2 pl-2.5 text-panel shadow-pop md:inset-x-auto md:right-6 md:bottom-6 md:w-[360px]"
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-pill bg-ok text-accent-ink">
        <CheckIcon className="size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold">{banner.title} done</span>
        <span className="block text-[13px] opacity-75">Next due {weekdayDate(banner.next)}</span>
      </span>
      <button type="button" onClick={banner.undo} className="min-h-11 shrink-0 rounded-pill border border-panel/25 bg-panel/15 px-4 font-semibold">
        Undo
      </button>
    </div>
  );
}

/** Computer side column: items checked off in the last 14 days, with who and when. */
function RecentlyDone({
  items,
  lastCheck,
}: {
  items: MaintenanceItem[];
  lastCheck: { id: string; undo: () => void } | null;
}) {
  const today = todayISO();
  const since = addDays(today, -14);
  const done = items
    .filter((m) => m.last_done && m.last_done >= since && m.last_done <= today)
    .sort((a, b) => Number(b.id === lastCheck?.id) - Number(a.id === lastCheck?.id) || b.last_done!.localeCompare(a.last_done!))
    .slice(0, 5);

  return (
    <section aria-label="Recently done">
      <GroupLabel label="Recently done" />
      <div className="bg-surface/30 border border-line-soft rounded-lg divide-y divide-line-soft overflow-hidden">
        {done.length === 0 && <p className="px-4 py-3 text-[14px] text-muted">Nothing checked off in the last 2 weeks.</p>}
        {done.map((m, i) => {
          const person = m.last_done_by ? personForUser(m.last_done_by) : null;
          const days = -daysFromToday(m.last_done!);
          const when = days === 0 ? "Today" : days === 1 ? "Yesterday" : shortDate(m.last_done!);
          return (
            <div key={m.id} className="flex min-h-12 items-center gap-2.5 px-4 py-1.5">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-pill bg-ok text-accent-ink">
                <CheckIcon className="size-3" />
              </span>
              <Link href={`/maintenance/${m.id}`} className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-semibold capitalize">{m.title}</span>
                <span className="block text-[12px] text-muted">
                  {person ? `${personName(person)} · ` : ""}
                  {when}
                </span>
              </Link>
              {i === 0 && lastCheck?.id === m.id && (
                <button type="button" onClick={lastCheck.undo} className="h-8 shrink-0 rounded-pill bg-well px-3 text-[13px] font-semibold">
                  Undo
                </button>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** "2018 Polaris RZR XP4 1000" -> { year: "2018", rest: "Polaris RZR XP4 1000" }. */
function splitYear(name: string) {
  const m = name.match(/^((?:19|20)\d{2})\s+(.+)$/);
  return m ? { year: m[1], rest: m[2] } : { year: "", rest: name };
}

/**
 * The Vehicles tab's filter: a grid of tiles (All, then each vehicle) instead of a lens
 * track, since vehicle names are long ("2017 Stryker ST2912 Toy Hauler"). Each tile shows
 * the name in bold on up to two lines with the year above it; the chosen one is filled.
 */
function VehicleFilter({
  vehicles,
  value,
  onChange,
}: {
  vehicles: { id: string; name: string }[];
  value: string;
  onChange: (id: string) => void;
}) {
  const tiles = [
    { id: "", year: "", rest: "All vehicles" },
    ...vehicles.map((v) => ({ id: v.id, ...splitYear(v.name) })),
    // With exactly two vehicles, "Both" shows only items linked to both (as before).
    ...(vehicles.length === 2 ? [{ id: "both", year: "", rest: "Both" }] : []),
  ];
  return (
    <div role="radiogroup" aria-label="Which vehicle" className="grid w-full grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
      {tiles.map((t) => {
        const on = t.id === value;
        return (
          <button
            key={t.id || "all"}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(t.id)}
            className={`flex min-h-14 items-center gap-2.5 rounded-lg px-3 py-2 text-left ${on ? "bg-accent hover:bg-accent-hover text-accent-ink" : "bg-surface/50 border border-line-soft text-ink"}`}
          >
            <TruckIcon className={`size-5 shrink-0 ${on ? "" : "text-accent"}`} />
            <span className="min-w-0">
              {t.year && <span className={`block text-[11px] font-semibold ${on ? "opacity-80" : "text-muted"}`}>{t.year}</span>}
              <span className="line-clamp-2 text-[13.5px] leading-tight font-semibold">{t.rest}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
