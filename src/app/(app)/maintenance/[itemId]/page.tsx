"use client";

// A maintenance item, or a new one: the editor's window over the board (`ItemWindow` in
// src/components/maintenance-window.tsx, also used in the two-pane right panes).

import { useParams, useRouter } from "next/navigation";
import { maintenanceHref } from "@/components/back-link";
import { CardWindow, GlassButton, useIsDesktop } from "@/components/card/window";
import { ChevronDown } from "@/components/icons";
import { ItemWindow } from "@/components/maintenance-window";
import { useStore } from "@/lib/store";

export default function MaintenanceItemPage() {
  const { itemId } = useParams<{ itemId: string }>();
  const router = useRouter();
  const desktop = useIsDesktop();
  const { maintenance, loading } = useStore();
  const isNew = itemId === "new";
  const item = maintenance.find((m) => m.id === itemId);
  const close = () => router.push(maintenanceHref());

  if (!isNew && !item) {
    return (
      <CardWindow label="Maintenance item" narrow onClose={close}>
        <div className="flex items-center px-4 pt-2 lg:px-7 lg:pt-5">
          <GlassButton label="Close" onClick={close}>
            <ChevronDown />
          </GlassButton>
        </div>
        <p className="mt-10 mb-10 text-center text-muted">{loading ? "Loading…" : "This item was deleted."}</p>
      </CardWindow>
    );
  }
  // Keyed so each item (or a new one) starts fresh.
  return <ItemWindow key={itemId} item={item} desktop={desktop} onClose={close} />;
}
