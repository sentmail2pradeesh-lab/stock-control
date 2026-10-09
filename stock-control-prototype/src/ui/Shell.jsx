import { useState } from 'react';
import { S, UI, openSheet, closeSheet } from '../domain/store.js';
import { currentStore, myStores, person } from '../domain/moves.js';
import { switchStore } from '../domain/actions.js';
import { useRoute } from './hooks.js';
import { cx } from './primitives.jsx';
import { SheetContent } from './sheets.jsx';

/** The workflow, in the order a store runs it. The number is the step. */
const NAV = [
  { key: 'overview', step: '', label: 'Overview' },
  { key: 'garments', step: '1–2', label: 'Garments' },
  { key: 'receive', step: '3', label: 'Receive stock' },
  { key: 'movements', step: '4', label: 'Stock movements' },
  { key: 'count', step: '5', label: 'Morning count' },
  { key: 'reports', step: '6', label: 'Reports' },
  { sep: true },
  { key: 'settings', step: '', label: 'Settings' },
];

/** Page frame: sidebar, top bar, and the content column. Every screen renders inside this. */
export function Shell({ title, sub, narrow, children }) {
  const [route] = useRoute();
  const [navOpen, setNavOpen] = useState(false);
  const sid = currentStore();
  const pending = Object.values(S.approvals).filter((a) => a.status === 'pending' && a.store === sid).length;
  const inbound = Object.values(S.inbound).filter((d) => d.status === 'open' && d.to === sid).length;
  const badge = (k) => {
    if (k === 'count' && pending) return pending;
    if (k === 'receive' && inbound) return inbound;
    return null;
  };
  const closeNav = () => setNavOpen(false);
  const mode = S.store.mode === 'shared'
    ? 'Demo: the reader is simulated. Data is shared live with everyone who opens this page.'
    : 'Demo: the reader is simulated. Data is saved in this browser only.';
  const me = person(UI.me);

  return (
    <div className="flex min-h-screen">
      <nav aria-label="Main" className={cx(
        'w-[248px] shrink-0 bg-chrome text-white px-3 py-[18px] flex-col gap-0.5 sticky top-0 h-screen overflow-y-auto min-[900px]:flex',
        navOpen ? 'flex fixed inset-y-0 left-0 z-[15] w-[270px] min-[900px]:sticky' : 'hidden',
      )}>
        <div className="text-[13px] tracking-[0.06em] text-[#B9C2BC] px-2.5 pb-3">{S.config.business}</div>
        {NAV.map((item, i) => (item.sep ? <div key={i} className="h-px bg-[#2A312D] my-2" /> : (() => {
          const count = badge(item.key);
          const current = route === item.key;
          return (
            <a key={item.key} href={'#/' + item.key} aria-current={current ? 'page' : undefined} onClick={closeNav}
              className={cx('flex items-center gap-2.5 min-h-10 rounded-lg px-3 text-[15px] no-underline text-[#DDE3DF] hover:bg-[#27302C] hover:text-white',
                current && 'bg-accent text-white font-semibold hover:bg-accent')}>
              <span className="w-7 shrink-0 text-xs text-[#97A19B] tabular-nums">{item.step}</span>
              <span className="flex-1">{item.label}</span>
              {count ? <span className="bg-[#E08A2E] text-chrome text-xs font-bold px-2 rounded-full">{count}</span> : null}
            </a>
          );
        })()))}
      </nav>
      {navOpen && <div className="fixed inset-0 bg-black/45 z-[14] min-[900px]:hidden" onClick={closeNav} />}

      <div className="flex-1 min-w-0 flex flex-col">
        <div className="text-xs bg-info-soft text-info px-3 py-1.5 text-center">
          {mode}{S.readOnly ? ' You have view-only access.' : ''}
        </div>
        <header className="sticky top-0 z-[5] bg-chrome text-white px-4 py-2.5 flex items-center gap-2.5">
          <button type="button" aria-label="Menu" onClick={() => setNavOpen(true)}
            className="min-[900px]:hidden bg-transparent border-0 text-white w-10 h-10 rounded-lg cursor-pointer items-center justify-center flex">
            <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" stroke="#fff" strokeWidth="2" strokeLinecap="round" /></svg>
          </button>
          <div className="flex-1 min-w-0 flex flex-col">
            <b className="text-base whitespace-nowrap overflow-hidden text-ellipsis">{title}</b>
            {sub && <span className="text-xs text-[#B9C2BC]">{sub}</span>}
          </div>
          <label className="contents">
            <span className="sr-only">Store</span>
            <select aria-label="Store" value={sid || ''} onChange={(e) => switchStore(e.target.value)}
              className="font-sans text-sm bg-[#27302C] text-white border border-[#3A4540] rounded-lg min-h-9 px-2 max-w-[180px] max-[899px]:max-w-[130px]">
              {myStores().map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          <button type="button" aria-label={`Switch user, signed in as ${me.name}`} onClick={() => openSheet({ kind: 'who' })}
            className="w-9 h-9 rounded-full bg-accent text-white font-semibold text-[13px] border-0 cursor-pointer shrink-0">
            {me.initials}
          </button>
        </header>
        <main className={cx('p-5 max-[899px]:p-3.5 flex flex-col gap-4 w-full mx-auto', narrow ? 'max-w-[560px]' : 'max-w-[1120px]')}>
          {children}
        </main>
      </div>

      <Sheet />
    </div>
  );
}

/** Sheets are modal panels. UI.sheet holds what to show; closing one clears it. */
function Sheet() {
  if (!UI.sheet) return null;
  return (
    <div className="fixed inset-0 bg-black/45 flex items-end justify-center z-20 p-4"
      onClick={(e) => { if (e.target === e.currentTarget) closeSheet(); }}>
      <div role="dialog" aria-modal="true"
        className="bg-surface rounded-2xl max-w-[520px] w-full max-h-[85vh] overflow-y-auto p-[18px] flex flex-col gap-3">
        <SheetContent sheet={UI.sheet} />
      </div>
    </div>
  );
}


