import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { pushKeys } from "@/lib/push-server";

// The web push public key for Settings → Notifications (logged in only). The pair lives in
// Supabase Vault and is made the first time anyone asks.
export async function GET() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return Response.json({ ok: false }, { status: 401 });
  const key = await pushKeys(createAdminClient());
  if (!key) return Response.json({ ok: false }, { status: 503 });
  return Response.json({ key }, { headers: { "Cache-Control": "no-store" } });
}
