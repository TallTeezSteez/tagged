"use client";

// The row of small gray icons at the bottom of a Things to-do (calendar, tags, checklist,
// deadline), with Tagged's extras next to them: to buy, expense,
// link, photo, file. Used under a project's notes, in a step opened in place, and on a step
// page. Each icon is a 32px button with a tooltip; `active` tints one that's already set.

export const ICON_BTN =
  "flex size-8 shrink-0 items-center justify-center rounded-xs text-muted hover:bg-well hover:text-accent [&_svg]:size-[19px]";

function Glyph({ d, children }: { d?: string; children?: React.ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {d && <path d={d} />}
      {children}
    </svg>
  );
}

export const CalendarGlyph = () => (
  <Glyph d="M4 6.5A1.5 1.5 0 0 1 5.5 5h13A1.5 1.5 0 0 1 20 6.5v12a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5zM4 9.5h16M8 3v3.5M16 3v3.5M8 13h.01M12 13h.01M16 13h.01M8 16.5h.01M12 16.5h.01" />
);
export const ListGlyph = () => <Glyph d="M9.5 6.5H20M9.5 12H20M9.5 17.5H20M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01" />;
export const FlagGlyph = () => <Glyph d="M5.5 21V4M5.5 4.5h12l-2.5 4 2.5 4h-12" />;
export const CartGlyph = () => (
  <Glyph d="M3 4h2.5l2.2 11h10.6L20.5 8H6.7">
    <circle cx="9" cy="19.5" r="1.4" />
    <circle cx="17" cy="19.5" r="1.4" />
  </Glyph>
);
export const MoneyGlyph = () => <Glyph d="M12 3v18M16.5 7.5c0-1.7-2-3-4.5-3s-4.5 1.3-4.5 3 2 2.6 4.5 3 4.5 1.3 4.5 3-2 3-4.5 3-4.5-1.3-4.5-3" />;
export const LinkGlyph = () => <Glyph d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />;
export const CameraGlyph = () => <Glyph d="M4 8h3l1.5-2.5h7L17 8h3v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z" />;
export const ClipGlyph = () => <Glyph d="M20 11.5l-8.2 8.2a5 5 0 0 1-7.1-7.1l8.6-8.6a3.4 3.4 0 0 1 4.8 4.8l-8.5 8.5a1.7 1.7 0 0 1-2.4-2.4l7.8-7.8" />;
export const ExpandGlyph = () => <Glyph d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7" />;
export const BinGlyph = () => <Glyph d="M4.5 6.5h15M9.5 6.5V4.5h5v2M6.5 6.5l1 13h9l1-13M10 10.5v6M14 10.5v6" />;

export function IconButton({
  label,
  onClick,
  active = false,
  children,
}: {
  label: string;
  onClick: () => void;
  active?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className={`${ICON_BTN} ${active ? "text-accent" : ""}`}>
      {children}
    </button>
  );
}

/** The icons, right-aligned like Things. */
export function IconRow({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`flex flex-wrap items-center justify-end gap-0.5 ${className}`}>{children}</div>;
}
