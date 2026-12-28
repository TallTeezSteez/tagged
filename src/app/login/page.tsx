"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Logo } from "@/components/logo";
import { logIn } from "./actions";

const inputClass =
  "w-full rounded-lg border border-line bg-surface px-4 py-3.5 text-base outline-none focus:border-accent";

export default function LoginPage() {
  const [error, formAction, pending] = useActionState(logIn, null);

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-5 py-12">
      <h1 aria-label="Tagged">
        <Logo size={44} textClass="text-4xl" />
      </h1>
      <p className="mt-1 text-muted">Log in to see your projects.</p>

      <form action={formAction} className="mt-8 flex flex-col gap-3">
        <input
          name="email"
          type="email"
          autoComplete="email"
          placeholder="Email"
          required
          className={inputClass}
        />
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          placeholder="Password"
          required
          className={inputClass}
        />
        {error && <p className="text-sm text-err">{error}</p>}
        <button
          type="submit"
          disabled={pending}
          className="bg-accent hover:bg-accent-hover text-accent-ink mt-2 rounded-md py-3.5 text-base font-semibold"
        >
          {pending ? "Logging in…" : "Log in"}
        </button>
      </form>
      <p className="mt-8 text-center text-sm text-muted">
        <Link href="/privacy" className="underline">Privacy</Link> ·{" "}
        <Link href="/terms" className="underline">Terms</Link>
      </p>
    </main>
  );
}
