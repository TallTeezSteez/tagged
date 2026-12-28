"use client";

// A project as a page, laid out like a Things project: the pie and
// title with the ⋯ beside it (on a phone the ⋯ sits by the back pill) and the notes right
// under the title in gray. Nothing else sits up top: When, due date, repeat and categories
// show as one quiet line only once set, and everything else (Status, Assign, Priority, Add
// Step, Money, Link, Photo, File, History, Share…) is in the ⋯, grouped like Things' project
// menu. Then the steps as plain rows. Budget, To buy, Linked and Photos and files show only
// once they have something. One column on a computer too, with no back pill (the menu is there).
// Only in the Lists layout; the Board layout keeps the A4 card window. Money screens are
// ?v=expenses, ?v=add (&e= to edit) and ?v=scan. Step pages still open on top.
import { P1, P2 } from "@/lib/people";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useContext, useEffect, useRef, useState } from "react";
import { BoardBackdrop } from "@/components/board-background";
import { CardHistory } from "@/components/card-history";
import { useTemplates } from "@/lib/templates";
import { ProjectComments } from "@/components/project/comments";
import { DatePicker, applyDate, dateValueOf } from "@/components/project/date-picker";
import { FolderSheet } from "@/components/folder-sheet";
import { FormattedNotes } from "@/components/formatted-notes";
import { projectsQuery } from "@/components/back-link";
import { AddFileButton } from "@/components/card/files";
import { LinkCardSheet, LinkSheet, REASONS, type LinkKind } from "@/components/card/linked";
import { RepeatIcon, RepeatSheet, repeatLabel } from "@/components/card/repeat";
import { ArchiveIcon, DocIcon, DriveIcon, RestoreIcon, TrashIcon } from "@/components/icons";
import { areaColor, BackPill, Pie } from "@/components/ios";
import { AddPhotoButton, PhotoViewer, usePhotoUrls } from "@/components/photos";
import { Sheet } from "@/components/sheet";
import { useUndoToast } from "@/components/undo-toast";
import { useIsDesktop } from "@/components/card/window";
import { shortDate, shortTimestamp } from "@/lib/dates";
import { fileBadge, fileSize } from "@/lib/files";
import { money, parseLink, parsePrice } from "@/lib/shopping";
import { attachmentsFor, checklistFor, photosFor, shoppingFor, stepsFor, useStore } from "@/lib/store";
import { byPriorityThenPosition, personName, statusLabel, type Card, type Item, type PhotoOwner, type Status } from "@/lib/types";
import { HOME_INFO_COLOR, HomeInfoEditor, HomeInfoGlyph, HomeInfoPicker } from "@/components/home-info";
import { IosChecklist } from "./ios-checklist";
import { ChecklistPickBar } from "./checklist-pick";
import { AddExpenseView, BudgetCard, BudgetSheet, ExpensesView, ScanReceiptView, useProjectMoney } from "./money";
import { PopMenu } from "./pop-menu";
import { LockGlyph } from "./private-mark";
import { reminderTime, StarGlyph, WhenSheet, whenLabel } from "./when";
import { CategoriesSheet, CategoryGlyph, categoriesOf } from "./categories";
import { rememberRecent } from "@/lib/recent";
import { DeskToolbar } from "@/components/desk-toolbar";
import { InPane } from "@/lib/in-pane";
import { CalendarGlyph, CameraGlyph, ClipGlyph, FlagGlyph, LinkGlyph, ListGlyph, MoneyGlyph } from "./things-icons";

function MenuCheck() {
  return (
    <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="12" cy="12" r="9" />
      <path d="M8 12.5l2.8 2.8L16.5 9.5" />
    </svg>
  );
}

function MenuArrow() {
  return (
    <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 12h15M13 6l6 6-6 6" />
    </svg>
  );
}

function MenuStatus() {
  return (
    <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="3.5" y="4" width="4.5" height="16" rx="1.5" />
      <rect x="9.75" y="4" width="4.5" height="11" rx="1.5" />
      <rect x="16" y="4" width="4.5" height="7" rx="1.5" />
    </svg>
  );
}

function MenuPerson() {
  return (
    <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5 20c.8-3.5 3.6-5.5 7-5.5s6.2 2 7 5.5" />
    </svg>
  );
}

function MenuPriority() {
  return (
    <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 20V5M6 11l6-6 6 6" />
    </svg>
  );
}

function MenuShare() {
  return (
    <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 15V3.5M8 7.5l4-4 4 4M6 11H5v9.5h14V11h-1" />
    </svg>
  );
}

