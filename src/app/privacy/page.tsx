import { CONTACT, NAME1, NAME2 } from "@/lib/people";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Privacy · Tagged" };

// Public (no login), because Google asks for a privacy policy before an app can use Google Calendar.
export default function PrivacyPage() {
  return (
    <main className="mx-auto w-full max-w-2xl px-5 py-10 text-[17px] leading-relaxed">
      <h1 className="text-3xl font-semibold tracking-tight">Privacy policy</h1>
      <p className="mt-1 text-sm text-muted">Last updated September 23, 2026</p>

      <p className="mt-6">
        Tagged is a private project board and home maintenance tracker used by two people, {NAME1} and{" "}
        {NAME2}. There are no public accounts or signups.
      </p>

      <h2 className="mt-8 text-xl font-semibold">What Tagged stores</h2>
      <p className="mt-2">
        The projects, maintenance items, calendar events, notes and photos we add, plus our login
        email addresses. It&apos;s stored in our own Supabase database and is only visible to us
        when logged in.
      </p>

      <h2 className="mt-8 text-xl font-semibold">Google Calendar</h2>
      <p className="mt-2">
        If one of us connects a Google account, Tagged uses Google&apos;s permission to read that
        account&apos;s list of calendars and to view, create, edit and delete events in them. It
        does this only when we view or change events in Tagged. Tagged keeps the account&apos;s
        email address and the access key Google provides, so it can stay connected. It does not
        copy or store Google events. Nothing from Google is sold, shared, used for ads, or used to
        train AI models.
      </p>
      <p className="mt-2">
        Tagged&apos;s use of information received from Google APIs follows the{" "}
        <a
          className="text-accent underline"
          href="https://developers.google.com/terms/api-services-user-data-policy"
        >
          Google API Services User Data Policy
        </a>
        , including the Limited Use requirements.
      </p>

      <h2 className="mt-8 text-xl font-semibold">Removing access</h2>
      <p className="mt-2">
        Disconnect Google in Tagged&apos;s Settings, which deletes the stored key, or remove Tagged
        at{" "}
        <a className="text-accent underline" href="https://myaccount.google.com/permissions">
          myaccount.google.com/permissions
        </a>
        .
      </p>
      {CONTACT && (
        <>
          <h2 className="mt-8 text-xl font-semibold">Contact</h2>
          <p className="mt-2">{CONTACT}</p>
        </>
      )}

      <p className="mt-10 text-sm text-muted">
        <Link href="/terms" className="underline">Terms</Link> ·{" "}
        <Link href="/login" className="underline">Tagged</Link>
      </p>
    </main>
  );
}
