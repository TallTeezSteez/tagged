"use client";

import { useEffect, useRef, useState } from "react";

// A text box that grows with its content and saves when you tap away.
// It picks up changes from the other phone unless you're mid-edit.
export function AutoTextarea({
  value,
  onSave,
  className = "",
  placeholder,
  singleLine = false,
  ariaLabel,
}: {
  value: string;
  onSave: (value: string) => void;
  className?: string;
  placeholder?: string;
  singleLine?: boolean;
  ariaLabel?: string;
}) {
  const [draft, setDraft] = useState(value);
  const [editing, setEditing] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  const shown = editing ? draft : value;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [shown]);

  function commit() {
    setEditing(false);
    const next = singleLine ? draft.replace(/\s+/g, " ").trim() : draft;
    if (singleLine && !next) return; // don't allow empty titles
    if (next !== value) onSave(next);
  }

  return (
    <textarea
      ref={ref}
      rows={1}
      value={shown}
      placeholder={placeholder}
      aria-label={ariaLabel}
      onFocus={() => {
        setDraft(value);
        setEditing(true);
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (singleLine && e.key === "Enter") {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
      className={`block w-full resize-none overflow-hidden bg-transparent outline-none ${className}`}
    />
  );
}
