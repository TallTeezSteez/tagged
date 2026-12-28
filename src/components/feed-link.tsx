"use client";

import { useState } from "react";
import { useStore } from "@/lib/store";

export function feedUrl(token: string) {
  return `${window.location.origin}/feed/${token}.ics`;
}

/** Copies the private calendar subscription link. */
export function CopyFeedLink({ className = "", quiet = false }: { className?: string; quiet?: boolean }) {
  const { actions } = useStore();
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  async function copy() {
    const token = await actions.feedToken();
    if (!token) return setState("failed");
    try {
      await navigator.clipboard.writeText(feedUrl(token));
      setState("copied");
    } catch {
      // Some browsers block the clipboard; show the link so it can be copied by hand.
      prompt("Copy this link:", feedUrl(token));
    }
    setTimeout(() => setState("idle"), 2500);
  }

  return (
    <button
      type="button"
      onClick={copy}
      className={`btn ${quiet ? "" : "primary"} ${className}`}
    >
      {state === "copied" ? "Copied!" : state === "failed" ? "Try again" : "Copy calendar link"}
    </button>
  );
}
