"use client";

// The Windows desktop app's own settings (its code is the desktop/ folder): Window transparency (Settings → Look →
// Appearance, copied from Updraft) and updates (Settings → App). In a regular browser none of this
// shows: there's nothing to see through, and the website updates itself.

import { useEffect, useState, useSyncExternalStore } from "react";
import { Switch } from "@/components/switch";
import { desktop, isDesktopApp, resolveLook, TRANSPARENCY_MAX, useGlass, useTheme, type UpdateStatus } from "@/lib/preferences";

const noop = () => () => {};
/** True only in the desktop app, and only after the page loads (the server can't know). */
export function useIsDesktopApp() {
  return useSyncExternalStore(noop, isDesktopApp, () => false);
}

/** Settings → Look: the shared theme's "Window transparency" slider, 0% to 80%, 40% until picked (desktop app only). */
export function WindowTransparency() {
  const isApp = useIsDesktopApp();
  const { theme } = useTheme();
  const { percent, setPercent } = useGlass();
  // The theme turns glass off in its light look.
  const light = resolveLook(theme) === "latte";
  return (
    <div className="field">
      <label htmlFor="glass">
        Window transparency
        <div className="hint">
          {!isApp ? "Only in the Windows desktop app. A browser window can't be see-through." : light ? "Not in Latte: pick a dark look." : "Lets your desktop show through the window, blurred. Words stay easy to read."}
        </div>
      </label>
      <input
        id="glass"
        type="range"
        min={0}
        max={TRANSPARENCY_MAX}
        step={1}
        value={isApp ? percent : 0}
        disabled={!isApp || light}
        onChange={(e) => setPercent(Number(e.target.value))}
      />
      <output className="min-w-[3.2em] text-right tabular-nums">{isApp ? percent : 0}%</output>
      <button type="button" onClick={() => setPercent(0)} disabled={!isApp || percent === 0} className="btn small">
        Reset
      </button>
    </div>
  );
}

function statusText(s: UpdateStatus | null): string {
  if (!s) return "";
  switch (s.state) {
    case "checking":
      return "Checking…";
    case "none":
      return "You have the newest version.";
    case "downloading":
      return `Downloading version ${s.version ?? ""}${s.percent != null ? ` · ${Math.round(s.percent)}%` : ""}…`;
    case "ready":
      return `Version ${s.version ?? ""} is ready. It installs when you close Tagged.`;
    case "error":
      return `Couldn't check: ${s.message ?? "no connection"}.`;
    default:
      return "";
  }
}

/** Follows the desktop app's update news (checking, downloading, ready). */
function useUpdateStatus() {
  const [status, setStatus] = useState<UpdateStatus | null>(null);
  useEffect(() => desktop()?.onUpdateStatus?.(setStatus), []);
  return [status, setStatus] as const;
}

/** Settings → App: Check for updates (always works) and Update automatically (on by default). */
export function DesktopUpdates() {
  const isApp = useIsDesktopApp();
  const [status, setStatus] = useUpdateStatus();
  const [auto, setAuto] = useState(true);
  const bridge = isApp ? desktop() : undefined;
  useEffect(() => {
    bridge?.getAutoUpdate?.().then(setAuto);
  }, [bridge]);
  if (!isApp) return null;
  const canUpdate = !!bridge?.checkForUpdates;
  return (
    <>
      <h4>Desktop app</h4>
      <p className="hint">
        {bridge?.version ? `Version ${bridge.version}. ` : ""}
        {canUpdate ? "Updates download in the background and install the next time you close Tagged." : "This version can't update itself. Download the newest one from the Tagged releases page."}
      </p>
      {canUpdate && (
        <>
          <div className="field">
            <div className="flabel">
              Updates
              <div className="hint" aria-live="polite">{statusText(status) || "Check any time."}</div>
            </div>
            {status?.state === "ready" && (
              <button type="button" onClick={() => bridge!.restartToUpdate?.()} className="btn primary small">
                Restart now
              </button>
            )}
            <button
              type="button"
              disabled={status?.state === "checking" || status?.state === "downloading"}
              onClick={async () => {
                setStatus({ state: "checking" });
                setStatus(await bridge!.checkForUpdates!());
              }}
              className="btn small"
            >
              Check for updates
            </button>
          </div>
          <div className="field">
            <div className="flabel">
              Update automatically
              <div className="hint">Checks when Tagged opens and every 7 days.</div>
            </div>
            <Switch
              on={auto}
              label="Update automatically"
              onChange={(on) => {
                setAuto(on);
                bridge!.setAutoUpdate?.(on);
              }}
            />
          </div>
        </>
      )}
    </>
  );
}

/** The small "Update ready, restart now?" note, on every page of the desktop app. */
export function UpdateReadyNote() {
  const isApp = useIsDesktopApp();
  const [status] = useUpdateStatus();
  const [hidden, setHidden] = useState<string | null>(null);
  if (!isApp || status?.state !== "ready" || hidden === status.version) return null;
  return (
    <div role="status" className="toast right-4 bottom-[68px] left-auto flex translate-x-0 items-center gap-3">
      <span>Update ready, restart now?</span>
      <button type="button" onClick={() => desktop()?.restartToUpdate?.()} className="btn primary small">
        Restart
      </button>
      <button type="button" onClick={() => setHidden(status.version ?? "")} className="btn ghost small">
        Later
      </button>
    </div>
  );
}
