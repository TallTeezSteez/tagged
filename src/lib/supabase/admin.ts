import { createClient } from "@supabase/supabase-js";
import { dressed } from "@/backend/client";
import { BASE, NOBODY } from "./base";
import { HERE, here } from "./direct";

// The client with full access, for server code only (never the browser): it skips the row rules.
// Used for the Google keys, which logged-in users can't read directly.
export function createAdminClient() {
  const direct = here(true);
  return dressed(createClient(HERE + BASE, NOBODY, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: direct } }), HERE + BASE, direct);
}

// Nobody logged in: for the routes where a private key does the job of a login (the database checks it).
export function createOpenClient() {
  return createClient(HERE + BASE, NOBODY, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: here(false) } });
}
