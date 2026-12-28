// One card size for the Projects and Work boards, so they can't drift apart.
// Every row keeps its space even when empty, so all closed cards come out the same height.
// Plain file (no "use client"), so both boards can import it.
export const TILE_SHELL =
  "relative rounded-2xl border-2 bg-surface px-4 pt-3 pb-3 shadow-card backdrop-blur-xl select-none [-webkit-touch-callout:none]";
export const TILE_ROW_TOP = "flex h-7 items-center gap-3";
export const TILE_ROW_TITLE =
  "line-clamp-2 h-[2.5em] min-w-0 flex-1 text-lg capitalize leading-[1.25] font-semibold tracking-tight";
export const TILE_ROW_NEXT = "mt-1 flex h-5 items-center gap-1.5 text-[13px]";
export const TILE_ROW_TRACK = "mt-1 flex h-4 items-center gap-3";
export const TILE_ROW_BOTTOM = "mt-2 flex h-8 items-center gap-1.5";

// One column grid for Projects and Work (Projects is the standard): columns
// 384px to 445px wide, 16px apart, scrolling sideways when they don't all fit. Cards in a
// column are 12px apart (BOARD_CARD_GAP).
export const BOARD_GRID = "grid h-full auto-cols-[minmax(24rem,1fr)] grid-flow-col gap-4";
export const BOARD_CARD_GAP = "gap-3";
