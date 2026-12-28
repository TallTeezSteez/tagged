"use client";

// The open card's Linked section and the sheet for setting its Obsidian or Google Drive
// link. Obsidian links must start obsidian://; Drive links must be
// on drive.google.com or docs.google.com (the database checks that too).

import Link from "next/link";
import { useState } from "react";
import { DocIcon, DriveIcon, ExternalIcon, PlusIcon, TrashIcon } from "@/components/icons";
import { Sheet } from "@/components/sheet";
import { useStore } from "@/lib/store";
import type { Card, CardLink, CardLinkReason } from "@/lib/types";
import { SectionLabel } from "./window";

export type LinkKind = "obsidian" | "drive";

const KINDS = {
  obsidian: {
    title: "Obsidian note",
    field: "obsidian_url",
    placeholder: "obsidian://open?vault=…",
    valid: (url: string) => url.startsWith("obsidian://"),
    problem: "That isn't an Obsidian link. In Obsidian, use “Copy Obsidian URL” on the note.",
  },
  drive: {
    title: "Google Drive",
    field: "drive_url",
    placeholder: "https://drive.google.com/…",
    valid: (url: string) => /^https:\/\/(drive|docs)\.google\.com\//.test(url),
    problem: "Only Google Drive links work here (drive.google.com or docs.google.com).",
  },
} as const;

/** The note's name from an obsidian://open?…&file=Basement%20plan link, if it has one. */
function obsidianName(url: string) {
  try {
    const file = new URL(url).searchParams.get("file");
    return file ? decodeURIComponent(file).split("/").pop()!.replace(/\.md$/, "") : null;
  } catch {
    return null;
  }
}

export function LinkedSection({
  card,
  onLink,
}: {
  card: Card;
  onLink: (kind: LinkKind) => void;
}) {
  return (
    <section aria-label="Linked">
      <SectionLabel>Linked</SectionLabel>
      <div className="bg-surface/30 border border-line-soft rounded-2xl px-3">
        <LinkRow
          icon={<DocIcon className="size-[18px]" />}
          tint="var(--mauve)"
          title={(card.obsidian_url && obsidianName(card.obsidian_url)) || "Obsidian note"}
          sub={card.obsidian_url ? "Obsidian note" : "Not linked yet"}
          href={card.obsidian_url}
          onLink={() => onLink("obsidian")}
        />
        <LinkRow
          icon={<DriveIcon className="size-[18px]" />}
          tint="var(--green)"
          title="Google Drive"
          sub={card.drive_url ? new URL(card.drive_url).hostname : "Not linked yet"}
          href={card.drive_url}
          newTab
          onLink={() => onLink("drive")}
        />
        {/* "Add to To Do" goes here (design/A4 Open Card), as one more row like the ones above.
            Not built yet: the owner hasn't picked which To Do app. */}
      </div>
      <RelatedCards card={card} />
    </section>
  );
}

function Tile({ tint, children }: { tint: string; children: React.ReactNode }) {
  return (
    <span
      className="flex size-9 shrink-0 items-center justify-center rounded-lg text-paper"
      style={{ background: tint }}
    >
      {children}
    </span>
  );
}

function LinkRow({
  icon,
  tint,
  title,
  sub,
  href,
  newTab = false,
  onLink,
}: {
  icon: React.ReactNode;
  tint: string;
  title: string;
  sub: string;
  href: string | null;
  newTab?: boolean;
  onLink: () => void;
}) {
  return (
    <div className="flex min-h-15 items-center gap-3 border-b border-line-soft py-2 last:border-b-0">
      <Tile tint={tint}>{icon}</Tile>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold">{title}</span>
        <span className="block truncate text-[12px] font-semibold text-muted">{sub}</span>
      </span>
      {href ? (
        <a
          href={href}
          {...(newTab ? { target: "_blank", rel: "noopener noreferrer" } : {})}
          className="bg-accent hover:bg-accent-hover text-accent-ink flex min-h-11 shrink-0 items-center gap-1.5 rounded-md px-4 text-[14px] font-semibold"
        >
          <ExternalIcon className="size-4" /> Open
        </a>
      ) : (
        <button
          type="button"
          onClick={onLink}
          className="bg-surface/50 border border-line-soft flex min-h-11 shrink-0 items-center rounded-md px-4 text-[14px] font-semibold text-ink"
        >
          Link
        </button>
      )}
    </div>
  );
}

