"use client";

// Countdowns: days until the things
// you're looking forward to. Each is yours unless you share it with the other person; a yearly
// one (Christmas, a birthday) rolls to next year once it's passed; a past one folds into Past.
import { useState } from "react";
import { FocusPage } from "@/components/focus/parts";
import { Scrim } from "@/components/scrim";
import { Switch } from "@/components/switch";
import { useUndoToast } from "@/components/undo-toast";
import { nextDate, useFocus, type Countdown } from "@/lib/focus";
import { daysFromToday, dayDate, todayISO } from "@/lib/dates";
import { NAME1, NAME2, OWNER_ID } from "@/lib/people";

const TONES = ["text-green", "text-peach", "text-blue", "text-pink", "text-mauve", "text-teal"];

export default function CountdownsPage() {
  const [editing, setEditing] = useState<Countdown | "new" | null>(null);
  return (
    <FocusPage
      icon="countdown"
      tone="text-peach"
      title="Countdowns"
      right={
        <button type="button" className="btn primary" onClick={() => setEditing("new")}>
          + New countdown
        </button>
      }
    >
      <Countdowns onEdit={setEditing} editing={editing} onClose={() => setEditing(null)} />
    </FocusPage>
  );
}

function Countdowns({ onEdit, editing, onClose }: { onEdit: (c: Countdown | "new") => void; editing: Countdown | "new" | null; onClose: () => void }) {
  const { countdowns, me } = useFocus();
  const [showPast, setShowPast] = useState(false);
  const [toast, showToast] = useUndoToast("bottom-[calc(var(--tabbar)+1.5rem)] lg:bottom-[68px]");
  const today = todayISO();
  const withNext = countdowns.map((c) => ({ c, next: nextDate(c, today) }));
  const upcoming = withNext.filter((x) => x.next >= today).sort((a, b) => a.next.localeCompare(b.next));
  const past = withNext.filter((x) => x.next < today).sort((a, b) => b.next.localeCompare(a.next));
  const other = me === OWNER_ID ? NAME2 : NAME1;
  const card = ({ c, next }: { c: Countdown; next: string }, i: number) => {
    const n = daysFromToday(next);
    return (
      <button
        key={c.id}
        type="button"
        onClick={() => onEdit(c)}
        className="flex min-h-[150px] flex-col gap-1.5 rounded-xl bg-surface p-4 text-left hover:bg-hover"
      >
        <div className="flex items-center gap-2">
          <span className="text-[24px]" aria-hidden>
            {c.emoji}
          </span>
          <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{c.name}</span>
          {c.shared && <span className="rounded-pill border border-line px-2 text-[11px] text-blue">{c.owner === me ? "Shared" : `From ${other}`}</span>}
        </div>
        <div className="mt-auto flex items-baseline gap-2">
          {n === 0 ? (
            <span className={`text-[34px] font-semibold ${TONES[i % TONES.length]}`}>Today!</span>
          ) : (
            <>
              <span className={`text-[44px] leading-none font-semibold tabular-nums ${n < 0 ? "text-muted" : TONES[i % TONES.length]}`}>{Math.abs(n)}</span>
              <span className="font-medium text-muted">{n < 0 ? (Math.abs(n) === 1 ? "day ago" : "days ago") : n === 1 ? "day" : "days"}</span>
            </>
          )}
        </div>
        <div className="text-[13px] text-muted">
          {dayDate(next)}
          {c.repeat_yearly ? " · every year" : ""}
        </div>
      </button>
    );
  };
  return (
    <>
      <div className="mt-6 grid max-w-[1000px] grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
        {upcoming.map(card)}
        <button
          type="button"
          onClick={() => onEdit("new")}
          className="flex min-h-[150px] flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-line text-muted hover:text-ink"
        >
          <span className="text-[22px]">+</span> Add a countdown
        </button>
      </div>
      {past.length > 0 && (
        <>
          <button type="button" onClick={() => setShowPast(!showPast)} className="mt-6 flex items-center gap-2 font-medium text-muted hover:text-ink">
            <span className={`inline-block transition-transform ${showPast ? "rotate-90" : ""}`}>›</span> Past ({past.length})
          </button>
          {showPast && <div className="mt-3 grid max-w-[1000px] grid-cols-1 gap-3.5 opacity-75 sm:grid-cols-2 lg:grid-cols-3">{past.map(card)}</div>}
        </>
      )}
      {editing && <CountdownDialog countdown={editing === "new" ? null : editing} onClose={onClose} onToast={showToast} />}
      {toast}
    </>
  );
}

