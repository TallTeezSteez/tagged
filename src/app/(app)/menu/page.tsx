"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { BoardsHeading, MenuEditGroup, MenuTile } from "@/components/menu-list";
import { BoardSheet } from "@/components/boards/board-sheet";
import { ModeSegment } from "@/components/mode-switch";
import { ArchiveIcon, ChevronRight, GearIcon } from "@/components/icons";
import { useMenu } from "@/lib/menu";
import { Glyph } from "@/components/app-rail";
import { nextDate, useFocusMaybe } from "@/lib/focus";
import { checkMap, isDone, isScheduled, weekFull } from "@/lib/habits-math";
import { daysFromToday, toISO, todayISO } from "@/lib/dates";

// The phone's Menu tab: every page and your own boards in one list,
// with the BOARDS + to make a board and the pencil next to it (Edit menu) to reorder, hide, or
// pin a board to the bottom bar (saved per person). /menu?edit=1 opens straight into editing.

export default function MenuPage() {
  return (
    <Suspense>
      <Menu />
    </Suspense>
  );
}

function Menu() {
  const router = useRouter();
  const menu = useMenu();
  const params = useSearchParams();
  const [editing, setEditing] = useState(params.get("edit") === "1");
  const [adding, setAdding] = useState(false);

  const row = (id: string, label: string, href: string, trailing?: React.ReactNode) => (
    <Link key={id} href={href} className="flex min-h-14 items-center gap-3 rounded-lg px-2 text-[16px] font-semibold">
      <MenuTile id={id} />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {trailing ?? <ChevronRight className="size-5 text-muted" />}
    </Link>
  );

  return (
    <main className="mx-auto w-full max-w-xl px-4 pt-6 pb-24">
      <h1 className="text-[28px] font-semibold">Menu</h1>
      <ModeSegment className="mt-4" />
      <FocusGroup />
      <div className="bg-surface/30 border border-line-soft mt-4 rounded-2xl p-3">
        {editing ? <MenuEditGroup group={menu.pages} /> : menu.visiblePages.map((e) => row(e.id, e.label, e.href))}
        <BoardsHeading onAdd={() => setAdding(true)} editing={editing} onEdit={() => setEditing((v) => !v)} />
        {editing ? (
          <MenuEditGroup group={menu.boards} pins />
        ) : menu.visibleBoards.length ? (
          menu.visibleBoards.map((e) =>
            row(e.id, e.label, e.href, e.board?.shared ? <span className="text-[12px] font-semibold text-muted">Shared</span> : undefined),
          )
        ) : (
          <p className="px-2 py-2 text-[14px] text-muted">No boards yet. Tap + to make one.</p>
        )}
      </div>
      <div className="bg-surface/30 border border-line-soft mt-4 rounded-2xl p-3">
        <Link href="/archive" className="flex min-h-14 items-center gap-3 rounded-lg px-2 text-[16px] font-semibold">
          <span className="bg-surface/50 border border-line-soft flex size-8 items-center justify-center rounded-lg text-accent">
            <ArchiveIcon className="size-4" />
          </span>
          <span className="flex-1">Archive</span>
          <ChevronRight className="size-5 text-muted" />
        </Link>
        <Link href="/settings" className="flex min-h-14 items-center gap-3 rounded-lg px-2 text-[16px] font-semibold">
          <span className="bg-surface/50 border border-line-soft flex size-8 items-center justify-center rounded-lg text-accent">
            <GearIcon className="size-4" />
          </span>
          <span className="flex-1">Settings</span>
          <ChevronRight className="size-5 text-muted" />
        </Link>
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
    </main>
  );
}

/** FOCUS: Pomodoro, Habits, Countdowns and Statistics, with
 *  a quick number on each. Hidden until their migration is applied. */
function FocusGroup() {
  const focus = useFocusMaybe();
  if (!focus?.ready) return null;
  const today = todayISO();
  const map = checkMap(focus.checks);
  const habits = focus.habits.filter((h) => !h.archived_at && isScheduled(h, today) && (isDone(map, h.id, today) || !weekFull(h, map, today)));
  const pomos = focus.records.filter((r) => r.owner === focus.me && toISO(new Date(r.started_at)) === today).reduce((n, r) => n + r.pomos, 0);
  const next = [...focus.countdowns].map((c) => ({ c, d: nextDate(c, today) })).filter((x) => x.d >= today).sort((a, b) => a.d.localeCompare(b.d))[0];
  const row = (href: string, icon: string, tone: string, label: string, sub: string) => (
    <Link key={href} href={href} className="flex min-h-14 items-center gap-3 rounded-lg px-2 text-[16px] font-semibold">
      <span className={`flex size-8 items-center justify-center rounded-lg border border-line-soft ${tone}`}>
        <Glyph name={icon} className="size-[18px]" />
      </span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {sub && <span className="text-[14px] font-normal text-muted">{sub}</span>}
      <ChevronRight className="size-5 text-muted" />
    </Link>
  );
  return (
    <>
      <div className="mt-5 px-1 text-[12px] font-semibold tracking-wide text-muted uppercase">Focus</div>
      <div className="mt-1.5 rounded-2xl border border-line-soft bg-surface/30 p-3">
        {row("/focus", "pomodoro", "text-red", "Pomodoro", focus.pomo.running ? "Running" : pomos ? `🍅 ${pomos} today` : "")}
        {row("/habits", "habits", "text-green", "Habits", habits.length ? `${habits.filter((h) => isDone(map, h.id, today)).length} of ${habits.length}` : "")}
        {row("/countdowns", "countdown", "text-peach", "Countdowns", next ? `${next.c.name} · ${daysFromToday(next.d) || "Today"}` : "")}
        {row("/statistics", "stats", "text-blue", "Statistics", "")}
        {row("/ai", "ai", "text-mauve", "AI Assistant", "")}
      </div>
    </>
  );
}
