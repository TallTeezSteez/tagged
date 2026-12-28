"use client";

import { WorkAreaMark } from "@/components/area-icon";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useIsDesktop } from "@/components/card/window";
import { EmptyPane, ProjectInPane, SplitPane } from "@/components/project/list-pane";
import { Suspense, useState } from "react";
import { BackLink, projectsHref } from "@/components/back-link";
import { RestoreIcon, SearchIcon, TrashIcon } from "@/components/icons";
import { shortTimestamp } from "@/lib/dates";
import { useStore } from "@/lib/store";
import { useIsOwner } from "@/lib/use-is-owner";
import { useWorkBoard } from "@/lib/work-board";
import { archiveAfterLabel } from "@/lib/types";

/** On a computer an archived project opens beside the Archive. */
export default function ArchivePage() {
  return (
    <Suspense>
      <ArchiveOrPane />
    </Suspense>
  );
}

function ArchiveOrPane() {
  const params = useSearchParams();
  const desktop = useIsDesktop();
  const pane = params.get("pane");
  if (desktop)
    return pane ? (
      <SplitPane menu="none" left={<ArchiveList />} full={`/projects/${pane}?full=1`}>
        <ProjectInPane id={pane} />
      </SplitPane>
    ) : (
      <SplitPane menu="none" left={<ArchiveList />} empty>
        <EmptyPane text="Pick a project to open it here" />
      </SplitPane>
    );
  return <ArchiveList />;
}

function ArchiveList() {
  const pane = useSearchParams().get("pane");
  const { cards, folders, settings, loading, actions } = useStore();
  const [query, setQuery] = useState("");
  // the owner's private Work cards archive here too, but only he sees them.
  const isOwner = useIsOwner();
  const work = useWorkBoard();

  const archived = cards
    .filter((c) => c.archived_at)
    .sort((a, b) => b.archived_at!.localeCompare(a.archived_at!));
  const q = query.trim().toLowerCase();
  const shown = q
    ? archived.filter((c) => `${c.title} ${c.notes}`.toLowerCase().includes(q))
    : archived;
  const workArchived = (isOwner ? work.cards : [])
    .filter((c) => c.archived_at && (!q || `${c.title} ${c.notes}`.toLowerCase().includes(q)))
    .sort((a, b) => b.archived_at!.localeCompare(a.archived_at!));

  return (
    <main className="mx-auto w-full max-w-2xl px-4 pt-4 pb-10">
      <BackLink href={projectsHref()} label="Projects" />
      <h1 className="mt-3 text-[34px] leading-tight font-semibold tracking-tight">Archive</h1>
      <p className="text-[15px] text-muted">
        {archived.length} archived · restore anything with one tap
      </p>

      <label className="mt-4 flex min-h-13 items-center gap-3 rounded-lg border border-line bg-surface px-4">
        <SearchIcon className="size-5 text-muted" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search the archive"
          className="min-w-0 flex-1 bg-transparent text-base outline-none"
        />
      </label>

      <div className="mt-4 flex flex-col gap-2.5">
        {loading && <p className="text-center text-muted">Loading…</p>}
        {!loading && shown.length === 0 && workArchived.length === 0 && (
          <p className="rounded-lg border border-dashed border-line p-6 text-center text-muted">
            {q ? "No archived cards match." : "Nothing archived yet."}
          </p>
        )}
        {shown.map((c) => {
          const folder = folders.find((f) => f.id === c.folder_id);
          return (
            <div
              key={c.id}
              className="flex items-center gap-2 rounded-lg border border-line bg-surface py-2.5 pr-2.5 pl-4"
            >
              <Link href={`/projects/${c.id}`} className={`min-w-0 flex-1 py-1 ${pane === c.id ? "text-accent" : ""}`}>
                <div className="truncate text-[17px] font-semibold">{c.title}</div>
                <div className="text-sm text-muted">
                  {folder?.name ?? "Projects"} · archived {shortTimestamp(c.archived_at!)}
                </div>
              </Link>
              <button
                type="button"
                aria-label={`Delete ${c.title} forever`}
                onClick={() => {
                  if (confirm(`Delete "${c.title}" forever? This can't be undone.`))
                    actions.deleteCard(c.id);
                }}
                className="bg-surface/50 border border-line-soft flex size-12 shrink-0 items-center justify-center rounded-md text-err"
              >
                <TrashIcon className="size-5" />
              </button>
              <button
                type="button"
                onClick={() => actions.restoreCard(c.id)}
                className="bg-surface/50 border border-line-soft flex min-h-12 items-center gap-2 rounded-md px-4 font-semibold text-ink"
              >
                <RestoreIcon className="size-4 text-accent" /> Restore
              </button>
            </div>
          );
        })}
      </div>

      {workArchived.length > 0 && (
        <>
          <h2 className="mt-8 text-xl font-semibold">Work</h2>
          <p className="text-[15px] text-muted">Only you see these.</p>
          <div className="mt-3 flex flex-col gap-2.5">
            {workArchived.map((c) => {
              const area = work.areas.find((a) => a.id === c.area_id);
              return (
                <div key={c.id} className="flex items-center gap-2 rounded-lg border border-line bg-surface py-2.5 pr-2.5 pl-4">
                  <Link href={`/work?c=${c.id}`} className="min-w-0 flex-1 py-1">
                    <div className="truncate text-[17px] font-semibold">{c.title}</div>
                    <div className="flex items-center gap-1.5 text-sm text-muted">
                      {area && <WorkAreaMark area={area} size={14} dot="size-2 rounded-pill" />}
                      {area?.name ?? "Work"} · archived {shortTimestamp(c.archived_at!)}
                    </div>
                  </Link>
                  <button
                    type="button"
                    aria-label={`Delete ${c.title} forever`}
                    onClick={() => {
                      if (confirm(`Delete "${c.title}" forever? This can't be undone.`)) work.actions.deleteCard(c.id);
                    }}
                    className="bg-surface/50 border border-line-soft flex size-12 shrink-0 items-center justify-center rounded-md text-err"
                  >
                    <TrashIcon className="size-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => work.actions.restoreCard(c.id)}
                    className="bg-surface/50 border border-line-soft flex min-h-12 items-center gap-2 rounded-md px-4 font-semibold text-ink"
                  >
                    <RestoreIcon className="size-4 text-accent" /> Restore
                  </button>
                </div>
              );
            })}
          </div>
        </>
      )}

      <p className="mt-4 text-sm text-muted">
        Done cards land here on their own after {archiveAfterLabel(settings.auto_archive_days)} (
        <Link href="/settings?s=projects" className="font-semibold text-accent">
          change
        </Link>
        ). Archived cards stay here until you delete them, so nothing is lost.
      </p>
    </main>
  );
}
