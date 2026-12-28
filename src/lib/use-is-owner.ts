"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { OWNER_ID } from "@/lib/people";

/** True when the owner is logged in, false for the other person, null until the login is known. */
export function useIsOwner() {
  const [isOwner, setIsOwner] = useState<boolean | null>(null);
  useEffect(() => {
    let cancelled = false;
    createClient()
      .auth.getSession()
      .then(({ data }) => {
        if (!cancelled) setIsOwner(data.session?.user.id === OWNER_ID);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return isOwner;
}
