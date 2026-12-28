"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { BoardSheet } from "@/components/boards/board-sheet";
import { Switch } from "@/components/switch";
import {
  BoardIcon,
  CalendarIcon,
  CheckIcon,
  ChevronDown,
  ChevronUp,
  DollarIcon,
  ForkKnifeIcon,
  GridIcon,
  HomeIcon,
  PencilIcon,
  MenuLinesIcon,
  PinIcon,
  PlusIcon,
} from "@/components/icons";
import { useMenu, type MenuEntry } from "@/lib/menu";

/** One icon style for every menu item: the same lens tile and accent icon. */
export function MenuIcon({ id, className }: { id: string; className?: string }) {
  const Icon =
    id === "projects" || id === "work"
      ? BoardIcon
      : id === "maintenance"
        ? HomeIcon
        : id === "calendar"
          ? CalendarIcon
          : id === "menu"
            ? MenuLinesIcon
            : id === "finance"
              ? DollarIcon
              : id === "meals"
                ? ForkKnifeIcon
                : GridIcon;
  return <Icon className={className} />;
}

export function MenuTile({ id, className = "", flat = false }: { id: string; className?: string; /** Tagged 3's flat menu. */ flat?: boolean }) {
  if (flat)
    return (
      <span className={`mx-px flex size-[21px] shrink-0 items-center justify-center rounded-xs bg-well text-accent ${className}`}>
        <MenuIcon id={id} className="size-3" />
      </span>
    );
  return (
    <span className={`bg-surface/50 border border-line-soft flex size-8 shrink-0 items-center justify-center rounded-lg text-accent ${className}`}>
      <MenuIcon id={id} className="size-4" />
    </span>
  );
}

/** The pencil that turns Edit menu on (a filled check while editing, to finish). */
export function EditMenuPencil({ editing, onToggle }: { editing: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-label={editing ? "Done editing the menu" : "Edit menu"}
      title={editing ? "Done" : "Edit menu"}
      aria-pressed={editing}
      onClick={onToggle}
      className={`flex size-9 items-center justify-center rounded-md ${editing ? "bg-accent hover:bg-accent-hover text-accent-ink" : "bg-surface/50 border border-line-soft text-accent"}`}
    >
      {editing ? <CheckIcon className="size-4" /> : <PencilIcon className="size-4" />}
    </button>
  );
}

/** The BOARDS label with its round pencil (Edit menu) and + (opens the New board sheet). */
export function BoardsHeading({
  onAdd,
  folded = "",
  editing,
  onEdit,
}: {
  onAdd: () => void;
  folded?: string;
  editing?: boolean;
  /** Shows the Edit menu pencil next to the +. */
  onEdit?: () => void;
}) {
  return (
    <div className={`mt-4 mb-1 flex items-center gap-2 px-2 ${folded}`}>
      <span className="flex-1 text-xs font-semibold tracking-wider text-muted uppercase">Boards</span>
      {onEdit && <EditMenuPencil editing={!!editing} onToggle={onEdit} />}
      <button
        type="button"
        aria-label="New board"
        onClick={onAdd}
        className="bg-surface/50 border border-line-soft flex size-9 items-center justify-center rounded-md text-accent"
      >
        <PlusIcon className="size-4" />
      </button>
    </div>
  );
}

/** Edit menu rows: up and down buttons and a show/hide switch for each item. With `pins`
 * (your boards), a pin keeps the board on the phone's bottom bar, even when it's hidden here. */
export function MenuEditGroup({ group, pins = false }: { group: MenuEntry[]; pins?: boolean }) {
  const menu = useMenu();
  return (
    <>
      {group.map((e, i) => {
        const hidden = menu.hidden.has(e.id);
        return (
          <div key={e.id} className={`flex min-h-12 items-center gap-2 rounded-lg px-1 text-[15px] font-semibold ${hidden ? "opacity-55" : ""}`}>
            <span className="flex shrink-0 flex-col">
              <button
                type="button"
                aria-label={`Move ${e.label} up`}
                disabled={i === 0}
                onClick={() => menu.move(group, e.id, -1)}
                className="flex h-5 w-6 items-center justify-center text-muted disabled:opacity-30"
              >
                <ChevronUp className="size-4" />
              </button>
              <button
                type="button"
                aria-label={`Move ${e.label} down`}
                disabled={i === group.length - 1}
                onClick={() => menu.move(group, e.id, 1)}
                className="flex h-5 w-6 items-center justify-center text-muted disabled:opacity-30"
              >
                <ChevronDown className="size-4" />
              </button>
            </span>
            <MenuTile id={e.id} />
            <span className="min-w-0 flex-1 truncate">{e.label}</span>
            {pins && (
              <button
                type="button"
                aria-pressed={menu.pinned.has(e.id)}
                aria-label={menu.pinned.has(e.id) ? `Unpin ${e.label} from the bottom bar` : `Pin ${e.label} to the bottom bar`}
                title={
                  menu.pinned.has(e.id)
                    ? "Pinned to the phone's bottom bar"
                    : menu.barFull
                      ? "The bottom bar is full"
                      : "Pin to the phone's bottom bar"
                }
                disabled={!menu.pinned.has(e.id) && menu.barFull}
                onClick={() => menu.togglePin(e.id)}
                className={`flex size-9 shrink-0 items-center justify-center rounded-pill disabled:opacity-40 ${
                  menu.pinned.has(e.id) ? "bg-accent hover:bg-accent-hover text-accent-ink" : "bg-surface/50 border border-line-soft text-accent"
                }`}
              >
                <PinIcon className="size-4" />
              </button>
            )}
            <Switch on={!hidden} onChange={() => menu.toggle(e.id)} label={`Show ${e.label}`} />
          </div>
        );
      })}
    </>
  );
}

/** The BOARDS list with its + and the New board sheet; opens the new board when made. */
export function BoardsSection({
  entries,
  editing,
  onEdit,
  renderLink,
  folded = "",
}: {
  entries: MenuEntry[];
  editing: boolean;
  /** Turns Edit menu on and off (the pencil next to the +). */
  onEdit: () => void;
  renderLink: (e: MenuEntry, active: boolean) => React.ReactNode;
  folded?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [adding, setAdding] = useState(false);
  return (
    <>
      <BoardsHeading onAdd={() => setAdding(true)} folded={folded} editing={editing} onEdit={onEdit} />
      {editing ? (
        <MenuEditGroup group={entries} pins />
      ) : (
        entries.map((e) => <div key={e.id}>{renderLink(e, pathname === e.href)}</div>)
      )}
      {adding && (
        <BoardSheet
          onClose={() => setAdding(false)}
          onCreated={(id) => {
            setAdding(false);
            router.push(`/boards/${id}`);
          }}
        />
      )}
    </>
  );
}
