"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect } from "react";
import { useIsDesktop } from "@/components/card/window";
import { projectPaneHref } from "@/lib/in-pane";
import { useStore } from "@/lib/store";
import ProjectsBoard from "./board";
import { ProjectPage } from "@/components/project/project-page";
import { ListsWithPane } from "@/components/project/list-pane";
import { useProjectsLayout } from "@/lib/projects-view";

// The page stays mounted while a card or step is open, so the card window sits on top
// of it and closing it lands right back where you were.
// Lists is the default: there a project is its own page
// (/projects/<id>), and a step page opens on top of it. Settings → Projects layout brings
// back the column board on this device, where a project opens in the card window.
export default function ProjectsLayout({ children }: { children: React.ReactNode }) {
  const layout = useProjectsLayout();
  const path = usePathname();
  const cardId = path.match(/^\/projects\/([^/]+)/)?.[1];
  // A step page is its own full page in Lists, drawn by its route.
  const onStep = /^\/projects\/[^/]+\/steps\//.test(path);
  if (layout === "board")
    return (
      <>
        <ProjectsBoard />
        {children}
      </>
    );
  return (
    <>
      {onStep ? null : cardId ? (
        <Suspense>
          <ProjectOrPane cardId={cardId} />
        </Suspense>
      ) : (
        <Suspense>
          <ListsWithPane />
        </Suspense>
      )}
      {children}
    </>
  );
}

/**
 * A project's own page. On a computer it opens beside the list it belongs to instead
 * (its Area page, the Logbook, Someday, Anytime or the Archive, `projectPaneHref`), so every
 * way into a project (the menu, Quick Find, Home, a link) lands in two panes. The pane's ↗ adds `?full=1` for the full page; money screens (`?v=`) stay full.
 */
function ProjectOrPane({ cardId }: { cardId: string }) {
  const desktop = useIsDesktop();
  const params = useSearchParams();
  const router = useRouter();
  const { cards, loading } = useStore();
  const card = cards.find((c) => c.id === cardId);
  const toPane = desktop && !params.get("full") && !params.get("v") && !!card;
  useEffect(() => {
    if (toPane && card) router.replace(projectPaneHref(card), { scroll: false });
  }, [toPane, card, router]);
  if (toPane || (desktop && loading && !params.get("full") && !params.get("v"))) return null;
  return <ProjectPage cardId={cardId} />;
}
