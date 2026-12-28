"use client";

// The computer menu's projects and Areas as one list, like the phone Home (and Things): see
// `AreaTree` for how dragging works. `SidebarTree` is Personal's (projects and Areas, saved for
// both of you); `WorkSidebarTree` is Work mode's (Work cards and Work Areas).
import Link from "next/link";
import { toggleFoldedArea } from "@/lib/projects-view";
import { useStore } from "@/lib/store";
import { daysFromToday, shortDate } from "@/lib/dates";
import type { Card, Folder, Item } from "@/lib/types";
import { stepsOf, useWorkBoard, type WorkArea, type WorkCard } from "@/lib/work-board";
import { AreaIcon, WorkAreaMark } from "./area-icon";
import { AreaTree, spotPatch } from "./area-tree";
import { ChevronDown } from "./icons";
import { Pie } from "./ios";
import { SidebarProject, sidebarRow } from "./sidebar-lists";

/** Splits the shown cards into each Area's own and the no-Area ones by where they sit. */
export function treeSections<C extends { id: string; position: number; home_after?: string | null }>(
  cards: C[],
  areaIds: string[],
  areaOf: (c: C) => string | null,
) {
  const has = new Set(areaIds);
  const byPos = (a: C, b: C) => a.position - b.position;
  const inArea = (c: C) => {
    const a = areaOf(c);
    return a && has.has(a) ? a : null;
  };
  return {
    itemsIn: (areaId: string) => cards.filter((c) => inArea(c) === areaId).sort(byPos),
    looseAfter: (after: string | null) =>
      cards
        .filter((c) => !inArea(c) && ((c.home_after && has.has(c.home_after) ? c.home_after : null) ?? null) === after)
        .sort(byPos),
  };
}

// Space between Areas, like Things. Kept on the
// folded menu too, so the Areas' icons keep the same spacing (2026-10-24).
const divider = () => <div className="h-[18px]" aria-hidden />;

/** An Area's mark in the menu: its emoji in the list icons' spot, or a gray outlined cube when it has no emoji. */
function AreaMark({ emoji }: { emoji?: React.ReactNode }) {
  return (
    <span className="flex size-[23px] shrink-0 items-center justify-center">
      {emoji ?? (
        <svg viewBox="0 0 24 24" className="size-[19px] text-muted" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden>
          <path d="M12 3l8.5 4.5v9L12 21l-8.5-4.5v-9z" />
          <path d="M3.5 7.5L12 12l8.5-4.5M12 12v9" />
        </svg>
      )}
    </span>
  );
}

export function SidebarTree({
  folders,
  cards,
  items,
  folded,
  openCard,
  currentArea,
  areaHref,
  hide,
}: {
  folders: Folder[];
  /** The active projects to show (already following the person filter). */
  cards: Card[];
  items: Item[];
  /** Areas folded shut (per device). */
  folded: string[];
  openCard: string | null;
  /** The Area page open right now, or null. */
  currentArea: string | null;
  areaHref: (id: string) => string;
  /** Class that hides a row's text when the menu is folded to icons. */
  hide: string;
}) {
  const { actions, cards: all } = useStore();
  // Without the home_after column (before its migration), no-Area projects stay at the top.
  const homeOrder = all.length > 0 && "home_after" in all[0];
  const sorted = [...folders].sort((a, b) => a.position - b.position);
  const areaIds = sorted.map((f) => f.id);
  const { itemsIn, looseAfter } = treeSections(cards, areaIds, (c) => c.folder_id);
  const byId = new Map(cards.map((c) => [c.id, c]));
  return (
    <AreaTree
      column="menu"
      areaIds={areaIds}
      itemsIn={(a) => itemsIn(a).map((c) => c.id)}
      looseAfter={(a) => looseAfter(a).map((c) => c.id)}
      folded={folded}
      onMoveArea={(id, before) => actions.moveFolder(id, before)}
      onPlace={(id, before, group, spot) => {
        const card = byId.get(id);
        if (!card) return;
        const p = spotPatch(spot, { area: card.folder_id, after: card.home_after ?? null }, homeOrder);
        actions.placeCard(
          id,
          before,
          group.map((g) => byId.get(g)!).filter(Boolean),
          { ...("area" in p ? { folder_id: p.area } : {}), ...("after" in p ? { home_after: p.after } : {}) },
        );
      }}
      renderArea={(id, _i, over) => {
        const f = sorted.find((x) => x.id === id)!;
        return (
          <AreaHeader
            id={id}
            name={f.name}
            mark={<AreaMark emoji={f.emoji ? <AreaIcon folder={f} size={20} /> : undefined} />}
            shut={folded.includes(id)}
            active={currentArea === id}
            over={over}
            href={areaHref(id)}
            hide={hide}
          />
        );
      }}
      renderItem={(id) => (
        <div>
          <SidebarProject card={byId.get(id)!} items={items} active={openCard === id} />
        </div>
      )}
      divider={divider()}
      slotClass={`rounded-[9px] ${hide}`}
      hide={hide}
    />
  );
}

