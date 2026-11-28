# Mizan | ميزان

Employee salaries and advances (سلف) for small businesses. Mobile-first and desktop-ready, Arabic (RTL) and English, light and dark, installable as an app, works offline, optional free cloud sync across devices.

Built for a chicken shop, designed to be re-branded in minutes for any other business.

![Home, mobile](docs/screenshots/mobile-home.jpg)

## What it does

- **Employees**: name, role, phone, address, national ID (masked, tap to reveal), monthly salary.
- **Employment dates**: start and end date (empty end = "Present"). Days worked are shown on the profile as end minus start (20th to 25th = 5 days). It is information only and does not change pay.
- **Pay types**: monthly salary, or daily wage (اليومية). Daily pay = days worked in the month x daily wage; advances are deducted the same way for both.
- **Intro and wordmark**: short animated intro (coin flip, Ruqaa name written in) once per session, turned off for reduced-motion.
- **Advances**: log an advance with date, amount and note, per employee, any time in the month.
- **Automatic deduction**: salary 2000, advance 200 gives 1800 remaining, another 300 gives 1500.
- **Month summary**: total salaries, total advances, remaining, and **out of the drawer** (advances already handed out plus remaining salaries already paid).
- **Pay and close**: pay one employee's remaining salary, or close the whole month. A paid month is frozen (later salary changes never rewrite history). Undo is available.
- **Overdraft warning** when advances exceed a salary.
- **History** of the last months per employee.
- **Export**: JSON backup, restore, and a month report as CSV (opens in Excel, no national IDs in it).
- **Arabic / English** with a live RTL/LTR flip. **Light / dark / auto** theme, remembered.
- **PWA**: install to the home screen, works offline.
- **Cloud sync (optional)**: Firebase Auth + Firestore on the free Spark plan. Without it the app runs fully local.

## Re-brand it (one file)

Edit [`brand.config.js`](brand.config.js): names, logo (emoji or an image in `public/`), currency, colors, language, storage key, credit line. The manifest, page title, theme colors and install name are generated from it at build time.
For a generic version, set `logo` to an emoji and delete `public/logo.png`; replace `public/icons/*` with your own icons.

## Run it

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # unit tests (money logic, storage, sync)
npm run build    # static site in dist/
```

## Cloud sync with Firebase (free, no billing)

Everything below stays on the **Spark (free) plan**. Never add a billing account.

1. Open the [Firebase console](https://console.firebase.google.com), **Add project**, turn Google Analytics off.
2. **Build > Authentication > Get started > Sign-in method**: enable **Email/Password** (and Google if you want).
   **Settings > Authorized domains**: add your site domain, e.g. `your-name.github.io`.
3. **Build > Firestore Database > Create database**, choose a nearby location, start in **production mode**. Open the **Rules** tab, paste the contents of [`firestore.rules`](firestore.rules), **Publish**.
4. **Project settings (gear) > General > Your apps > Web (`</>`)**: register the app and copy the `firebaseConfig` values into [`src/firebase.config.js`](src/firebase.config.js). These values are public identifiers, not secrets. Security comes from sign-in plus the rules.
5. Rebuild and deploy. Open the app, tap **Create account** with your own email and a password you choose.
6. Hardening: in **Authentication > Users** copy your **User UID** and change the rule to `request.auth.uid == 'YOUR_UID'`, so only that one account can ever read or write.

Data layout: `users/{uid}/employees|advances|payouts/{id}`, one document per record, so two devices editing different records never overwrite each other. Offline edits are queued and sync when you are back online. The first time a device with local data signs in, local and cloud data are merged; after that the cloud is the source of truth.

## Privacy

The national ID (الرقم القومي) is sensitive personal data.

- It is never part of the source code, sample data, tests or screenshots (fakes only).
- With cloud sync, it is stored only under your user in Firestore, behind sign-in and the rules above.
- It is masked in the UI (last 4 digits) and auto-hides 15 seconds after reveal.
- It is **not** in the CSV report. It **is** in the JSON backup, so keep backups somewhere safe.
- The app keeps a local copy on the device (browser storage and the Firestore offline cache) so it works offline. Use a device lock, and use "Erase all data" in Settings before handing a device to someone else.
- Local-only mode never sends anything anywhere.

## Tech

React 19, Vite, plain CSS (no UI framework), Cairo font bundled (no external requests), a tiny hand-written service worker, Firebase loaded lazily only when configured. The money logic is pure functions in `src/lib/calc.js`, covered by tests in `tests/`.

```
brand.config.js        one-file branding
src/firebase.config.js one-file cloud config
src/lib/calc.js        salary, advances, month totals (pure)
src/lib/store.js       reducer, validation, local storage
src/lib/sync.js        diff/merge logic for cloud sync (pure)
src/lib/cloud.js       Firebase wrapper (lazy)
src/i18n.js            Arabic and English text
```

## Credit

Designed and built by **أبو إلياس | Abu Elias**.

## Screenshots (fake demo data)

| Mobile | Employee | 
|---|---|
| ![](docs/screenshots/mobile-home.jpg) | ![](docs/screenshots/mobile-employee.jpg) |

![Desktop](docs/screenshots/desktop-home.jpg)

![Desktop, dark, English](docs/screenshots/desktop-home-dark-en.jpg)
