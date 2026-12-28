"use client";

import { useEffect, useRef, useState } from "react";
import { useStore } from "@/lib/store";
import {
  BACKGROUND_COLORS,
  BACKGROUND_GRADIENTS,
  backgroundColor,
  backgroundGradient,
  backgroundPhoto,
  type Board,
  type BoardBackground,
} from "@/lib/types";
import { BACKGROUND_SCENES } from "@/lib/scenes";
import { CameraIcon, CheckIcon } from "./icons";
import { Sheet } from "./sheet";

export const BOARD_NAMES: Record<Board, string> = {
  projects: "Project board",
  maintenance: "Maintenance board",
  calendar: "Calendar",
  work: "Work board",
};

// Signed links for background photos, cached for the session.
const urlCache: Record<string, string> = {};

function usePhotoUrl(path: string | null) {
  const { actions } = useStore();
  const [, force] = useState(0);
  useEffect(() => {
    if (!path || urlCache[path]) return;
    let live = true;
    actions.photoUrls([path]).then((urls) => {
      Object.assign(urlCache, urls);
      if (live) force((n) => n + 1);
    });
    return () => {
      live = false;
    };
  }, [path, actions]);
  return path ? urlCache[path] : undefined;
}

export function useBoardBackground(board: Board): BoardBackground {
  return useStore().mine[`${board}_background`];
}

/**
 * Wraps a board page. With a background set, the color or photo sits behind the page
 * (a photo gets a slight dark layer so cards stay readable), and `data-backdrop` lets
 * headings that sit right on it turn white (see .on-bg in globals.css).
 */
export function BoardBackdrop({
  board,
  className = "",
  children,
}: {
  board: Board;
  className?: string;
  children: React.ReactNode;
}) {
  const bg = useBoardBackground(board);
  const color = backgroundColor(bg);
  const gradient = backgroundGradient(bg);
  const url = usePhotoUrl(backgroundPhoto(bg));
  const on = Boolean(color || gradient || backgroundPhoto(bg));
  // Settings → Backgrounds → Blur my photos: soften your own photo (scaled up a little so
  // the blurred edges stay off screen).
  const { mine } = useStore();
  const blur = Boolean(url && mine.photo_blur);

  return (
    // No z-index here, so sheets opened on the page still cover the tab bar.
    // The page inside should be `relative` so it paints over the background.
    <div data-backdrop={on ? "" : undefined} className={`relative ${className}`}>
      {on && (
        // Fixed to the whole screen, so on a computer it also shows through the frosted
        // left menu and due soon panel (they sit above it with z-10). Stays put while a
        // long page scrolls past it.
        <div aria-hidden className="pointer-events-none fixed inset-0">
          <div
            className="absolute inset-0 bg-cover bg-center transition-[background-color]"
            style={{
              backgroundColor: color ?? "var(--surface)",
              backgroundImage: url ? `url("${url}")` : (gradient ?? undefined),
              filter: blur ? "blur(18px)" : undefined,
              transform: blur ? "scale(1.12)" : undefined,
            }}
          />
          <div className={`absolute inset-0 ${url ? "bg-photo-tint" : "bg-backdrop-tint"}`} />
        </div>
      )}
      {children}
    </div>
  );
}

/** A small preview of a board's background, for Settings. */
export function BackgroundPreview({ bg, className = "" }: { bg: BoardBackground; className?: string }) {
  const color = backgroundColor(bg);
  const url = usePhotoUrl(backgroundPhoto(bg));
  return (
    <span
      className={`block overflow-hidden rounded-lg border border-line bg-panel bg-cover bg-center ${className}`}
      style={{
        backgroundColor: color ?? undefined,
        backgroundImage: url ? `url("${url}")` : (backgroundGradient(bg) ?? undefined),
      }}
    />
  );
}

export function BackgroundSheet({ board, onClose }: { board: Board; onClose: () => void }) {
  const { actions } = useStore();
  const bg = useBoardBackground(board);
  const photo = backgroundPhoto(bg);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const tile = (active: boolean) =>
    `relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-lg text-paper ${
      active ? "ring-3 ring-accent ring-offset-2 ring-offset-surface" : ""
    }`;
  const check = <CheckIcon className="size-6 drop-shadow" />;

  return (
    <Sheet open onClose={onClose} title={`${BOARD_NAMES[board]} background`}>
      <p className="-mt-2 mb-4 text-[15px] text-muted">
        Just yours, so it doesn&rsquo;t change the other person&rsquo;s.
      </p>
      <h3 className="mb-2 text-sm font-semibold text-muted">Colors</h3>
      <div className="grid grid-cols-4 gap-3">
        <button
          type="button"
          aria-pressed={!bg}
          onClick={() => actions.setBoardBackground(board, null)}
          className={`${tile(!bg)} border border-line bg-panel text-sm font-semibold text-ink`}
        >
          None
        </button>
        {BACKGROUND_COLORS.map((c) => {
          const active = bg === `color:${c.value}`;
          return (
            <button
              key={c.value}
              type="button"
              aria-label={c.label}
              aria-pressed={active}
              onClick={() => actions.setBoardBackground(board, `color:${c.value}`)}
              className={tile(active)}
              style={{ background: c.color }}
            >
              {active && check}
            </button>
          );
        })}
        {photo && (
          <button type="button" aria-label="Current photo" aria-pressed className={tile(true)}>
            <BackgroundPreview bg={bg} className="absolute inset-0 rounded-none border-0" />
            <span className="relative">{check}</span>
          </button>
        )}
      </div>

      <h3 className="mt-5 mb-2 text-sm font-semibold text-muted">Gradients</h3>
      <div className="grid grid-cols-4 gap-3">
        {BACKGROUND_GRADIENTS.map((g) => {
          const value = `gradient:${g.value}`;
          const active = bg === value;
          return (
            <button
              key={g.value}
              type="button"
              aria-label={g.label}
              aria-pressed={active}
              onClick={() => actions.setBoardBackground(board, value)}
              className={tile(active)}
              style={{ background: backgroundGradient(value)! }}
            >
              {active && check}
            </button>
          );
        })}
      </div>

      <h3 className="mt-5 mb-2 text-sm font-semibold text-muted">Landscapes</h3>
      <div className="grid grid-cols-3 gap-3">
        {BACKGROUND_SCENES.map((g) => {
          const value = `gradient:${g.value}`;
          const active = bg === value;
          return (
            <button
              key={g.value}
              type="button"
              aria-label={g.label}
              aria-pressed={active}
              onClick={() => actions.setBoardBackground(board, value)}
              className={`${tile(active)} bg-cover bg-center`}
              style={{ backgroundImage: backgroundGradient(value)! }}
            >
              {active && check}
            </button>
          );
        })}
      </div>

      <button
        type="button"
        disabled={busy}
        onClick={() => input.current?.click()}
        className="bg-accent hover:bg-accent-hover text-accent-ink mt-5 flex min-h-13 w-full items-center justify-center gap-2 rounded-md text-[17px] font-semibold"
      >
        <CameraIcon className="size-5" />
        {busy ? "Uploading…" : photo ? "Choose a different photo" : "Use a photo"}
      </button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          setBusy(true);
          await actions.uploadBoardBackground(board, file);
          setBusy(false);
        }}
      />
    </Sheet>
  );
}
