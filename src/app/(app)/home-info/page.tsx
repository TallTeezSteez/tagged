"use client";

// Home Info: every Home Info card, by category, with + New. Reached
// from the Maintenance board's "Home Info" row; each card also shows on the maintenance items
// and projects it's linked to.
import { useState } from "react";
import { BoardBackdrop } from "@/components/board-background";
import { HomeInfoEditor, HomeInfoSummary } from "@/components/home-info";
import { BackPill, GroupLabel } from "@/components/ios";
import { PlusIcon } from "@/components/icons";
import { useStore } from "@/lib/store";
import type { HomeInfo } from "@/lib/types";

const GROUPS = [
  { value: "house", label: "House" },
  { value: "vehicle", label: "Vehicles" },
  { value: "pet", label: "Pets" },
  { value: "other", label: "Other" },
] as const;

export default function HomeInfoPage() {
  const { homeInfo, homeInfoReady, loading } = useStore();
  const [open, setOpen] = useState<HomeInfo | "new" | null>(null);
  return (
    <BoardBackdrop board="maintenance"className="min-h-[calc(100dvh-env(safe-area-inset-top))] w-full">
      <main className="mx-auto w-full max-w-[760px] px-4 lg:max-w-[1320px] lg:pr-12 lg:pl-[102px] pt-3 pb-28 md:px-6 md:pt-8">
        <div className="flex h-11 items-center">
          <BackPill href="/maintenance" label="Upkeep" />
        </div>
        <div className="flex items-center gap-3 px-1">
          <h1 className="on-bg flex-1 text-[32px] leading-10 font-semibold">Home Info</h1>
          {homeInfoReady && (
            <button type="button" aria-label="New Home Info" data-shortcut="new" onClick={() => setOpen("new")} className="bg-accent hover:bg-accent-hover text-accent-ink flex size-10 items-center justify-center rounded-md">
              <PlusIcon className="size-[18px]" />
            </button>
          )}
        </div>
        <p className="on-bg-muted px-1 pt-0.5 text-[14px] text-muted">Model, serial, filter size, warranty and a photo of the data plate.</p>
        {loading ? (
          <p className="mt-8 text-center text-muted">Loading…</p>
        ) : !homeInfoReady ? (
          <p className="bg-surface/30 border border-line-soft rounded-lg mt-4 p-5 text-center text-muted">Home Info needs a database update that isn&apos;t applied yet.</p>
        ) : !homeInfo.length ? (
          <p className="bg-surface/30 border border-line-soft rounded-lg mt-4 p-5 text-center text-muted">Nothing yet. Add the furnace, the water heater or the electrical panel.</p>
        ) : (
          GROUPS.map((g) => {
            const list = homeInfo.filter((h) => h.category === g.value);
            if (!list.length) return null;
            return (
              <div key={g.value}>
                <GroupLabel label={g.label} count={list.length} />
                <div className="flex flex-col gap-2.5 lg:grid lg:grid-cols-2 lg:gap-4">
                  {list.map((h) => (
                    <HomeInfoSummary key={h.id} info={h} onOpen={() => setOpen(h)} />
                  ))}
                </div>
              </div>
            );
          })
        )}
        {open && <HomeInfoEditor info={open === "new" ? null : open} onClose={() => setOpen(null)} />}
      </main>
    </BoardBackdrop>
  );
}
