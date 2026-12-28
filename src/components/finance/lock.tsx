"use client";

// The Finance lock screen, the PIN pad, and the Lock section of Finance settings
// (src/lib/finance-lock.ts has the rules).
import { P2, NAME1, NAME2 } from "@/lib/people";
import { useCallback, useEffect, useRef, useState } from "react";
import { LockIcon } from "@/components/icons";
import { Sheet } from "@/components/sheet";
import { Switch } from "@/components/switch";
import { GroupLabel } from "@/components/ios";
import { useFinance } from "@/lib/finance";
import {
  checkPin,
  clearPin,
  faceIdOn,
  faceIdSupported,
  forgetFaceId,
  getLockVersion,
  isUnlocked,
  lockNow,
  markActive,
  refreshHasPin,
  setPin,
  setUpFaceId,
  unlockWithFaceId,
  useHasPin,
  useLockTick,
  useLockVersion,
} from "@/lib/finance-lock";

/** Four dots and a number pad. Calls onDone with the 4 numbers; also takes the keyboard. */
export function PinPad({
  title,
  sub,
  error,
  busy,
  onDone,
  extra,
}: {
  title: string;
  sub?: string;
  error?: string;
  busy?: boolean;
  onDone: (pin: string) => void;
  extra?: React.ReactNode;
}) {
  const [pin, setPinText] = useState("");
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  }, [onDone]);

  const press = useCallback(
    (k: string) => {
      if (busy) return;
      setPinText((p) => {
        if (k === "del") return p.slice(0, -1);
        if (p.length >= 4) return p;
        const next = p + k;
        if (next.length === 4) {
          setTimeout(() => {
            done.current(next);
            setPinText("");
          }, 120);
        }
        return next;
      });
    },
    [busy],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^[0-9]$/.test(e.key)) press(e.key);
      else if (e.key === "Backspace") press("del");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [press]);

  return (
    <div className="flex flex-col items-center">
      <div className="text-[20px] font-semibold">{title}</div>
      {sub && <div className="mt-1 text-center text-[14px] text-muted">{sub}</div>}
      <div className="mt-5 flex gap-4" aria-label={`${pin.length} of 4 numbers entered`}>
        {[0, 1, 2, 3].map((i) => (
          <span
            key={i}
            className={`size-3.5 rounded-pill border-2 ${error ? "border-err" : "border-accent"} ${i < pin.length ? (error ? "bg-err" : "bg-accent") : ""}`}
          />
        ))}
      </div>
      <div className="mt-3 h-5 text-[14px] font-semibold text-err" role="alert">
        {error}
      </div>
      <div className="mt-3 grid grid-cols-3 gap-x-6 gap-y-3.5">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "del"].map((k, i) =>
          k === "" ? (
            <span key={i} />
          ) : (
            <button
              key={i}
              type="button"
              onClick={() => press(k)}
              aria-label={k === "del" ? "Delete" : k}
              className={`flex size-[72px] items-center justify-center rounded-pill text-[28px] font-semibold ${k === "del" ? "text-[16px] text-muted" : "bg-surface"}`}
            >
              {k === "del" ? "Delete" : k}
            </button>
          ),
        )}
      </div>
      {extra}
    </div>
  );
}

