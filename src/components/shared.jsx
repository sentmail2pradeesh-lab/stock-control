import React, { useEffect, useState } from 'react';
import { S } from '../lib/store.js';
import { STATUS, product, storeById, gname, pname, person, canWork, KIND } from '../lib/domain.js';
import { setRes } from '../lib/count.js';
import { startTagSearch } from '../lib/reader.js';
import { fmtEpc, rupees, fmtDT } from '../lib/utils.js';
import { useSession } from '../session.jsx';
import { Card, Chip, Note, Mono, H3, Button, Grid, cx } from './ui.jsx';

export const StatusChip = ({ st }) => <Chip kind={STATUS[st][1]}>{STATUS[st][0]}</Chip>;

/** Shown when the signed-in person can't make changes at this store. */
export function NeedWork({ sid }) {
  const { me } = useSession();
  if (canWork(me, sid)) return null;
  return <Note tone="warn">{S.readOnly ? 'View-only access.' : `${person(me).name} has no role at this store.`} Switch user from the avatar to make changes.</Note>;
}

export function GarmentCard({ g, by }) {
  const p = product(g.k); const hist = S.ledger.filter((e) => e.s === g.s).slice(-4).reverse();
  return (
    <Card className="flex flex-col gap-1.5">
      <div className="flex justify-between gap-2 items-start"><b className="text-[17px]">{gname(g)}</b><StatusChip st={g.st} /></div>
      <Mono className="text-muted">{g.s} · {g.k} · {rupees(p?.mrp)}</Mono>
      <span className="text-[13px]">{g.st === 'in_transit' ? `In transit${g.at ? ' from ' + storeById(g.at)?.name : ''} to ${storeById(g.to)?.name}` : g.at ? storeById(g.at)?.name : ''}{g.b ? ` · bill ${g.b}` : ''}</span>
      {by === 'retired' && <Note tone="warn">That tag was retired. This garment's current tag is below.</Note>}
      <span className="text-xs text-muted mt-1.5">Current tag</span><Mono>{fmtEpc(g.e)}</Mono>
      {(g.r || []).map((r) => <Mono key={r} className="text-muted line-through">{fmtEpc(r)}</Mono>)}
      {hist.length > 0 && <><H3 className="mt-2">Recent movements</H3>{hist.map((e) => <div key={e.i} className="text-[13px]"><b>{KIND[e.k]}</b> <span className="text-muted">· {fmtDT(e.at)} · {pname(e.by)}{e.ref ? ' · ' + e.ref : ''}</span></div>)}</>}
    </Card>
  );
}
export function VariantsCard({ p, sid }) {
  const sizes = S.config.products.filter((x) => (p.style ? x.style === p.style : x.sku === p.sku) && x.colour === p.colour);
  const cnt = (sku, s) => [...S.g.values()].filter((g) => g.k === sku && g.st === 'in_stock' && g.at === s).length;
  return (
    <Card className="flex flex-col gap-2.5">
      <b className="text-[17px]">{p.name} · {p.colour}</b>
      <span className="text-[13px] text-muted">A product code matches several pieces. Scan a serial or tag to pick one garment.</span>
      <H3>In stock here</H3>
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.min(sizes.length, 5)}, minmax(0,1fr))` }}>
        {sizes.map((x) => <div key={x.sku} className="bg-surface border border-line rounded-xl px-3 py-2.5 text-center"><span className="block text-xs text-muted">{x.size}</span><b className={cx('text-xl font-semibold', !cnt(x.sku, sid) && 'text-bad')}>{cnt(x.sku, sid)}</b></div>)}
      </div>
      {S.config.stores.filter((s) => s.id !== sid).map((o) => <span key={o.id} className="text-[13px]">{o.name}: {sizes.map((x) => `${x.size} ${cnt(x.sku, o.id)}`).join(' · ')}</span>)}
    </Card>
  );
}
/** Tag search: live RSSI meter on hardware, rising simulated meter on web. */
export function TagSearch({ serial, countId }) {
  const { closeSheet, run, toast } = useSession(); const g = S.g.get(serial);
  const findable = g.ph === 'ok' || g.stay; const [level, setLevel] = useState(1); const [hardware, setHardware] = useState(false);
  useEffect(() => {
    let alive = true; let session = null;
    startTagSearch({ epc: g.e, findable, onLevel: (l) => { if (alive) setLevel(l); } })
      .then((s) => { if (!alive) { s.stop(); return; } session = s; setHardware(s.isHardware); })
      .catch((err) => toast(err?.message || 'Tag search failed'));
    return () => { alive = false; session?.stop?.(); };
  }, [g.e, findable, toast]);
  const msg = !hardware && !findable ? "No signal. The tag may be dead or the garment isn't here." : level >= 8 ? 'Very close. Check this shelf.' : level >= 5 ? 'Getting close' : level > 0 ? 'Weak signal, keep moving' : 'No signal yet. Sweep slowly around the zone.';
  return (
    <>
      <h2 className="text-[17px] font-semibold m-0">Tag search</h2>
      <p className="text-[13px] m-0"><b>{gname(g)}</b><br /><Mono className="text-muted">{g.s} · {fmtEpc(g.e)}</Mono></p>
      <div className="flex items-end justify-center gap-1.5 h-32" aria-label="Signal strength">{Array.from({ length: 9 }, (_, i) => <span key={i} className={cx('w-5 rounded', i < level ? 'bg-accent' : 'bg-line')} style={{ height: `${20 + i * 10}%` }} />)}</div>
      <p className="text-[13px] text-center m-0" aria-live="polite">{msg}</p>
      <Grid><Button onClick={closeSheet}>Not found</Button><Button variant="primary" onClick={() => run(async () => { closeSheet(); if (countId) await setRes(S.counts[countId], serial, 'found_search'); toast('Marked as found'); })}>Found it</Button></Grid>
    </>
  );
}
