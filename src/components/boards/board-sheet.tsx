"use client";

// The New board / Board settings sheet: a name, a color,
// Personal or Work, and a Share with the other person switch. Opens from the menu's BOARDS +
// (a bottom sheet on a phone, centered on a computer) and from a board's header.

import { useState } from "react";
import { Sheet } from "@/components/sheet";
import { Switch } from "@/components/switch";
import { Segmented } from "@/components/segmented";
import { TrashIcon } from "@/components/icons";
import { useMode } from "@/lib/mode";
import { useBoards, type BoardMode, type UserBoard } from "@/lib/boards";
import { WORK_COLORS, workColor } from "@/lib/work-board";

export function BoardSheet({
  board,
  onClose,
  onCreated,
  onDeleted,
}: {
  /** Editing this board; leave out to make a new one. */
  board?: UserBoard;
  onClose: () => void;
  onCreated?: (id: string) => void;
  onDeleted?: () => void;
}) {
  const { actions, userId } = useBoards();
  const { mode: currentMode, canSwitch } = useMode();
  const [name, setName] = useState(board?.name ?? "");
  const [color, setColor] = useState(board?.color ?? "blue");
  const [mode, setMode] = useState<BoardMode>(board?.mode ?? currentMode);
  const [shared, setShared] = useState(board?.shared ?? false);
  const ready = name.trim().length > 0;
  // Only the owner changes a board; someone it's shared with just sees it.
  const canEdit = !board || board.owner_id === userId;

  function submit() {
    if (!ready || !canEdit) return;
    if (board) {
      actions.updateBoard(board.id, { name: name.trim(), color, mode, shared });
      onClose();
    } else if (userId) {
      onCreated?.(actions.createBoard({ name, color, mode, shared }, userId));
    }
  }

  return (
    <Sheet open title={board ? "Board settings" : "New board"} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="flex flex-col gap-4"
      >
        <input
          autoFocus={!board}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Board name"
          aria-label="Board name"
          disabled={!canEdit}
          className="bg-field border border-line w-full rounded-lg px-4 py-3.5 text-lg font-semibold outline-none"
        />
        <div role="group" aria-label="Color" className="flex flex-wrap gap-2.5">
          {WORK_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={c}
              aria-pressed={color === c}
              disabled={!canEdit}
              onClick={() => setColor(c)}
              style={{ background: workColor(c) }}
              className={`size-9 rounded-pill ${color === c ? "ring-2 ring-ink ring-offset-2 ring-offset-panel" : ""}`}
            />
          ))}
        </div>
        {/* the owner's login has Personal and Work modes; everyone else's boards are Personal. */}
        {canSwitch && (
          <Segmented<BoardMode>
            value={mode}
            onChange={canEdit ? setMode : () => {}}
            options={[
              { value: "personal", label: "Personal" },
              { value: "work", label: "Work" },
            ]}
          />
        )}
        <div className="flex items-center gap-3">
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-semibold">Share with the other person</span>
            <span className="block text-[12px] font-semibold text-muted">
              {shared ? "Both of you can see and edit this board" : "Off: only you can see this board"}
            </span>
          </span>
          <Switch on={shared} onChange={canEdit ? setShared : () => {}} label="Share this board" />
        </div>
        {canEdit ? (
          <div className="flex items-center justify-end gap-2.5">
            {board && (
              <button
                type="button"
                onClick={() => {
                  if (!confirm(`Delete the board "${board.name}" and all its cards? This can't be undone.`)) return;
                  actions.deleteBoard(board.id);
                  onDeleted?.();
                }}
                className="bg-surface/50 border border-line-soft mr-auto flex h-11 items-center gap-2 rounded-md px-5 font-semibold text-err"
              >
                <TrashIcon className="size-4" /> Delete
              </button>
            )}
            <button type="button" onClick={onClose} className="bg-surface/50 border border-line-soft h-11 rounded-md px-5 font-semibold">
              Cancel
            </button>
            <button type="submit" disabled={!ready} className="bg-accent hover:bg-accent-hover text-accent-ink h-11 rounded-md px-5 font-semibold">
              {board ? "Save" : "Create board"}
            </button>
          </div>
        ) : (
          <p className="text-[13.5px] font-semibold text-muted">Only the person who made this board can change it.</p>
        )}
      </form>
    </Sheet>
  );
}
