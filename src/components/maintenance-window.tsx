"use client";

// The maintenance item editor: the open card's window over the board (a
// sheet on a phone; a two-column window on a computer with the For popover and the next three
// due dates), or, since 2026-11-14, a plain column in a two-pane right pane (`pane`: Upkeep's
// right side, and Today's / Upcoming's). Editing saves as you go; a new item is only saved when
// "Add item" is tapped.

import { HomeInfoEditor, HomeInfoPicker, HomeInfoSummary } from "@/components/home-info";
import { useState } from "react";
import { AutoTextarea } from "@/components/auto-textarea";
import { CardWindow, DoneCircle, GlassButton, MoreMenu, SectionLabel, TitleField } from "@/components/card/window";
import { ChevronDown, TrashIcon, WrenchIcon } from "@/components/icons";
import { ForPicker, ForRow, LinkRow, NextThree, PartsTiles, ScheduleBox, type ForChoice, type ItemFields } from "@/components/maintenance-item";
import { Sheet } from "@/components/sheet";
import { useUndoToast } from "@/components/undo-toast";
import { addInterval, todayISO } from "@/lib/dates";
import { weekdayDate } from "@/lib/maintenance";
import { useStore } from "@/lib/store";
import type { MaintenanceItem } from "@/lib/types";

const BLANK: ItemFields = {
  title: "",
  category: "house",
  interval_count: 1,
  interval_unit: "months",
  last_done: null,
  next_due: todayISO(),
  parts: "none",
  link: "",
  notes: "",
  vehicle_ids: [],
  pet_ids: [],
  last_done_by: null,
};

