import { CONTACT, NAME1, NAME2 } from "@/lib/people";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Terms · Tagged" };

// Public (no login), because Google asks for terms of service before an app can use Google Calendar.
export default function TermsPage() {
  return (
    <main className="mx-auto w-full max-w-2xl px-5 py-10 text-[17px] leading-relaxed">
      <h1 className="text-3xl font-semibold tracking-tight">Terms of service</h1>
      <p className="mt-1 text-sm text-muted">Last updated September 23, 2026</p>

      <p className="mt-6">
        Tagged is a private app for {NAME1} and {NAME2}. Only those two accounts can use it, and
        new signups are turned off.
      </p>
      <p className="mt-4">
        It&apos;s provided as-is, with no guarantees, for our own household planning. We&apos;re
        responsible for what we put in it and for the Google accounts we choose to connect.
        Connecting Google is optional and can be undone at any time in Settings.
      </p>
      <p className="mt-4">
        How Tagged handles information is described in the{" "}
        <Link href="/privacy" className="text-accent underline">privacy policy</Link>.
      </p>
      {CONTACT && (
        <>
          <h2 className="mt-8 text-xl font-semibold">Contact</h2>
          <p className="mt-2">{CONTACT}</p>
        </>
      )}

      <p className="mt-10 text-sm text-muted">
        <Link href="/privacy" className="underline">Privacy</Link> ·{" "}
        <Link href="/login" className="underline">Tagged</Link>
      </p>
    </main>
  );
}
