"use client";

import { useState } from "react";
import { clearLinkedEventsCache } from "@/lib/calendar-events";
import { createClient } from "@/lib/supabase/client";

// Logs out in the browser (clears the login cookie right here), then does a
// full page load so nothing from the logged-in session is left on screen.
export function LogoutButton() {
  const [pending, setPending] = useState(false);

  async function logOut() {
    setPending(true);
    await createClient().auth.signOut({ scope: "local" });
    clearLinkedEventsCache();
    window.location.replace("/login");
  }

  return (
    <button
      type="button"
      onClick={logOut}
      disabled={pending}
      className="btn"
    >
      {pending ? "Logging out…" : "Log out"}
    </button>
  );
}
