"use client";

import { WorkAreaMark } from "@/components/area-icon";
import { CheckCircle } from "@/components/check-circle";
import { AreaSlot, BoardPill, DueChip, NextLine, PriorityBadge, ProgressBar } from "@/components/board-card";
import { LinkIcon } from "@/components/icons";
import {
  TILE_ROW_BOTTOM,
  TILE_ROW_NEXT,
  TILE_ROW_TITLE,
  TILE_ROW_TOP,
  TILE_ROW_TRACK,
  TILE_SHELL,
} from "@/lib/card-size";
import { daysFromToday } from "@/lib/dates";
import { priorityInfo } from "@/lib/types";
import { type WorkArea, type WorkCard, type WorkItem, type WorkPerson } from "@/lib/work-board";
import { OwnerAvatar } from "./work-bits";

/** A Work board card: the shared board card look (see board-card.tsx). */
export function WorkTile({
  card,
  area,
  owner,
  steps,
  linkCount,
  hidden = false,
  onOpen,
  onToggleDone,
}: {
  card: WorkCard;
  area: WorkArea | undefined;
  owner: WorkPerson | undefined;
  steps: WorkItem[];
  linkCount: number;
  /** Hidden while it's being dragged (a slot shows where it will land). */
  hidden?: boolean;
  onOpen: (id: string) => void;
  onToggleDone: () => void;
}) {
  const isDone = card.status === "done";
  const next = steps.find((s) => !s.done);
  const late = !isDone && card.due_date ? -daysFromToday(card.due_date) : 0;
  const priority = priorityInfo(card.priority);
  const waiting = card.status === "waiting";

  return (
    <div
      data-card-id={card.id}
      className={`${TILE_SHELL} ${late > 0 ? "border-err" : "border-line-soft"} ${isDone ? "opacity-80" : ""} ${
        hidden ? "hidden" : ""
      }`}
    >
      <button
        type="button"
        draggable={false}
        aria-label={`Open ${card.title}`}
        onClick={() => onOpen(card.id)}
        className="absolute inset-0 rounded-xl active:bg-ink/[0.03]"
      />

      <div className="pointer-events-none relative">
        {/* Area, and the checkbox that moves the card to Done */}
        <div className={TILE_ROW_TOP}>
          <AreaSlot
            tile={
              area && <WorkAreaMark area={area} size={14} dot="size-[9px] rounded-pill" />
            }
            name={area?.name}
          />
          <span className="pointer-events-auto">
            <CheckCircle
              done={isDone}
              label={isDone ? `Move ${card.title} back to Up Next` : `Mark ${card.title} done`}
              onToggle={onToggleDone}
            />
          </span>
        </div>

        <h3 className={`mt-0.5 ${TILE_ROW_TITLE} ${isDone ? "text-muted" : ""}`}>{card.title}</h3>

        {/* The next unchecked step */}
        <p className={TILE_ROW_NEXT}>
          <NextLine next={next?.title} stepCount={steps.length} />
        </p>

        {/* Checklist progress */}
        <div className={TILE_ROW_TRACK}>
          <ProgressBar steps={steps} />
        </div>

        {/* Owner, when, priority, and how many links */}
        <div className={TILE_ROW_BOTTOM}>
          <span className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden text-[12px] font-semibold whitespace-nowrap text-muted">
            {owner && (
              <BoardPill className={waiting ? "bg-warn-soft text-warn" : "bg-hover text-ink/85"}>
                <OwnerAvatar person={owner} className="size-6 text-[9px]" />
                <span className="truncate">{waiting ? `Waiting · ${owner.name}` : owner.name}</span>
              </BoardPill>
            )}
            <DueChip status={card.status} due={card.due_date} completedAt={card.completed_at} late={late} />
            <PriorityBadge priority={card.priority} label={priority?.label} />
          </span>
          {linkCount > 0 && (
            <span
              aria-label={`${linkCount} link${linkCount === 1 ? "" : "s"}`}
              className="flex shrink-0 items-center gap-1 text-xs font-semibold text-muted"
            >
              <LinkIcon className="size-4" /> {linkCount}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
