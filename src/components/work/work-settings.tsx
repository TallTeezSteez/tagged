"use client";

// Settings → Work owners and Work Areas (the owner only). The Work board's own lists, separate
// from the shared Projects Areas.

import { EmojiSheet, WorkAreaMark } from "@/components/area-icon";
import { useState } from "react";
import { AddInput } from "@/components/add-input";
import { ChevronDown, ChevronUp, TrashIcon } from "@/components/icons";
import { useIsOwner } from "@/lib/use-is-owner";
import {
  WORK_COLORS,
  useWorkBoard,
  workColor,
  workInitials,
  type WorkArea,
  type WorkPerson,
} from "@/lib/work-board";
import { OwnerAvatar } from "./work-bits";

export function WorkSettings() {
  const isOwner = useIsOwner();
  const { areas, people, cards, actions } = useWorkBoard();
  if (!isOwner) return null;

  const live = cards.filter((c) => !c.archived_at);
  return (
    <>
      <h4 id="work-owners">Work owners</h4>
      <p className="hint">
        Who a Work card can belong to. Only you see these. Tap a name to rename it, or turn on Lead to
        group someone under Leads. Deleting an owner keeps their cards.
      </p>
      <div>
        {people.map((p, i) => (
          <OwnerRow
            key={p.id}
            person={p}
            count={live.filter((c) => c.owner_id === p.id).length}
            canUp={i > 0}
            canDown={i < people.length - 1}
            onUp={() => actions.movePerson(p.id, people[i - 1].id)}
            onDown={() => actions.movePerson(p.id, people[i + 2]?.id ?? null)}
          />
        ))}
        <div className="field">
          <AddInput buttonClassName="btn soft small" inputClassName="w-full" label="New owner" placeholder="Owner name" onAdd={(name) => actions.createPerson(name)} />
        </div>
      </div>

      <h4 id="work-areas">Work Areas</h4>
      <p className="hint">
        The Work board&rsquo;s own Areas (separate from the Projects Areas). Deleting one keeps its cards.
      </p>
      <div>
        {areas.map((a, i) => (
          <AreaRow
            key={a.id}
            area={a}
            count={live.filter((c) => c.area_id === a.id).length}
            canUp={i > 0}
            canDown={i < areas.length - 1}
            onUp={() => actions.moveArea(a.id, areas[i - 1].id)}
            onDown={() => actions.moveArea(a.id, areas[i + 2]?.id ?? null)}
          />
        ))}
        <div className="field">
          <AddInput buttonClassName="btn soft small" inputClassName="w-full" label="New Work Area" placeholder="Area name" onAdd={(name) => actions.createArea(name)} />
        </div>
      </div>
    </>
  );
}

function ColorDots({ value, onPick, label }: { value: string; onPick: (color: string) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-1.5">
      {WORK_COLORS.map((c) => (
        <button
          key={c}
          type="button"
          aria-label={c}
          aria-pressed={value === c}
          onClick={() => onPick(c)}
          style={{ background: workColor(c) }}
          className={`size-6 rounded-pill ${value === c ? "ring-2 ring-offset-2 ring-offset-panel ring-ink/60" : ""}`}
        />
      ))}
    </div>
  );
}

function MoveButtons({ canUp, canDown, onUp, onDown }: { canUp: boolean; canDown: boolean; onUp: () => void; onDown: () => void }) {
  return (
    <div className="flex shrink-0 flex-col">
      <button type="button" aria-label="Move up" disabled={!canUp} onClick={onUp} className="iconbtn small">
        <ChevronUp className="size-4" />
      </button>
      <button type="button" aria-label="Move down" disabled={!canDown} onClick={onDown} className="iconbtn small">
        <ChevronDown className="size-4" />
      </button>
    </div>
  );
}

