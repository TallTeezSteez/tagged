import { createClient } from "@/lib/supabase/server";

/** True when the request comes from one of you, logged in. */
export async function isLoggedIn() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return !!data?.claims;
}
