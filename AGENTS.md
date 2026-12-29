# Tagged: rules for coding agents

Tagged is a private app for two people to run a house: projects, upkeep, meals, money, calendar.
Next.js (App Router) + TypeScript + Tailwind, plain Postgres and photo storage (at Neon), Vercel. Free plans only.

## The owner
The owner isn't a developer. Plain words, lead with the answer, give a clear pick. Open the pull request, wait for the checks
and the Vercel preview, and merge once they pass. Ask before deleting, moving or overwriting anything outside the change.
**Database changes and anything risky wait for the owner's "go".**

## Rules that don't bend
1. **This repo is public. Nothing personal goes in:** no names, emails, login ids, addresses, account names or real amounts, also
   not in tests, comments, commit messages or the preview page. Write "the owner". Keys live in Vercel, never in code.
2. **The two people are `P1` and `P2`** (`src/lib/people.ts`). Names, login ids, the address and the time zone come from the
   environment. Always compare with `P1` / `P2`, never with `"one"` / `"two"` typed out: an older database has other words for
   them (`NEXT_PUBLIC_PERSON_1_KEY`, `_2_KEY`), and TypeScript can't catch that mistake. Rows with a column named after a person
   (`split_one`, `contrib_one`, `contrib_two`) go through `fromDb` / `toDb`.
3. **Who sees what is decided by the database** (row level security), except projects assigned to person one alone, which are only
   hidden on person two's screens (`forViewer` in `src/lib/store.tsx`). Private projects (`cards.private_to`), Finance and the
   Work board are enforced by the database. `npm run test:db` checks it.
4. **Two people edit at once.** Save only the fields that changed (`changedFields`, `src/lib/live-sync.ts`), never a whole-row upsert.
   No browser pop-ups: use `notify()` and `askConfirm()`.
5. **One look across the owner's apps.** `theme/` is a copy of the shared theme (master: the `theme/` folder in the `app-team` repo; read
   `theme/README.md`). Never write a color, corner size or shadow by hand. `src/app/globals.css` is only Tagged's own parts.
6. **Free plans.** Vercel allows about 100 builds a day: batch small changes, check locally, push once.
7. **Never use the word "tag" for a feature.** Labels are "categories".

## Database changes
- `database/schema.sql` is the whole database for a new project. A change goes in `database/migrations/` as a new numbered file **and**
  into `schema.sql`. Add-only where you can. Write it in the branch; it's applied to the live database after the merge, on the owner's go.
- The live database is older than `schema.sql`: there `is_owner()` and the two people have other names. A migration that uses either has
  to be written for the live one too. Say so in the pull request.
- New screens treat a missing table or column as "not there yet" and stay hidden, so the order of merge and migration doesn't matter.

## Words that differ between the app and the code
Areas = `folders`. Backlog = `someday`, Up Next = `todo`. Upkeep = `maintenance`. Someday and Anytime follow Things' rules (`listBuckets`
in `src/lib/lists.ts`): anything with a due date, or a When day still to come, lives only in Today or Upcoming.

## Map
- `src/backend/`: Tagged's own backend, plain Postgres and web code only: logging in, rows, photos, live updates. It answers the calls
  supabase-js makes, at `/api/db`, so screens use the client from `src/lib/supabase`. Requests run as the role `authenticated` with the login's
  id, so the row rules in the database decide. A new table is live by itself: `select backend.watch();` after making it.
- `src/lib/store.tsx`: projects, steps, upkeep, chores, calendar, inbox (live). `work-board.tsx`, `boards.tsx`, `finance.tsx`,
  `meals.tsx`, `meal-prep.tsx`, `freezer.tsx`, `food-storage.tsx`, `focus.tsx`: their own stores, each on its own live channel.
- `src/lib/finance-math.ts` (every money number; plain file, also used by the server), `meals-math.ts`, `habits-math.ts`, `chores.ts`, `lists.ts`.
- `src/components/app-shell.tsx` (menu, tab bar), `app-rail.tsx` (the bar on the far left; add a line to `CHANGES` there with each
  change people will notice), `row-menu.tsx` (right-click), `quick-find.tsx`.
- `src/app/(app)/projects/lists.tsx`: Home, the lists, Area pages. `src/components/project/`: project and step pages, When, the Matrix, comments.
- `src/app/api/`: `db` (the way into `src/backend`), `capture` (Inbox from the phone, browser and email), `mcp` (the Claude connection), `ai`, `google`, `tick`
  (reminders and other timed work, knocked on every 5 minutes: `docs/timed-jobs.md`) and `push`, `finance` and `backup` (home server, by key), `meals`.
- `src/lib/boot-scripts.ts` runs before the page draws. It and `layout.tsx` must never import a value from a `"use client"` file.
- `src/app/tagged3-gallery`: every main screen with made-up data, only in development (`?screen=lists | finance | meals | settings…`).
- `desktop/`: the Windows window around the website. `extension/brave/`: the browser button (after a change raise its version and run
  `npm run extension:zip`).

## Before every pull request
`npm run typecheck`, `npm run lint`, `npm test`, `npm run build`. Changed the database: `npm run test:db`. Changed `theme/`: `npm run test:theme`.
Look at what you changed on the preview page, on a phone width and a computer width.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