export function WorkSidebarTree({
  folded,
  openCard,
  currentArea,
  hide,
}: {
  folded: string[];
  openCard: string | null;
  currentArea: string | null;
  hide: string;
}) {
  const { areas, cards: all, items, actions } = useWorkBoard();
  const homeOrder = all.length > 0 && "home_after" in all[0];
  const cards = all.filter((c) => !c.archived_at && c.status !== "done");
  const sorted = [...areas].sort((a, b) => a.position - b.position);
  const areaIds = sorted.map((a) => a.id);
  const { itemsIn, looseAfter } = treeSections(cards, areaIds, (c) => c.area_id);
  const byId = new Map(cards.map((c) => [c.id, c]));
  return (
    <AreaTree
      column="work-menu"
      areaIds={areaIds}
      itemsIn={(a) => itemsIn(a).map((c) => c.id)}
      looseAfter={(a) => looseAfter(a).map((c) => c.id)}
      folded={folded}
      onMoveArea={(id, before) => actions.moveArea(id, before)}
      onPlace={(id, before, group, spot) => {
        const card = byId.get(id);
        if (!card) return;
        const p = spotPatch(spot, { area: card.area_id, after: card.home_after ?? null }, homeOrder);
        actions.placeCard(
          id,
          before,
          group.map((g) => byId.get(g)!).filter(Boolean),
          { ...("area" in p ? { area_id: p.area } : {}), ...("after" in p ? { home_after: p.after } : {}) },
        );
      }}
      renderArea={(id, _i, over) => {
        const a = sorted.find((x) => x.id === id)!;
        return (
          <AreaHeader
            id={id}
            name={a.name}
            mark={<AreaMark emoji={a.emoji ? <WorkAreaMark area={a} size={20} dot="size-2.5 rounded-xs" /> : undefined} />}
            shut={folded.includes(id)}
            active={currentArea === id}
            over={over}
            href={workAreaHref(a)}
            hide={hide}
          />
        );
      }}
      renderItem={(id) => (
        <div>
          <WorkMenuCard card={byId.get(id)!} steps={stepsOf(items, id)} active={openCard === id} />
        </div>
      )}
      divider={divider()}
      slotClass={`rounded-[9px] ${hide}`}
      hide={hide}
    />
  );
}

export const workAreaHref = (a: Pick<WorkArea, "id">) => `/work?l=area&a=${a.id}`;

/** A Work card in the menu: a pie, the title and its due date, like a project. */
function WorkMenuCard({ card, steps, active }: { card: WorkCard; steps: { done: boolean }[]; active: boolean }) {
  const fraction = steps.length ? steps.filter((s) => s.done).length / steps.length : 0;
  const days = card.due_date ? daysFromToday(card.due_date) : null;
  return (
    <Link
      href={`/work?c=${card.id}`}
      title={card.title}
      draggable={false}
      className={`flex min-h-[27px] items-center gap-[9px] rounded-sm pr-2 pl-[9.5px] text-(length:--fs-md) font-medium capitalize ${active ? "bg-accent-soft" : ""}`}
    >
      <Pie fraction={fraction} late={days !== null && days < 0} size={16} />
      <span className="min-w-0 flex-1 truncate">{card.title}</span>
      {days !== null &&
        (days < 0 ? (
          <span className="rounded-pill bg-err px-1.5 text-[11px] font-semibold text-accent-ink normal-case">{-days}d late</span>
        ) : (
          <span className={`text-[12px] normal-case ${days < 7 ? "font-semibold text-warn" : "text-muted"}`}>{shortDate(card.due_date!)}</span>
        ))}
    </Link>
  );
}

function AreaHeader({
  id,
  name,
  mark,
  shut,
  active,
  over,
  href,
  hide,
}: {
  id: string;
  name: string;
  mark: React.ReactNode;
  shut: boolean;
  active: boolean;
  /** A project is held over it: dropping puts the project in this Area. */
  over: boolean;
  href: string;
  hide: string;
}) {
  // Like Things: the emoji and the name; the fold arrow shows on the right
  // only on hover (or while folded).
  return (
    <div className="group relative">
      <Link
        href={href}
        title={name}
        draggable={false}
        className={`${sidebarRow(active).replace("font-medium", "font-semibold")} pr-8 menu-collapsed:pr-0 ${over ? "bg-accent-soft ring-2 ring-accent" : ""}`}
      >
        {mark}
        <span className={`flex-1 truncate ${hide}`}>{name}</span>
      </Link>
      <button
        type="button"
        aria-label={`${shut ? "Show" : "Hide"} ${name} projects`}
        aria-expanded={!shut}
        onClick={() => toggleFoldedArea(id)}
        className={`absolute top-1/2 right-1 z-10 flex size-6 -translate-y-1/2 items-center justify-center rounded-pill text-muted opacity-0 group-hover:opacity-100 focus-visible:opacity-100 ${hide}`}
      >
        <ChevronDown className={`size-[11px] transition-transform ${shut ? "-rotate-90" : ""}`} />
      </button>
    </div>
  );
}
