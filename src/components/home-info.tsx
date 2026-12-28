"use client";

// Home Info (design/Tagged 3 Lists: "Home Info" in a project's Linked and in Maintenance's
// right column): what we know about a thing in the house or garage, like the furnace. A name,
// a category, an ordered list of fields (Model, Serial, Filter size, Installed, Warranty…),
// a data-plate photo and notes. Shared by both of us; hidden until the home_info migration.
import { useEffect, useMemo, useRef, useState } from "react";
import { IosSegmented } from "@/components/ios";
import { usePhotoUrls } from "@/components/photos";
import { Sheet } from "@/components/sheet";
import { useStore } from "@/lib/store";
import type { HomeInfo, HomeInfoField, MaintenanceCategory } from "@/lib/types";

export const HOME_INFO_COLOR = "var(--peach)";
const CATEGORIES: [MaintenanceCategory, string][] = [
  ["house", "House"],
  ["vehicle", "Vehicle"],
  ["pet", "Pet"],
  ["other", "Other"],
];
const STARTER: HomeInfoField[] = ["Model", "Serial", "Installed", "Warranty"].map((label) => ({ label, value: "" }));

export function HomeInfoGlyph({ size = 15 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="var(--accent-ink)" strokeWidth="2.2" strokeLinejoin="round" aria-hidden>
      <rect x="4" y="3.5" width="16" height="17" rx="2" />
      <path d="M8 8h8M8 12h8M8 16h5" />
    </svg>
  );
}

/** "HOME INFO · FURNACE" with Open ›, the first four filled-in fields, and the data-plate photo. */
export function HomeInfoSummary({ info, onOpen, onRemove }: { info: HomeInfo; onOpen: () => void; onRemove?: () => void }) {
  const urls = usePhotoUrls(info.photo_path ? [{ path: info.photo_path }] : []);
  const shown = info.fields.filter((f) => f.value.trim()).slice(0, 4);
  return (
    <section className="bg-surface/30 border border-line-soft rounded-lg px-4 py-3.5" aria-label={`Home Info: ${info.name}`}>
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-[12px] font-semibold tracking-[0.6px] text-muted uppercase">Home Info · {info.name}</span>
        {onRemove && (
          <button type="button" onClick={onRemove} className="text-[13px] font-semibold text-muted">
            Unlink
          </button>
        )}
        <button type="button" onClick={onOpen} className="text-[13px] font-semibold text-accent">
          Open ›
        </button>
      </div>
      <div className="mt-2 flex gap-3">
        <div className="grid min-w-0 flex-1 grid-cols-2 gap-x-3 gap-y-2">
          {shown.map((f, i) => (
            <div key={i} className="min-w-0">
              <div className="truncate text-[12px] text-muted">{f.label}</div>
              <div className="truncate text-[14px] font-semibold">{f.value}</div>
            </div>
          ))}
          {!shown.length && <p className="col-span-2 text-[13px] text-muted">Nothing filled in yet.</p>}
        </div>
        {info.photo_path && (
          <button type="button" onClick={onOpen} aria-label="Data plate photo" className="size-16 shrink-0 overflow-hidden rounded-md bg-well">
            {urls[info.photo_path] && (
              // eslint-disable-next-line @next/next/no-img-element -- private, signed URLs
              <img loading="lazy" decoding="async" src={urls[info.photo_path]} alt="" className="size-full object-cover" />
            )}
          </button>
        )}
      </div>
    </section>
  );
}

