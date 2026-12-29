# Tagged

One app for two people to run a house: projects, to-dos, upkeep, meals, money and the calendar. It works on a phone, a tablet and a computer, and changes show up on the other person's screen right away.

Tagged is one private copy per home. There are no public accounts: you run your own (free plans are enough) and only the two of you can sign in.

- **Windows app:** [Tagged-Setup.exe](https://github.com/TallTeezSteez/tagged/releases/latest/download/Tagged-Setup.exe). It opens the author's copy, so it's only useful with an invite there. To make one for your own copy, see [desktop/README.md](desktop/README.md).
- **More about it, with pictures:** https://draftlineapps.com/tagged

## What's in it

- **Projects** with steps, notes, photos, files, budgets and things to buy, in lists like Today, Upcoming, Anytime and Someday
- **Upkeep:** repeating house, vehicle and pet jobs, and a weekly chore chart
- **Meals:** recipes (typed, from a web page, or from a photo of a cookbook), a weekly plan, a shared grocery list that works with no signal, a pantry and a freezer
- **Finance:** bills, paychecks, cards and loans, savings goals and receipts, behind its own PIN
- **Calendar** with linked Google, iCloud and Outlook calendars
- **Pomodoro timer, habits and countdowns**
- **A private Work board** for one of you
- An **AI assistant** that uses your own key, and a connection for Claude

## Run your own

You need free accounts at [Neon](https://neon.com) (the database and the photos) and [Vercel](https://vercel.com) (the website), and [Node](https://nodejs.org) on your computer for step 3.

1. **Database.** Make a Neon project. Under **Object storage**, make a private bucket named `photos`.
2. **Website.** Import this repo in Vercel. In Neon, open **Settings > Vercel**, connect that Vercel project, and tick the `AWS_` settings too.
3. **Tables and logins.** With `DATABASE_URL` and `NEXT_PUBLIC_APP_URL` set, run `npm install`, then `npm run db:new -- one@example.com two@example.com`. It prints two ids and two first passwords.
4. Add the settings listed in [.env.example](.env.example) in Vercel, with those ids, and redeploy.
5. Open your address, sign in, change the password in Settings, and add it to your phone's home screen.
6. **Reminders:** [set up the 5-minute knock](docs/timed-jobs.md).

Optional: [receipts and an Excel copy on a home server](docs/finance-home-server.md), [a nightly photo backup](docs/photo-backup.md), [sending email to your Inbox](docs/email-capture-worker.js), and the browser button in [extension/brave](extension/brave).

Nobody can sign up: only the two logins you made get in.

## Work on the code

```
npm install
npm run dev        # http://localhost:3000 (needs .env.local)
npm test
npm run test:db    # runs schema.sql on a plain Postgres and checks who can see what
```

With no database, `/tagged3-gallery` shows the screens with made-up data, like `/tagged3-gallery?screen=lists&shell=1`.

Rules for coding agents: [AGENTS.md](AGENTS.md).

## License

[MIT](LICENSE). Fonts: IBM Plex and Atkinson Hyperlegible Next (SIL OFL). Colors: Catppuccin (MIT).
