"use client";

// Today's habits at the top of the Today list (Habits ••• → Settings → Show in Today and Next
// 7 days, on by default, per device): each habit on today with its circle to check it in.
import Link from "next/link";
import { useMemo, useState } from "react";
import { GroupLabel } from "@/components/ios";
import { AmountDialog, DayDot, HabitIcon, useCheckIn } from "@/components/focus/habits";
import { useUndoToast } from "@/components/undo-toast";
import { useFocusMaybe } from "@/lib/focus";
import { HABITS_IN_TODAY, useDeviceFlag } from "@/lib/device-flag";
import { checkMap, fmtAmount, isDone, isScheduled, weekFull, type Habit } from "@/lib/habits-math";
import { todayISO } from "@/lib/dates";

export function HabitsToday() {
  const focus = useFocusMaybe();
  const [on] = useDeviceFlag(HABITS_IN_TODAY, true);
  if (!focus?.ready || !on) return null;
  return <HabitsTodayList />;
}

function HabitsTodayList() {
  const focus = useFocusMaybe()!;
  const [ask, setAsk] = useState<{ habit: Habit; day: string } | null>(null);
  const [toast, showToast] = useUndoToast("bottom-[calc(var(--tabbar)+5.5rem)] md:bottom-6 lg:bottom-[68px]");
  const checkIn = useCheckIn(showToast, (habit, day) => setAsk({ habit, day }));
  const today = todayISO();
  const map = useMemo(() => checkMap(focus.checks), [focus.checks]);
  const due = focus.habits.filter((h) => !h.archived_at && isScheduled(h, today) && (isDone(map, h.id, today) || !weekFull(h, map, today)));
  if (!due.length) return null;
  const left = due.filter((h) => !isDone(map, h.id, today)).length;
  return (
    <section aria-label="Today's habits">
      <GroupLabel label={`Habits · ${left ? `${left} left` : "all done"}`} right={<Link href="/habits" className="text-[14px] font-semibold text-accent">Habits ›</Link>} />
      <div className="flex flex-col">
        {due.map((h) => {
          const c = map.get(`${h.id}|${today}`);
          return (
            <div key={h.id} className="flex h-11 items-center gap-[9px] rounded-sm px-1 lg:h-[35px]">
              <span className="flex w-5 shrink-0 justify-center">
                <DayDot habit={h} day={today} today={today} map={map} size={19} onClick={() => checkIn(h, today)} />
              </span>
              <Link href={`/habits?h=${h.id}`} className="flex min-w-0 flex-1 items-center gap-2">
                <HabitIcon habit={h} size={16} />
                <span className={`min-w-0 truncate text-[17px] lg:text-[18px] ${isDone(map, h.id, today) ? "text-muted line-through" : ""}`}>{h.name}</span>
                {h.goal_kind === "amount" && (
                  <span className="shrink-0 text-[13px] text-muted">
                    {fmtAmount(c?.amount ?? 0)}/{fmtAmount(h.goal_amount)} {h.goal_unit}
                  </span>
                )}
              </Link>
            </div>
          );
        })}
      </div>
      {ask && <AmountDialog habit={ask.habit} day={ask.day} onClose={() => setAsk(null)} onToast={showToast} />}
      {toast}
    </section>
  );
}

/** The habits on a coming day, for Upcoming's next 7 days (quiet, not checkable yet). */
export function useHabitsOn() {
  const focus = useFocusMaybe();
  const [on] = useDeviceFlag(HABITS_IN_TODAY, true);
  return (day: string) => (focus?.ready && on ? focus.habits.filter((h) => !h.archived_at && isScheduled(h, day) && h.frequency !== "weekly") : []);
}
