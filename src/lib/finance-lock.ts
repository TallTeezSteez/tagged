"use client";

// The Finance lock: a 4-digit PIN each, kept scrambled in the
// database (the finance_lock migration), and Face ID on a remembered device with a passkey.
// It's a screen lock for someone holding an unlocked phone: the data itself is already
// protected by the login. Finance stays open on this device for 15 minutes after you last used it,
// even if the app was closed in between.
import { useSyncExternalStore } from "react";
import { createClient } from "@/lib/supabase/client";

const IDLE_MS = 15 * 60 * 1000;
const ACTIVE_KEY = "tagged.finance.active";
const PASSKEY_KEY = "tagged.finance.passkey";

let hasPin: boolean | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Whether this login has a PIN (null while checking). Missing functions mean no lock. */
export function useHasPin() {
  return useSyncExternalStore(subscribe, () => hasPin, () => null);
}

export async function refreshHasPin(): Promise<boolean> {
  const { data, error } = await createClient().rpc("finance_has_pin");
  hasPin = !error && data === true;
  emit();
  return hasPin;
}

export function markActive() {
  try {
    localStorage.setItem(ACTIVE_KEY, String(Date.now()));
  } catch {
    // Without session storage it just asks each time Finance opens.
  }
}

export function isUnlocked() {
  try {
    const t = Number(localStorage.getItem(ACTIVE_KEY));
    return t > 0 && Date.now() - t < IDLE_MS;
  } catch {
    return false;
  }
}

let lockVersion = 0;
/** Goes up each time Finance is locked by hand, so an open lock screen closes. */
export const getLockVersion = () => lockVersion;

export function lockNow() {
  try {
    localStorage.removeItem(ACTIVE_KEY);
  } catch {
    // Nothing saved.
  }
  lockVersion += 1;
  emit();
}

export async function checkPin(pin: string): Promise<"ok" | "wrong" | "locked"> {
  const { data, error } = await createClient().rpc("finance_check_pin", { p_pin: pin });
  if (error) return "wrong";
  return data as "ok" | "wrong" | "locked";
}

export async function setPin(pin: string, old: string | null): Promise<boolean> {
  const { data, error } = await createClient().rpc("finance_set_pin", { p_pin: pin, p_old: old });
  if (error || data !== true) return false;
  markActive();
  await refreshHasPin();
  return true;
}

export async function clearPin(pin: string): Promise<boolean> {
  const { data, error } = await createClient().rpc("finance_clear_pin", { p_pin: pin });
  if (error || data !== true) return false;
  forgetFaceId();
  await refreshHasPin();
  return true;
}

// ---------- Face ID (a passkey on this device) ----------

const b64 = (buf: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = (s: string) => {
  const t = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(t, (c) => c.charCodeAt(0));
};
const challenge = () => crypto.getRandomValues(new Uint8Array(32));

type Saved = { id: string; user: string };

function saved(): Saved | null {
  try {
    const raw = localStorage.getItem(PASSKEY_KEY);
    return raw ? (JSON.parse(raw) as Saved) : null;
  } catch {
    return null;
  }
}

export const faceIdSupported = () => typeof window !== "undefined" && "PublicKeyCredential" in window;

/** Face ID is set up on this device for this login. */
export function faceIdOn(userId: string | null) {
  const s = saved();
  return !!s && !!userId && s.user === userId;
}

export function forgetFaceId() {
  try {
    localStorage.removeItem(PASSKEY_KEY);
  } catch {
    // Nothing saved.
  }
  emit();
}

/** Remember this device: makes a passkey that only opens with Face ID (or Touch ID). */
export async function setUpFaceId(userId: string, name: string): Promise<boolean> {
  try {
    const cred = (await navigator.credentials.create({
      publicKey: {
        challenge: challenge(),
        rp: { name: "Tagged Finance", id: location.hostname },
        user: { id: new TextEncoder().encode(userId), name, displayName: `${name} · Finance` },
        pubKeyCredParams: [
          { type: "public-key", alg: -7 },
          { type: "public-key", alg: -257 },
        ],
        authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "discouraged" },
        timeout: 60000,
      },
    })) as PublicKeyCredential | null;
    if (!cred) return false;
    localStorage.setItem(PASSKEY_KEY, JSON.stringify({ id: b64(cred.rawId), user: userId } satisfies Saved));
    emit();
    return true;
  } catch {
    return false;
  }
}

/** Ask for Face ID; true when it passed. */
export async function unlockWithFaceId(): Promise<boolean> {
  const s = saved();
  if (!s) return false;
  try {
    const got = await navigator.credentials.get({
      publicKey: {
        challenge: challenge(),
        rpId: location.hostname,
        allowCredentials: [{ type: "public-key", id: unb64(s.id) }],
        userVerification: "required",
        timeout: 60000,
      },
    });
    if (!got) return false;
    markActive();
    emit();
    return true;
  } catch {
    return false;
  }
}

/** Re-render on lock changes (Face ID set up or removed, locked now). */
export function useLockTick() {
  return useSyncExternalStore(subscribe, () => tick, () => 0);
}
let tick = 0;
listeners.add(() => {
  tick += 1;
});

/** The lock version, for the lock screen. */
export function useLockVersion() {
  return useSyncExternalStore(subscribe, getLockVersion, () => 0);
}
