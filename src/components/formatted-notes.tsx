"use client";

import { Fragment, useRef, useState, type ReactNode } from "react";
import { AutoTextarea } from "@/components/auto-textarea";

// Notes stay plain text in the database. This only changes how they look when
// you're reading: **bold**, "# " headers, "- " bullets, and https links.
const INLINE = /(\*\*[^*\n]+\*\*|https?:\/\/[^\s<>]+)/g;

function inline(text: string): ReactNode[] {
  return text.split(INLINE).map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return <strong key={i}>{part.slice(2, -2)}</strong>;
    }
    if (/^https?:\/\//.test(part)) {
      const url = part.replace(/[.,;:!?)]+$/, "");
      const tail = part.slice(url.length);
      return (
        <Fragment key={i}>
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="break-words text-accent underline underline-offset-2"
          >
            {url}
          </a>
          {tail}
        </Fragment>
      );
    }
    return <Fragment key={i}>{part}</Fragment>;
  });
}

function formatNotes(text: string): ReactNode[] {
  return text.split("\n").map((line, i) => {
    const header = line.match(/^#{1,6}\s+(.*)$/);
    if (header) {
      return (
        <p key={i} className="font-semibold text-[17px] leading-relaxed">
          {inline(header[1])}
        </p>
      );
    }
    const bullet = line.match(/^\s*[-*]\s+(.*)$/);
    if (bullet) {
      return (
        <p key={i} className="flex gap-2">
          <span aria-hidden>•</span>
          <span className="min-w-0 flex-1">{inline(bullet[1])}</span>
        </p>
      );
    }
    if (!line.trim()) return <div key={i} className="h-3" aria-hidden />;
    return <p key={i}>{inline(line)}</p>;
  });
}

export function FormattedNotes({
  value,
  onSave,
  ariaLabel,
  placeholder,
  className = "",
}: {
  value: string;
  onSave: (value: string) => void;
  ariaLabel?: string;
  placeholder?: string;
  className?: string;
}) {
  const [editing, setEditing] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  function start() {
    setEditing(true);
    // Focus the text box once it has mounted.
    requestAnimationFrame(() => {
      const t = box.current?.querySelector("textarea");
      if (t) {
        t.focus();
        t.setSelectionRange(t.value.length, t.value.length);
      }
    });
  }

  if (!editing) {
    return (
      <div
        role="button"
        tabIndex={0}
        aria-label={`${ariaLabel ?? "Notes"} (tap to edit)`}
        onClick={start}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            start();
          }
        }}
        className={`cursor-text break-words ${className}`}
      >
        {value.trim() ? formatNotes(value) : <span className="opacity-60">{placeholder ?? "Add notes"}</span>}
      </div>
    );
  }

  return (
    <div ref={box} onBlur={(e) => { if (e.target.tagName === "TEXTAREA") setEditing(false); }}>
      <AutoTextarea ariaLabel={ariaLabel} value={value} placeholder={placeholder} onSave={onSave} className={className} />
    </div>
  );
}