export function ItemWindow({ item, desktop, onClose, pane = false }: { item?: MaintenanceItem; desktop: boolean; onClose: () => void; /** Drawn in a right pane: no window, one column. */ pane?: boolean }) {
  const { mine, actions } = useStore();
  const [draft, setDraft] = useState<ItemFields>(() => ({ ...BLANK, next_due: todayISO() }));
  const [error, setError] = useState("");
  const [picking, setPicking] = useState(false);
  const [checkUndo, setCheckUndo] = useState<(() => void) | null>(null);
  const [toast, showToast] = useUndoToast(
    "bottom-[calc(max(0.75rem,env(safe-area-inset-bottom))+0.5rem)] lg:bottom-8",
    "z-[60]",
  );

  const value: ItemFields = item ?? draft;
  const today = todayISO();

  /** Apply a change: a new last done date or repeat interval rolls next due forward from
   * last done, and a new last done date records who set it. */
  function change(patch: Partial<ItemFields>) {
    const next = { ...value, ...patch };
    const out = { ...patch };
    if ("last_done" in patch && patch.last_done !== value.last_done)
      out.last_done_by = patch.last_done ? mine.user_id || null : null;
    if (next.last_done && ("last_done" in patch || "interval_count" in patch || "interval_unit" in patch)) {
      out.next_due = addInterval(next.last_done, next.interval_count, next.interval_unit);
    }
    if (item) actions.updateMaintenance(item.id, out);
    else setDraft({ ...draft, ...out });
  }

  function checkOff() {
    if (!item) return;
    if (item.last_done === today) {
      checkUndo?.();
      setCheckUndo(null);
      return;
    }
    const undo = actions.completeMaintenance(item.id);
    setCheckUndo(() => undo);
    const next = addInterval(today, item.interval_count, item.interval_unit);
    showToast(`Done · Next due ${weekdayDate(next)}`, () => {
      undo();
      setCheckUndo(null);
    });
  }

  function add() {
    if (!draft.title.trim()) return setError("Give it a name.");
    actions.createMaintenance({ ...draft, title: draft.title.trim() });
    onClose();
  }

  const pickFor = (choice: ForChoice) => {
    change(choice);
    setPicking(false);
  };

  const top = (
    <>
      <div className={`flex items-center justify-between gap-2 pt-1 lg:pt-0 ${pane ? "pr-12" : ""}`}>
        {pane ? (
          <span />
        ) : (
          <GlassButton label="Close" onClick={onClose}>
            <ChevronDown />
          </GlassButton>
        )}
        <span className="bg-surface/50 border border-line-soft flex min-h-11 items-center gap-1.5 rounded-md px-4 text-[15px] font-semibold text-ink">
          <WrenchIcon className="size-[18px] text-accent" />
          Maintenance
        </span>
        {item ? (
          <MoreMenu
            items={[
              {
                label: "Delete item",
                icon: <TrashIcon />,
                danger: true,
                onClick: () => {
                  if (!confirm(`Delete "${item.title}"? This can't be undone.`)) return;
                  actions.deleteMaintenance(item.id);
                  onClose();
                },
              },
            ]}
          />
        ) : (
          <span className="size-11" />
        )}
      </div>

      <div className="mt-4 flex items-start gap-3">
        <div className="min-w-0 flex-1">
          {item ? (
            <TitleField label="Item name" value={item.title} onSave={(title) => change({ title })} />
          ) : (
            <textarea
              rows={1}
              autoFocus
              aria-label="Item name"
              value={draft.title}
              placeholder="Replace furnace filter"
              onChange={(e) => {
                setDraft({ ...draft, title: e.target.value.replace(/\n/g, " ") });
                setError("");
              }}
              className="w-full resize-none bg-transparent [field-sizing:content] text-[30px] leading-[1.12] font-semibold tracking-tight outline-none placeholder:text-ink/30 lg:text-[32px]"
            />
          )}
        </div>
        {item && (
          <div className="pt-1.5">
            <DoneCircle
              done={item.last_done === today}
              label={item.last_done === today ? "Done today" : "Mark done today"}
              onToggle={checkOff}
            />
          </div>
        )}
      </div>
      {error && <p className="mt-2 rounded-lg bg-err-soft px-4 py-2 font-semibold text-err">{error}</p>}
    </>
  );

  const main = (
    <>
      {top}
      <div className="mt-4">
        <ScheduleBox value={value} onChange={change} />
      </div>
      <ForRow value={value} onOpen={() => setPicking((p) => !p)} />
      <PartsTiles value={value.parts} onChange={(parts) => change({ parts })} />
      {value.parts !== "none" && <LinkRow value={value.link} onSave={(link) => change({ link })} />}
      {item && <ItemHomeInfo item={item} />}
      <section aria-label="Notes">
        <SectionLabel className="!mt-5">Notes</SectionLabel>
        <div className="bg-surface/30 border border-line-soft rounded-2xl px-4 py-3">
          <AutoTextarea
            ariaLabel="Notes"
            value={value.notes}
            placeholder="Filter size, where spares are kept…"
            onSave={(notes) => change({ notes })}
            className="min-h-12 text-[16px] leading-relaxed"
          />
        </div>
      </section>
      {!item && (
        <button
          type="button"
          onClick={add}
          className="bg-accent hover:bg-accent-hover text-accent-ink mt-6 flex min-h-14 w-full items-center justify-center rounded-md text-[17px] font-semibold"
        >
          Add item
        </button>
      )}
    </>
  );

  const forChoice: ForChoice = { category: value.category, vehicle_ids: value.vehicle_ids, pet_ids: value.pet_ids };

  if (pane)
    return (
      <div className="px-6 pt-6 pb-16">
        {main}
        {picking && (
          <div className="bg-surface/30 border border-line-soft mt-4 rounded-2xl p-3.5 outline-[1.5px] outline-accent outline-solid">
            <h2 className="mb-2.5 px-1 text-[16px] font-semibold">What is it for?</h2>
            <ForPicker initial={forChoice} onDone={pickFor} />
          </div>
        )}
        <div className="mt-5">
          <NextThree value={value} />
        </div>
        {toast}
      </div>
    );

  return (
    <>
      <CardWindow label={item ? item.title : "New maintenance item"} narrow onClose={onClose}>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] lg:px-6 lg:pt-5 lg:pb-6">
          {desktop ? (
            <div className="flex items-start gap-5">
              <div className="min-w-0 flex-1">{main}</div>
              <aside className="w-[280px] shrink-0" aria-label="More">
                {picking && (
                  <div className="bg-surface/30 border border-line-soft rounded-2xl p-3.5 outline-[1.5px] outline-accent outline-solid">
                    <h2 className="mb-2.5 px-1 text-[16px] font-semibold">What is it for?</h2>
                    <ForPicker initial={forChoice} onDone={pickFor} />
                  </div>
                )}
                <NextThree value={value} />
              </aside>
            </div>
          ) : (
            main
          )}
        </div>
      </CardWindow>

      {/* Outside the window, whose frosted glass would otherwise trap these. */}
      {!desktop && (
        <Sheet open={picking} onClose={() => setPicking(false)} title="What is it for?">
          <ForPicker initial={forChoice} onDone={pickFor} />
        </Sheet>
      )}
      {toast}
    </>
  );
}

/** Which Home Info card this item is about (the furnace filter -> the furnace): show it,
 * open it, link one, or unlink it. Hidden until the home_info migration is applied. */
function ItemHomeInfo({ item }: { item: MaintenanceItem }) {
  const { homeInfo, homeInfoReady, actions } = useStore();
  const [sheet, setSheet] = useState<"pick" | "open" | null>(null);
  if (!homeInfoReady) return null;
  const info = homeInfo.find((h) => h.id === item.home_info_id);
  return (
    <section aria-label="Home Info">
      <SectionLabel className="!mt-5">Home Info</SectionLabel>
      {info ? (
        <HomeInfoSummary info={info} onOpen={() => setSheet("open")} onRemove={() => actions.updateMaintenance(item.id, { home_info_id: null })} />
      ) : (
        <button type="button" onClick={() => setSheet("pick")} className="bg-surface/50 border border-line-soft min-h-11 rounded-md px-4 text-[15px] font-semibold text-ink">
          + Link Home Info
        </button>
      )}
      {sheet === "pick" && (
        <HomeInfoPicker
          defaultCategory={item.category}
          onPick={(id) => actions.updateMaintenance(item.id, { home_info_id: id })}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet === "open" && info && <HomeInfoEditor info={info} onClose={() => setSheet(null)} />}
    </section>
  );
}
