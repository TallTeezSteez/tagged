"use client";

// The Calendar: plain iOS look.
// Phone: the month as the title with Today and +, Day / Week / Month, calendar chips that
// show or hide each calendar, the month grid with dots, and the day's list. Tablet and
// computer: "October 2026" with ‹ Today ›, the switch and "+ Event", a month grid that fills
// the height, and a right column with the person switch, the calendars and the day's list.
import { P1, P2, NAME1, NAME2 } from "@/lib/people";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { BoardBackdrop } from "@/components/board-background";
import { CalendarList, CalendarsButton, LinkCalendarButton } from "@/components/calendar-picker";
import { AddPaneButton, CalendarPanes, usePaneStep } from "@/components/calendar-panes";
import { MultiDayGrid, MultiWeekGrid, YearGrid } from "@/components/calendar-views";
import { GroupLabel, IosSegmented, RingCheck } from "@/components/ios";
import { EventSheet, type EventSheetTarget } from "@/components/event-sheet";
import { ArrowUpIcon, ChevronLeft, ChevronRight, PlusIcon } from "@/components/icons";
import { PersonFilter, PersonMenu } from "@/components/person-filter";
import { useUndoToast } from "@/components/undo-toast";
import {
  forPerson,
  linkedToCalEvents,
  taggedEvents,
  workCalEvents,
  monthsBetween,
  useLinkedEvents,
  type CalEvent,
  type OpenEvent,
} from "@/lib/calendar-events";
import { useCalendarPerson, useCalendarSpan, useCalendarView, useHiddenSources, type CalendarView } from "@/lib/calendar-filters";
import type { Tone } from "@/lib/calendar-events";
import { addDays, addInterval, dayDate, fromISO, shortDate, toISO, todayISO } from "@/lib/dates";
import { useShowCalendar, useStore } from "@/lib/store";
import { useMode } from "@/lib/mode";
import { useWorkBoard } from "@/lib/work-board";
import { byPriorityThenPosition, statusLabel } from "@/lib/types";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// The switch holds the five main views; Multi-day, Multi-week and Side by side sit in the
// "More" box next to it (ViewMore).
const VIEWS: [CalendarView, string][] = [
  ["day", "Day"],
  ["week", "Week"],
  ["month", "Month"],
  ["year", "Year"],
  ["agenda", "Agenda"],
];

const NEXT_LABEL: Record<CalendarView, string> = {
  day: "day",
  week: "week",
  month: "month",
  year: "year",
  agenda: "week",
  days: "days",
  weeks: "week",
  panes: "day",
};

/** "Thursday, Oct 1" */
const longDay = (iso: string) =>
  fromISO(iso).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });

/** The Calendar tab is off unless Settings → Calendar turns it on (both of you share the switch). */
export default function CalendarPage() {
  const { loading } = useStore();
  const show = useShowCalendar();
  if (loading) return null;
  if (!show)
    return (
      <main className="mx-auto w-full max-w-[560px] px-4 pt-4 pb-10">
        <h1 className="on-bg text-[32px] leading-10 font-semibold">Calendar</h1>
        <p className="bg-surface/30 border border-line-soft rounded-lg mt-4 p-4 text-[16px]">
          The Calendar is turned off. Your projects, maintenance and Tagged events show up in Apple, Google or Outlook through the subscribe link instead.
        </p>
        <Link href="/settings?s=calendar" className="bg-accent hover:bg-accent-hover text-accent-ink mt-3 flex min-h-12 items-center justify-center rounded-md px-4 font-semibold">
          Calendar settings
        </Link>
      </main>
    );
  return <CalendarScreen />;
}

