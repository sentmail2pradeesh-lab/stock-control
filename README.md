# RFID Stock Control · working prototype

A working prototype of the RFID stock control system: opening stock, receiving, billing, returns, transfers, tag replacement, the morning count with review and approvals, reports, and the manager pages.

Built with **React 18**, **Tailwind CSS 4** and **Vite**. **The RFID reader is simulated**: "Start reading" generates reads from the demo stock, so it can be demoed without hardware.

## Run it

Needs Node.js 20 or newer.

```bash
npm install
npm run dev
```

Open http://localhost:5173. To try it on a phone on the same Wi-Fi, use the "Network" address Vite prints, for example `http://192.168.1.20:5173`.

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server with hot reload |
| `npm run build` | Production build into `dist/` (deploy it to any static host) |
| `npm run build:single` | One self-contained HTML file in `dist/` (used for the Claude artifact) |
| `npm run preview` | Serves the production build locally |
| `npm test` | Every flow and every screen (31 tests) |

## First run

You'll see **Set up your stores**. Keep "Add a sample catalogue, stock and history" ticked and press **Set up stores**. That creates:

- 2 stores (Indiranagar, Koramangala) with 4 zones each
- 39 products and about 1,200 tagged garments
- a week of count history
- a delivery and a transfer on their way, and returns waiting for inspection
- deliberately awkward cases for the count to catch: missing pieces, dead tags, stray tags, and a transfer item that never left the shop

To switch user, use the avatar at the top right. Priya and Arun are staff, Karthik manages Koramangala, and Meera is the owner. Staff can propose but not approve.

## A 5-minute demo

1. **Count** → Start count. Read each zone (Start reading, then Stop, then Save zone), then Finish scanning.
2. In the review: tag-search one item, mark one "Found, tag dead", and propose a write-off on another.
3. **Approvals** → approve it. Back in **Count** → Complete count. The report opens with the WhatsApp summary.
4. **Receive** → open the delivery → Scan carton → decide on the shortages → Accept.
5. **Dashboard** and **Movement log**.

## Project structure

```
src/
  main.jsx               entry point
  App.jsx                routing (#/count, #/reports/...), sheet and toast hosts
  index.css              Tailwind import and design tokens (colours, fonts, dark mode)
  session.jsx            signed-in person, current store, toasts, bottom sheet
  lib/                   plain JavaScript, no React: the business rules
    store.js             storage (Claude artifact database or localStorage), useData() hook
    domain.js            garment state machine, applyMove(), registerGarments(), roles, lookups
    count.js             simulated reader, count classification, completion, approvals, retag
    seed.js              setup and demo data
    files.js             CSV parsing and file downloads
    utils.js             formatting, SGTIN-96 EPC encoder
  components/
    ui.jsx               Button, Card, Chip, Field, Table, Tabs and other Tailwind building blocks
    Shell.jsx            sidebar, top bar, user switcher
    shared.jsx           garment card, size availability, tag search
  pages/
    Setup.jsx
    StorePages.jsx       Home, Find, Bill, Returns, Transfer, Replace tag, Opening stock
    Count.jsx            Count start, scanning, review, completion
    Receive.jsx          Deliveries and transfers arriving
    ManagePages.jsx      Dashboard, Approvals, Garments, Deliveries, Catalogue, Reports, Movement log, Settings
tests/
  flows.js               every business flow, run against both storage modes
  pages.test.jsx         renders every screen and clicks through a count
```

**Rules the code keeps:**
- `applyMove()` in `src/lib/domain.js` is the only function that changes a garment's status, and every change writes a movement row.
- A scan never changes stock by itself. Counts produce exceptions that people decide on.
- Write-offs, unknown-tag registrations and transfer corrections need a manager's approval.

**How data reaches the screens:** everything lives in the `S` object in `store.js`. Components call `useData()`, which re-renders them whenever data changes, locally or from another device.

**Simulation-only fields:** garments carry `z` (which zone they sit in), `ph` (`ok`, `missing` or `dead` tag) and `stay` (never left on a transfer). Only the simulated reader uses these. The real system has no such fields.

**Styling:** Tailwind utility classes throughout. The colours are CSS variables in `src/index.css`, exposed to Tailwind as `bg-accent`, `text-muted`, `border-line` and so on, with dark-mode values in the same file. Change the brand there.

## Where data is kept

- **Run locally:** in the browser's localStorage. Each browser has its own copy. Reset it with **Settings → Erase all data**.
- **Published as a Claude artifact:** in the artifact's shared database, so everyone who opens the link sees the same stores live.

`connect()` in `src/lib/store.js` picks the right one automatically.

## What this prototype is not

This is for demos and review, not for running a real store:
- Sign-in is a person picker, not OTP or a PIN.
- WhatsApp opens a prepared message rather than sending through the WhatsApp Business Platform.
- There's no backend: data lives in the browser or the artifact.
- Hardware integration (the Chainway SDK) isn't included.

The production system is the separate `rfid-stock-control` repo (NestJS, PostgreSQL, Next.js, Capacitor).
