"use client";

// Work mode's Weekly Review (`/work?l=review`; design/Weekly Review, approved 2026-10-13, with
// Work's own steps): the Work Inbox, late and due-soon cards, cards waiting on someone, cards
// with no next step, and Someday (Backlog), with the same header, ring, "This week" numbers
// and Looking ahead as Personal's (components/review-parts.tsx). No Upkeep or spending here.

import { useRouter } from "next/navigation";
import { daysFromToday, shortDate, addDays } from "@/lib/dates";
import { stepsOf, useWorkBoard, type WorkCard, type WorkStatus } from "@/lib/work-board";
import { ChevronRight } from "@/components/icons";
import {
  FinishButton,
  LookingAhead,
  ProgressRing,
  ReviewHeader,
  ReviewLayout,
  ReviewStep,
  StatList,
  StatStrip,
  reviewChip,
  reviewMore,
  reviewRow,
  todayISO,
  useReviewMemory,
  type AheadRow,
  type Stat,
} from "@/components/review-parts";
import { OwnerAvatar } from "./work-bits";

const open = (c: WorkCard) => !c.archived_at && c.status !== "done";

export function WorkWeeklyReview({ onOpen, onToast }: { onOpen: (id: string) => void; onToast: (label: string, undo: () => void) => void }) {
  const router = useRouter();
  const onOpenList = (l: "inbox" | "someday") => router.push(`/work?l=${l}`);
  const { cards, items, people, inbox, extrasReady, actions } = useWorkBoard();
  const memory = useReviewMemory("work");
  const today = todayISO();
  const weekAgo = addDays(today, -7);
  const live = cards.filter(open);
  const late = live.filter((c) => c.due_date && c.due_date < today);
  const soon = live.filter((c) => c.due_date && c.due_date >= today && daysFromToday(c.due_date) < 7);
  const waiting = live.filter((c) => c.status === "waiting");
  const someday = live.filter((c) => c.status === "backlog");
  const stuck = live.filter((c) => (c.status === "todo" || c.status === "doing") && !stepsOf(items, c.id).some((s) => !s.done));
  const finished = cards.filter((c) => c.status === "done" && c.completed_at && c.completed_at.slice(0, 10) > weekAgo);
  const ahead = live
    .filter((c) => c.due_date && daysFromToday(c.due_date) >= 7 && daysFromToday(c.due_date) <= 21)
    .sort((a, b) => a.due_date!.localeCompare(b.due_date!));
  const ownerOf = (c: WorkCard) => people.find((p) => p.id === c.owner_id);

  const moveTo = (c: WorkCard, status: WorkStatus, label: string) => {
    actions.moveCard(c.id, status);
    onToast(`${c.title} moved to ${label}`, () => actions.moveCard(c.id, c.status));
  };
  const cardRow = (c: WorkCard, right: React.ReactNode) => (
    <div key={c.id} className={`${reviewRow} min-h-12`}>
      <button type="button" onClick={() => onOpen(c.id)} className="min-w-0 flex-1 truncate text-left text-[15px] capitalize">
        {c.title}
      </button>
      {right}
    </div>
  );

  type Step = { id: string; auto: boolean; node: (i: number, done: boolean) => React.ReactNode };
  const steps: Step[] = [];
  if (extrasReady)
    steps.push({
      id: "inbox",
      auto: inbox.length === 0,
      node: (i, done) => (
        <ReviewStep key="inbox" index={i} icon="inbox" tone="blue" done={done} auto={inbox.length === 0} onToggle={() => memory.toggleLooked("inbox")}
          title={inbox.length ? `Clear the Work Inbox (${inbox.length})` : "Work Inbox is clear"}
          sub={inbox.length ? "File or toss what came in" : "Nothing waiting to be filed"}
        >
          {inbox.length > 0 && (
            <div className="py-2.5">
              <button type="button" onClick={() => onOpenList("inbox")} className="bg-accent hover:bg-accent-hover text-accent-ink min-h-9 rounded-md px-4 text-[14px] font-semibold">Open Inbox</button>
            </div>
          )}
        </ReviewStep>
      ),
    });
  steps.push({
    id: "late",
    auto: late.length === 0,
    node: (i, done) => (
      <ReviewStep key="late" index={i} icon="clock" tone="red" done={done} auto={late.length === 0} onToggle={() => memory.toggleLooked("late")}
        title={late.length ? `Late cards (${late.length})` : "No late cards"}
        sub={soon.length ? `${soon.length} due this week` : late.length ? "Pick a new date or finish them" : "Everything's on schedule"}
        subTone={late.length ? "red" : undefined}
      >
        {late.length + soon.length > 0 && (
          <div>
            {[...late, ...soon].map((c) =>
              cardRow(
                c,
                <>
                  <span className={`text-[13px] font-semibold ${c.due_date! < today ? "text-err" : "text-warn"}`}>
                    {c.due_date! < today ? `${-daysFromToday(c.due_date!)}d late` : shortDate(c.due_date!)}
                  </span>
                  <ChevronRight className="size-4 text-muted" />
                </>,
              ),
            )}
          </div>
        )}
      </ReviewStep>
    ),
  });
  steps.push({
    id: "waiting",
    auto: waiting.length === 0,
    node: (i, done) => (
      <ReviewStep key="waiting" index={i} icon="hourglass" tone="teal" done={done} auto={waiting.length === 0} onToggle={() => memory.toggleLooked("waiting")}
        title={waiting.length ? "Waiting on others" : "Nothing waiting on others"}
        sub={waiting.length ? `${waiting.length} card${waiting.length === 1 ? "" : "s"} · follow up or move them on` : undefined}
      >
        {waiting.length > 0 && (
          <div>
            {waiting.map((c) => {
              const owner = ownerOf(c);
              return cardRow(
                c,
                <>
                  {owner && (
                    <span className="flex shrink-0 items-center gap-1.5 text-[13px] text-muted">
                      <OwnerAvatar person={owner} />
                      {owner.name}
                    </span>
                  )}
                  <button type="button" onClick={() => moveTo(c, "doing", "Doing")} className={reviewChip}>Back to Doing</button>
                </>,
              );
            })}
          </div>
        )}
      </ReviewStep>
    ),
  });
  steps.push({
    id: "next",
    auto: stuck.length === 0,
    node: (i, done) => (
      <ReviewStep key="next" index={i} icon="arrow" tone="purple" done={done} auto={stuck.length === 0} onToggle={() => memory.toggleLooked("next")}
        title={stuck.length ? "Give these a next step" : "Every card has a next step"}
        sub={stuck.length ? `${stuck.length} active card${stuck.length === 1 ? " has" : "s have"} no open steps` : undefined}
      >
        {stuck.length > 0 && (
          <div>
            {stuck.map((c) =>
              cardRow(
                c,
                <>
                  <button type="button" onClick={() => onOpen(c.id)} className={reviewChip}>+ Step</button>
                  <button type="button" onClick={() => moveTo(c, "backlog", "Someday")} className={reviewChip}>Someday</button>
                </>,
              ),
            )}
          </div>
        )}
      </ReviewStep>
    ),
  });
  steps.push({
    id: "someday",
    auto: someday.length === 0,
    node: (i, done) => (
      <ReviewStep key="someday" index={i} icon="box" tone="tan" done={done} auto={someday.length === 0} onToggle={() => memory.toggleLooked("someday")}
        title="Anything ready to start?"
        sub={someday.length ? `${someday.length} card${someday.length === 1 ? "" : "s"} in Someday` : "Someday is empty"}
      >
        {someday.length > 0 && (
          <div>
            {someday.slice(0, 3).map((c) =>
              cardRow(c, <button type="button" onClick={() => moveTo(c, "todo", "Up Next")} className={reviewChip}>→ Up Next</button>),
            )}
            {someday.length > 3 && (
              <button type="button" onClick={() => onOpenList("someday")} className={reviewMore}>See all {someday.length}</button>
            )}
          </div>
        )}
      </ReviewStep>
    ),
  });

  const doneOf = (s: Step) => s.auto || memory.looked.includes(s.id);
  const doneCount = steps.filter(doneOf).length;
  const stats: Stat[] = [
    { label: "Finished", value: String(finished.length), tone: "green" },
    { label: "Late", value: String(late.length), tone: late.length ? "red" : undefined },
    { label: "Due soon", value: String(soon.length), tone: "amber" },
    { label: "Waiting", value: String(waiting.length) },
  ];
  const aheadRows: AheadRow[] = ahead.map((c) => {
    const owner = ownerOf(c);
    return { id: c.id, date: c.due_date!, title: c.title, onOpen: () => onOpen(c.id), badge: owner ? <OwnerAvatar person={owner} /> : undefined };
  });
  const finish = () => {
    memory.finish();
    onToast("Weekly Review finished", () => {});
  };

  return (
    <div className="">
      <ReviewHeader week={memory.week} last={memory.last} done={doneCount} total={steps.length} onFinish={finish} finishedToday={memory.last === today} />
      <div className="mt-3.5">
        <StatStrip stats={stats} />
      </div>
      <ReviewLayout
        steps={
          <>
            {steps.map((s, i) => s.node(i + 1, doneOf(s)))}
            <div className="lg:hidden">
              <LookingAhead rows={aheadRows} phone />
            </div>
            <FinishButton left={steps.length - doneCount} onFinish={finish} finishedToday={memory.last === today} />
          </>
        }
        side={
          <>
            <div className="bg-surface/30 border border-line-soft rounded-lg flex items-center gap-4 p-4">
              <ProgressRing done={doneCount} total={steps.length} size={76} />
              <div>
                <div className="text-[16px] font-semibold">
                  {steps.length - doneCount ? `${steps.length - doneCount} step${steps.length - doneCount === 1 ? "" : "s"} left` : "Every step is done"}
                </div>
                <div className="text-[13px] text-muted">Tap a step&apos;s number once you&apos;ve looked at it.</div>
              </div>
            </div>
            <StatList stats={stats} />
            <LookingAhead rows={aheadRows} phone={false} />
          </>
        }
      />
    </div>
  );
}
