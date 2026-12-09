<div align="center">

<img src="public/icon.svg" alt="ManageWallets logo" width="88" height="88" />

# ManageWallets

**A fast, private, installable budget tracker for your phone.**

Log income and expenses in seconds, automate recurring payments, and see where your money goes, all stored on your device, with no account and no server.

[**Live demo**](https://nathan-part.github.io/ManageWallets/) · [Features](#features) · [Tech stack](#tech-stack) · [Getting started](#getting-started)

![React](https://img.shields.io/badge/React-19-61dafb?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-646cff?logo=vite&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-offline--ready-5a0fc8?logo=pwa&logoColor=white)
[![License: MIT](https://img.shields.io/badge/License-MIT-22c55e)](LICENSE)

</div>

<p align="center">
  <img src="docs/screenshots/home.png" alt="Home screen with the monthly balance" width="23%" />
  <img src="docs/screenshots/history.png" alt="Transaction history grouped by day" width="23%" />
  <img src="docs/screenshots/edit-dark.png" alt="Editing a transaction in dark mode" width="23%" />
  <img src="docs/screenshots/stats-dark.png" alt="Monthly statistics in dark mode" width="23%" />
</p>

## Features

- **Quick entry**: one tap on **+**, type an amount, pick a category, done.
- **All of the month at a glance**: the home screen lists every transaction of the month in a scrollable box, grouped by day with sticky day headers. **Rechercher** opens a filter and search page.
- **End-of-month forecast**: in the current month, a small line under the balance shows the expected balance at the end of the month, adding the recurring income and subtracting the recurring payments still to come (converted into the displayed currency). It updates as each payment is added.
- **Light navigation**: four tabs (Accueil, Objectifs, Stats, Plus) around the **+** button.
- **Edit anything**: tap any transaction, recurring rule or category to change or delete it.
- **Recurring transactions**: salary, rent and subscriptions are added automatically every month. Rules can be paused and resumed, and a day like the 31st falls back to the last day of shorter months. When you add a recurring rule whose first payments fall today or earlier (e.g. subscriptions already paid this month before you started using the app), those past payments are kept in the history but **not counted in the balance** by default, so the balance matches your real account; the next ones count normally. Any transaction can be marked as not counted (shown greyed out), and **Plus → Ajuster mon solde** lists this month's expenses up to today (recurring ones pre-checked) so you can pick the ones your account had already paid.
- **Statistics**: monthly balance, a 6-month income vs. expenses chart, and a breakdown by category.
- **Clear colour coding**: expenses in red, income in green, everywhere.
- **Euro (€) and Israeli Shekel (₪) together**: every transaction and recurring rule keeps its original currency and is always listed in it (a 20 € expense stays "20 €" in the shekel view). The home totals add both currencies, converted into the displayed one, and show underneath, on a small line, the part entered in the other currency as it was entered (in the shekel view, 600 ₪ + 100 € of income reads "1 000 ₪" with "dont 100 €" below at a rate of 4, and in the euro view "250 €" with "dont 600 ₪"). Statistics and alerts also include both currencies.
- **Currency right in the amount field**: tap the € / ₪ symbol inside the amount to switch the currency of that transaction, whatever currency is displayed.
- **Savings goals**: add something you want to buy (name, emoji, price, money already set aside, optional date). They live in their own **Objectifs** tab: a summary of everything set aside (all goals converted into the displayed currency) and a grid of cards with a progress ring. Opening a goal shows how much is missing, how much to set aside per month and per week to reach it by the date, what share of your monthly savings that represents, and when you can afford it at your current pace. Add or withdraw money in one tap.
- **Refunds (IOUs)**: a "Remboursement" category for expenses and income. Mark an expense as money you advanced ("they owe me") or an income as money advanced to you ("I owe"), with the person's name. The home screen lists who owes you and whom you owe, with totals in the displayed currency; **Remboursé ✓** marks it as settled and records the reverse transaction so your balance stays right.
- **Exchange rate, safely**: the official European Central Bank rate is downloaded automatically (at most every 6 hours) from the free, keyless Frankfurter API. No API key or secret exists in the code, so the public repository exposes nothing; only the rate is downloaded, no personal data is sent, the request carries no cookie or referrer, and the response is strictly validated (plausible range, size cap). The Content Security Policy allows only that API as an external connection. The **Plus** tab shows the rate compactly with a refresh button, a small two-way € ⇄ ₪ converter, and an optional custom rate (hidden until you ask for it). The app keeps working offline with the last known rate.
- **Budget pace alert**: like a usage meter that refills on a fixed date, a card in the **Plus** tab warns you when, at your current pace, you will run out of budget before it starts over ("if you keep this up, you will have no budget left from Thursday, but your new budget only starts on Friday 1 January"), with the daily amount you can still spend. Fixed charges (rent, subscriptions) are reserved up front and only one-off spending is extrapolated, so rent on the 1st does not trigger a false alarm. The budget is either an amount you set per currency or your income for the period, and the reset day is configurable (e.g. payday).
- **Break-even summary**: the Stats tab shows how much you need to earn per month (fixed charges plus your average everyday spending over the last 3 months), compares it with your income and tells you your monthly margin or shortfall.
- **Custom categories** with emoji icons, which can also be created on the spot from the new-transaction form (**+ Nouvelle**).
- **Backup and restore** to a JSON file, so you can move to a new phone.
- **Change history**: **Plus → Historique** lists every addition, edit and deletion (transactions, recurring rules, goals, categories), grouped by day, with what changed (e.g. "80 ₪ → 95 ₪") and the automatic recurring payments marked as such. Deleted items can be restored in one tap. The last 1,000 changes are kept, on the device only.
- **Versioning**: each commit creates a new version (0.N, where N is the number of commits). The version is shown in small print at the bottom of **Plus**; tapping it lists the latest updates with their date, taken from the commit messages at build time.
- **Works offline** and installs to the home screen like a native app.
- **App-only on phones**: on a phone the site asks you to install the app first, with step-by-step instructions (and a one-tap **Install** button on Android). On iPhone, the installed app and Safari keep separate data, so this prevents entering transactions in Safari and losing them later. If data was already saved in Safari, an **Export** button lets you move it into the installed app. Add `?test` to the URL to skip this screen during development.
- **Animated launch screen**: the logo pops in with a glow and a loading bar while the app gets ready, then fades out (static HTML and CSS, so it shows from the very first frame; simplified when the system asks for reduced motion). It plays once per launch: when the page reloads right after starting (for example to install an automatic update), it is skipped.
- **Light and dark themes** that follow the system setting.

> The interface is in French.

## Privacy by design

ManageWallets is **local-first**. All data lives in the browser's IndexedDB on your device. Nothing is ever sent to a server (the only network request downloads the public € ↔ ₪ exchange rate), there is no account, no tracking and no analytics. The app also asks the browser for persistent storage so your data is not evicted.

Because nothing is synced, export a backup from time to time (**Plus → Sauvegarde → Exporter**).

### Security

- **Content Security Policy** added to the production build: only the site's own scripts, styles, fonts and images can load, and no inline script is allowed.
- **Strict backup validation**: imported files are checked field by field (identifiers, amounts, real dates between 2000 and 2100, text lengths), duplicates and unknown fields are dropped, list sizes are capped and files over 10 MB are refused. A crafted file cannot break the app, fill the phone's storage or flood it with generated recurring transactions.
- **No framing**: the app refuses to run inside an iframe on another site.
- **Dependencies audited**: `npm audit` reports no known vulnerability (a vulnerable `glob` version pulled in by the PWA build tooling is overridden in `package.json`).

## Tech stack

| Area | Choice |
| --- | --- |
| UI | React 19, TypeScript (strict) |
| Build | Vite 8 |
| Storage | IndexedDB via Dexie, with live queries (`dexie-react-hooks`) |
| PWA | `vite-plugin-pwa` (Workbox service worker, web manifest, auto-update) |
| Charts | Hand-written SVG, no chart library |
| Styling | Plain CSS with design tokens, Manrope variable font |
| Tests | Vitest |
| CI/CD | GitHub Actions → GitHub Pages |

### Implementation notes

- **Money as integers**: amounts are stored in cents to avoid floating-point rounding errors, and formatted with `Intl.NumberFormat`.
- **Timezone-safe dates**: dates are handled as local `YYYY-MM-DD` strings, so a transaction never shifts to another day.
- **Idempotent recurring engine**: each rule remembers the last date it generated. On launch and whenever the app returns to the foreground, it creates only the missing occurrences, so there are never duplicates, even after days offline.
- **Accessible charts**: the chart colours were checked for colour-blind safety and contrast, and every value is also shown as text.
- **Small bundle**: about 110 kB gzipped, with no UI framework or chart library.

## Getting started

Requires Node.js 24 (the version used by the deployment workflow; npm 11 is needed to install from the lock file).

```bash
git clone https://github.com/Nathan-Part/ManageWallets.git
cd ManageWallets
npm install
npm run dev
```

Then open http://localhost:5173. Note that the offline mode (service worker) only works with a production build: `npm run build && npm run preview`.

| Script | Description |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm test` | Run the unit tests |
| `npm run build` | Type-check and build for production into `dist/` |
| `npm run preview` | Serve the production build locally |

## Deployment

The app is a fully static site, so it can be hosted for free anywhere.

**GitHub Pages (preconfigured)**: in the repository settings, go to **Pages** and set **Source** to **GitHub Actions**. Every push to `main` then runs `.github/workflows/deploy.yml`, which tests, builds and publishes the site.

**Vercel, Netlify or Cloudflare Pages**: import the repository, use `npm run build` as the build command and `dist` as the output directory.

## Install on your phone

Open the live site, then:

- **iPhone (Safari)**: Share → **Add to Home Screen**
- **Android (Chrome)**: menu ⋮ → **Install app**

## Project structure

```
src/
├── main.tsx             # Entry point: install screen on phones, anti-framing
├── splash.ts            # Hides the launch screen once the app is ready
├── install.tsx          # "Install the app" screen
├── App.tsx              # App shell, tab navigation, recurring sync
├── db.ts                # Dexie schema (transactions, categories, recurring rules, goals), backup/restore and validation
├── db.test.ts           # Backup validation tests
├── hooks.ts             # Live-query hooks and totals
├── lib/
│   ├── money.ts         # Cents parsing/formatting, currency setting
│   ├── dates.ts         # Timezone-safe date helpers
│   ├── recurring.ts     # Pure scheduling logic for recurring rules
│   ├── budget.ts        # Budget period, spending-pace alert and break-even maths
│   ├── fx.ts            # € ↔ ₪ exchange rate (download, validation, conversion)
│   ├── goals.ts         # Savings goal plan (monthly effort, estimated date)
│   └── lib.test.ts      # Unit tests
├── components/          # Bottom sheet, entry form, lists, charts
└── pages/               # Home, Transactions, Stats, More
```

## License

[MIT](LICENSE) © Nathan-Part
