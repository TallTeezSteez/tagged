"use client";

// Turning the daily alert on and off on this device (web push). On an iPhone this only works
// in the home-screen app (iOS 16.4 and up), not in Safari.
import { createClient } from "@/lib/supabase/client";

export type PushSupport = "ok" | "not-installed" | "unsupported";

export function pushSupport(): PushSupport {
  if (typeof window === "undefined") return "unsupported";
  const standalone =
    window.matchMedia?.("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    return ios && !standalone ? "not-installed" : "unsupported";
  }
  if (ios && !standalone) return "not-installed";
  return "ok";
}

function keyBytes(base64: string) {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/** Is this device signed up right now? */
export async function deviceSubscribed() {
  if (pushSupport() !== "ok") return false;
  const reg = await navigator.serviceWorker.getRegistration("/");
  return !!(await reg?.pushManager.getSubscription());
}

/** Asks for permission, signs this device up, and saves it. Returns an error message or null. */
export async function subscribeDevice(): Promise<string | null> {
  const support = pushSupport();
  if (support === "not-installed") return "On an iPhone, open Tagged from its home-screen icon first.";
  if (support !== "ok") return "This browser can't show notifications.";
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return "Notifications are blocked. Allow them for Tagged in your phone's Settings.";
  const keyRes = await fetch("/api/push/key").then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const publicKey = (keyRes as { key?: string } | null)?.key;
  if (!publicKey) return "Notifications aren't set up on the server yet.";
  const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  await navigator.serviceWorker.ready;
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }));
  const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
  const supabase = createClient();
  const { error } = await supabase
    .from("push_subscriptions")
    .upsert({ endpoint: json.endpoint, p256dh: json.keys.p256dh, auth: json.keys.auth }, { onConflict: "endpoint" });
  if (error) {
    console.error(error);
    return "Couldn't save this device. Try again.";
  }
  return null;
}

/** Stops alerts on this device. */
export async function unsubscribeDevice() {
  const reg = await navigator.serviceWorker.getRegistration("/");
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  const supabase = createClient();
  await supabase.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
  await sub.unsubscribe();
}