function CalendarScreen() {
  const { cards, folders, maintenance, events, linkedCalendars, actions } = useStore();
  // Work mode's Calendar: Work cards in place of the family's
  // projects and Upkeep, with the same linked calendars and Tagged events.
  const work = useMode().mode === "work";
  const wb = useWorkBoard();
  const ownItems = useMemo(
    () => (work ? [...workCalEvents(wb.cards, wb.areas), ...taggedEvents([], folders, [], events)] : taggedEvents(cards, folders, maintenance, events)),
    [work, wb.cards, wb.areas, cards, folders, maintenance, events],
  );
  const { hidden, toggle } = useHiddenSources();
  const [person, setPerson] = useCalendarPerson();
  const [view, setView] = useCalendarView();
  const [toast, showToast] = useUndoToast("bottom-[calc(var(--tabbar)+1rem)] md:bottom-6");
  const today = todayISO();
  // The day everything is built around: the highlighted day in Month,
  // the week that holds it in Week, and the day shown in Day.
  const [selected, setSelected] = useState(today);
  const [sheet, setSheet] = useState<EventSheetTarget | null>(null);
  const openEvent = (open: OpenEvent) => setSheet({ mode: "open", open });
  const newEvent = () => setSheet({ mode: "new", day: selected });

  const sel = fromISO(selected);
  const month = { y: sel.getFullYear(), m: sel.getMonth() };

  // Month: six full weeks starting on the Sunday on or before the 1st.
  const firstOfMonth = new Date(month.y, month.m, 1);
  const gridStart = addDays(toISO(firstOfMonth), -firstOfMonth.getDay());
  const days = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));

  // Week (and the strip in Day): Sunday through Saturday.
  const weekStart = addDays(selected, -sel.getDay());
  const week = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));

  // Multi-day: `span.days` days from the picked day. Multi-week: `span.weeks` weeks from its Sunday.
  const [span, setSpan] = useCalendarSpan();
  const multiDays = Array.from({ length: span.days }, (_, i) => addDays(selected, i));
  // Agenda: one long list from `agenda.from` to `agenda.to`, growing as you scroll. When the
  // picked day jumps outside it (Today, ‹ ›), it starts again around that day.
  const [agendaRange, setAgendaRange] = useState({ from: addDays(today, -14), to: addDays(today, 45) });
  const agenda =
    selected >= agendaRange.from && selected <= agendaRange.to ? agendaRange : { from: addDays(selected, -14), to: addDays(selected, 45) };
  const agendaNow = useRef(agenda);
  useEffect(() => {
    agendaNow.current = agenda;
  });
  // Stable, so the Agenda's scroll watcher isn't rebuilt each time. Goes up to a year either way.
  const extendAgenda = useCallback(
    (dir: -1 | 1) => {
      const a = agendaNow.current;
      const limit = addDays(today, dir * 366);
      if (dir < 0 ? a.from <= limit : a.to >= limit) return;
      setAgendaRange(dir < 0 ? { ...a, from: addDays(a.from, -30) } : { ...a, to: addDays(a.to, 30) });
    },
    [today],
  );

  // Linked calendars load a month at a time; the bigger views ask for every month they show.
  const linkedSpan =
    view === "year"
      ? monthsBetween(`${month.y}-01-01`, `${month.y}-12-01`)
      : view === "weeks"
        ? monthsBetween(weekStart, addDays(weekStart, span.weeks * 7 - 1))
        : view === "days"
          ? monthsBetween(selected, multiDays[multiDays.length - 1])
          : view === "agenda"
            ? monthsBetween(agenda.from, agenda.to)
            : [];
  const linked = useLinkedEvents(selected, linkedCalendars, linkedSpan);

  // Side by side ignores the person switch: each pane picks its own calendar.
  const shownAll = useMemo(
    () =>
      [
        ...ownItems,
        ...linkedToCalEvents(
          linked.events,
          linkedCalendars.filter((c) => c.enabled),
        ),
      ].filter((e) => !hidden.includes(e.source)),
    [ownItems, linked.events, linkedCalendars, hidden],
  );
  const paneStep = usePaneStep();
  const byDay = useMemo(() => {
    const all = [
      ...ownItems,
      ...linkedToCalEvents(
        linked.events,
        linkedCalendars.filter((c) => c.enabled),
      ),
    ].filter((e) => !hidden.includes(e.source) && forPerson(e, person));
    const map = new Map<string, CalEvent[]>();
    for (const e of all) map.set(e.day, [...(map.get(e.day) ?? []), e]);
    for (const list of map.values()) list.sort((a, b) => a.sort.localeCompare(b.sort));
    return map;
  }, [ownItems, linked.events, linkedCalendars, hidden, person]);

  const todayCount = byDay.get(today)?.length ?? 0;
  const lateCount = [...byDay.values()].flat().filter((e) => e.tone === "overdue").length;

  function shift(delta: number) {
    const step = view === "panes" ? paneStep : view;
    if (step === "day") return setSelected(addDays(selected, delta));
    if (step === "days") return setSelected(addDays(selected, delta * span.days));
    // Multi-week and Agenda roll a week at a time, so the weeks around it stay in view.
    if (step === "week" || step === "weeks" || step === "agenda") return setSelected(addDays(selected, delta * 7));
    if (step === "year") {
      const first = `${month.y + delta}-01-01`;
      return setSelected(first.slice(0, 4) === today.slice(0, 4) ? today : first);
    }
    // Month: land on the 1st, or on today when moving back to this month.
    const first = toISO(new Date(month.y, month.m + delta, 1));
    setSelected(first.slice(0, 7) === today.slice(0, 7) ? today : first);
  }

  function openDay(iso: string) {
    setSelected(iso);
    setView("day");
  }

  function openMonth(iso: string) {
    setSelected(iso.slice(0, 7) === today.slice(0, 7) ? today : iso);
    setView("month");
  }

  // The round check on a Tagged item: a project card moves to Done, a maintenance item
  // is checked off today. Both with the usual Undo message.
  function checkOff(e: CalEvent) {
    if (e.workCardId) {
      const card = wb.cards.find((c) => c.id === e.workCardId);
      if (!card) return;
      wb.actions.moveCard(card.id, "done");
      showToast("Moved to Done", () => wb.actions.moveCard(card.id, card.status));
    } else if (e.cardId) {
      const card = cards.find((c) => c.id === e.cardId);
      if (!card) return;
      // Undo puts it back in the same spot in its column, like on the board.
      const column = cards
        .filter((c) => c.status === card.status && !c.archived_at)
        .sort(byPriorityThenPosition);
      const after = column[column.findIndex((c) => c.id === card.id) + 1]?.id ?? null;
      actions.moveCard(card.id, "done");
      showToast(`Moved to ${statusLabel("done")}`, () => actions.moveCard(card.id, card.status, after));
    } else if (e.maintenanceId) {
      const item = maintenance.find((m) => m.id === e.maintenanceId);
      if (!item) return;
      const next = addInterval(today, item.interval_count, item.interval_unit);
      showToast(`Done. Next due ${shortDate(next)}.`, actions.completeMaintenance(item.id));
    }
  }

  // Swipe left or right on a phone to move to the next or previous day/week/month.
  const touch = useRef<{ x: number; y: number } | null>(null);
  const swipe = {
    onTouchStart: (e: React.TouchEvent) => {
      touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    },
    onTouchEnd: (e: React.TouchEvent) => {
      if (!touch.current) return;
      const dx = e.changedTouches[0].clientX - touch.current.x;
      const dy = e.changedTouches[0].clientY - touch.current.y;
      touch.current = null;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) shift(dx < 0 ? 1 : -1);
    },
  };

  const label =
    view === "panes"
      ? paneStep === "month"
        ? firstOfMonth.toLocaleDateString("en-US", { month: "long", year: "numeric" })
        : paneStep === "week"
          ? weekLabel(week[0], week[6])
          : dayDate(selected)
      : view === "month"
      ? firstOfMonth.toLocaleDateString("en-US", { month: "long", year: "numeric" })
      : view === "week"
        ? weekLabel(week[0], week[6])
        : view === "year"
          ? String(month.y)
          : view === "agenda"
            ? "Agenda"
            : view === "days"
              ? weekLabel(multiDays[0], multiDays[multiDays.length - 1])
              : view === "weeks"
                ? weekLabel(weekStart, addDays(weekStart, span.weeks * 7 - 1))
                : dayDate(selected);
  const inMonth = (iso: string) => fromISO(iso).getMonth() === month.m;
  const failedNames = linkedCalendars.filter((c) => linked.failed.includes(c.id)).map((c) => c.name);

  const year = month.y === fromISO(today).getFullYear();
  const phoneTitle =
    view === "month" || (view === "panes" && paneStep === "month")
      ? firstOfMonth.toLocaleDateString("en-US", { month: "long", year: year ? undefined : "numeric" })
      : label;

  const pill = "flex h-9 shrink-0 items-center justify-center rounded-pill bg-surface px-3.5 text-[14px] font-semibold";
  const arrowPill = "flex size-9 shrink-0 items-center justify-center rounded-pill bg-surface text-accent";

  // Phone calendar chips: Tagged (projects, maintenance and our events together) and each
  // linked calendar. A hidden one is faded and struck through; tapping toggles it.
  const taggedSources = work ? ["work", "events"] : ["projects", "maintenance", "events"];
  const taggedHidden = taggedSources.every((x) => hidden.includes(x));
  const chips = [
    {
      id: "tagged",
      label: "Tagged",
      color: "var(--accent)",
      off: taggedHidden,
      onClick: () => taggedSources.filter((x) => hidden.includes(x) === !taggedHidden).forEach(toggle),
    },
    ...linkedCalendars
      .filter((c) => c.enabled)
      .map((c) => ({ id: c.id, label: c.name, color: `var(--cal-${c.color}-fg)`, off: hidden.includes(c.id), onClick: () => toggle(c.id) })),
  ];

  const panes = <CalendarPanes day={selected} today={today} events={shownAll} calendars={linkedCalendars} onOpen={openEvent} onPickDay={setSelected} />;
  const dayList = (
    <DayList day={selected} today={today} events={byDay.get(selected) ?? []} failed={failedNames} onOpen={openEvent} onCheck={checkOff} />
  );

  return (
    <BoardBackdrop board="calendar"className="flex w-full min-h-[calc(100dvh-env(safe-area-inset-top))]">
      <main className="calendar-zoom relative w-full min-w-0 flex-1 px-4 pt-3 pb-8 md:px-6 md:pt-8 lg:px-10">
        {/* ---------- Phone ---------- */}
        <div className="md:hidden">
          <div className="flex items-center gap-2 px-1">
            <h1 className="on-bg min-w-0 flex-1 truncate text-[32px] leading-10 font-semibold">{phoneTitle}</h1>
            <button type="button" onClick={() => setSelected(today)} className={pill}>
              Today
            </button>
            <button type="button" aria-label="New event" onClick={newEvent} className="bg-accent hover:bg-accent-hover text-accent-ink flex size-10 shrink-0 items-center justify-center rounded-md">
              <PlusIcon className="size-[18px]" />
            </button>
          </div>
          <IosSegmented className="mt-2.5" label="View" options={VIEWS} value={view} onChange={setView} />
          <div className="no-scrollbar mt-2.5 flex items-center gap-1.5 overflow-x-auto">
            <ViewMore view={view} span={span} onView={setView} onSpan={setSpan} className="h-8 text-[13px]" />
            {view !== "panes" && <PersonMenu
              value={person}
              onChange={setPerson}
              label="Whose calendars to show"
              heading="Show calendars for"
              triggerClassName="flex h-8 shrink-0 items-center gap-1 rounded-pill bg-surface px-2.5 text-[13px] font-semibold"
              trigger={<>{person ? (person === P1 ? NAME1 : NAME2) : "Everyone"} ▾</>}
            />}
            {chips.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-pressed={!c.off}
                onClick={c.onClick}
                className={`flex h-8 shrink-0 items-center gap-1.5 rounded-pill bg-surface px-3 text-[13px] font-semibold ${c.off ? "line-through opacity-45" : ""}`}
              >
                <span className="size-2 rounded-pill" style={{ background: c.color }} />
                {c.label}
              </button>
            ))}
          </div>

          {view === "panes" && (
            <>
              {panes}
              <div className="mt-2 flex items-center justify-between gap-2">
                <div className="flex gap-1.5">
                  <button type="button" aria-label="Previous" onClick={() => shift(-1)} className={arrowPill}>
                    <ChevronLeft className="size-[18px]" />
                  </button>
                  <button type="button" aria-label="Next" onClick={() => shift(1)} className={arrowPill}>
                    <ChevronRight className="size-[18px]" />
                  </button>
                </div>
                <AddPaneButton />
              </div>
            </>
          )}
          <div {...swipe}>
            {view === "month" && (
              <div className="bg-surface/30 border border-line-soft rounded-lg mt-3 px-1 pt-2.5 pb-1.5">
                <div className="grid grid-cols-7 text-center text-[12px] font-semibold text-muted">
                  {WEEKDAYS.map((d) => (
                    <div key={d}>{d[0]}</div>
                  ))}
                </div>
                <div className="mt-1 grid grid-cols-7">
                  {days.map((iso) =>
                    inMonth(iso) ? (
                      <DayButton key={iso} iso={iso} today={today} selected={selected} events={byDay.get(iso) ?? []} onClick={() => setSelected(iso)} />
                    ) : (
                      <div key={iso} />
                    ),
                  )}
                </div>
              </div>
            )}
            {view === "day" && <WeekStrip week={week} today={today} selected={selected} byDay={byDay} onPick={setSelected} />}
            {view === "week" && (
              <WeekAgenda week={week} today={today} byDay={byDay} onOpenDay={openDay} onOpen={openEvent} onCheck={checkOff} failed={failedNames} />
            )}
            {view === "year" && <YearGrid year={month.y} today={today} selected={selected} byDay={byDay} onPick={setSelected} onOpenMonth={openMonth} onOpenDay={openDay} />}
            {view === "weeks" && (
              <MultiWeekGrid compact start={weekStart} weeks={span.weeks} today={today} selected={selected} byDay={byDay} onOpen={openEvent} onPick={setSelected} onOpenDay={openDay} />
            )}
            {view === "days" && <MultiDayGrid days={multiDays} today={today} byDay={byDay} onOpen={openEvent} onPickDay={openDay} />}
          </div>
          {view === "agenda" && <Agenda range={agenda} today={today} anchor={selected} byDay={byDay} onExtend={extendAgenda} onOpen={openEvent} onCheck={checkOff} failed={failedNames} />}
          {view !== "week" && view !== "panes" && view !== "agenda" && view !== "days" && dayList}
        </div>

        {/* ---------- Tablet and computer ---------- */}
        <div className="hidden gap-6 md:flex">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="on-bg mr-2 min-w-[240px] flex-1 truncate text-[30px] leading-9 font-semibold">{label}</h1>
              <div className="flex gap-1.5">
                <button type="button" aria-label={`Previous ${NEXT_LABEL[view]}`} onClick={() => shift(-1)} className={arrowPill}>
                  <ChevronLeft className="size-[18px]" />
                </button>
                <button type="button" onClick={() => setSelected(today)} className={pill}>
                  Today
                </button>
                <button type="button" aria-label={`Next ${NEXT_LABEL[view]}`} onClick={() => shift(1)} className={arrowPill}>
                  <ChevronRight className="size-[18px]" />
                </button>
              </div>
              <IosSegmented className="w-[400px]" label="View" options={VIEWS} value={view} onChange={setView} />
              <ViewMore view={view} span={span} onView={setView} onSpan={setSpan} className="h-9 text-[14px]" />
              {view === "panes" && <AddPaneButton />}
              {/* Tablet: no right column yet, so the person switch and calendar list live here. */}
              <div className="flex items-center gap-2 lg:hidden">
                <PersonFilter small value={person} onChange={setPerson} label="Whose calendars to show" />
                <CalendarsButton calendars={linkedCalendars} person={person} />
              </div>
              <button
                type="button"
                data-shortcut="new"
                onClick={newEvent}
                className="bg-accent hover:bg-accent-hover text-accent-ink flex h-9 shrink-0 items-center gap-1 rounded-md px-4 text-[14px] font-semibold"
              >
                <PlusIcon className="size-4" /> Event
              </button>
            </div>
            <div className="mt-1 text-[14px] text-muted">
              <Summary today={today} todayCount={todayCount} lateCount={lateCount} />
            </div>

            {view === "month" && (
              <div className="mt-4 overflow-hidden rounded-lg bg-line-soft">
                <div className="grid grid-cols-7 gap-px">
                  {WEEKDAYS.map((d) => (
                    <div key={d} className="bg-surface px-2 py-1.5 text-[12px] font-semibold text-muted uppercase">
                      {d}
                    </div>
                  ))}
                  {days.map((iso) => {
                    const events = byDay.get(iso) ?? [];
                    const faded = !inMonth(iso);
                    const isToday = iso === today;
                    const shown = events.length > 3 ? events.slice(0, 2) : events;
                    return (
                      <button
                        key={iso}
                        type="button"
                        onClick={() => setSelected(iso)}
                        onDoubleClick={() => openDay(iso)}
                        aria-label={`${longDay(iso)}${isToday ? ", today" : ""}, ${events.length} item${events.length === 1 ? "" : "s"}`}
                        className={`flex min-h-[calc((100dvh-15rem)/6)] min-w-0 flex-col gap-0.5 bg-surface px-2 py-1.5 text-left ${
                          iso === selected && !isToday ? "bg-[color-mix(in_srgb,var(--surface)_88%,var(--accent))]" : ""
                        }`}
                      >
                        <span
                          className={`mb-0.5 flex size-6 shrink-0 items-center justify-center rounded-pill text-[13px] font-semibold ${
                            isToday ? "bg-accent hover:bg-accent-hover text-accent-ink" : faded ? "text-muted opacity-60" : ""
                          }`}
                        >
                          {fromISO(iso).getDate()}
                        </span>
                        {shown.map((e) => (
                          <ItemChip key={e.key} event={e} faded={faded} />
                        ))}
                        {events.length > 3 && <span className="px-1 text-[11px] font-semibold text-muted">+{events.length - 2} more</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {view === "week" && (
              <div className="mt-4 overflow-hidden rounded-lg bg-line-soft">
                <div className="grid grid-cols-7 gap-px">
                  {week.map((iso, i) => {
                    const events = byDay.get(iso) ?? [];
                    const isToday = iso === today;
                    return (
                      <button
                        key={iso}
                        type="button"
                        onClick={() => setSelected(iso)}
                        onDoubleClick={() => openDay(iso)}
                        className="flex min-h-[calc(100dvh-14rem)] min-w-0 flex-col gap-1 bg-surface px-1.5 py-1.5 text-left"
                      >
                        <span className="flex items-center gap-1.5 px-1 pb-1">
                          <span className={`text-[12px] font-semibold uppercase ${isToday ? "text-accent" : "text-muted"}`}>{WEEKDAYS[i]}</span>
                          <span className={`flex size-6 items-center justify-center rounded-xs text-[13px] font-semibold ${isToday ? "bg-accent hover:bg-accent-hover text-accent-ink" : ""}`}>
                            {fromISO(iso).getDate()}
                          </span>
                        </span>
                        {events.map((e) => (
                          <ItemChip key={e.key} event={e} wrap />
                        ))}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {view === "day" && (
              <>
                <WeekStrip week={week} today={today} selected={selected} byDay={byDay} onPick={setSelected} />
                {dayList}
              </>
            )}
            {view === "year" && <YearGrid year={month.y} today={today} selected={selected} byDay={byDay} onPick={setSelected} onOpenMonth={openMonth} onOpenDay={openDay} />}
            {view === "weeks" && (
              <MultiWeekGrid start={weekStart} weeks={span.weeks} today={today} selected={selected} byDay={byDay} onOpen={openEvent} onPick={setSelected} onOpenDay={openDay} />
            )}
            {view === "days" && <MultiDayGrid days={multiDays} today={today} byDay={byDay} onOpen={openEvent} onPickDay={openDay} />}
            {view === "agenda" && <Agenda range={agenda} today={today} anchor={selected} byDay={byDay} onExtend={extendAgenda} onOpen={openEvent} onCheck={checkOff} failed={failedNames} />}
            {view === "panes" && panes}
            {view !== "day" && view !== "panes" && view !== "agenda" && view !== "days" && <div className="lg:hidden">{dayList}</div>}
          </div>

          <aside className="hidden w-[300px] shrink-0 lg:block" aria-label="Calendars">
            <section className="bg-surface/30 border border-line-soft rounded-lg px-3.5 py-3">
              <div className="mb-2 text-[12px] font-semibold tracking-[0.6px] text-muted uppercase">Calendars</div>
              {/* Side by side: each pane picks its own calendar, so the person switch steps aside. */}
              {view !== "panes" && <PersonFilter small value={person} onChange={setPerson} label="Whose calendars to show" className="mb-3 w-full" />}
              <CalendarList calendars={linkedCalendars} person={person} mode="checkbox" />
              <LinkCalendarButton className="mt-3 w-full" />
            </section>
            {view !== "day" && view !== "panes" && view !== "agenda" && dayList}
          </aside>
        </div>
      </main>

      {/* Tagged items are already on screen; this shows while linked calendars catch up. */}
      {linked.loading && (
        <p
          role="status"
          className="pointer-events-none fixed bottom-[calc(var(--tabbar)+1rem)] left-1/2 z-20 -translate-x-1/2 rounded-pill bg-surface px-4 py-2 text-sm font-semibold whitespace-nowrap text-muted shadow-raised md:bottom-6"
        >
          Updating linked calendars…
        </p>
      )}
      {toast}
      {sheet && <EventSheet target={sheet} onClose={() => setSheet(null)} onGoogleChanged={linked.refresh} />}
    </BoardBackdrop>
  );
}

/** "Thursday, Oct 1 · 2 today · 1 late" */
function Summary({ today, todayCount, lateCount }: { today: string; todayCount: number; lateCount: number }) {
  return (
    <span className="on-bg-muted">
      {longDay(today)}
      {todayCount > 0 && <> · {todayCount} today</>}
      {lateCount > 0 && (
        <>
          {" · "}
          <span className="font-semibold text-err">{lateCount} late</span>
        </>
      )}
    </span>
  );
}

/** "Sep 20 – 26" or "Sep 27 – Oct 3" */
function weekLabel(first: string, last: string) {
  const a = fromISO(first);
  const b = fromISO(last);
  const start = a.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const end = a.getMonth() === b.getMonth() ? String(b.getDate()) : b.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const year = b.getFullYear() === new Date().getFullYear() ? "" : `, ${b.getFullYear()}`;
  return `${start} – ${end}${year}`;
}

/** The plain color of an item: person colors for projects, amber maintenance, red late,
 * the button color for our own events, and each linked calendar's color. */
const TONE_COLOR: Record<string, string> = {
  [P1]: "var(--blue)",
  [P2]: "var(--pink)",
  both: "var(--blue)",
  project: "var(--muted)",
  tagged: "var(--accent)",
  maintenance: "var(--warn)",
  overdue: "var(--err)",
};
const toneColor = (t: Tone) => TONE_COLOR[t] ?? `var(--cal-${t}-fg)`;

/** One item in a computer day cell: a 3px edge in its calendar's color on a 20% tint. */
function ItemChip({ event: e, faded = false, wrap = false }: { event: CalEvent; faded?: boolean; wrap?: boolean }) {
  const c = toneColor(e.tone);
  return (
    <span
      className={`min-w-0 rounded-xs py-px pr-1 pl-1.5 text-[11px] leading-[15px] font-semibold ${wrap ? "line-clamp-3 break-words" : "truncate"} ${faded ? "opacity-50" : ""}`}
      style={{ borderLeft: `3px solid ${c}`, background: `color-mix(in srgb, ${c} 20%, transparent)` }}
    >
      {e.high && <ArrowUpIcon className="mr-0.5 inline size-3 align-[-2px]" />}
      {e.time && <span className="mr-1 opacity-70">{e.time}</span>}
      {e.title}
    </span>
  );
}

/** A phone-sized date with up to three colored dots underneath. */
function DayButton({
  iso,
  today,
  selected,
  events,
  onClick,
}: {
  iso: string;
  today: string;
  selected: string;
  events: CalEvent[];
  onClick: () => void;
}) {
  const isSelected = iso === selected;
  const isToday = iso === today;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${longDay(iso)}, ${events.length} item${events.length === 1 ? "" : "s"}`}
      aria-pressed={isSelected}
      className="mx-auto flex h-[46px] w-11 flex-col items-center justify-start gap-0.5"
    >
      <span
        className={`flex size-[30px] items-center justify-center rounded-pill text-[16px] ${
          isToday ? "bg-accent hover:bg-accent-hover text-accent-ink font-semibold" : isSelected ? "font-semibold text-accent ring-2 ring-accent" : "font-medium"
        }`}
      >
        {fromISO(iso).getDate()}
      </span>
      <span className="flex h-[5px] items-center gap-0.5">
        {events.slice(0, 3).map((e) => (
          <span key={e.key} className="size-[5px] rounded-pill" style={{ background: toneColor(e.tone) }} />
        ))}
      </span>
    </button>
  );
}

/** One row of seven days, for jumping around inside Day view. */
function WeekStrip({
  week,
  today,
  selected,
  byDay,
  onPick,
}: {
  week: string[];
  today: string;
  selected: string;
  byDay: Map<string, CalEvent[]>;
  onPick: (iso: string) => void;
}) {
  return (
    <div className="bg-surface/30 border border-line-soft rounded-lg mt-3 px-1 pt-2.5 pb-1.5 md:mt-4">
      <div className="grid grid-cols-7 text-center text-[12px] font-semibold text-muted">
        {WEEKDAYS.map((d) => (
          <div key={d}>{d[0]}</div>
        ))}
      </div>
      <div className="mt-1 grid grid-cols-7">
        {week.map((iso) => (
          <DayButton key={iso} iso={iso} today={today} selected={selected} events={byDay.get(iso) ?? []} onClick={() => onPick(iso)} />
        ))}
      </div>
    </div>
  );
}

/** Phone Week view: every day of the week, top to bottom. */
function WeekAgenda({
  week,
  today,
  byDay,
  onOpenDay,
  onOpen,
  onCheck,
  failed,
}: {
  week: string[];
  today: string;
  byDay: Map<string, CalEvent[]>;
  onOpenDay: (iso: string) => void;
  onOpen: (open: OpenEvent) => void;
  onCheck: (e: CalEvent) => void;
  failed: string[];
}) {
  return (
    <div className="pb-28">
      {week.map((iso) => {
        const events = byDay.get(iso) ?? [];
        const isToday = iso === today;
        return (
          <section key={iso}>
            <button type="button" onClick={() => onOpenDay(iso)} className="block w-full text-left">
              <GroupLabel label={`${longDay(iso)}${isToday ? " · Today" : ""}`} tone={isToday ? "text-accent" : "text-muted"} />
            </button>
            {events.length ? (
              <div className="bg-surface/30 border border-line-soft rounded-lg divide-y divide-line-soft overflow-hidden">
                {events.map((e) => (
                  <EventRow key={e.key} event={e} onOpen={onOpen} onCheck={onCheck} />
                ))}
              </div>
            ) : (
              <p className="bg-surface/30 border border-line-soft rounded-lg px-3.5 py-2.5 text-[14px] text-muted">Nothing</p>
            )}
          </section>
        );
      })}
      <FailedNote failed={failed} />
    </div>
  );
}

/** One item in the day's list: a 4px colored bar, the title, "Tagged · Basement Office",
 * the time, and a round check on Tagged items (project cards and maintenance). */
function EventRow({ event: e, onOpen, onCheck }: { event: CalEvent; onOpen: (open: OpenEvent) => void; onCheck: (e: CalEvent) => void }) {
  const checkable = Boolean(e.cardId || e.workCardId || e.maintenanceId);
  const body = (
    <>
      <span className="h-8 w-1 shrink-0 rounded-pill" style={{ background: toneColor(e.tone) }} aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[16px] font-semibold capitalize">{e.title}</span>
        <span className="flex min-w-0 items-center gap-1.5 text-[13px] text-muted">
          <span className="truncate">{e.subtitle}</span>
          {e.high && <span className="shrink-0 font-semibold text-peach">↑ High</span>}
        </span>
      </span>
      <span className="shrink-0 text-[13px] text-muted">{e.time ?? "All day"}</span>
    </>
  );
  const cls = "flex min-h-[52px] min-w-0 flex-1 items-center gap-3 py-2 pl-3.5 text-left";
  const open = e.open;
  return (
    <div className="flex items-center gap-2 pr-3">
      {e.href ? (
        <Link href={e.href} className={cls}>
          {body}
        </Link>
      ) : open ? (
        <button type="button" onClick={() => onOpen(open)} className={cls}>
          {body}
        </button>
      ) : (
        <div className={cls}>{body}</div>
      )}
      {checkable && <RingCheck label={`Check off ${e.title}`} size={24} onClick={() => onCheck(e)} />}
    </div>
  );
}

function FailedNote({ failed }: { failed: string[] }) {
  if (failed.length === 0) return null;
  return <p className="on-bg-chip mt-3 text-sm text-err">Couldn&apos;t load {failed.join(" and ")}. Check the link in Settings.</p>;
}

/** "THURSDAY, OCT 8" and that day's items. */
function DayList({
  day,
  today,
  events,
  failed,
  onOpen,
  onCheck,
}: {
  day: string;
  today: string;
  events: CalEvent[];
  failed: string[];
  onOpen: (open: OpenEvent) => void;
  onCheck: (e: CalEvent) => void;
}) {
  return (
    <section className="pb-28 md:pb-0" aria-label="Selected day">
      <GroupLabel label={`${day === today ? "Today · " : ""}${longDay(day)}`} tone={day === today ? "text-accent" : "text-muted"} />
      {events.length === 0 ? (
        <p className="bg-surface/30 border border-line-soft rounded-lg px-3.5 py-4 text-center text-[15px] text-muted">Nothing scheduled.</p>
      ) : (
        <div className="bg-surface/30 border border-line-soft rounded-lg divide-y divide-line-soft overflow-hidden">
          {events.map((e) => (
            <EventRow key={e.key} event={e} onOpen={onOpen} onCheck={onCheck} />
          ))}
        </div>
      )}
      <FailedNote failed={failed} />
    </section>
  );
}

/** "More": Multi-day (2 to 7 days), Multi-week (2 or 3 weeks) and Side by side. Filled while
 * one of them is the view, like a picked part of the switch. */
function ViewMore({
  view,
  span,
  onView,
  onSpan,
  className = "",
}: {
  view: CalendarView;
  span: { days: number; weeks: number };
  onView: (v: CalendarView) => void;
  onSpan: (patch: Partial<{ days: number; weeks: number }>) => void;
  className?: string;
}) {
  const value = view === "days" ? `days:${span.days}` : view === "weeks" ? `weeks:${span.weeks}` : view === "panes" ? "panes" : "";
  const on = value !== "";
  return (
    <label className="shrink-0">
      <span className="sr-only">More views</span>
      <select
        value={value}
        onChange={(e) => {
          const [kind, n] = e.target.value.split(":");
          if (kind === "days") onSpan({ days: Number(n) });
          if (kind === "weeks") onSpan({ weeks: Number(n) });
          if (kind) onView(kind as CalendarView);
        }}
        className={`rounded-pill pr-7 pl-3 font-semibold ${on ? "bg-accent text-accent-ink" : "bg-surface"} ${className}`}
      >
        <option value="" disabled hidden>
          More…
        </option>
        <optgroup label="Multi-day">
          {[2, 3, 4, 5, 6, 7].map((n) => (
            <option key={n} value={`days:${n}`}>
              {n} days
            </option>
          ))}
        </optgroup>
        <optgroup label="Multi-week">
          <option value="weeks:2">2 weeks</option>
          <option value="weeks:3">3 weeks</option>
        </optgroup>
        <option value="panes">Side by side</option>
      </select>
    </label>
  );
}

/** "THU 12 · Nov" date block for the Agenda. */
function AgendaDate({ iso, today }: { iso: string; today: string }) {
  const d = fromISO(iso);
  const isToday = iso === today;
  return (
    <div className="flex w-14 shrink-0 flex-col items-center pt-1.5">
      <span className={`text-[11px] font-semibold uppercase ${isToday ? "text-accent" : "text-muted"}`}>{WEEKDAYS[d.getDay()]}</span>
      <span className={`flex size-9 items-center justify-center rounded-pill text-[19px] font-semibold ${isToday ? "bg-accent text-accent-ink" : ""}`}>{d.getDate()}</span>
      <span className="text-[11px] text-muted">{d.toLocaleDateString("en-US", { month: "short" })}</span>
    </div>
  );
}

/**
 * Agenda: every day that has something, in time order, as one long list. It opens at the
 * picked day (today), scroll up for past days and down for what's coming; more days load
 * by themselves at either end. Today always shows, even when it's empty. Past days are a
 * little faded.
 */
function Agenda({
  range,
  today,
  anchor,
  byDay,
  onExtend,
  onOpen,
  onCheck,
  failed,
}: {
  range: { from: string; to: string };
  today: string;
  anchor: string;
  byDay: Map<string, CalEvent[]>;
  onExtend: (dir: -1 | 1) => void;
  onOpen: (open: OpenEvent) => void;
  onCheck: (e: CalEvent) => void;
  failed: string[];
}) {
  const days: string[] = [];
  for (let d = range.from; d <= range.to; d = addDays(d, 1)) if ((byDay.get(d)?.length ?? 0) > 0 || d === today || d === anchor) days.push(d);
  const box = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  // Before loading earlier days: which day sits at the top of the screen, and where.
  const keep = useRef<{ day: string; y: number } | null>(null);

  // Open at the picked day.
  useEffect(() => {
    const el = box.current?.querySelector<HTMLElement>(`[data-day="${anchor}"]`);
    if (el && box.current) box.current.scrollTop = el.offsetTop - box.current.offsetTop;
  }, [anchor]);

  // Load more when either end comes into view.
  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          if (e.target === bottom.current) onExtend(1);
          else {
            const first = [...(box.current?.querySelectorAll<HTMLElement>("[data-day]") ?? [])].find((el) => el.getBoundingClientRect().bottom > 0);
            if (first) keep.current = { day: first.dataset.day!, y: first.getBoundingClientRect().top };
            onExtend(-1);
          }
        }
      },
      { root: box.current, rootMargin: "400px 0px" },
    );
    if (top.current) io.observe(top.current);
    if (bottom.current) io.observe(bottom.current);
    return () => io.disconnect();
  }, [onExtend]);

  // After earlier days are added above, put the day that was on screen back where it was.
  useLayoutEffect(() => {
    const k = keep.current;
    if (!k) return;
    keep.current = null;
    const el = box.current?.querySelector<HTMLElement>(`[data-day="${k.day}"]`);
    if (!el) return;
    const delta = el.getBoundingClientRect().top - k.y;
    if (Math.abs(delta) > 1) box.current?.scrollBy(0, delta);
  }, [range.from]);

  return (
    // Its own scroll box, so the title and ‹ Today › stay put while the list scrolls.
    <div ref={box} className="no-scrollbar mt-3 h-[calc(100dvh-17rem)] min-h-[360px] overflow-y-auto overscroll-contain rounded-lg md:mt-4 md:h-[calc(100dvh-13rem)]" aria-label="Agenda">
      <div ref={top} className="h-px" />
      {days.map((iso) => {
        const events = byDay.get(iso) ?? [];
        return (
          <section key={iso} data-day={iso} className={`flex scroll-mt-1 gap-2 border-b border-line-soft py-2 ${iso < today ? "opacity-70" : ""}`}>
            <AgendaDate iso={iso} today={today} />
            <div className="min-w-0 flex-1">
              {events.length ? (
                <div className="divide-y divide-line-soft overflow-hidden rounded-lg border border-line-soft bg-surface/30">
                  {events.map((e) => (
                    <EventRow key={e.key} event={e} onOpen={onOpen} onCheck={onCheck} />
                  ))}
                </div>
              ) : (
                <p className="px-1 py-3.5 text-[14px] text-muted">Nothing scheduled.</p>
              )}
            </div>
          </section>
        );
      })}
      <div ref={bottom} className="h-px" />
      <FailedNote failed={failed} />
      <div className="h-24 md:h-4" />
    </div>
  );
}