function CountdownDialog({ countdown, onClose, onToast }: { countdown: Countdown | null; onClose: () => void; onToast: (label: string, undo: () => void) => void }) {
  const { actions, me } = useFocus();
  const mine = !countdown || countdown.owner === me;
  const [name, setName] = useState(countdown?.name ?? "");
  const [emoji, setEmoji] = useState(countdown?.emoji ?? "📅");
  const [date, setDate] = useState(countdown?.on_date ?? todayISO());
  const [yearly, setYearly] = useState(countdown?.repeat_yearly ?? false);
  const [shared, setShared] = useState(countdown?.shared ?? false);
  const other = me === OWNER_ID ? NAME2 : NAME1;
  const ok = name.trim().length > 0 && /^\d{4}-\d{2}-\d{2}$/.test(date);
  const save = () => {
    const fields = { name: name.trim().slice(0, 200), emoji: emoji.trim() || "📅", on_date: date, repeat_yearly: yearly, shared };
    if (countdown) actions.updateCountdown(countdown.id, fields);
    else actions.addCountdown(fields);
    onClose();
  };
  return (
    <Scrim onClose={onClose}>
      <div className="dialog narrow" role="dialog" aria-label={countdown ? "Edit countdown" : "New countdown"}>
        <header>
          {countdown ? (mine ? "Edit countdown" : countdown.name) : "New countdown"}
          <span className="grow" />
          <button type="button" className="iconbtn" aria-label="Close" onClick={onClose}>
            ✕
          </button>
        </header>
        <div className="bodypad">
          {!mine && <p className="hint mb-2">Shared by {other}. Only {other} can change it.</p>}
          <div className="flex gap-2">
            <input value={emoji} onChange={(e) => setEmoji(e.target.value.slice(0, 8))} aria-label="Emoji" disabled={!mine} className="h-11 w-14 text-center text-[22px]" />
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Christmas" aria-label="Name" disabled={!mine} autoFocus={mine} className="h-11 min-w-0 flex-1 text-[15px]" onKeyDown={(e) => e.key === "Enter" && ok && mine && save()} />
          </div>
          <div className="field">
            <span className="flabel">Date</span>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} disabled={!mine} aria-label="Date" className="h-9" />
          </div>
          <div className="field">
            <span className="flabel">
              Repeat every year<div className="hint">Birthdays and holidays roll to next year once they pass.</div>
            </span>
            {mine ? <Switch on={yearly} onChange={setYearly} label="Repeat every year" /> : <span className="text-muted">{yearly ? "On" : "Off"}</span>}
          </div>
          {mine && (
            <div className="field">
              <span className="flabel">
                Share with {other}
                <div className="hint">{other} sees it too. Only you can change it.</div>
              </span>
              <Switch on={shared} onChange={setShared} label={`Share with ${other}`} />
            </div>
          )}
        </div>
        <footer>
          {countdown && mine && (
            <button
              type="button"
              className="btn danger"
              onClick={() => {
                onToast(`${countdown.name} deleted`, actions.deleteCountdown(countdown));
                onClose();
              }}
            >
              Delete
            </button>
          )}
          <span className="grow" />
          <button type="button" className="btn" onClick={onClose}>
            {mine ? "Cancel" : "Close"}
          </button>
          {mine && (
            <button type="button" className="btn primary" disabled={!ok} onClick={save}>
              {countdown ? "Save" : "Add"}
            </button>
          )}
        </footer>
      </div>
    </Scrim>
  );
}
