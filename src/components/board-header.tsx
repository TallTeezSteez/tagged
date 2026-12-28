"use client";

// The header at the top of the Projects board and Work: big bold title right on the background (it turns white on a
// background photo), a colored summary line under it, and the board's own controls on the
// right. Each board keeps its own title text, summary and controls; only the size, spacing,
// font and placement are shared, so the three can't drift apart.
import type { ReactNode } from "react";
import { ModePill } from "./mode-switch";

export function BoardHeader({
  eyebrow,
  title,
  summary,
  actions,
  className = "gap-4",
}: {
  /** A small line above the title ("Work" above an Area's name). */
  eyebrow?: ReactNode;
  title: ReactNode;
  /** A `BoardSummary`. */
  summary?: ReactNode;
  /** The controls at the right (lens tracks, search, New Card). */
  actions?: ReactNode;
  /** The gap between the title block and the controls. */
  className?: string;
}) {
  return (
    <header className={`flex items-start justify-between ${className}`}>
      <div className="min-w-0 flex-1">
        {/* Phone only: the Personal | Work switch (the owner's login), at the top right of the page. */}
        <div className="mb-2 flex justify-end empty:hidden md:hidden">
          <ModePill />
        </div>
        {eyebrow && <p className="on-bg-muted text-[15px] font-semibold text-muted">{eyebrow}</p>}
        <h1 className="on-bg flex items-center gap-3 text-[34px] leading-tight font-semibold tracking-tight">{title}</h1>
        {summary}
      </div>
      {actions}
    </header>
  );
}

/** The colored summary line under the title: late red, this week amber, the rest plain. */
export function BoardSummary({ children }: { children: ReactNode }) {
  return (
    <p className="on-bg-muted flex flex-wrap items-center gap-x-1.5 text-[14px] font-semibold text-muted">
      {children}
    </p>
  );
}