function OwnerRow({
  person,
  count,
  canUp,
  canDown,
  onUp,
  onDown,
}: {
  person: WorkPerson;
  count: number;
  canUp: boolean;
  canDown: boolean;
  onUp: () => void;
  onDown: () => void;
}) {
  const { actions } = useWorkBoard();
  const [name, setName] = useState(person.name);
  const [initials, setInitials] = useState(person.initials);

  return (
    <div className="field flex-wrap">
      <div className="flex min-w-0 flex-1 basis-full items-center gap-2">
        <MoveButtons canUp={canUp} canDown={canDown} onUp={onUp} onDown={onDown} />
        <OwnerAvatar person={{ ...person, initials: initials || workInitials(name) }} className="size-9 text-xs" />
        <input
          value={name}
          type="text"
          aria-label="Owner name"
          onChange={(e) => setName(e.target.value)}
          onBlur={() => {
            const next = name.trim();
            if (next && next !== person.name) actions.updatePerson(person.id, { name: next });
            else setName(person.name);
          }}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          className="min-w-0 flex-1"
        />
        <input
          value={initials}
          type="text"
          aria-label="Initials"
          maxLength={3}
          onChange={(e) => setInitials(e.target.value.toUpperCase())}
          onBlur={() => {
            const next = initials.trim();
            if (next && next !== person.initials) actions.updatePerson(person.id, { initials: next });
            else setInitials(person.initials);
          }}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          className="w-14 min-w-0 px-1 text-center"
        />
        <span className="muted">{count}</span>
        <button
          type="button"
          aria-label={`Delete ${person.name}`}
          onClick={() => {
            if (confirm(`Delete "${person.name}"? Their cards will stay, just without an owner.`)) actions.deletePerson(person.id);
          }}
          className="iconbtn danger"
        >
          <TrashIcon className="size-4" />
        </button>
      </div>
      <div className="flex basis-full flex-wrap items-center justify-between gap-2 pl-8">
        <ColorDots value={person.color} label={`${person.name} color`} onPick={(color) => actions.updatePerson(person.id, { color })} />
        <label className="hint flex items-center gap-2">
          <input
            type="checkbox"
            checked={person.is_lead}
            onChange={(e) => actions.updatePerson(person.id, { is_lead: e.target.checked })}
          />
          Lead
        </label>
      </div>
    </div>
  );
}

function AreaRow({
  area,
  count,
  canUp,
  canDown,
  onUp,
  onDown,
}: {
  area: WorkArea;
  count: number;
  canUp: boolean;
  canDown: boolean;
  onUp: () => void;
  onDown: () => void;
}) {
  const { actions } = useWorkBoard();
  const [name, setName] = useState(area.name);
  const [picking, setPicking] = useState(false);

  return (
    <div className="field flex-wrap">
      <div className="flex min-w-0 flex-1 basis-full items-center gap-2">
        <MoveButtons canUp={canUp} canDown={canDown} onUp={onUp} onDown={onDown} />
        {/* The Area's icon, picked like a Personal Area's (since 2026-10-13); its color dot until one is picked. */}
        <button
          type="button"
          aria-label={`Pick an icon for ${area.name}`}
          onClick={() => setPicking(true)}
          className="iconbtn"
        >
          <WorkAreaMark area={area} size={20} dot="size-3 rounded-pill" />
        </button>
        {picking && (
          <EmojiSheet folder={{ name: area.name, emoji: area.emoji ?? null }} onClose={() => setPicking(false)} onSave={(emoji) => actions.updateArea(area.id, { emoji })} />
        )}
        <input
          value={name}
          type="text"
          aria-label="Area name"
          onChange={(e) => setName(e.target.value)}
          onBlur={() => {
            const next = name.trim();
            if (next && next !== area.name) actions.updateArea(area.id, { name: next });
            else setName(area.name);
          }}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          className="min-w-0 flex-1"
        />
        <span className="muted">{count}</span>
        <button
          type="button"
          aria-label={`Delete ${area.name}`}
          onClick={() => {
            if (confirm(`Delete "${area.name}"? Its cards will stay, just without an Area.`)) actions.deleteArea(area.id);
          }}
          className="iconbtn danger"
        >
          <TrashIcon className="size-4" />
        </button>
      </div>
      <div className="basis-full pl-8">
        <ColorDots value={area.color} label={`${area.name} color`} onPick={(color) => actions.updateArea(area.id, { color })} />
      </div>
    </div>
  );
}
