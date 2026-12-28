import Link from "next/link";
import { ChevronLeft } from "./icons";

// Remember which tab and folder the Projects screen was showing, so "back"
// from a card lands in the same place. Only in the browser: on the server this
// would be shared by every request, and a leftover view there makes the page
// the server sends differ from what the browser draws.
let lastProjectsQuery = "";
export function rememberProjectsView(query: string) {
  if (typeof window === "undefined") return;
  // The side pane's project (?pane=) isn't part of where "back" goes.
  const q = new URLSearchParams(query);
  q.delete("pane");
  lastProjectsQuery = q.toString();
}
export function projectsQuery() {
  return lastProjectsQuery;
}
export function projectsHref() {
  return `/projects${lastProjectsQuery ? `?${lastProjectsQuery}` : ""}`;
}

// Same for the Maintenance category tab.
let lastMaintenanceQuery = "";
export function rememberMaintenanceView(query: string) {
  if (typeof window !== "undefined") lastMaintenanceQuery = query;
}
export function maintenanceQuery() {
  return lastMaintenanceQuery;
}
export function maintenanceHref() {
  return `/maintenance${lastMaintenanceQuery ? `?${lastMaintenanceQuery}` : ""}`;
}

export function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="-ml-1 flex min-h-11 items-center gap-1 self-start pr-3 text-[17px] font-semibold text-accent"
    >
      <ChevronLeft className="size-6" />
      <span className="max-w-[70vw] truncate">{label}</span>
    </Link>
  );
}