/** Wraps every Finance page: shows the lock screen until the PIN or Face ID opens it. */
export function FinanceLockGate({ children }: { children: React.ReactNode }) {
  const { me } = useFinance();
  const hasPin = useHasPin();
  useLockTick();
  // Open for the lock version it was opened in; "Lock now" bumps the version, which closes it.
  const version = useLockVersion();
  // Start open when it was used lately, so coming back doesn't flash the lock screen.
  const [openIn, setOpenIn] = useState<number | null>(() => (typeof window !== "undefined" && isUnlocked() ? getLockVersion() : null));
  const open = openIn === version;
  const setOpen = useCallback((o: boolean) => setOpenIn(o ? getLockVersion() : null), []);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const faceTried = useRef(false);

  useEffect(() => {
    refreshHasPin().then((has) => {
      if (!has || isUnlocked()) {
        markActive();
        setOpen(true);
      }
    });
  }, [setOpen]);

  // Keep it open while it's being used; lock after 15 minutes away.
  useEffect(() => {
    if (!open) return;
    const t = setInterval(markActive, 30_000);
    const onVis = () => {
      if (document.visibilityState === "hidden") markActive();
      else if (!isUnlocked()) setOpen(false);
      else markActive();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [open, setOpen]);

  const face = faceIdOn(me);
  const tryFace = useCallback(async () => {
    if (await unlockWithFaceId()) setOpen(true);
  }, [setOpen]);

  // A remembered device asks for Face ID right away (once; the button tries again).
  useEffect(() => {
    if (open || !hasPin || !face || faceTried.current) return;
    faceTried.current = true;
    tryFace();
  }, [open, hasPin, face, tryFace]);

  if (open || hasPin === false) return <>{children}</>;
  if (hasPin === null) return <div className="min-h-[60dvh]"/>;

  async function onPin(pin: string) {
    setBusy(true);
    const r = await checkPin(pin);
    setBusy(false);
    if (r === "ok") {
      markActive();
      setError("");
      setOpen(true);
    } else setError(r === "locked" ? "Too many tries. Wait 5 minutes." : "Wrong PIN");
  }

  return (
    <div className="flex min-h-[calc(100dvh-env(safe-area-inset-top)-var(--tabbar))] flex-col items-center justify-center px-4 py-10 md:min-h-dvh">
      <span className="mb-4 flex size-14 items-center justify-center rounded-pill bg-surface text-accent">
        <LockIcon className="size-7" />
      </span>
      <PinPad
        title="Finance is locked"
        sub="Enter your PIN"
        error={error}
        busy={busy}
        onDone={onPin}
        extra={
          face ? (
            <button type="button" onClick={tryFace} className="bg-accent hover:bg-accent-hover text-accent-ink mt-6 h-12 rounded-md px-6 text-[16px] font-semibold">
              Use Face ID
            </button>
          ) : null
        }
      />
    </div>
  );
}

type Flow = null | "set" | "change" | "off";

/** Finance settings → Lock: set or change the PIN, Face ID on this device, lock now, turn off. */
export function LockSettings() {
  const { me } = useFinance();
  const hasPin = useHasPin();
  useLockTick();
  const [flow, setFlow] = useState<Flow>(null);
  const [step, setStep] = useState<"old" | "new" | "again">("new");
  const [old, setOld] = useState<string | null>(null);
  const [first, setFirst] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    refreshHasPin();
  }, []);

  const start = (f: Flow) => {
    setFlow(f);
    setStep(f === "set" ? "new" : "old");
    setOld(null);
    setFirst("");
    setError("");
  };
  const close = () => setFlow(null);

  async function onPin(pin: string) {
    setError("");
    if (flow === "off") {
      setBusy(true);
      const ok = await clearPin(pin);
      setBusy(false);
      if (ok) {
        close();
        setMsg("Lock turned off.");
      } else setError("Wrong PIN");
      return;
    }
    if (step === "old") {
      setBusy(true);
      const r = await checkPin(pin);
      setBusy(false);
      if (r !== "ok") return setError(r === "locked" ? "Too many tries. Wait 5 minutes." : "Wrong PIN");
      setOld(pin);
      setStep("new");
      return;
    }
    if (step === "new") {
      setFirst(pin);
      setStep("again");
      return;
    }
    if (pin !== first) {
      setStep("new");
      setFirst("");
      return setError("They didn't match. Try again.");
    }
    setBusy(true);
    const ok = await setPin(pin, old);
    setBusy(false);
    if (ok) {
      close();
      setMsg(flow === "set" ? "PIN set. Finance asks for it after 15 minutes away." : "PIN changed.");
    } else setError("Couldn't save the PIN. Try again.");
  }

  const face = faceIdOn(me);
  const name = me === P2 ? NAME2 : NAME1;

  async function toggleFace(on: boolean) {
    setMsg("");
    if (!on) return forgetFaceId();
    if (!me) return;
    if (!(await setUpFaceId(me, name))) setMsg("Face ID didn't set up. Try again, or use the PIN.");
  }

  const title =
    flow === "off" || step === "old"
      ? "Enter your PIN"
      : step === "new"
        ? flow === "set"
          ? "Pick a 4-number PIN"
          : "Pick a new PIN"
        : "Enter it again";

  return (
    <>
      <GroupLabel label="LOCK" />
      <section className="bg-surface/30 border border-line-soft rounded-lg divide-y divide-line-soft overflow-hidden">
        {hasPin ? (
          <>
            <div className="flex min-h-[52px] items-center gap-3 px-4">
              <span className="flex-1 text-[16px] font-semibold">Face ID on this device</span>
              {faceIdSupported() ? (
                <Switch on={face} onChange={toggleFace} label="Face ID on this device" />
              ) : (
                <span className="text-[13px] text-muted">Not on this device</span>
              )}
            </div>
            <button type="button" onClick={() => start("change")} className="flex min-h-[48px] w-full items-center px-4 text-left text-[16px] font-semibold text-accent">
              Change PIN
            </button>
            <button
              type="button"
              onClick={() => {
                lockNow();
                setMsg("");
              }}
              className="flex min-h-[48px] w-full items-center px-4 text-left text-[16px] font-semibold text-accent"
            >
              Lock now
            </button>
            <button type="button" onClick={() => start("off")} className="flex min-h-[48px] w-full items-center px-4 text-left text-[16px] font-semibold text-err">
              Turn off the lock
            </button>
          </>
        ) : (
          <div className="p-4">
            <div className="text-[16px] font-semibold">Lock Finance with a PIN</div>
            <p className="mt-0.5 text-[13px] leading-[18px] text-muted">
              A 4-number PIN just for you. Then turn on Face ID on your phone so it opens with your face. It asks again after 15 minutes away.
            </p>
            <button
              type="button"
              disabled={hasPin === null}
              onClick={() => start("set")}
              className="bg-accent hover:bg-accent-hover text-accent-ink mt-3 h-11 w-full rounded-md text-[15px] font-semibold"
            >
              Set a PIN
            </button>
          </div>
        )}
      </section>
      {msg && <p className="mt-2 px-1 text-[13px] text-muted">{msg}</p>}
      <Sheet open={flow !== null} onClose={close} title={flow === "off" ? "Turn off the lock" : flow === "change" ? "Change PIN" : "Set a PIN"}>
        <div className="py-4">
          {flow !== null && <PinPad key={`${flow}-${step}`} title={title} error={error} busy={busy} onDone={onPin} />}
        </div>
      </Sheet>
    </>
  );
}