function MenuClock() {
  return (
    <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}

function MenuFlag() {
  return (
    <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M5.5 21V4M5.5 4.5h12l-2.5 4 2.5 4h-12" />
    </svg>
  );
}

const STATUSES: Status[] = ["someday", "todo", "doing", "on_hold", "done"];

/** Where "back" goes from a project: the list it was opened from, and that list's name. */
function useBack(card: Card | undefined) {
  const { folders } = useStore();
  const q = new URLSearchParams(projectsQuery());
  const l = q.get("l");
  const f = q.get("f");
  const names: Record<string, string> = {
    all: "All projects",
    inbox: "Inbox",
    today: "Today",
    upcoming: "Upcoming",
    anytime: "Anytime",
    someday: "Someday",
    logbook: "Logbook",
    review: "Review",
    spending: "Spending",
  };
  const qs = q.toString();
  if (l || f) {
    const label = l && l !== "area" ? names[l] ?? "Tagged" : folders.find((x) => x.id === f)?.name ?? "Tagged";
    return { href: `/projects?${qs}`, label };
  }
  // Opened straight from a link: back to its Area.
  const folder = folders.find((x) => x.id === card?.folder_id);
  return folder ? { href: `/projects?l=area&f=${folder.id}`, label: folder.name } : { href: `/projects${qs ? `?${qs}` : ""}`, label: "Tagged" };
}

export function ProjectPage({ cardId }: { cardId: string }) {
  const { cards, loading } = useStore();
  const params = useSearchParams();
  const router = useRouter();
  const card = cards.find((c) => c.id === cardId);
  const back = useBack(card);
  const v = params.get("v");
  const projectHref = `/projects/${cardId}`;
  // Quick Find's Recent: projects opened.
  useEffect(() => {
    if (card) rememberRecent({ kind: "project", id: card.id });
  }, [card?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!card)
    return (
      <Frame>
        <div className="flex h-11 items-center">
          <BackPill href={back.href} label={back.label} keep />
        </div>
        <p className="mt-10 text-center text-muted">{loading ? "Loading…" : "This project was deleted."}</p>
      </Frame>
    );

  // `from`: "expenses", or "step-<id>" when the step page's Expense opened it.
  const from = params.get("from") ?? "";
  const leave = () =>
    router.push(
      from === "expenses" ? `${projectHref}?v=expenses` : from.startsWith("step-") ? `${projectHref}/steps/${from.slice(5)}` : projectHref,
    );
  if (v === "add")
    return <AddExpenseView key={params.get("e") ?? "new"} card={card} expenseId={params.get("e")} onDone={leave} startNote={params.get("note") ?? ""} />;
  if (v === "scan") return <ScanReceiptView card={card} onDone={leave} />;
  if (v === "expenses")
    return (
      <Frame>
        <div className="mb-1 flex h-11 items-center">
          <BackPill href={projectHref} label={card.title} keep />
        </div>
        <ExpensesView card={card} />
      </Frame>
    );
  return <ProjectMain key={card.id} card={card} back={back} />;
}

export function Frame({ children, wide = false }: { children: React.ReactNode; wide?: boolean }) {
  // In the list's side pane (two panes, list-pane.tsx) the page sits on the list's own ground.
  const pane = useContext(InPane);
  if (pane) return <main className="w-full min-w-0 px-8 pt-8 pb-24">{children}</main>;
  return (
    <BoardBackdrop board="projects"className="min-h-[calc(100dvh-env(safe-area-inset-top))] min-w-0 flex-1">
      <main
        className={`mx-auto w-full min-w-0 px-4 pt-3 pb-36 md:px-6 lg:pb-24 ${
          // Wide (a computer): the same page width, padding and top as the Lists pages, so an
          // Area page and a project page line up.
          wide ? "max-w-[1320px] md:pt-8 lg:pr-12 lg:pl-[102px]" : "max-w-[640px] md:pt-8"
        }`}
      >
        {children}
      </main>
    </BoardBackdrop>
  );
}

function ProjectMain({ card, back }: { card: Card; back: { href: string; label: string } }) {
  const desktop = useIsDesktop();
  const inPane = useContext(InPane);
  const router = useRouter();
  const { cards, folders, items, shopping, shoppingReady, expensesReady, cardLinks, cardLinksReady, homeInfo, cardHomeInfo, homeInfoReady, categories, cardCategories, categoriesReady, photos, attachments, privateReady, mine, actions } = useStore();
  const projectMoney = useProjectMoney(card);
  const [sheet, setSheet] = useState<
    | "folder"
    | LinkKind
    | "repeat"
    | "due"
    | "step"
    | "heading"
    | "buy"
    | "link-card"
    | "home-info"
    | "when"
    | "categories"
    | "budget"
    | "history"
    | "status"
    | "person"
    | "priority"
    | "money"
    | "links"
    | null
  >(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const photoRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLDivElement>(null);
  const [editBuy, setEditBuy] = useState<string | null>(null);
  const [openInfo, setOpenInfo] = useState<string | null>(null);
  const [stuck, setStuck] = useState(false);
  // Picking steps (swipe a step left, or ⋯ → Select steps): the picked step ids, or null.
  const [picked, setPicked] = useState<string[] | null>(null);
  const templates = useTemplates();
  const [toast, showToast] = useUndoToast(desktop ? "bottom-[68px]" : "bottom-[calc(max(1.5rem,env(safe-area-inset-bottom))+4.75rem)]", "z-[60]", true);
  const titleRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onScroll = () => {
      const r = titleRef.current?.getBoundingClientRect();
      setStuck(!!r && r.bottom < 40);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const folder = folders.find((f) => f.id === card.folder_id);
  const update = (patch: Parameters<typeof actions.updateCard>[1]) => actions.updateCard(card.id, patch);
  const steps = stepsFor(items, card.id).sort((a, b) => a.position - b.position);
  const list = expensesReady ? checklistFor(items, card.id) : steps;
  const done = steps.filter((s) => s.done).length;
  const fraction = card.status === "done" ? 1 : steps.length ? done / steps.length : 0;
  const late = !!card.due_date && card.status !== "done" && card.due_date < new Date().toISOString().slice(0, 10);

  function move(to: Status) {
    const from = card.status;
    if (from === to) return;
    const column = cards.filter((c) => c.status === from && !c.archived_at).sort(byPriorityThenPosition);
    const after = column[column.findIndex((c) => c.id === card.id) + 1]?.id ?? null;
    actions.moveCard(card.id, to);
    showToast(`Moved to ${statusLabel(to)}`, () => actions.moveCard(card.id, from, after));
  }
  function toggleStep(s: Item) {
    actions.updateItem(s.id, { done: !s.done });
    if (!s.done) showToast(`Checked off “${s.title}”`, () => actions.updateItem(s.id, { done: false }));
  }
  // Things' quiet chips: plain gray text that gets a soft background on hover.
  const chip = "flex h-7 shrink-0 items-center rounded-pill px-2 text-[13px] text-muted hover:bg-surface";
  const cardCats = categoriesOf(card.id, categories, cardCategories);
  const prio = card.priority;

  const personLabel = card.assignee ? (card.assignee === "both" ? "Both" : personName(card.assignee)) : "Nobody";
  const prioLabel = prio === "high" ? "High" : prio === "medium" ? "Medium" : prio === "low" ? "Low" : "None";
  const clickHidden = (el: HTMLDivElement | null) => el?.querySelector("button")?.click();
  const notesRef = useRef<HTMLDivElement>(null);
  // The right-click menu on empty space (row-menu.tsx) asks this project to do something.
  useEffect(() => {
    const onAction = (e: Event) => {
      const { id, action } = (e as CustomEvent<{ id: string; action: string }>).detail ?? {};
      if (id !== card.id) return;
      if (action === "photo") clickHidden(photoRef.current);
      else if (action === "file") clickHidden(fileRef.current);
      else if (action === "notes") notesRef.current?.querySelector<HTMLElement>('[role="button"]')?.click();
      else if (action === "expense") router.push(`/projects/${card.id}?v=add`);
      else if (action === "select") setPicked([]);
      else setSheet(action as typeof sheet);
    };
    window.addEventListener("tagged:project-action", onAction);
    return () => window.removeEventListener("tagged:project-action", onAction);
  }, [card.id, router]);
  // Private (the private_projects migration): only the person who turns it on sees the project.
  function togglePrivate() {
    const was = card.private_to ?? null;
    const next = was ? null : mine.user_id;
    if (!was && !next) return;
    actions.updateCard(card.id, { private_to: next });
    showToast(next ? "Private: only you see this now" : "Shared again", () => actions.updateCard(card.id, { private_to: was }));
  }

  const more = (
    <PopMenu
      label="More"
      align={desktop ? "left" : "right"}
      dense
      buttonClassName={
        desktop
          ? "mt-1 flex h-9 w-11 shrink-0 items-center justify-center rounded-md text-muted hover:bg-surface aria-expanded:bg-surface"
          : "flex size-9 shrink-0 items-center justify-center rounded-pill bg-surface text-accent"
      }
      items={[
        // Things' project menu first (Complete, When, Categories, Due Date; Move, Repeat), then
        // what Tagged has that Things doesn't, then the rest.
        ...(card.status !== "done" ? [{ label: "Complete Project", icon: <MenuCheck />, onClick: () => move("done") }] : []),
        ...("when_on" in card && card.status !== "done" ? [{ label: "When", icon: <CalendarGlyph />, onClick: () => setSheet("when") }] : []),
        ...(categoriesReady ? [{ label: cardCats.length ? "Categories" : "Add Categories", icon: <CategoryGlyph />, onClick: () => setSheet("categories") }] : []),
        { label: card.due_date ? "Change Due Date" : "Add Due Date", icon: <FlagGlyph />, onClick: () => setSheet("due") },
        { label: "Move", hint: folder?.name ?? "No Area", divider: true, icon: <MenuArrow />, onClick: () => setSheet("folder") },
        ...("repeat_count" in card ? [{ label: "Repeat…", icon: <RepeatIcon />, onClick: () => setSheet("repeat") }] : []),
        { label: "Status", hint: statusLabel(card.status), icon: <MenuStatus />, onClick: () => setSheet("status") },
        { label: "Assign", hint: personLabel, icon: <MenuPerson />, onClick: () => setSheet("person") },
        ...(privateReady ? [{ label: "Private", hint: card.private_to ? "Only you" : "Off", icon: <LockGlyph className="size-[18px]" />, onClick: togglePrivate }] : []),
        { label: "Priority", hint: prioLabel, icon: <MenuPriority />, onClick: () => setSheet("priority") },
        { label: "Add Step", divider: true, icon: <ListGlyph />, onClick: () => setSheet("step") },
        ...(expensesReady ? [{ label: "Money", hint: projectMoney.budget !== null ? `${money(projectMoney.budget)} budget` : undefined, icon: <MoneyGlyph />, onClick: () => setSheet("money") }] : []),
        { label: "Link…", icon: <LinkGlyph />, onClick: () => setSheet("links") },
        { label: "Add Photo", icon: <CameraGlyph />, onClick: () => clickHidden(photoRef.current) },
        { label: "Add File", icon: <ClipGlyph />, onClick: () => clickHidden(fileRef.current) },
        ...(steps.length ? [{ label: "Select Steps", icon: <MenuCheck />, onClick: () => setPicked([]) }] : []),
        { label: "History", divider: true, icon: <MenuClock />, onClick: () => setSheet("history") },
        ...(templates.ready
          ? [
              {
                label: "Save as Template",
                icon: <ListGlyph />,
                onClick: () =>
                  void templates
                    .saveFrom(card, items)
                    .then((ok) => showToast(ok ? `Saved "${card.title}" as a template (+ New → New from Template)` : "Couldn't save the template", () => {})),
              },
            ]
          : []),
        card.archived_at
          ? { label: "Restore Project", icon: <RestoreIcon />, onClick: () => actions.restoreCard(card.id) }
          : {
              label: "Archive Project",
              icon: <ArchiveIcon />,
              onClick: () => {
                actions.archiveCard(card.id);
                router.push(back.href);
              },
            },
        {
          label: "Delete Project",
          icon: <TrashIcon />,
          onClick: () => {
            if (!confirm(`Delete "${card.title}"? Its steps, photos, and files go too. This can't be undone.`)) return;
            actions.deleteCard(card.id);
            router.push(back.href);
          },
        },
        { label: "Share…", icon: <MenuShare />, onClick: share },
      ]}
    >
      <svg width={desktop ? 24 : 16} height={desktop ? 6 : 4} viewBox="0 0 20 6" fill="currentColor" aria-hidden>
        <circle cx="3" cy="3" r="2.4" />
        <circle cx="10" cy="3" r="2.4" />
        <circle cx="17" cy="3" r="2.4" />
      </svg>
    </PopMenu>
  );

  // The phone's share sheet (or copied): the title, notes and open steps.
  async function share() {
    const text = [card.title, card.notes.trim(), ...steps.filter((x) => !x.done).map((x) => `☐ ${x.title}`)].filter(Boolean).join("\n");
    try {
      if (navigator.share) await navigator.share({ title: card.title, text });
      else {
        await navigator.clipboard.writeText(text);
        showToast("Copied", () => {});
      }
    } catch {
      // Closed the share sheet.
    }
  }

  const meta = [
    card.private_to && (
      <button key="private" type="button" onClick={togglePrivate} className={`${chip} gap-1 font-semibold`} title="Only you see this project. Tap to share it again.">
        <LockGlyph /> Private
      </button>
    ),
    !desktop && "when_on" in card && card.status !== "done" && card.when_on && (
      <button
        key="when"
        type="button"
        onClick={() => setSheet("when")}
        className={`${chip} gap-1 font-semibold ${whenLabel(card) === "Today" ? "text-yellow" : whenLabel(card) === "This Evening" ? "text-lavender" : ""}`}
      >
        <StarGlyph className="size-3.5" /> {whenLabel(card) ?? "When"}
        {card.remind_at && ` · ${reminderTime(card.remind_at)}`}
      </button>
    ),
    card.due_date && (
      <button key="due" type="button" onClick={() => setSheet("due")} className={`${chip} gap-1 ${late ? "font-semibold text-err" : "font-semibold"}`}>
        <MenuFlag /> {dueText(card)}
        {late ? " · late" : ""}
      </button>
    ),
    card.repeat_count && card.repeat_unit && (
      <button key="repeat" type="button" onClick={() => setSheet("repeat")} className={`${chip} gap-1 font-semibold`}>
        <RepeatIcon className="size-3.5" /> {repeatLabel(card.repeat_count, card.repeat_unit)}
      </button>
    ),
    categoriesReady && cardCats.length > 0 && (
      <button key="cats" type="button" onClick={() => setSheet("categories")} className={`${chip} gap-1 font-semibold`}>
        <CategoryGlyph className="size-3.5" />
        {cardCats.map((c) => c.name).join(", ")}
      </button>
    ),
  ].filter(Boolean);

  const head = (
    <>
      {/* The round ‹ back to where you came from (its Area, or a list), on a computer too; a
          computer also shows the Area's name next to it. */}
      {/* The round ‹ back, in the same spot as on an Area page (on a computer the ⋯ sits by the title). */}
      {/* On a computer the ‹ hides and the ⋯ sits by the title, so the title starts at the top,
          like Things. */}
      <div className="mb-2 flex h-11 items-center gap-2.5 lg:hidden">
        <BackPill href={back.href} label={back.label} />
        <span className="flex-1" />
        {!desktop && more}
      </div>
      {card.archived_at && (
        <div className="bg-surface/30 border border-line-soft rounded-lg mt-2 flex items-center gap-3 py-1.5 pr-1.5 pl-3.5">
          <span className="flex-1 text-[15px] text-muted">This project is archived.</span>
          <button type="button" onClick={() => actions.restoreCard(card.id)} className="h-9 rounded-pill bg-well px-3.5 text-[14px] font-semibold text-accent">
            Restore
          </button>
        </div>
      )}
      <div ref={titleRef} className="flex items-start gap-2.5 px-1 lg:gap-2">
        {/* The pie is the project's check box, like Things: tap to complete it (Undo), tap a
            done one to bring it back to Up Next. */}
        <button
          type="button"
          aria-label={card.status === "done" ? `Mark ${card.title} not done` : `Complete ${card.title}`}
          aria-pressed={card.status === "done"}
          title={card.status === "done" ? "Mark not done" : "Complete project"}
          onClick={() => move(card.status === "done" ? "todo" : "done")}
          className={`relative flex shrink-0 justify-center rounded-pill transition-transform before:absolute before:-inset-2 before:content-[''] hover:scale-105 active:scale-95 mt-[5px] w-8 lg:mt-[7px] lg:w-7`}
        >
          {card.status === "done" ? (
            <span className="flex items-center justify-center rounded-pill bg-ok" style={{ width: desktop ? 28 : 26, height: desktop ? 28 : 26 }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--accent-ink)" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M5 12.5l4.5 4.5L19 7.5" />
              </svg>
            </span>
          ) : (
            <Pie fraction={fraction} late={late} size={desktop ? 28 : 26} />
          )}
        </button>
        <EditableTitle value={card.title} onSave={(title) => update({ title })} big={desktop} grow={!desktop} />
        {desktop && more}
      </div>
      {/* On a computer, like Things: the When day in its own row between two hairlines right
          under the title (tap it to change it), then Notes lined up with the circle. */}
      {desktop && "when_on" in card && card.status !== "done" && card.when_on && (
        <button
          type="button"
          onClick={() => setSheet("when")}
          className="mt-2.5 ml-1 flex h-[35px] w-[calc(100%-4px)] items-center gap-2 border-y border-line-soft text-left text-[18px] font-medium"
        >
          <StarGlyph
            className={`size-[24px] -ml-0.5 shrink-0 ${whenLabel(card) === "Today" ? "text-yellow" : whenLabel(card) === "This Evening" ? "text-lavender" : "text-muted"}`}
          />
          <span className="on-bg">{whenLabel(card) ?? "When"}</span>
          {card.remind_at && <span className="text-muted">· {reminderTime(card.remind_at)}</span>}
        </button>
      )}
      {/* Notes right under the title, lined up with it, like Things. */}
      <div ref={notesRef} className="pl-[46px] lg:pl-1">
        <FormattedNotes
          ariaLabel="Notes"
          value={card.notes}
          placeholder="Notes"
          onSave={(notes) => update({ notes })}
          className="on-bg mt-1 min-h-6 text-[16px] leading-[22px] lg:mt-2 lg:text-[17px] lg:leading-6"
        />
        {/* Only what's set, quietly, like Things' tags and deadline. Everything else is in the ⋯. */}
        {meta.length > 0 && <div className="mt-1.5 -ml-2 flex flex-wrap gap-0.5">{meta}</div>}
        {/* The ⋯'s Add Photo and Add File press these. */}
        <div ref={photoRef} className="hidden">
          <AddPhotoButton owner={{ card_id: card.id }} className="">
            Add photo
          </AddPhotoButton>
        </div>
        <div ref={fileRef} className="hidden">
          <AddFileButton owner={{ card_id: card.id }} onError={setFileError} className="">
            Add file
          </AddFileButton>
        </div>
      </div>
    </>
  );

  const toBuy = shoppingReady ? shoppingFor(shopping, card.id).filter((i) => !i.bought).sort((a, b) => a.position - b.position) : [];
  const shoppingRows = toBuy.length > 0 && (
    <>
      <div className="flex items-baseline gap-2 px-1.5 pt-3.5 pb-1.5">
        <span className="flex-1 text-[15px] font-semibold">To buy</span>
        <span className="text-[13px] text-muted">
          {toBuy.length} · {money(toBuy.reduce((n, i) => n + (i.price ?? 0), 0))}
        </span>
      </div>
      <section className="bg-surface/30 border border-line-soft rounded-lg divide-y divide-line-soft overflow-hidden">
        {toBuy.map((i) => (
          <div key={i.id} className="flex min-h-[46px] items-center gap-3 px-3.5">
            <button
              type="button"
              aria-label={`Mark ${i.title} bought`}
              onClick={() => {
                actions.updateShoppingItem(i.id, { bought: true });
                showToast(`Bought “${i.title}”`, () => actions.updateShoppingItem(i.id, { bought: false }));
              }}
              className="flex min-w-0 flex-1 items-center gap-3 text-left"
            >
              <span className="flex size-7 shrink-0 items-center justify-center rounded-pill bg-warn-soft text-warn" aria-hidden>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 4h2.5l2.2 11h10.6L20.5 8H6.7" />
                  <circle cx="9" cy="19.5" r="1.4" />
                  <circle cx="17" cy="19.5" r="1.4" />
                </svg>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[16px] lg:text-[15px]">{i.title}</span>
                <span className="block text-[12px] font-semibold text-warn">On the shopping list</span>
              </span>
            </button>
            {i.link && (
              <a href={i.link} target="_blank" rel="noopener noreferrer" className="text-[13px] font-semibold text-accent">
                Open
              </a>
            )}
            {i.price != null && <span className="text-[14px] font-semibold tabular-nums">{money(i.price)}</span>}
            <button
              type="button"
              aria-label={`Edit ${i.title}`}
              onClick={() => setEditBuy(i.id)}
              className="-mr-1.5 flex size-11 shrink-0 items-center justify-center text-muted"
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M4 20h4L19 9l-4-4L4 16v4Z" />
                <path d="m13.5 6.5 4 4" />
              </svg>
            </button>
          </div>
        ))}
      </section>
    </>
  );

  const checklist = (
    <div className="mt-6">
      <IosChecklist cardId={card.id} list={list} onToggle={toggleStep} desktop={desktop} onToast={showToast} picked={picked} onPick={setPicked} />
      {desktop && (
        <button type="button" onClick={() => setSheet("step")} className="mt-1 flex h-9 items-center gap-3 rounded-sm px-1 text-[15px] text-muted hover:text-accent">
          <span className="flex w-8 items-center justify-center text-[20px] leading-none">+</span>
          New step
        </button>
      )}
      {shoppingRows}
      {fileError && <p role="alert" className="mt-2 px-1 text-[14px] font-semibold text-err">{fileError}</p>}
    </div>
  );

  // ---------- Linked ----------
  const relations = cardLinksReady
    ? cardLinks
        .filter((l) => l.from_card === card.id || l.to_card === card.id)
        .map((l) => {
          const mine = l.from_card === card.id;
          const other = cards.find((c) => c.id === (mine ? l.to_card : l.from_card));
          const r = REASONS.find((x) => x.value === l.reason) ?? REASONS[0];
          return other ? { id: l.id, other, text: mine ? r.from : r.to } : null;
        })
        .filter((x): x is { id: string; other: Card; text: string } => !!x)
    : [];
  const linkIcon = (bg: string, glyph: React.ReactNode, size = 32) => (
    <span className="flex shrink-0 items-center justify-center rounded-md text-paper" style={{ width: size, height: size, background: bg }} aria-hidden>
      {glyph}
    </span>
  );
  const linkRows = [
    card.obsidian_url && (
      <a key="obs" href={card.obsidian_url} className="flex min-h-[52px] items-center gap-3 px-3.5">
        {linkIcon("var(--mauve)", <DocIcon className="size-4" />, desktop ? 26 : 32)}
        <span className="min-w-0 flex-1">
          <span className="block text-[16px] font-semibold lg:text-[15px]">Obsidian note</span>
          <span className="block truncate text-[13px] text-muted">Opens in Obsidian</span>
        </span>
        <span className="text-[14px] font-semibold text-accent">Open</span>
      </a>
    ),
    card.drive_url && (
      <a key="drive" href={card.drive_url} target="_blank" rel="noopener noreferrer" className="flex min-h-[52px] items-center gap-3 px-3.5">
        {linkIcon("var(--green)", <DriveIcon className="size-4" />, desktop ? 26 : 32)}
        <span className="min-w-0 flex-1">
          <span className="block text-[16px] font-semibold lg:text-[15px]">Google Drive</span>
          <span className="block truncate text-[13px] text-muted">Project folder</span>
        </span>
        <span className="text-[14px] font-semibold text-accent">Open</span>
      </a>
    ),
    ...cardHomeInfo
      .filter((l) => l.card_id === card.id)
      .map((l) => homeInfo.find((h) => h.id === l.home_info_id))
      .filter((h): h is NonNullable<typeof h> => !!h)
      .map((h) => (
        <div key={`hi-${h.id}`} className="flex min-h-[52px] items-center gap-3 pr-1.5 pl-3.5">
          <button type="button" onClick={() => setOpenInfo(h.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
            {linkIcon(HOME_INFO_COLOR, <HomeInfoGlyph />, desktop ? 26 : 32)}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[16px] font-semibold lg:text-[15px]">{h.name}</span>
              <span className="block truncate text-[13px] text-muted">
                Home Info
                {h.fields.find((f) => f.value.trim()) ? ` · ${h.fields.find((f) => f.value.trim())!.label} ${h.fields.find((f) => f.value.trim())!.value}` : ""}
              </span>
            </span>
            <span className="text-[14px] font-semibold text-accent">›</span>
          </button>
          <button
            type="button"
            aria-label={`Unlink ${h.name}`}
            onClick={() => actions.unlinkHomeInfo(card.id, h.id)}
            className="flex size-9 items-center justify-center rounded-pill text-muted"
          >
            ×
          </button>
        </div>
      )),
    ...relations.map((r) => (
      <div key={r.id} className="flex min-h-[52px] items-center gap-3 pr-1.5 pl-3.5">
        <Link href={`/projects/${r.other.id}`} className="flex min-w-0 flex-1 items-center gap-3">
          {linkIcon(
            areaColor(folders, r.other.folder_id),
            <svg width="17" height="17" viewBox="0 0 22 22" aria-hidden>
              <circle cx="11" cy="11" r="9.5" fill="none" stroke="var(--accent-ink)" strokeWidth="2" />
            </svg>,
            desktop ? 26 : 32,
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[16px] font-semibold lg:text-[15px] capitalize">{r.other.title}</span>
            <span className="block truncate text-[13px] text-muted">{r.text}</span>
          </span>
        </Link>
        <button
          type="button"
          aria-label={`Remove link to ${r.other.title}`}
          onClick={() => actions.removeCardLink(r.id)}
          className="flex size-9 items-center justify-center rounded-pill text-muted"
        >
          ×
        </button>
      </div>
    )),
  ].filter(Boolean);

  const linked = linkRows.length > 0 && (
    <section aria-label="Linked">
      <div className="flex items-baseline px-1.5 pt-[18px] pb-1.5">
        <span className="flex-1 text-[15px] font-semibold">Linked</span>
        <PopMenu
          label="Add a link"
          align="right"
          buttonClassName="text-[14px] font-semibold text-accent"
          items={[
            { label: card.obsidian_url ? "Change Obsidian link" : "Obsidian note", icon: <DocIcon />, onClick: () => setSheet("obsidian") },
            { label: card.drive_url ? "Change Drive link" : "Google Drive folder", icon: <DriveIcon />, onClick: () => setSheet("drive") },
            ...(cardLinksReady ? [{ label: "Another project", onClick: () => setSheet("link-card") }] : []),
            ...(homeInfoReady ? [{ label: "Home Info", onClick: () => setSheet("home-info") }] : []),
          ]}
        >
          + Link
        </PopMenu>
      </div>
      <section className="bg-surface/30 border border-line-soft rounded-lg divide-y divide-line-soft overflow-hidden">{linkRows}</section>
    </section>
  );

  const hasFiles = photosFor(photos, { card_id: card.id }).length > 0 || attachmentsFor(attachments, { card_id: card.id }).length > 0;
  const files = hasFiles && <PhotosAndFiles card={card} thumb={desktop ? 64 : 72} />;
  // Budget and expenses only once there's a budget or something spent.
  const budget = expensesReady && (projectMoney.budget !== null || projectMoney.list.length > 0) && (
    <section aria-label="Budget">
      <div className="px-1.5 pt-[18px] pb-0 text-[15px] font-semibold">Budget</div>
      <BudgetCard card={card} />
    </section>
  );

  const sheets = (
    <>
      {sheet === "folder" && <FolderSheet value={card.folder_id} onClose={() => setSheet(null)} onSave={(folder_id) => update({ folder_id })} />}
      {sheet === "repeat" && (
        <RepeatSheet
          count={card.repeat_count ?? null}
          unit={card.repeat_unit ?? null}
          onClose={() => setSheet(null)}
          onSave={(repeat_count, repeat_unit) => update({ repeat_count, repeat_unit })}
        />
      )}
      {(sheet === "obsidian" || sheet === "drive") && <LinkSheet kind={sheet} card={card} onClose={() => setSheet(null)} onSave={update} />}
      {sheet === "link-card" && <LinkCardSheet card={card} onClose={() => setSheet(null)} />}
      {sheet === "home-info" && (
        <HomeInfoPicker
          exclude={cardHomeInfo.filter((l) => l.card_id === card.id).map((l) => l.home_info_id)}
          onPick={(id) => actions.linkHomeInfo(card.id, id)}
          onClose={() => setSheet(null)}
        />
      )}
      {openInfo && homeInfo.find((h) => h.id === openInfo) && (
        <HomeInfoEditor info={homeInfo.find((h) => h.id === openInfo)!} onClose={() => setOpenInfo(null)} />
      )}
      {/* The date window (2026-11-13): date and time, or a Duration, with Reminder and Repeat. */}
      {sheet === "due" && (
        <DatePicker
          value={dateValueOf(card)}
          onClose={() => setSheet(null)}
          onOK={(v) => {
            setSheet(null);
            applyDate(card.id, v, actions);
          }}
        />
      )}
      {sheet === "when" && <WhenSheet card={card} onClose={() => setSheet(null)} onDone={(label, undo) => showToast(label, undo)} />}
      {sheet === "categories" && <CategoriesSheet cardIds={[card.id]} onClose={() => setSheet(null)} />}
      {sheet === "budget" && <BudgetSheet card={card} onClose={() => setSheet(null)} />}
      {sheet === "status" && (
        <ChoiceSheet
          title="Status"
          onClose={() => setSheet(null)}
          options={STATUSES.map((x) => ({ label: statusLabel(x), checked: x === card.status, onClick: () => move(x) }))}
        />
      )}
      {sheet === "person" && (
        <ChoiceSheet
          title="Assign"
          onClose={() => setSheet(null)}
          options={([P1, P2, "both", null] as const).map((x) => ({
            label: x === null ? "Nobody" : x === "both" ? "Both" : personName(x),
            checked: card.assignee === x,
            onClick: () => update({ assignee: x }),
          }))}
        />
      )}
      {sheet === "priority" && (
        <ChoiceSheet
          title="Priority"
          onClose={() => setSheet(null)}
          options={(["high", "medium", "low", null] as const).map((x) => ({
            label: x === null ? "None" : x === "high" ? "↑ High" : x === "medium" ? "Medium" : "Low",
            checked: card.priority === x,
            onClick: () => update({ priority: x }),
          }))}
        />
      )}
      {sheet === "money" && (
        <ChoiceSheet
          title="Money"
          onClose={() => setSheet(null)}
          options={[
            { label: "Add expense", onClick: () => router.push(`/projects/${card.id}?v=add`) },
            { label: "Scan receipt", onClick: () => router.push(`/projects/${card.id}?v=scan`) },
            { label: projectMoney.budget === null ? "Add budget" : "Change budget", onClick: () => setSheet("budget"), keepOpen: true },
            ...(projectMoney.list.length ? [{ label: "All expenses", onClick: () => router.push(`/projects/${card.id}?v=expenses`) }] : []),
          ]}
        />
      )}
      {sheet === "links" && (
        <ChoiceSheet
          title="Link"
          onClose={() => setSheet(null)}
          options={[
            { label: card.obsidian_url ? "Change Obsidian link" : "Obsidian note", onClick: () => setSheet("obsidian"), keepOpen: true },
            { label: card.drive_url ? "Change Drive link" : "Google Drive folder", onClick: () => setSheet("drive"), keepOpen: true },
            ...(cardLinksReady ? [{ label: "Another project", onClick: () => setSheet("link-card"), keepOpen: true }] : []),
            ...(homeInfoReady ? [{ label: "Home Info", onClick: () => setSheet("home-info"), keepOpen: true }] : []),
          ]}
        />
      )}
      {sheet === "history" && (
        <Sheet open onClose={() => setSheet(null)} title="History">
          <div className="-mt-3">
            <CardHistory card={card} shown={10} ios />
          </div>
        </Sheet>
      )}
      {editBuy && <EditBuySheet id={editBuy} onClose={() => setEditBuy(null)} />}
      {picked && (
        <ChecklistPickBar kind="step" cardId={card.id} ids={picked} onExit={() => setPicked(null)} onToast={showToast} />
      )}
      {(sheet === "step" || sheet === "heading" || sheet === "buy") && (
        <AddStepSheet card={card} canHeading={expensesReady} canBuy={shoppingReady} start={sheet} onClose={() => setSheet(null)} />
      )}
    </>
  );

  if (desktop)
    return (
      <Frame wide>
        {/* A right-click on empty space here offers New Step, Notes, Link… (row-menu.tsx). */}
        <div data-ctx="project" data-ctx-project={card.id}>
          {head}
          {checklist}
          {budget}
          {linked}
          {files}
          <ProjectComments cardId={card.id} />
        </div>
        {/* Things' bottom toolbar: + adds a step; When and Move act on the picked step, or on
            the project itself when none is picked. */}
        {!picked && !inPane && (
          <DeskToolbar
            newLabel="New step"
            onNew={() => setSheet("step")}
            onNewHeading={expensesReady ? () => setSheet("heading") : undefined}
            fallback={{ kind: "project", id: card.id }} onToast={showToast} />
        )}
        {sheets}
        {toast}
      </Frame>
    );

  return (
    <Frame>
      {stuck && (
        <div className="fixed inset-x-0 top-0 z-30 bg-panel pt-[max(0.5rem,env(safe-area-inset-top))] pb-2.5">
          <div className="mx-auto flex max-w-[640px] items-center gap-2 px-4">
            <BackPill href={back.href} label={back.label} />
            <span className="min-w-0 flex-1 truncate text-center text-[16px] font-semibold capitalize">{card.title}</span>
            <span className="w-[60px] shrink-0" />
          </div>
        </div>
      )}
      {head}
      {checklist}
      {budget}
      {linked}
      {files}
      <ProjectComments cardId={card.id} />

      {!picked && <nav
        aria-label="Add to project"
        className="bg-ground border border-line fixed inset-x-4 bottom-[max(1.5rem,env(safe-area-inset-bottom))] z-40 mx-auto grid h-[62px] max-w-[608px] grid-cols-4 rounded-2xl p-1"
      >
        <BarButton label="Step" d="M12 5v14M5 12h14" onClick={() => setSheet("step")} />
        {expensesReady ? (
          <BarButton
            label="Expense"
            d="M12 3v18M16.5 7.5c0-1.7-2-3-4.5-3s-4.5 1.3-4.5 3 2 2.6 4.5 3 4.5 1.3 4.5 3-2 3-4.5 3-4.5-1.3-4.5-3"
            onClick={() => router.push(`/projects/${card.id}?v=add`)}
          />
        ) : (
          <span />
        )}
        <AddPhotoButton owner={{ card_id: card.id }} className={BAR_CLS}>
          <BarGlyph d="M4 8h3l1.5-2.5h7L17 8h3v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z" />
          Photo
        </AddPhotoButton>
        <AddFileButton owner={{ card_id: card.id }} onError={setFileError} className={BAR_CLS}>
          <BarGlyph d="M14 3.5H7a1.5 1.5 0 0 0-1.5 1.5v14A1.5 1.5 0 0 0 7 20.5h10a1.5 1.5 0 0 0 1.5-1.5V8L14 3.5zM14 3.5V8h4.5" />
          File
        </AddFileButton>
      </nav>}
      {sheets}
      {toast}
    </Frame>
  );
}

const BAR_CLS = "flex flex-col items-center justify-center gap-0.5 rounded-2xl text-[11px] font-semibold text-accent";
function BarGlyph({ d }: { d: string }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}
function BarButton({ label, d, onClick }: { label: string; d: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={BAR_CLS}>
      <BarGlyph d={d} />
      {label}
    </button>
  );
}

/** A short list to pick from (Status, Assign, Priority, Money, Link), opened from the ⋯.
 *  `keepOpen`: the option opens another sheet itself, so this one doesn't close after it. */
function ChoiceSheet({
  title,
  options,
  onClose,
}: {
  title: string;
  options: { label: string; onClick: () => void; checked?: boolean; keepOpen?: boolean }[];
  onClose: () => void;
}) {
  return (
    <Sheet open onClose={onClose} title={title}>
      <div className="bg-surface/30 border border-line-soft rounded-lg divide-y divide-line-soft mt-1 overflow-hidden">
        {options.map((o) => (
          <button
            key={o.label}
            type="button"
            onClick={() => {
              o.onClick();
              if (!o.keepOpen) onClose();
            }}
            className="flex min-h-[50px] w-full items-center px-4 text-left text-[17px]"
          >
            <span className="flex-1">{o.label}</span>
            {o.checked && (
              <svg viewBox="0 0 24 24" className="size-5 text-accent" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M5 12.5l4.5 4.5L19 7.5" />
              </svg>
            )}
          </button>
        ))}
      </div>
    </Sheet>
  );
}

/** The title: tap to edit, grows to fit. */
function EditableTitle({ value, onSave, big, grow = true }: { value: string; onSave: (v: string) => void; big: boolean; grow?: boolean }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(value);
  // `grow` false: just as wide as the words, so Things' ⋯ sits right after the title.
  const cls = `min-w-0 font-semibold ${grow || editing ? "flex-1" : ""} text-[28px] leading-9`;
  if (!editing)
    return (
      <h1 className={`${cls} cursor-text capitalize`} onClick={() => (setText(value), setEditing(true))}>
        {value}
      </h1>
    );
  const done = () => {
    setEditing(false);
    if (text.trim() && text.trim() !== value) onSave(text.trim());
  };
  return (
    <textarea
      autoFocus
      aria-label="Project title"
      value={text}
      rows={1}
      onChange={(e) => setText(e.target.value)}
      onBlur={done}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          done();
        }
        if (e.key === "Escape") setEditing(false);
      }}
      ref={(el) => {
        if (el) {
          el.style.height = "auto";
          el.style.height = `${el.scrollHeight}px`;
        }
      }}
      className={`${cls} resize-none overflow-hidden rounded-sm bg-surface px-1 outline-none`}
    />
  );
}

/** Photos and files: thumbnails, then file rows. A project's, or a step's (`owner`). */
export function PhotosAndFiles({ card, owner, thumb }: { card?: Card; owner?: PhotoOwner; thumb: number }) {
  const { photos: allPhotos, attachments, actions } = useStore();
  const own: PhotoOwner = owner ?? { card_id: card!.id };
  const photos = photosFor(allPhotos, own);
  const files = attachmentsFor(attachments, own);
  const urls = usePhotoUrls([...photos, ...files]);
  const [viewing, setViewing] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <section aria-label="Photos and files">
      <div className="flex items-baseline gap-3 px-1.5 pt-[18px] pb-1.5">
        <span className="flex-1 text-[15px] font-semibold">Photos and files</span>
        <AddPhotoButton owner={own} className="text-[14px] font-semibold text-accent">
          + Photo
        </AddPhotoButton>
        <AddFileButton owner={own} onError={setError} className="text-[14px] font-semibold text-accent">
          + File
        </AddFileButton>
      </div>
      {photos.length || files.length ? (
        <section className="bg-surface/30 border border-line-soft rounded-lg px-3.5 py-3">
          {photos.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {photos.map((p, i) => (
                <button
                  key={p.id}
                  type="button"
                  aria-label={`See photo ${i + 1} of ${photos.length}`}
                  onClick={() => setViewing(i)}
                  style={{ width: thumb, height: thumb }}
                  className="overflow-hidden rounded-md bg-well"
                >
                  {urls[p.path] && (
                    // eslint-disable-next-line @next/next/no-img-element -- private, signed URLs
                    <img src={urls[p.path]} alt="" loading="lazy" className="size-full object-cover" />
                  )}
                </button>
              ))}
            </div>
          )}
          {files.map((f, i) => (
            <div key={f.id} className={`flex items-center gap-2.5 ${i || photos.length ? "mt-3 border-t border-line-soft pt-2.5" : ""}`}>
              <a href={urls[f.path] ?? "#"} target="_blank" rel="noopener noreferrer" className="flex min-w-0 flex-1 items-center gap-2.5">
                <span className="flex h-9 w-[30px] shrink-0 items-center justify-center rounded-xs bg-err-soft text-[9px] font-semibold text-err">{fileBadge(f.name)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold">{f.name}</span>
                  <span className="block truncate text-[12px] text-muted">
                    {[fileSize(f.size), f.added_by_person && personName(f.added_by_person), shortTimestamp(f.created_at)].filter(Boolean).join(" · ")}
                  </span>
                </span>
              </a>
              <button
                type="button"
                aria-label={`Delete ${f.name}`}
                onClick={() => confirm(`Delete "${f.name}"?`) && actions.deleteFile(f)}
                className="flex size-9 shrink-0 items-center justify-center rounded-pill text-err"
              >
                <TrashIcon className="size-4" />
              </button>
            </div>
          ))}
        </section>
      ) : (
        <p className="bg-surface/30 border border-line-soft rounded-lg px-3.5 py-3 text-[14px] text-muted">No photos or files yet.</p>
      )}
      {error && <p role="alert" className="mt-2 px-1 text-[14px] font-semibold text-err">{error}</p>}
      {viewing !== null && <PhotoViewer photos={photos} start={viewing} onClose={() => setViewing(null)} />}
    </section>
  );
}

/** Change or delete one thing on the shopping list (name, price, link). */
export function EditBuySheet({ id, onClose }: { id: string; onClose: () => void }) {
  const { shopping, actions } = useStore();
  const item = shopping.find((i) => i.id === id);
  const [title, setTitle] = useState(item?.title ?? "");
  const [price, setPrice] = useState(item?.price != null ? item.price.toFixed(2) : "");
  const [link, setLink] = useState(item?.link ?? "");
  const [error, setError] = useState("");
  if (!item) return null;
  const field = "w-full rounded-lg bg-well px-3.5 py-3 text-[16px] outline-none placeholder:text-muted";

  function saveItem(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    const p = parsePrice(price);
    const l = parseLink(link);
    if (p === "bad") return setError("Type the price as a number, like 24.99.");
    if (l === "bad") return setError("That link doesn't look right.");
    actions.updateShoppingItem(id, { title: title.trim(), price: p, link: l });
    onClose();
  }

  return (
    <Sheet open onClose={onClose} title="Edit item">
      <form onSubmit={saveItem} className="flex flex-col gap-2.5 pt-2">
        <input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What to buy" className={field} enterKeyHint="done" />
        <div className="flex gap-2">
          <input value={price} onChange={(e) => setPrice(e.target.value)} placeholder="$ Price" inputMode="decimal" className={`${field} w-32 shrink-0`} />
          <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="Link (optional)" inputMode="url" autoCapitalize="off" className={field} />
        </div>
        {error && <p role="alert" className="text-[13px] font-semibold text-err">{error}</p>}
        <button type="submit" disabled={!title.trim()} className="bg-accent hover:bg-accent-hover text-accent-ink mt-1 min-h-[50px] rounded-md text-[17px] font-semibold">
          Save
        </button>
        <button
          type="button"
          onClick={() => {
            if (!confirm(`Delete "${item.title}" from the shopping list?`)) return;
            actions.deleteShoppingItem(id);
            onClose();
          }}
          className="min-h-11 rounded-pill bg-well text-[15px] font-semibold text-err"
        >
          Delete
        </button>
      </form>
    </Sheet>
  );
}

/** The Step tool: a step, a heading, or something to buy (goes on the shopping list). */
function AddStepSheet({
  card,
  canHeading,
  canBuy,
  start = "step",
  onClose,
}: {
  card: Card;
  canHeading: boolean;
  canBuy: boolean;
  /** Opened as a heading (the computer toolbar's New Heading) or a thing to buy (the right-click menu). */
  start?: "step" | "heading" | "buy";
  onClose: () => void;
}) {
  const { actions } = useStore();
  const [kind, setKind] = useState<"step" | "heading" | "buy">(start);
  const [title, setTitle] = useState("");
  const [price, setPrice] = useState("");
  const [link, setLink] = useState("");
  const [error, setError] = useState("");
  const [added, setAdded] = useState(0);
  const field = "w-full rounded-lg bg-well px-3.5 py-3 text-[16px] outline-none placeholder:text-muted";
  const kinds: [typeof kind, string][] = [["step", "Step"], ...(canHeading ? [["heading", "Heading"] as [typeof kind, string]] : []), ...(canBuy ? [["buy", "To buy"] as [typeof kind, string]] : [])];

  function add(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    if (kind === "buy") {
      const p = parsePrice(price);
      const l = parseLink(link);
      if (p === "bad") return setError("Type the price as a number, like 24.99.");
      if (l === "bad") return setError("That link doesn't look right.");
      actions.createShoppingItem(card.id, { title: title.trim(), price: p, link: l });
    } else actions.createItem(card.id, null, title, kind === "heading");
    setTitle("");
    setPrice("");
    setLink("");
    setError("");
    setAdded((n) => n + 1);
  }

  return (
    <Sheet open onClose={onClose} title="Add to project">
      <form onSubmit={add} className="flex flex-col gap-2.5 pt-2">
        {kinds.length > 1 && (
          <div className="segmented" style={{ gridTemplateColumns: `repeat(${kinds.length}, minmax(0, 1fr))` }}>
            {kinds.map(([k, l]) => (
              <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={`h-[30px] rounded-sm text-[14px] ${kind === k ? "on" : "font-semibold"}`}>
                {l}
              </button>
            ))}
          </div>
        )}
        <input
          autoFocus
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={kind === "heading" ? "Heading, like Rough-in" : kind === "buy" ? "What to buy, like Drywall sheets ×14" : "Step name"}
          className={field}
          enterKeyHint="done"
        />
        {kind === "buy" && (
          <div className="flex gap-2">
            <input value={price} onChange={(e) => setPrice(e.target.value)} placeholder="$ Price" inputMode="decimal" className={`${field} w-32 shrink-0`} />
            <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="Link (optional)" inputMode="url" autoCapitalize="off" className={field} />
          </div>
        )}
        {error && <p role="alert" className="text-[13px] font-semibold text-err">{error}</p>}
        <button type="submit" disabled={!title.trim()} className="bg-accent hover:bg-accent-hover text-accent-ink mt-1 min-h-[50px] rounded-md text-[17px] font-semibold">
          Add {kind === "heading" ? "heading" : kind === "buy" ? "to the shopping list" : "step"}
        </button>
        {added > 0 && <p className="text-center text-[13px] text-muted">Added {added}. Type another, or close.</p>}
      </form>
    </Sheet>
  );
}

/** "Nov 14", "Nov 14, 2:30 PM", or "Nov 12 – Nov 14" for a Duration. */
function dueText(c: Card) {
  if (!c.due_date) return "";
  const t = (x?: string | null) => {
    if (!x) return "";
    const [h, m] = x.split(":").map(Number);
    return `, ${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
  };
  const end = `${shortDate(c.due_date)}${t(c.due_time)}`;
  return c.start_date && c.start_date !== c.due_date ? `${shortDate(c.start_date)}${t(c.start_time)} – ${end}` : end;
}
