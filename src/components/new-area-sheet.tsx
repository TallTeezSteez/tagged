"use client";

import { useState } from "react";
import { Sheet } from "./sheet";

/** The New Area name sheet, shared by Personal (the + menu) and Work (the computer menu's + New). */
export function NewAreaSheet({ onClose, onCreate }: { onClose: () => void; onCreate: (name: string) => void }) {
  const [name, setName] = useState("");
  return (
    <Sheet open onClose={onClose} title="New Area">
      <form
        className="flex flex-col gap-2.5 pt-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) onCreate(name.trim());
        }}
      >
        <input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Name, like House or Outdoors"
          className="w-full rounded-lg bg-well px-3.5 py-3 text-[16px] outline-none placeholder:text-muted"
          enterKeyHint="done"
        />
        <button type="submit" disabled={!name.trim()} className="bg-accent hover:bg-accent-hover text-accent-ink mt-1 min-h-[50px] rounded-md text-[17px] font-semibold">
          Add Area
        </button>
      </form>
    </Sheet>
  );
}
