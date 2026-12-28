import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Tagged3Gallery } from "./gallery-client";

// A local-only test page for the Tagged 3 redesign: the real
// screens with fake data, no login, no database. Only reachable with `npm run dev` (see
// proxy.ts, which lets it skip the login check, and this 404 as a second layer).
// Pick a screen with ?screen= (lists, project, step, expenses, maintenance, calendar) and pass
// the page's own address parts (?l=, ?f=…) as usual.
export default function Tagged3GalleryPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return (
    <Suspense>
      <Tagged3Gallery />
    </Suspense>
  );
}
