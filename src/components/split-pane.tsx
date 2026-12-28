"use client";

// The two-pane frame: a list on the left, what's
// open on the right, and a line between them that drags to resize (kept per device). Used by
// the Lists pages (list-pane.tsx) and Upkeep (2026-11-14).
import { useRouter } from "next/navigation";
import { useState } from "react";
import { InPane, useClosePane } from "@/lib/in-pane";

const WIDTH_KEY = "tagged.pane.listWidth";
const MIN = 320;
const MAX = 760;

function readWidth(key: string, normal: number) {
  try {
    const n = parseInt(localStorage.getItem(key) ?? "", 10);
    return Number.isFinite(n) ? Math.max(MIN, n) : normal;
  } catch {
    return normal;
  }
}

/** A list on the left and what's open on the right, with the resize line between them. */
export function SplitPane({
  left,
  children,
  full,
  empty,
  onClose,
  widthKey = WIDTH_KEY,
  normalWidth = 460,
  max = MAX,
  menu = "lists",
}: {
  left: React.ReactNode;
  children: React.ReactNode;
  full?: string;
  empty?: boolean;
  /** Work closes its pane its own way (`?c=`). */
  onClose?: () => void;
  /** Upkeep keeps its own width (its chore chart wants more room). */
  widthKey?: string;
  normalWidth?: number;
  max?: number;
  /** What a right-click on empty space in the list offers (row-menu.tsx): the lists' New To-Do,
   *  New Project, New Area…; Upkeep's New Chore / New Item; or nothing (the Archive). */
  menu?: "lists" | "upkeep" | "none";
}) {
  const router = useRouter();
  const closePane = useClosePane();
  const close = onClose ?? closePane;
  // Only drawn on a computer after the page loads (useIsDesktop), so reading the device is safe here.
  const [width, setWidth] = useState(() => Math.min(max, readWidth(widthKey, normalWidth)));
  return (
    <div className="flex min-h-[calc(100dvh-env(safe-area-inset-top))] min-w-0 flex-1">
      <div className="pane-list min-w-0 shrink-0" style={{ width }} data-ctx={menu === "none" ? undefined : menu}>
        {left}
      </div>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Drag to resize the list and the project"
        title="Drag to resize · double-click for the normal width"
        onDoubleClick={() => {
          setWidth(normalWidth);
          try {
            localStorage.removeItem(widthKey);
          } catch {}
        }}
        onPointerDown={(e) => {
          e.preventDefault();
          const leftEdge = (e.currentTarget.previousElementSibling as HTMLElement).getBoundingClientRect().left;
          let w = width;
          const move = (ev: PointerEvent) => {
            w = Math.round(Math.min(max, Math.max(MIN, ev.clientX - leftEdge)));
            setWidth(w);
          };
          const up = () => {
            document.removeEventListener("pointermove", move);
            document.removeEventListener("pointerup", up);
            document.documentElement.classList.remove("menu-resizing");
            try {
              localStorage.setItem(widthKey, String(w));
            } catch {}
          };
          document.documentElement.classList.add("menu-resizing");
          document.addEventListener("pointermove", move);
          document.addEventListener("pointerup", up);
        }}
        className="group sticky top-0 flex h-dvh w-[9px] shrink-0 cursor-col-resize items-center justify-center"
      >
        <span className="absolute inset-y-4 left-1 w-px bg-line-soft" aria-hidden />
        <span className="relative h-9 w-[5px] rounded-pill bg-line transition-colors group-hover:bg-accent/60 group-active:bg-accent" aria-hidden />
      </div>
      <section aria-label="Opened" className="relative min-w-0 flex-1" data-ctx="pane">
        <div className="absolute top-6 right-6 z-10 flex gap-1.5">
          {full && (
            <button type="button" aria-label="Open the full page" title="Open the full page" onClick={() => router.push(full)} className="iconbtn">
              ↗
            </button>
          )}
          {!empty && (
            <button type="button" aria-label="Close the pane" title="Close" onClick={close} className="iconbtn">
              ✕
            </button>
          )}
        </div>
        <InPane.Provider value={true}>{children}</InPane.Provider>
      </section>
    </div>
  );
}

/** The right pane with nothing open yet. */
export function EmptyPane({ text = "Click a project to open it here" }: { text?: string }) {
  return (
    <div className="flex h-[calc(100dvh-120px)] flex-col items-center justify-center gap-2 px-8 text-center text-muted">
      <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="opacity-60">
        <rect x="3" y="4" width="18" height="16" rx="3" />
        <path d="M10 4v16" />
      </svg>
      <p className="text-[15px]">{text}</p>
    </div>
  );
}