/** Add or edit a Home Info card. `info` null makes a new one. */
export function HomeInfoEditor({
  info,
  onClose,
  onCreated,
  defaultCategory = "house",
}: {
  info: HomeInfo | null;
  onClose: () => void;
  onCreated?: (id: string) => void;
  defaultCategory?: MaintenanceCategory;
}) {
  const { actions } = useStore();
  const [name, setName] = useState(info?.name ?? "");
  const [category, setCategory] = useState<MaintenanceCategory>(info?.category ?? defaultCategory);
  const [fields, setFields] = useState<HomeInfoField[]>(info?.fields.length ? info.fields : STARTER);
  const [notes, setNotes] = useState(info?.notes ?? "");
  const [photo, setPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const urls = usePhotoUrls(info?.photo_path ? [{ path: info.photo_path }] : []);
  const preview = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);
  const field = "w-full rounded-lg bg-well px-3 py-2.5 text-[15px] outline-none placeholder:text-muted";

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    const clean = fields.map((f) => ({ label: f.label.trim(), value: f.value.trim() })).filter((f) => f.label || f.value);
    let id: string | null | undefined = info?.id;
    if (info) actions.updateHomeInfo(info.id, { name: name.trim(), category, fields: clean, notes: notes.trim() });
    else id = await actions.createHomeInfo({ name, category, fields: clean, notes: notes.trim() });
    if (photo && id) await actions.setHomeInfoPhoto(id, photo);
    if (!info && id) onCreated?.(id);
    onClose();
  }

  return (
    <Sheet open onClose={onClose} title={info ? info.name : "New Home Info"}>
      <form onSubmit={save} className="flex flex-col gap-2.5 pt-2">
        <h2 className="text-center text-[17px] font-semibold">{info ? "Home Info" : "New Home Info"}</h2>
        <input autoFocus={!info} value={name} onChange={(e) => setName(e.target.value)} placeholder="Name, like Furnace" aria-label="Name" className={`${field} text-[17px] font-semibold`} />
        <IosSegmented label="Category" options={CATEGORIES} value={category} onChange={setCategory} />
        <div className="mt-1 px-1 text-[12px] font-semibold tracking-[0.6px] text-muted uppercase">Fields</div>
        {fields.map((f, i) => (
          <div key={i} className="flex gap-2">
            <input
              value={f.label}
              onChange={(e) => setFields(fields.map((x, n) => (n === i ? { ...x, label: e.target.value } : x)))}
              placeholder="Label"
              aria-label={`Field ${i + 1} label`}
              className={`${field} w-[38%] shrink-0 text-muted`}
            />
            <input
              value={f.value}
              onChange={(e) => setFields(fields.map((x, n) => (n === i ? { ...x, value: e.target.value } : x)))}
              placeholder="Value"
              aria-label={f.label || `Field ${i + 1}`}
              className={`${field} min-w-0 font-semibold`}
            />
            <button
              type="button"
              aria-label={`Remove ${f.label || "field"}`}
              onClick={() => setFields(fields.filter((_, n) => n !== i))}
              className="flex size-10 shrink-0 items-center justify-center rounded-pill text-muted"
            >
              ×
            </button>
          </div>
        ))}
        <button type="button" onClick={() => setFields([...fields, { label: "", value: "" }])} className="self-start text-[14px] font-semibold text-accent">
          + Add field
        </button>
        <div className="mt-1 flex items-center gap-3">
          {(photo || info?.photo_path) && (
            <span className="size-16 shrink-0 overflow-hidden rounded-md bg-well">
              {preview ? (
                // eslint-disable-next-line @next/next/no-img-element -- a local preview
                <img src={preview} alt="" className="size-full object-cover" />
              ) : (
                info?.photo_path &&
                urls[info.photo_path] && (
                  // eslint-disable-next-line @next/next/no-img-element -- private, signed URLs
                  <img loading="lazy" decoding="async" src={urls[info.photo_path]} alt="" className="size-full object-cover" />
                )
              )}
            </span>
          )}
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} />
          <button type="button" onClick={() => fileRef.current?.click()} className="h-9 rounded-pill bg-well px-3.5 text-[14px] font-semibold text-accent">
            {photo || info?.photo_path ? "Change photo" : "Add data-plate photo"}
          </button>
          {info?.photo_path && !photo && (
            <button type="button" onClick={() => actions.setHomeInfoPhoto(info.id, null)} className="text-[14px] font-semibold text-err">
              Remove
            </button>
          )}
        </div>
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Notes" rows={3} aria-label="Notes" className={`${field} resize-y`} />
        <button type="submit" disabled={!name.trim() || busy} className="bg-accent hover:bg-accent-hover text-accent-ink mt-1 min-h-[50px] rounded-md text-[17px] font-semibold">
          {busy ? "Saving…" : info ? "Save" : "Add Home Info"}
        </button>
        {info && (
          <button
            type="button"
            onClick={() => {
              if (!confirm(`Delete "${info.name}"? Items and projects linked to it keep everything else.`)) return;
              actions.deleteHomeInfo(info.id);
              onClose();
            }}
            className="min-h-11 rounded-pill bg-err-soft text-[15px] font-semibold text-err"
          >
            Delete
          </button>
        )}
      </form>
    </Sheet>
  );
}

/** Pick a Home Info card (or make a new one). */
export function HomeInfoPicker({
  title = "Link Home Info",
  exclude = [],
  onPick,
  onClose,
  defaultCategory,
}: {
  title?: string;
  exclude?: string[];
  onPick: (id: string) => void;
  onClose: () => void;
  defaultCategory?: MaintenanceCategory;
}) {
  const { homeInfo } = useStore();
  const [creating, setCreating] = useState(false);
  if (creating)
    return (
      <HomeInfoEditor
        info={null}
        defaultCategory={defaultCategory}
        onClose={onClose}
        onCreated={(id) => {
          onPick(id);
        }}
      />
    );
  const list = homeInfo.filter((h) => !exclude.includes(h.id));
  return (
    <Sheet open onClose={onClose} title={title}>
      <div className="pt-2">
        <h2 className="text-center text-[17px] font-semibold">{title}</h2>
        <div className="bg-surface/30 rounded-lg divide-y divide-line-soft mt-3 overflow-hidden border border-line-soft">
          {list.map((h) => (
            <button
              key={h.id}
              type="button"
              onClick={() => {
                onPick(h.id);
                onClose();
              }}
              className="flex min-h-12 w-full items-center gap-3 px-3.5 text-left"
            >
              <span className="flex size-7 items-center justify-center rounded-sm" style={{ background: HOME_INFO_COLOR }}>
                <HomeInfoGlyph size={14} />
              </span>
              <span className="min-w-0 flex-1 truncate text-[16px] font-semibold">{h.name}</span>
            </button>
          ))}
          {!list.length && <p className="px-3.5 py-3 text-[14px] text-muted">No Home Info yet.</p>}
        </div>
        <button type="button" onClick={() => setCreating(true)} className="bg-accent hover:bg-accent-hover text-accent-ink mt-3 min-h-12 w-full rounded-md text-[16px] font-semibold">
          + New Home Info
        </button>
      </div>
    </Sheet>
  );
}
