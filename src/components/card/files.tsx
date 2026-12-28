"use client";

// Photos & Attachments on an open card or a step page. Photos are
// shrunk to 1600px JPEGs before upload as always; files (PDF, Office, text, images) are
// kept as they are, up to 25 MB, in the same private bucket.

import { useRef, useState } from "react";
import { ImageIcon, PaperclipIcon, TrashIcon } from "@/components/icons";
import { AddPhotoButton, PhotoViewer, usePhotoUrls } from "@/components/photos";
import { shortTimestamp } from "@/lib/dates";
import { FILE_ACCEPT, fileBadge, fileSize } from "@/lib/files";
import { attachmentsFor, photosFor, useStore } from "@/lib/store";
import { personName, type Attachment, type PhotoOwner } from "@/lib/types";
import { SectionLabel } from "./window";

export function FilesSection({ owner, thumb }: { owner: PhotoOwner; thumb: number }) {
  const { photos: allPhotos, attachments } = useStore();
  const photos = photosFor(allPhotos, owner);
  const files = attachmentsFor(attachments, owner);
  const urls = usePhotoUrls([...photos, ...files]);
  const [viewing, setViewing] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  return (
    <section aria-label="Photos and attachments">
      <SectionLabel count={photos.length + files.length || undefined}>Photos &amp; Attachments</SectionLabel>

      {photos.length > 0 && (
        <div className="mb-2.5 flex flex-wrap gap-2.5">
          {photos.map((p, i) => (
            <button
              key={p.id}
              type="button"
              aria-label={`See photo ${i + 1} of ${photos.length}`}
              onClick={() => setViewing(i)}
              style={{ width: thumb, height: thumb }}
              className="overflow-hidden rounded-xl bg-ink/10 shadow-surface"
            >
              {urls[p.path] && (
                // eslint-disable-next-line @next/next/no-img-element -- private, signed URLs
                <img src={urls[p.path]} alt="" loading="lazy" className="size-full object-cover" />
              )}
            </button>
          ))}
        </div>
      )}

      {files.length > 0 && (
        <ul className="bg-surface/30 border border-line-soft mb-2.5 rounded-2xl px-1">
          {files.map((f) => (
            <FileRow key={f.id} file={f} url={urls[f.path]} />
          ))}
        </ul>
      )}

      <div className="flex gap-2.5">
        <AddPhotoButton
          owner={owner}
          className="bg-surface/50 border border-line-soft flex min-h-11 flex-1 items-center justify-center gap-2 rounded-md text-[15px] font-semibold text-ink"
        >
          <ImageIcon className="size-[18px] text-accent" /> Add photo
        </AddPhotoButton>
        <AddFileButton owner={owner} onError={setError} />
      </div>
      {error && (
        <p role="alert" className="mt-2 px-1 text-[14px] font-semibold text-err">
          {error}
        </p>
      )}

      {viewing !== null && (
        <PhotoViewer photos={photos} start={viewing} onClose={() => setViewing(null)} />
      )}
    </section>
  );
}

/** "Permit application.pdf · 240 KB · the owner · Sep 12". Tap to open; the bin removes it. */
export function FileRow({ file, url }: { file: Attachment; url: string | undefined }) {
  const { actions } = useStore();
  const meta = [
    fileSize(file.size),
    file.added_by_person && personName(file.added_by_person),
    shortTimestamp(file.created_at),
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <li className="flex items-center border-b border-line-soft last:border-b-0">
      <a
        href={url ?? "#"}
        target="_blank"
        rel="noopener noreferrer"
        aria-disabled={!url}
        onClick={(e) => !url && e.preventDefault()}
        className="flex min-h-15 min-w-0 flex-1 items-center gap-3 px-2.5 py-2"
      >
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-ink/[0.06] text-[10px] font-semibold text-ink/60">
          {fileBadge(file.name)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold">{file.name}</span>
          <span className="block truncate text-[12px] font-semibold text-muted">{meta}</span>
        </span>
      </a>
      <button
        type="button"
        aria-label={`Delete ${file.name}`}
        onClick={() => {
          if (confirm(`Delete "${file.name}"?`)) actions.deleteFile(file);
        }}
        className="mr-1 flex size-11 shrink-0 items-center justify-center rounded-pill text-err hover:bg-err/10"
      >
        <TrashIcon className="size-[18px]" />
      </button>
    </li>
  );
}

export function AddFileButton({
  owner,
  onError,
  className = "bg-surface/50 border border-line-soft flex min-h-11 flex-1 items-center justify-center gap-2 rounded-md text-[15px] font-semibold text-ink",
  children,
}: {
  owner: PhotoOwner;
  onError: (message: string | null) => void;
  className?: string;
  children?: React.ReactNode;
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
        {busy ? "Uploading…" : (children ?? <><PaperclipIcon className="size-[18px] text-accent" /> Add file</>)}
      </button>
      <input
        ref={input}
        type="file"
        accept={FILE_ACCEPT}
        multiple
        hidden
        onChange={async (e) => {
          const picked = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (!picked.length) return;
          onError(null);
          setBusy(true);
          const problems: string[] = [];
          for (const f of picked) {
            const problem = await actions.addFile(owner, f);
            if (problem) problems.push(problem);
          }
          setBusy(false);
          onError(problems.length ? problems.join(" ") : null);
        }}
      />
    </>
  );
}