/** Paste, change, or remove a card's Obsidian or Drive link. */
export function LinkSheet({
  kind,
  card,
  onClose,
  onSave,
}: {
  kind: LinkKind;
  /** A project, or a step (steps have their own links since step_links_and_buys). */
  card: { obsidian_url?: string | null; drive_url?: string | null };
  onClose: () => void;
  onSave: (patch: { obsidian_url: string | null } | { drive_url: string | null }) => void;
}) {
  const k = KINDS[kind];
  const current = card[k.field] ?? null;
  const [text, setText] = useState(current ?? "");
  const [tried, setTried] = useState(false);
  const url = text.trim();
  const bad = url !== "" && !k.valid(url);

  function save(value: string | null) {
    onSave({ [k.field]: value } as { obsidian_url: string | null } | { drive_url: string | null });
    onClose();
  }

  return (
    <Sheet open onClose={onClose} title={`${k.title} link`}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setTried(true);
          if (!bad) save(url || null);
        }}
      >
        <input
          type="url"
          inputMode="url"
          autoFocus
          aria-label={`${k.title} link`}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={k.placeholder}
          className="w-full rounded-lg border border-line bg-panel px-4 py-3.5 text-base outline-none focus:border-accent"
        />
        {tried && bad && <p className="mt-1.5 text-sm text-err">{k.problem}</p>}
        <div className="mt-4 flex gap-3">
          {current && (
            <button
              type="button"
              onClick={() => save(null)}
              className="bg-surface/50 border border-line-soft min-h-13 flex-1 rounded-md font-semibold text-err"
            >
              Remove link
            </button>
          )}
          <button type="submit" disabled={!url} className="bg-accent hover:bg-accent-hover text-accent-ink min-h-13 flex-[1.6] rounded-md font-semibold">
            Save
          </button>
        </div>
      </form>
    </Sheet>
  );
}

// ---------- Related cards ----------
// Links to other Projects cards. One row in card_links shows on both cards, worded from
// each side. Hidden until the card_links migration is applied (`cardLinksReady`).

export const REASONS: { value: CardLinkReason; label: string; from: string; to: string }[] = [
  { value: "related", label: "Related", from: "Related to", to: "Related to" },
  { value: "paid_for_by", label: "Paid for by", from: "Paid for by", to: "Pays for" },
  { value: "comes_after", label: "Comes after", from: "Comes after", to: "Comes before" },
  { value: "blocked_by", label: "Blocked by", from: "Blocked by", to: "Blocks" },
];

