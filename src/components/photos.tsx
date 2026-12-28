"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useStore } from "@/lib/store";
import type { Photo, PhotoOwner } from "@/lib/types";
import { CameraIcon, ChevronLeft, ChevronRight, TrashIcon, XIcon } from "./icons";

// Signed links for private photos, fetched as needed and cached for the session.
const urlCache: Record<string, string> = {};

/** Signed links for private photos and files (anything in the photos bucket). */
export function usePhotoUrls(photos: { path: string }[]) {
  const { actions } = useStore();
  const [, force] = useState(0);
  const key = photos.map((p) => p.path).join("|");

  useEffect(() => {
    const missing = key ? key.split("|").filter((p) => !urlCache[p]) : [];
    if (!missing.length) return;
    let live = true;
    actions.photoUrls(missing).then((urls) => {
      Object.assign(urlCache, urls);
      if (live) force((n) => n + 1);
    });
    return () => {
      live = false;
    };
  }, [key, actions]);

  return urlCache;
}

/** A hidden file picker; on phones it offers camera or photo library. */
export function AddPhotoButton({
  owner,
  className,
  children,
}: {
  owner: PhotoOwner;
  className: string;
  children: React.ReactNode;
}) {
  const { actions } = useStore();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  return (
    <>
      <button
        type="button"
        disabled={busy}
        onClick={() => input.current?.click()}
        className={className}
      >
        {busy ? "Uploading…" : children}
      </button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={async (e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (!files.length) return;
          setBusy(true);
          for (const f of files) await actions.addPhoto(owner, f);
          setBusy(false);
        }}
      />
    </>
  );
}

export function PhotoGrid({
  photos,
  owner,
  showAdd = true,
}: {
  photos: Photo[];
  owner: PhotoOwner;
  showAdd?: boolean;
}) {
  const urls = usePhotoUrls(photos);
  const [viewing, setViewing] = useState<number | null>(null);

  return (
    <>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {photos.map((p, i) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setViewing(i)}
            className="aspect-square overflow-hidden rounded-lg bg-well"
          >
            {urls[p.path] && (
              // eslint-disable-next-line @next/next/no-img-element -- private, signed URLs
              <img loading="lazy" decoding="async" src={urls[p.path]} alt="" className="size-full object-cover" />
            )}
          </button>
        ))}
        {showAdd && (
          <AddPhotoButton
            owner={owner}
            className="bg-surface/50 border border-line-soft flex aspect-square flex-col items-center justify-center gap-1 rounded-lg text-sm font-semibold text-ink"
          >
            <CameraIcon className="size-6 text-accent" />
            Add photo
          </AddPhotoButton>
        )}
      </div>

      {viewing !== null && (
        <PhotoViewer photos={photos} start={viewing} onClose={() => setViewing(null)} />
      )}
    </>
  );
}

/** A small square of a card's first photo, for the board. Tap to see it full size. */
export function PhotoThumb({ photos, className }: { photos: Photo[]; className: string }) {
  const urls = usePhotoUrls(photos.slice(0, 1));
  const [open, setOpen] = useState(false);
  const url = urls[photos[0].path];

  return (
    <>
      <button
        type="button"
        aria-label={`See photo${photos.length === 1 ? "" : `s (${photos.length})`}`}
        onClick={() => setOpen(true)}
        className={`overflow-hidden rounded-sm bg-well ${className}`}
      >
        {url && (
          // eslint-disable-next-line @next/next/no-img-element -- private, signed URLs
          <img src={url} alt="" draggable={false} loading="lazy" className="size-full object-cover" />
        )}
        {photos.length > 1 && (
          <span className="absolute right-0.5 bottom-0.5 rounded-xs bg-shade/60 px-1 text-[10px] leading-4 font-semibold text-paper">
            {photos.length}
          </span>
        )}
      </button>
      {open && <PhotoViewer photos={photos} start={0} onClose={() => setOpen(false)} />}
    </>
  );
}

/** Full screen, with arrows (or a swipe) between photos. Drawn on top of the page, outside any card. */
export function PhotoViewer({
  photos,
  start,
  onClose,
}: {
  photos: Photo[];
  start: number;
  onClose: () => void;
}) {
  const urls = usePhotoUrls(photos);
  const { actions } = useStore();
  const [index, setIndex] = useState(start);
  const [touchX, setTouchX] = useState<number | null>(null);
  const photo = photos[Math.min(index, photos.length - 1)];

  useEffect(() => {
    if (!photo) onClose();
  }, [photo, onClose]);
  if (!photo) return null;

  const go = (step: number) => setIndex((i) => (i + step + photos.length) % photos.length);
  const arrow =
    "bg-surface/50 border border-line-soft absolute top-1/2 flex size-12 -translate-y-1/2 items-center justify-center rounded-md text-paper";

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex flex-col bg-shade"
      onTouchStart={(e) => setTouchX(e.touches[0].clientX)}
      onTouchEnd={(e) => {
        const dx = e.changedTouches[0].clientX - (touchX ?? 0);
        if (touchX !== null && photos.length > 1 && Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
        setTouchX(null);
      }}
    >
      <div className="flex items-center justify-between p-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <button
          type="button"
          aria-label="Close photo"
          onClick={onClose}
          className="bg-surface/50 border border-line-soft flex size-12 items-center justify-center rounded-md text-paper"
        >
          <XIcon />
        </button>
        {photos.length > 1 && (
          <span className="text-sm font-semibold text-paper/80 tabular-nums">
            {index + 1} of {photos.length}
          </span>
        )}
        <button
          type="button"
          onClick={() => {
            if (confirm("Delete this photo?")) actions.deletePhoto(photo);
          }}
          className="bg-surface/50 border border-line-soft flex min-h-12 items-center gap-2 rounded-md px-4 font-semibold text-err"
        >
          <TrashIcon className="size-5" /> Delete
        </button>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center p-2">
        {urls[photo.path] && (
          // eslint-disable-next-line @next/next/no-img-element -- private, signed URLs
          <img src={urls[photo.path]} alt="" className="max-h-full max-w-full object-contain" />
        )}
        {photos.length > 1 && (
          <>
            <button type="button" aria-label="Previous photo" onClick={() => go(-1)} className={`${arrow} left-3`}>
              <ChevronLeft />
            </button>
            <button type="button" aria-label="Next photo" onClick={() => go(1)} className={`${arrow} right-3`}>
              <ChevronRight />
            </button>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
