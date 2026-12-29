import { tick } from "@/lib/tick";

// Knocked on every 5 minutes (docs/timed-jobs.md). It needs no key: it takes nothing in, gives nothing away, and only sends
// what is due anyway, once.
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST() {
  try {
    const { ok } = await tick();
    return Response.json({ ok });
  } catch (e) {
    console.error("Tick", e);
    return Response.json({ ok: false }, { status: 500 });
  }
}
