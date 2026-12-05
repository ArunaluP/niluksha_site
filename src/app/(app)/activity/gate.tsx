"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { openActivityAction, unlockActivityAction } from "./actions";
import { DotText } from "./dot-text";

/**
 * The Activity Log lock screen, drawn in green dots on the dark terminal:
 *   1 → 2 → 3 → PASSWORD (typed characters appear as dots) → WELCOME TO THE ACTIVITY LOG <NAME> → the log.
 * The password is checked on the server; no log data is sent before that.
 * Click or press any key during 1-2-3 to skip it.
 */
type Step = "1" | "2" | "3" | "password" | "welcome";
const STEP_MS = 650;
const WELCOME_MS = 1800;
const MAX_SHOWN = 12; // typed dots shown on screen

export function ActivityGate({ owner, ready }: { owner: string; ready: boolean }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("1");
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [shake, setShake] = useState(0);
  const [pending, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);

  // 1 → 2 → 3 → password
  useEffect(() => {
    if (step === "password" || step === "welcome") return;
    const next: Record<string, Step> = { "1": "2", "2": "3", "3": "password" };
    const t = setTimeout(() => setStep(next[step]), STEP_MS);
    return () => clearTimeout(t);
  }, [step]);

  useEffect(() => {
    if (step === "password") input.current?.focus();
  }, [step]);

  function skipCount() {
    if (step === "1" || step === "2" || step === "3") setStep("password");
    input.current?.focus();
  }

  function submit() {
    if (!value || pending) return;
    start(async () => {
      const r = await unlockActivityAction(value);
      if (r.ok) {
        setError(null);
        setStep("welcome");
        setTimeout(async () => {
          const o = await openActivityAction(r.ticket); // sets the unlock cookie
          if (o.ok)
            router.refresh(); // the server now sends the log
          else {
            setStep("password");
            setError("Please type the password again.");
          }
        }, WELCOME_MS);
      } else {
        setError(r.error);
        setValue("");
        setShake((n) => n + 1);
        input.current?.focus();
      }
    });
  }

  const typed = "*".repeat(Math.min(value.length, MAX_SHOWN)) + (step === "password" && !pending ? "_" : "");

  return (
    <div
      className="relative flex min-h-[420px] cursor-text flex-col items-center justify-center gap-8 px-6 py-12"
      onClick={skipCount}
      onKeyDown={() => (step === "password" ? undefined : skipCount())}
    >
      {step === "1" || step === "2" || step === "3" ? (
        <DotText key={step} lines={[step]} className="h-40 w-auto animate-[dotpop_.45s_ease-out]" label={`Starting ${step}`} />
      ) : step === "password" ? (
        <>
          <DotText lines={["PASSWORD"]} className="w-[min(520px,90%)]" />
          <div key={shake} className={shake ? "animate-[dotshake_.35s_ease-in-out]" : undefined}>
            <DotText lines={[typed || " "]} className="h-12 w-auto" lit={error ? "#ff7b72" : "#3fb950"} label={`${value.length} characters typed`} />
          </div>
          <p className="h-5 font-mono text-[12px] text-[#ff7b72]" aria-live="polite">
            {!ready ? "The Activity Log password is not set up on the server yet." : pending ? "" : error}
          </p>
          <p className="font-mono text-[11.5px] text-[#6e7681]">Type the password and press Enter</p>
        </>
      ) : (
        <DotText lines={["WELCOME TO THE", "ACTIVITY LOG", owner.toUpperCase()]} className="w-[min(640px,92%)] animate-[dotpop_.5s_ease-out]" />
      )}

      {/* the real input: invisible, over the screen, so taps open the phone keyboard */}
      <input
        ref={input}
        type="password"
        value={value}
        onChange={(e) => {
          setValue(e.target.value.slice(0, 100));
          setError(null);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") submit();
        }}
        disabled={step === "welcome" || !ready}
        autoComplete="off"
        aria-label="Activity Log password"
        className="absolute inset-0 h-full w-full cursor-text opacity-0"
      />
    </div>
  );
}

/**
 * Locks the log again as soon as the page is left or reloaded ("every time").
 * Leaving inside the app waits a moment first, because a filter change (or React's dev
 * double-mount) unmounts and mounts this again straight away; a reload or a closed tab
 * during that moment still locks it.
 */
let pendingLock: ReturnType<typeof setTimeout> | null = null;
const lockNow = () => navigator.sendBeacon("/api/activity/lock");

export function RelockOnLeave() {
  useEffect(() => {
    if (pendingLock) {
      clearTimeout(pendingLock); // still on the page
      pendingLock = null;
    }
    window.addEventListener("pagehide", lockNow);
    return () => {
      window.removeEventListener("pagehide", lockNow);
      const onHide = () => {
        if (pendingLock) clearTimeout(pendingLock);
        pendingLock = null;
        lockNow();
      };
      window.addEventListener("pagehide", onHide, { once: true });
      pendingLock = setTimeout(() => {
        pendingLock = null;
        window.removeEventListener("pagehide", onHide);
        lockNow();
      }, 1500);
    };
  }, []);
  return null;
}
