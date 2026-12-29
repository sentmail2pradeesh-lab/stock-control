import React, { useEffect, useState } from 'react';
import { S } from '../lib/store.js';
import { person, myStores, roleLabel } from '../lib/domain.js';
import { getReaderInfo } from '../lib/reader.js';
import { signOutSupabase } from '../lib/supabase.js';
import { useSession, useStore } from '../session.jsx';
import { cx, Chip } from './ui.jsx';

const NAV = [
  ['Store', [['home', 'Home'], ['count', 'Count'], ['receive', 'Receive'], ['bill', 'Bill'], ['returns', 'Returns'], ['transfer', 'Transfer'], ['find', 'Find a garment'], ['retag', 'Replace tag'], ['opening', 'Opening stock']]],
  ['Manage', [['dashboard', 'Dashboard'], ['approvals', 'Approvals'], ['garments', 'Garments'], ['deliveries', 'Deliveries'], ['catalogue', 'Catalogue'], ['reports', 'Reports'], ['movements', 'Movement log'], ['settings', 'Settings']]],
];
const Badge = ({ n }) => (n ? <span className="bg-[#E08A2E] text-[#1A1F1C] text-xs font-bold px-2 rounded-full">{n}</span> : null);

/** Sidebar on desktop, drawer on phones, top bar with store and user. */
export default function Shell({ title, sub, narrow, children }) {
  const { me, setStoreId, route, openSheet } = useSession(); const sid = useStore(); const [open, setOpen] = useState(false);
  const [reader, setReader] = useState(null);
  useEffect(() => { let alive = true; getReaderInfo().then((i) => { if (alive) setReader(i); }); return () => { alive = false; }; }, []);
  const pend = Object.values(S.approvals).filter((a) => a.status === 'pending').length;
  const inb = Object.values(S.inbound).filter((d) => d.status === 'open' && d.to === sid).length;
  const badge = { approvals: pend, receive: inb };
  const storageLabel = S.store.mode === 'supabase'
    ? 'Cloud DB synced (Supabase).'
    : S.store.mode === 'shared'
      ? 'Data is shared live with everyone who opens this page.'
      : 'Data is saved on this device only.';
  const mode = reader?.ready
    ? `Hardware reader connected (${reader.region || 'UHF'}). ${storageLabel}`
    : S.store.mode === 'supabase'
      ? `Demo: the reader is simulated. ${storageLabel}`
      : S.store.mode === 'shared'
        ? `Demo: the reader is simulated. ${storageLabel}`
        : `Demo: the reader is simulated. Data is saved in this browser only.`;
  return (
    <div className="flex min-h-screen">
      {/* CHANGED: thin dark scrollbar on the sidebar */}
      <nav aria-label="Main" className={cx('bg-chrome text-white px-3 py-[18px] flex-col gap-0.5 overflow-y-auto w-[248px] shrink-0 [scrollbar-width:thin] [scrollbar-color:#3A4540_transparent]', 'lg:flex lg:sticky lg:top-0 lg:h-screen', open ? 'flex fixed inset-y-0 left-0 z-30 w-[270px] pt-[calc(18px+env(safe-area-inset-top,0px))]' : 'hidden')}>
        <div className="text-[13px] tracking-wide text-[#B9C2BC] px-2.5 pb-3">{S.config.business}</div>
        {NAV.map(([sec, items]) => (
          <React.Fragment key={sec}>
            <div className="text-xs text-[#97A19B] px-2.5 pt-3.5 pb-1">{sec}</div>
            {items.map(([k, l]) => (
              <a key={k} href={'#/' + k} onClick={() => setOpen(false)} aria-current={route[0] === k ? 'page' : undefined}
                className={cx('flex items-center justify-between min-h-10 px-3 rounded-lg no-underline text-[15px]', route[0] === k ? 'bg-[#0F5F5A] text-white font-semibold hover:text-white' : 'text-[#DDE3DF] hover:bg-chrome2 hover:text-white')}>{l}<Badge n={badge[k]} /></a>
            ))}
          </React.Fragment>
        ))}
      </nav>
      {open && <div className="fixed inset-0 bg-black/45 z-20 lg:hidden" onClick={() => setOpen(false)} />}
      <div className="flex-1 min-w-0 flex flex-col pb-[env(safe-area-inset-bottom,0px)]">
        <div className={cx('text-xs px-3 pb-1.5 pt-[calc(6px+env(safe-area-inset-top,0px))] text-center', reader?.ready ? 'bg-accent-soft text-accent' : 'bg-info-soft text-info')}>{mode}{S.readOnly ? ' You have view-only access.' : ''}</div>
        <header className="bg-chrome text-white px-4 py-2.5 flex items-center gap-2.5 sticky top-[env(safe-area-inset-top,0px)] z-10">
          <button type="button" onClick={() => setOpen(true)} aria-label="Menu" className="lg:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg bg-transparent border-0 text-white cursor-pointer">
            <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
          </button>
          <div className="flex-1 min-w-0 flex flex-col"><b className="text-base truncate">{title}</b>{sub && <span className="text-xs text-[#B9C2BC] truncate">{sub}</span>}</div>
          <select aria-label="Store" value={sid} onChange={(e) => setStoreId(e.target.value)} className="text-sm bg-chrome2 text-white border border-[#3A4540] rounded-lg min-h-9 px-2 max-w-[130px] sm:max-w-[180px]">
            {myStores(me).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <button type="button" onClick={() => openSheet(() => <WhoSheet />)} aria-label={`Switch user, signed in as ${person(me).name}`} className="w-9 h-9 rounded-full bg-[#0F5F5A] text-white border-0 font-semibold text-[13px] cursor-pointer shrink-0">{person(me).initials}</button>
        </header>
        {/* CHANGED: mx-auto centres the content */}
        <main className={cx('p-3.5 sm:p-5 flex flex-col gap-4 w-full mx-auto', narrow ? 'max-w-[560px]' : 'max-w-[1120px]')}>{children}</main>
      </div>
    </div>
  );
}
function WhoSheet() {
  const { me, setMe, closeSheet } = useSession();
  return (
    <>
      <h2 className="text-[17px] font-semibold m-0">Who is using the app?</h2>
      <p className="text-[13px] text-muted m-0">Demo sign-in. The real app uses phone OTP for managers and a PIN on shared readers.</p>
      <div className="bg-surface border border-line rounded-xl overflow-hidden">
        {S.config.people.map((p) => (
          <button key={p.id} type="button" onClick={() => { setMe(p.id); closeSheet(); }} className="w-full flex justify-between items-center gap-2 px-4 py-3 border-0 border-t border-line2 first:border-t-0 bg-transparent text-ink text-left cursor-pointer">
            <span className="flex flex-col"><b>{p.name}</b><span className="text-[13px] text-muted">{roleLabel(p)}</span></span>{p.id === me && <Chip kind="ok">Signed in</Chip>}
          </button>
        ))}
      </div>
      {S.store?.mode === 'supabase' && (
        <div className="flex items-center justify-between gap-2 pt-1 text-[13px]">
          <span className="text-muted truncate">{S.authEmail || 'Cloud account'}</span>
          <button type="button" onClick={() => { closeSheet(); signOutSupabase(); }} className="bg-transparent border border-line rounded-lg px-3 py-1.5 text-ink cursor-pointer">Sign out</button>
        </div>
      )}
    </>
  );
}