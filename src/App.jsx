import React, { useEffect, useState } from 'react';
import { S, connect, disconnect, events, notify, useData } from './lib/store.js';
import { isSupabaseConfigured, getSupabaseClient } from './lib/supabase.js';
import { SessionProvider, useSession } from './session.jsx';
import Setup from './pages/Setup.jsx';
import Login from './pages/Login.jsx';
import { Home, Find, Bill, Returns, Transfer, Retag, Opening } from './pages/StorePages.jsx';
import { Count } from './pages/Count.jsx';
import { Receive } from './pages/Receive.jsx';
import { Dashboard, Approvals, Garments, Deliveries, Catalogue, Reports, Movements, Settings } from './pages/ManagePages.jsx';

const PAGES = { home: Home, count: Count, receive: Receive, bill: Bill, returns: Returns, transfer: Transfer, find: Find, retag: Retag, opening: Opening, dashboard: Dashboard, approvals: Approvals, garments: Garments, deliveries: Deliveries, catalogue: Catalogue, reports: Reports, movements: Movements, settings: Settings };

let started = false;
export default function App() {
  return <SessionProvider><Root /></SessionProvider>;
}
function Root() {
  useData();
  const { route, sheet, closeSheet, toastMsg, toast } = useSession();
  const needAuth = isSupabaseConfigured();
  const [authReady, setAuthReady] = useState(!needAuth);
  const [session, setSession] = useState(null);

  useEffect(() => {
    events.onWriteError = (e) => {
      console.error(e);
      if (e && e.code === 'invalid_argument') { S.readOnly = true; notify(); toast('You can view this demo but not change it. Ask the owner for Contributor access.'); }
      else toast('Could not save. Check your connection and try again.');
    };
  }, [toast]);

  useEffect(() => {
    if (!needAuth) {
      if (!started) { started = true; connect(); }
      return undefined;
    }
    let alive = true;
    let sub = null;
    getSupabaseClient().then((sb) => {
      if (!alive || !sb) return;
      sb.auth.getSession().then(({ data }) => {
        if (!alive) return;
        setSession(data?.session || null);
        setAuthReady(true);
      });
      const { data } = sb.auth.onAuthStateChange((_ev, next) => {
        if (!alive) return;
        setSession(next || null);
        setAuthReady(true);
      });
      sub = data?.subscription || null;
    });
    return () => { alive = false; sub?.unsubscribe?.(); };
  }, [needAuth]);

  useEffect(() => {
    if (!needAuth) return;
    if (session) {
      S.authEmail = session.user?.email || null;
      if (!started) { started = true; connect(); }
    } else if (started) {
      started = false;
      disconnect();
    }
  }, [needAuth, session]);

  useEffect(() => { const k = (e) => e.key === 'Escape' && closeSheet(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [closeSheet]);

  if (!authReady) return <main className="p-5 max-w-[560px]"><div className="bg-surface border border-line rounded-xl p-4">Checking sign-in…</div></main>;
  if (needAuth && !session) return <Login />;
  if (!S.ready) return <main className="p-5 max-w-[560px]"><div className="bg-surface border border-line rounded-xl p-4">Loading stock data…</div></main>;
  const Page = PAGES[route[0]] || Home;
  return (
    <>
      {S.config ? <Page param={route[1]} /> : <Setup />}
      {sheet && (
        <div className="fixed inset-0 bg-black/45 flex items-end sm:items-center justify-center z-40 p-4" onClick={closeSheet}>
          <div role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()} className="bg-surface rounded-2xl max-w-[520px] w-full max-h-[85vh] overflow-y-auto p-5 flex flex-col gap-3">{sheet()}</div>
        </div>
      )}
      {toastMsg && <div role="status" className="fixed left-1/2 -translate-x-1/2 bottom-[calc(20px+env(safe-area-inset-bottom,0px))] bg-ink text-ground px-4 py-2.5 rounded-[10px] text-sm z-50 max-w-[90vw]">{toastMsg}</div>}
    </>
  );
}
