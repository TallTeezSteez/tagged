"use client";

import { useState } from "react";
import { PlusIcon } from "./icons";

// "+ Add a step" link that turns into a text box. Enter adds and keeps it open
// so you can type several in a row.
export function AddInput({
  label,
  placeholder,
  onAdd,
  className = "",
  buttonClassName = "flex min-h-11 items-center gap-3 font-semibold text-accent",
  inputClassName = "w-full rounded-lg border border-line bg-surface px-4 py-3 text-base outline-none focus:border-accent",
}: {
  label: string;
  placeholder: string;
  onAdd: (title: string) => void;
  className?: string;
  /** The closed "+ Add…" button's look (a lens-fill pill in the open card). */
  buttonClassName?: string;
  inputClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`${buttonClassName} ${className}`}
      >
        <PlusIcon /> {label}
      </button>
    );
  }

  return (
    <form
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) onAdd(text);
        setText("");
      }}
    >
      <input
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          if (text.trim()) onAdd(text);
          setText("");
          setOpen(false);
        }}
        placeholder={placeholder}
        enterKeyHint="done"
        className={inputClassName}
      />
    </form>
  );
}
