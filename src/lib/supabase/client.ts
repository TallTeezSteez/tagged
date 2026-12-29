import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { browserClient, dressed } from "@/backend/client";
import { BASE, COOKIE, NOBODY } from "./base";

let client: SupabaseClient | undefined;

// The client for code that runs in the browser. One for the whole page.
export function createClient() {
  // While the server draws a page there's no address yet; nothing is asked until the browser has it.
  if (typeof window === "undefined") return dressed(createBrowserClient(`http://tagged.internal${BASE}`, NOBODY, { cookieOptions: COOKIE }), BASE);
  return (client ??= browserClient(window.location.origin + BASE, (fetch) => createBrowserClient(window.location.origin + BASE, NOBODY, { cookieOptions: COOKIE, global: { fetch } })));
}
