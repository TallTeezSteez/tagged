import { buildWorkbook, financeClient, loadFinance, mountainToday } from "@/lib/finance-server";

// Export to Excel: a fresh read-only household_finances.xlsx. The "Export to
// Excel" button uses the login; the home server's nightly job uses ?key= (Finance settings →
// Home server key) and copies it to OneDrive Household/Finances/.
//
// GET /api/finance/export[?key=…] → household_finances.xlsx

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const who = await financeClient(request);
  if (!who) return new Response("Not allowed.", { status: 401 });
  const f = await loadFinance(who.db);
  if (!f) return new Response("Finance isn't set up yet.", { status: 404 });
  const file = await buildWorkbook(f, mountainToday());
  return new Response(new Uint8Array(file), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="household_finances.xlsx"',
      "Cache-Control": "no-store",
    },
  });
}
