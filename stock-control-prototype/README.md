# RFID Stock Control · working prototype

A working prototype of the RFID stock control system: opening stock, receiving, billing, returns, transfers, tag replacement, the morning count with review and approvals, reports, and the manager pages.

It is a React and Tailwind app built with Vite. There is no backend.

**The RFID reader is simulated.** "Start reading" generates reads from the demo stock, so you can demo it without hardware.

## Run it

You need Node.js 20.19 or newer (22 is recommended).

```bash
npm install
npm run dev
```

Then open http://localhost:5173. To try it on a phone on the same Wi-Fi, use `http://<your-laptop-ip>:5173` (the dev server listens on the network).

To test the production build:

```bash
npm run build
npm run preview
```

`npm run preview` serves the build at http://localhost:5173.

The app is an ES-module bundle, so it no longer works when you double-click `index.html`. Use one of the commands above.

## First run

You'll see **Set up your stores**. Keep "Add a sample catalogue, stock and history" ticked and press **Set up stores**. That creates:

- 2 stores (Indiranagar, Koramangala) with 4 zones each
- 39 products and about 1,200 tagged garments
- a week of count history
- a delivery and a transfer on their way, and returns waiting for inspection
- deliberately awkward cases for the count to catch: missing pieces, dead tags, stray tags, and a transfer item that never left the shop

To switch user, use the avatar at the top right. Priya and Arun are staff, Karthik manages Koramangala, and Meera is the owner. Staff can propose but not approve.

## Where data is kept

- **Run locally (`npm run dev` or `npm run preview`):** in the browser's localStorage. Each browser has its own copy. Clear it with **Settings → Erase all data**.
- **Published as a Claude artifact:** in the artifact's shared database, so everyone who opens the page sees the same stores live.

The code picks the right one automatically (`startStore()` in `src/domain/store.js`).

## A 5-minute demo

1. **Morning count** (step 5) → Start count. Read each zone (Start reading, then Stop, then Save zone), then Finish scanning and review.
2. In the review: tag-search one not-detected garment, then mark another "Found · tag damaged" and replace its tag. Propose a write-off on a third, then approve it in the Approvals panel.
3. Back in the review, complete the count. The report opens with the WhatsApp summary.
4. **Receive stock** (step 3) → open the delivery → Scan carton → decide on each shortage and unknown tag → Accept.
5. **Overview** for the accuracy trend, and **Stock movements → Ledger** for the last seven days.

## Code map

The screens are React components. The logic they call lives in `src/domain/`, which has no React in it, so the rules can be read and tested on their own.

| File | What's in it |
| --- | --- |
| `index.html` | The page shell. Loads `src/main.jsx` |
| `src/index.css` | Tailwind setup, colour tokens (light and dark) and the base styles |
| `src/main.jsx` | Starts storage and mounts the app |
| `src/App.jsx` | Routing by URL hash to the seven workflow steps, the loading and setup gates, and the toast |
| `src/ui/Shell.jsx` | Numbered workflow sidebar, top bar, store picker, user avatar, and the sheet host |
| `src/ui/sheets.jsx` | Sheet contents: sign-in, tag search, garment detail, text-file fallback |
| `src/ui/primitives.jsx` | Shared building blocks (buttons, cards, chips, fields, tables, tabs) as Tailwind class strings |
| `src/ui/GarmentCard.jsx` | The garment detail card, used by Garments, Movements and the sheets |
| `src/ui/common.jsx` | "View-only" and "manager only" notices |
| `src/ui/hooks.js` | Re-renders on state changes; reads the route |
| `src/pages/Overview.jsx` | Step overview: stats, today's count, accuracy trend, all stores |
| `src/pages/Garments.jsx` | Steps 1–2: status tabs, search, paging, register a delivery |
| `src/pages/Receive.jsx` | Step 3: cartons and their outcomes, and opening stock |
| `src/pages/Movements.jsx` | Step 4: Sale, Return, Transfer, Tag replacement and the 7-day Ledger tabs |
| `src/pages/Count.jsx` | Step 5: start (pause or reconcile), scan, review with approvals, complete |
| `src/pages/Reports.jsx` | Step 6: completed counts, and each report with its item tables |
| `src/pages/Settings.jsx` | Stores, Catalogue, People & access, and Data (backup, erase) |
| `src/pages/Setup.jsx` | First-run setup |
| `src/domain/store.js` | Shared state, storage adapters (browser or shared database), the write queue, and `notify()` |
| `src/domain/moves.js` | Garment lookups, roles, `identify()`, `scanGarment()`, and `applyMove()`: the only place a status changes |
| `src/domain/counts.js` | Count lifecycle, the simulated reader, classification, outcomes, approvals, the report and the WhatsApp summary |
| `src/domain/actions.js` | User actions as plain functions: sales, returns, transfers, tags, receiving, count outcomes, catalogue, settings, backup |
| `src/domain/seed.js` | Setup and demo data generator; erase |
| `src/domain/sgtin.js` | SGTIN-96 tag-number encoder |
| `src/domain/rules.js` | The garment state machine and the status, movement and outcome labels |
| `src/domain/format.js` | Formatting, ids, and CSV helpers |
| `src/domain/files.js` | Saving files (host download, browser download, or a copy-the-text sheet) |

**Rules the code keeps:**
- `applyMove()` in `src/domain/moves.js` is the only function that changes a garment's status, and every change writes a movement row.
- A scan never changes stock by itself. Counts produce exceptions that people decide on.
- Write-offs, unknown-tag registrations, transfer corrections and reinstatements need a manager's approval.
- A retired tag is refused at scan. Receiving and accepting need a manager, and both pause while a count is running.

**Simulation-only fields:** garments carry `z` (which zone they sit in), `ph` (`ok`, `missing` or `dead` tag) and `stay` (never left on a transfer). Only the simulated reader uses these. The real system has no such fields.

To rename the product, change the business name in **Settings**, or the default in the setup form (`src/pages/Setup.jsx`). The colours live in the `:root` variables at the top of `src/index.css`.

## Tests

```bash
npm test
```

Two files run under Vitest with a headless DOM:

- `tests/flow.test.js` drives the domain layer through the whole demo flow (count, approvals, receive, bill, returns, transfer, retag, opening stock, catalogue import, delivery). It runs twice: once on browser storage, and once on a simulated shared database with network delays, which is what runs inside Claude.
- `tests/ui.test.jsx` renders the real app: first-run setup, every screen, and a few clicks through the count reader and the bill. It fails if any screen logs a console error.

## What this prototype is not

This is for demos and review, not for running a real store:
- Sign-in is a person picker, not OTP or a PIN.
- WhatsApp opens a prepared message rather than sending through the WhatsApp Business Platform.
- There's no backend: data lives in the browser or the artifact.
- Hardware integration (the Chainway SDK) isn't included.

The production system is the separate `rfid-stock-control` repo (NestJS, PostgreSQL, Next.js, Capacitor).
