"use client";

// One column for the Projects board and Work, so their titles, icon tiles,
// count badges and Add Card buttons can't drift apart. The look is the Projects column's:
// a see-through frosted panel (`see-glass`), an icon tile, the title big and bold like the
// card titles, the count in a round badge, then the cards and the filled Add Card button
// in a scroll area of their own. The column grid and card sizes are in src/lib/card-size.ts.
import type { ReactNode } from "react";
import { ArchiveIcon, CheckIcon, ClockIcon, InboxIcon, PauseIcon, PlayIcon, PlusIcon } from "@/components/icons";
import { BOARD_CARD_GAP } from "@/lib/card-size";
import type { WorkStatus } from "@/lib/work-board";

type IconType = (p: { className?: string }) => ReactNode;

/** Each Work column's icon tile, matching Projects where the meaning does. */
export const WORK_COLUMN_ICON: Record<WorkStatus, IconType> = {
  backlog: InboxIcon,
  todo: ClockIcon,
  doing: PlayIcon,
  waiting: PauseIcon,
  done: CheckIcon,
};

export function BoardColumn({
  id,
  icon: Icon,
  label,
  count,
  dropping,
  note,
  headerExtra,
  children,
}: {
  /** Goes in `data-column`, which the drag code finds columns by. */
  id: string;
  icon: IconType;
  label: string;
  count: number;
  dropping: boolean;
  /** A small line under the title ("Waiting on you"). */
  note?: string;
  /** Something at the right end of the title row (the Backlog sort button). */
  headerExtra?: ReactNode;
  /** The cards, then the Add Card button (`AddCardButton`). */
  children: ReactNode;
}) {
  return (
    <section
      data-column={id}
      className={`bg-panel border border-line-soft relative flex max-h-full flex-col rounded-2xl transition-shadow has-[[aria-expanded=true]]:z-30 ${
        // Inset: the board scrolls, which would clip a ring drawn outside.
        dropping ? "ring-2 ring-accent ring-inset" : ""
      }`}
    >
      {/* An icon tile, the title big and bold like the card titles, and the count in a round badge. */}
      <div className="px-4 pt-4 pb-3">
        <div className="flex items-center gap-2.5">
          <h2 className="flex min-w-0 items-center gap-2.5 text-[22px] leading-tight font-semibold tracking-tight">
            <span className="bg-surface/30 border border-line-soft flex size-9 shrink-0 items-center justify-center rounded-lg text-accent">
              <Icon className="size-[18px]" />
            </span>
            {label}
            <span className="flex h-7 min-w-7 items-center justify-center rounded-pill bg-hover px-2.5 text-[15px] font-semibold text-muted tabular-nums">
              {count}
            </span>
          </h2>
          {headerExtra && <span className="ml-auto shrink-0">{headerExtra}</span>}
        </div>
        {note && <p className="mt-1 pl-[46px] text-[12px] font-semibold text-muted">{note}</p>}
      </div>
      {/* A long column scrolls up and down on its own. */}
      <div
        data-column-scroll
        className={`board-scroll flex min-h-0 flex-col ${BOARD_CARD_GAP} overflow-y-auto px-3 pb-3 *:shrink-0`}
      >
        {children}
      </div>
    </section>
  );
}

/** The filled "+ Add Card" at the bottom of a column. */
export function AddCardButton({
  onClick,
  label,
  ...rest
}: {
  onClick: () => void;
  /** For screen readers, when the column isn't obvious from where it sits. */
  label?: string;
} & Record<`data-${string}`, string>) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      {...rest}
      className="bg-accent hover:bg-accent-hover text-accent-ink flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-md font-semibold"
    >
      <PlusIcon className="size-4" /> Add Card
    </button>
  );
}

/** "Archive all" at the top of a Done column: archives every card the column is showing. */
export function ArchiveAllButton({ count, onClick }: { count: number; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="bg-surface/50 border border-line-soft flex min-h-10 w-full shrink-0 items-center justify-center gap-2 rounded-md px-4 text-[14px] font-semibold text-ink"
    >
      <ArchiveIcon className="size-4 text-accent" />
      Archive all {count}
    </button>
  );
}