function RelatedCards({ card }: { card: Card }) {
  const { cards, cardLinks, cardLinksReady, actions } = useStore();
  const [picking, setPicking] = useState(false);
  if (!cardLinksReady) return null;

  const rows = cardLinks
    .filter((l) => l.from_card === card.id || l.to_card === card.id)
    .map((l) => {
      const mine = l.from_card === card.id;
      const other = cards.find((c) => c.id === (mine ? l.to_card : l.from_card));
      const r = REASONS.find((x) => x.value === l.reason) ?? REASONS[0];
      return other ? { link: l, other, text: mine ? r.from : r.to } : null;
    })
    .filter((r): r is { link: CardLink; other: Card; text: string } => r !== null);

  return (
    <div className="mt-3" aria-label="Related cards">
      <SectionLabel>Related cards</SectionLabel>
      <div className="bg-surface/30 border border-line-soft rounded-2xl px-3">
        {rows.map(({ link, other, text }) => (
          <div key={link.id} className="flex min-h-15 items-center gap-2 border-b border-line-soft py-2">
            <Link href={`/projects/${other.id}`} className="min-w-0 flex-1 py-1">
              <span className="block truncate text-[12px] font-semibold text-muted">{text}</span>
              <span className="block truncate text-[15px] font-semibold capitalize">{other.title}</span>
            </Link>
            <button
              type="button"
              aria-label={`Remove link to ${other.title}`}
              onClick={() => actions.removeCardLink(link.id)}
              className="bg-surface/50 border border-line-soft flex size-11 shrink-0 items-center justify-center rounded-md text-err"
            >
              <TrashIcon className="size-[18px]" />
            </button>
          </div>
        ))}
        <div className="flex min-h-15 items-center py-2">
          <button
            type="button"
            onClick={() => setPicking(true)}
            className="bg-surface/50 border border-line-soft flex min-h-11 items-center gap-1.5 rounded-md px-4 text-[14px] font-semibold text-ink"
          >
            <PlusIcon className="size-4 text-accent" /> Link a card
          </button>
        </div>
      </div>
      {picking && <LinkCardSheet card={card} onClose={() => setPicking(false)} />}
    </div>
  );
}

export function LinkCardSheet({ card, onClose }: { card: Card; onClose: () => void }) {
  const { cards, cardLinks, actions } = useStore();
  const [query, setQuery] = useState("");
  const [reason, setReason] = useState<CardLinkReason>("related");
  const [target, setTarget] = useState<string | null>(null);

  const linked = new Set(
    cardLinks.flatMap((l) =>
      l.from_card === card.id ? [l.to_card] : l.to_card === card.id ? [l.from_card] : [],
    ),
  );
  const q = query.trim().toLowerCase();
  const options = cards
    .filter((c) => c.id !== card.id && !c.archived_at && !linked.has(c.id))
    .filter((c) => !q || c.title.toLowerCase().includes(q))
    .slice(0, 30);

  return (
    <Sheet open onClose={onClose} title="Link a card">
      <input
        type="search"
        autoFocus
        aria-label="Search cards"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search cards…"
        className="w-full rounded-lg border border-line bg-panel px-4 py-3.5 text-base outline-none focus:border-accent"
      />
      <ul className="mt-2 max-h-56 overflow-y-auto">
        {options.map((c) => (
          <li key={c.id}>
            <button
              type="button"
              onClick={() => setTarget(c.id)}
              className={`flex min-h-12 w-full items-center rounded-lg px-3 text-left text-[15px] font-semibold capitalize ${
                target === c.id ? "bg-accent hover:bg-accent-hover text-accent-ink" : ""
              }`}
            >
              <span className="truncate">{c.title}</span>
            </button>
          </li>
        ))}
        {options.length === 0 && <li className="px-3 py-3 text-sm text-muted">No cards to link.</li>}
      </ul>
      <div className="bg-well border border-line-soft mt-3 flex flex-wrap gap-1 rounded-xl p-1" role="group" aria-label="Reason">
        {REASONS.map((r) => (
          <button
            key={r.value}
            type="button"
            aria-pressed={reason === r.value}
            onClick={() => setReason(r.value)}
            className={`min-h-11 flex-1 rounded-md px-3 text-[14px] font-semibold ${reason === r.value ? "bg-accent hover:bg-accent-hover text-accent-ink" : ""}`}
          >
            {r.label}
          </button>
        ))}
      </div>
      <button
        type="button"
        disabled={!target}
        onClick={() => {
          if (!target) return;
          actions.addCardLink(card.id, target, reason);
          onClose();
        }}
        className="bg-accent hover:bg-accent-hover text-accent-ink mt-4 min-h-13 w-full rounded-md font-semibold"
      >
        Add
      </button>
    </Sheet>
  );
}
