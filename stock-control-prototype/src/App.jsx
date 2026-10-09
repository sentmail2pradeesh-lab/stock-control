import { useEffect } from 'react';
import { S, UI, TOAST, notify, closeSheet } from './domain/store.js';
import { person, storeById, currentStore } from './domain/moves.js';
import { useStore, useRoute } from './ui/hooks.js';
import { Card } from './ui/primitives.jsx';
import { SetupPage } from './pages/Setup.jsx';
import { OverviewPage } from './pages/Overview.jsx';
import { GarmentsPage } from './pages/Garments.jsx';
import { ReceivePage } from './pages/Receive.jsx';
import { MovementsPage } from './pages/Movements.jsx';
import { CountPage } from './pages/Count.jsx';
import { ReportsPage } from './pages/Reports.jsx';
import { SettingsPage } from './pages/Settings.jsx';

/** One page per workflow step. Extra segments after the name are passed in as args (tabs, record ids). */
const PAGES = {
  overview: OverviewPage, garments: GarmentsPage, receive: ReceivePage, movements: MovementsPage,
  count: CountPage, reports: ReportsPage, settings: SettingsPage,
};

export default function App() {
  useStore();
  const [name, ...args] = useRoute();

  // Changing page closes any open sheet and the mobile menu, as the screens always did.
  useEffect(() => {
    const onHash = () => { UI.sheet = null; UI.navOpen = false; notify(); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && UI.sheet) closeSheet(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  let page;
  if (!S.ready) {
    page = <div className="p-5 max-w-[560px] mx-auto"><Card>Loading stock data…</Card></div>;
  } else if (!S.config) {
    page = <SetupPage />;
  } else {
    if (!person(UI.me).id) UI.me = 'p1';
    if (!storeById(UI.storeId)) UI.storeId = currentStore();
    const Page = PAGES[name] || OverviewPage;
    page = <Page args={args} />;
  }
  return <>{page}<Toast /></>;
}

/** Shown on every screen, including setup, so errors are never silent. */
function Toast() {
  if (!TOAST.msg) return null;
  return (
    <div role="status" className="fixed left-1/2 -translate-x-1/2 bottom-5 bg-ink text-ground px-4 py-2.5 rounded-[10px] text-sm z-30 max-w-[90vw]">
      {TOAST.msg}
    </div>
  );
}
