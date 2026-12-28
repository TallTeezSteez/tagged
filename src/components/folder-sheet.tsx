"use client";

import { useState } from "react";
import { useStore } from "@/lib/store";
import { AreaIcon } from "./area-icon";
import { CheckIcon, PlusIcon } from "./icons";
import { Sheet } from "./sheet";

export function FolderSheet({
  value,
  onClose,
  onSave,
}: {
  value: string | null;
  onClose: () => void;
  onSave: (folderId: string | null) => void;
}) {
  const { folders, actions } = useStore();
  const [name, setName] = useState("");

  function choose(id: string | null) {
    onSave(id);
    onClose();
  }

  const row = "flex min-h-13 w-full items-center gap-3 px-4 text-left text-[17px]";

  return (
    <Sheet open onClose={onClose} title="Area">
      <div className="divide-y divide-line overflow-hidden rounded-lg border border-line">
        {folders.map((f) => (
          <button key={f.id} type="button" onClick={() => choose(f.id)} className={row}>
            <AreaIcon folder={f} className="text-muted" />
            <span className="flex-1">{f.name}</span>
            {f.id === value && <CheckIcon className="size-5 text-accent" />}
          </button>
        ))}
        <button type="button" onClick={() => choose(null)} className={`${row} text-muted`}>
          <span className="w-5" />
          <span className="flex-1">No area</span>
          {value === null && <CheckIcon className="size-5 text-accent" />}
        </button>
      </div>

      <form
        className="mt-4 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          choose(actions.createFolder(name));
        }}
      >
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="New area name"
          className="min-w-0 flex-1 rounded-lg border border-line bg-panel px-4 py-3 text-base outline-none focus:border-accent"
        />
        <button
          type="submit"
          disabled={!name.trim()}
          className="bg-accent hover:bg-accent-hover text-accent-ink flex items-center gap-1.5 rounded-md px-4 font-semibold"
        >
          <PlusIcon className="size-4" /> Add
        </button>
      </form>
    </Sheet>
  );
}
