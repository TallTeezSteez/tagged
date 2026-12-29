import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { dressed } from "@/backend/client";
import { BASE, COOKIE, NOBODY } from "./base";
import { HERE, here } from "./direct";

// The client for server code (pages, server actions).
// Reads and refreshes the login session stored in cookies.
export async function createClient() {
  const cookieStore = await cookies();

  const direct = here(false);
  const client = createServerClient(
    HERE + BASE,
    NOBODY,
    {
      cookieOptions: COOKIE,
      global: { fetch: direct },
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // Called from a server component, where cookies are read-only.
            // The proxy refreshes the session, so this is safe to ignore.
          }
        },
      },
    },
  );
  return dressed(client, HERE + BASE, direct);
}
