"use client";

// A yes/no or short text choice kept on this device (local storage), shared live between the
// screens that read it.
import { useCallback, useSyncExternalStore } from "react";

function subscribe(cb: () => void) {
  window.addEventListener("tagged:device-flag", cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener("tagged:device-flag", cb);
    window.removeEventListener("storage", cb);
  };
}
function read(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function useDeviceValue(key: string, fallback: string) {
  const raw = useSyncExternalStore(subscribe, () => read(key), () => null);
  const set = useCallback(
    (v: string) => {
      try {
        localStorage.setItem(key, v);
      } catch {}
      window.dispatchEvent(new Event("tagged:device-flag"));
    },
    [key],
  );
  return [raw ?? fallback, set] as const;
}

export function useDeviceFlag(key: string, fallback: boolean) {
  const [v, set] = useDeviceValue(key, fallback ? "1" : "0");
  return [v === "1", (on: boolean) => set(on ? "1" : "0")] as const;
}

/** Habits ••• → Settings (per device). */
export const HABITS_IN_TODAY = "tagged.habits.inToday";
export const HABITS_SORT_STATUS = "tagged.habits.sortStatus";
