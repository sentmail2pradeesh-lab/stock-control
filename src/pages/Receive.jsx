import React, { useEffect, useRef, useState } from 'react';
import { S, saveDoc } from '../lib/store.js';
import { gname, canWork, canManage, applyMove, registerGarments, zonesOf, pname } from '../lib/domain.js';
import { getReaderInfo, scanCarton, subscribeTrigger, beep } from '../lib/reader.js';
import { fmtN, fmtDate, fmtDT, fmtEpc, rnd } from '../lib/utils.js';
import { useSession, useStore } from '../session.jsx';
import Shell from '../components/Shell.jsx';
import { Button, Card, CardHead, Item, ItemText, Empty, Chip, Note, H2, H3, FooterBar, Mono, inputCls, cx } from '../components/ui.jsx';

/** Garments on a delivery or transfer that are still on their way to its store. */
export const pending = (d) => d.lines.filter((s) => { const g = S.g.get(s); return g && g.st === 'in_transit' && g.to === d.to; });

export function Receive({ param }) {
  const sid = useStore();
  if (param && S.inbound[param]) return <ReceiveDoc d={S.inbound[param]} />;
  const docs = Object.values(S.inbound).filter((d) => d.to === sid).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const open = docs.filter((d) => d.status === 'open');
  return (
    <Shell title="Receive" sub={S.config.stores.find((s) => s.id === sid).name} narrow>
      <Card flush>
        <CardHead title="Waiting to be received" right={<span className="text-[13px] text-muted">{open.length}</span>} />
        {open.length ? open.map((d) => (
          <a key={d.id} href={'#/receive/' + d.id} className="flex justify-between items-center gap-2.5 px-4 py-3 border-t border-line2 first:border-t-0 no-underline text-ink hover:text-ink">
            <ItemText title={d.kind === 'transfer' ? 'Transfer from ' + d.source : 'Delivery · ' + d.source} sub={`${d.id} · ${pending(d).length} pieces`} mono />
            <Chip kind={d.reads.length ? 'info' : 'warn'}>{d.reads.length ? 'Scanned' : 'Not scanned'}</Chip>
          </a>)) : <Empty>Nothing on its way here.</Empty>}
      </Card>
      {docs.length > open.length && <><H3>Recently accepted</H3><Card flush>{docs.filter((d) => d.status !== 'open').slice(0, 8).map((d) => <Item key={d.id}><ItemText title={d.source} sub={d.id} mono /><Chip kind="ok">Accepted {fmtDate(d.acceptedAt)}</Chip></Item>)}</Card></>}
    </Shell>
  );
}

function ReceiveDoc({ d }) {
  const { me, run, toast } = useSession();
  const [reader, setReader] = useState({ mode: 'sim', ready: false });
  const [scanning, setScanning] = useState(false);
  useEffect(() => { let alive = true; getReaderInfo().then((i) => { if (alive) setReader(i); }); return () => { alive = false; }; }, []);
  const lines = pending(d); const reads = new Set(d.reads);
  const matched = lines.filter((s) => reads.has(S.g.get(s).e)); const short = lines.filter((s) => !reads.has(S.g.get(s).e));
  const unknown = d.reads.filter((e) => !S.byEpc.has(e) && !S.retired.has(e)); const work = canWork(me, d.to);
  const undecided = short.filter((s) => !d.res[s]).length + unknown.filter((e) => !d.res[e]).length;
  const setRes = (k, v) => run(async () => { d.res[k] = v; await saveDoc('inbound', d); });
  const scan = () => run(async () => {
    if (scanning) return;
    setScanning(true);
    try {
      d.reads = await scanCarton({
        power: 'high',
        simulateFn: () => {
          const tags = pending(d).map((s) => S.g.get(s)).filter((g) => g.ph === 'ok' && !g.stay && Math.random() < 0.995).map((g) => g.e);
          return [...tags, ...((S.config.sim.carton[d.id] || {}).unknown || [])];
        },
        onError: (err) => toast(err?.message || 'Carton scan failed'),
      });
      if (reader.ready && d.reads.length) beep();
      await saveDoc('inbound', d);
    } finally {
      setScanning(false);
    }
  });
  const scanRef = useRef(scan);
  scanRef.current = scan;
  useEffect(() => {
    if (d.status !== 'open' || !work) return undefined;
    let unsub = () => {};
    subscribeTrigger((state) => { if (state === 'down') scanRef.current(); }).then((fn) => { unsub = fn; });
    return () => unsub();
  }, [d.status, work]);
  const accept = () => run(async () => {
    const inn = lines.filter((s) => reads.has(S.g.get(s).e) || d.res[s] === 'found'); const out = lines.filter((s) => ['short', 'lost'].includes(d.res[s]));
    inn.forEach((s) => { const g = S.g.get(s); g.z = rnd(zonesOf(d.to).length); g.ph = 'ok'; });
    if (inn.length) await applyMove(inn, 'received', { by: me, store: d.to, dest: null, ref: d.id });
    for (const s of out) await applyMove([s], 'write_off', { by: me, ap: me, ref: d.id, note: d.res[s] === 'short' ? 'Short-shipped' : 'Lost in transit' });
    for (const e of d.reads.filter((e) => String(d.res[e]).startsWith('reg:'))) await registerGarments(d.res[e].slice(4), null, { store: d.to, kind: 'opening_stock', by: me, ref: d.id, epcs: [e], note: 'Unknown tag in carton' }).done;
    Object.assign(d, { status: 'accepted', acceptedBy: me, acceptedAt: new Date().toISOString() }); await saveDoc('inbound', d); toast(`${inn.length} garments in stock`);
  });
  const Opt = ({ k, v, label }) => (
    <label className={cx('flex items-center gap-2 text-[13px] cursor-pointer min-h-10 px-2.5 rounded-lg border', d.res[k] === v ? 'border-accent bg-accent-soft' : 'border-line')}>
      <input type="radio" name={'r-' + k} checked={d.res[k] === v} disabled={!work} onChange={() => setRes(k, v)} /> {label}
    </label>
  );
  const Stat = ({ label, v, cls }) => <div><span className={cx('text-xs', cls || 'text-muted')}>{label}</span><br /><b className={cx('text-xl', cls)}>{v}</b></div>;
  return (
    <Shell title={d.kind === 'transfer' ? 'Receive transfer' : 'Receive delivery'} sub={`${d.id} · ${d.source}`} narrow>
      {d.status !== 'open' && <Note>Accepted {fmtDT(d.acceptedAt)} by {pname(d.acceptedBy)}.</Note>}
      <Card className="flex flex-col gap-2.5">
        <div className="flex justify-between items-center"><H2>{d.reads.length ? 'Carton scanned' : 'Scan the carton'}</H2><span className="text-[13px] text-muted">{d.reads.length ? fmtN(d.reads.length) + ' tags read' : 'No need to open it'}</span></div>
        <div className="grid grid-cols-4 gap-2"><Stat label="On list" v={lines.length} /><Stat label="Matched" v={d.reads.length ? matched.length : '–'} cls="text-accent" /><Stat label="Short" v={d.reads.length ? short.length : '–'} cls="text-warn" /><Stat label="Unknown" v={d.reads.length ? unknown.length : '–'} cls="text-warn" /></div>
        {d.status === 'open' && <Button variant={d.reads.length ? 'default' : 'primary'} disabled={!work || scanning} onClick={scan}>{scanning ? 'Scanning carton…' : d.reads.length ? 'Scan again' : reader.ready ? 'Scan carton' : 'Scan carton (simulated)'}</Button>}
      </Card>
      {d.reads.length > 0 && short.length > 0 && <><H3>Shortages · on the list, not read</H3><Card flush>{short.map((s) => (
        <Item key={s} className="flex-wrap"><ItemText title={gname(S.g.get(s))} sub={s} mono />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 w-full"><Opt k={s} v="found" label="Found in carton" /><Opt k={s} v="short" label="Short-shipped" /><Opt k={s} v="lost" label="Lost in transit" /></div></Item>))}</Card></>}
      {d.reads.length > 0 && unknown.length > 0 && <><H3>Unknown tags · read, not registered</H3><Card flush>{unknown.map((e) => <UnknownRow key={e} d={d} e={e} work={work} setRes={setRes} />)}</Card></>}
      {d.status === 'open' && <FooterBar>
        <Button variant="primary" size="lg" disabled={!d.reads.length || undecided > 0 || !canManage(me, d.to)} onClick={accept}>Accept {matched.length + short.filter((s) => d.res[s] === 'found').length} into stock</Button>
        <span className="text-xs text-muted text-center">{!d.reads.length ? 'Scan the carton first.' : undecided ? `Decide on ${undecided} more item${undecided > 1 ? 's' : ''}.` : canManage(me, d.to) ? 'Ready to accept.' : 'Accepting needs a manager.'}</span>
      </FooterBar>}
    </Shell>
  );
}
function UnknownRow({ d, e, work, setRes }) {
  const chosen = String(d.res[e] || '').startsWith('reg:') ? d.res[e].slice(4) : null;
  const [sku, setSku] = React.useState(chosen || S.config.products[0].sku);
  return (
    <Item className="flex-wrap"><Mono>{fmtEpc(e)}</Mono>
      <div className="flex flex-wrap gap-2 w-full">
        <select className={cx(inputCls, 'flex-1 min-w-48')} value={sku} disabled={!work} onChange={(ev) => setSku(ev.target.value)}>{S.config.products.map((p) => <option key={p.sku} value={p.sku}>{p.sku} · {p.name}</option>)}</select>
        <Button size="sm" variant={chosen ? 'primary' : 'default'} disabled={!work} onClick={() => setRes(e, 'reg:' + sku)}>Register</Button>
        <Button size="sm" variant={d.res[e] === 'notours' ? 'primary' : 'default'} disabled={!work} onClick={() => setRes(e, 'notours')}>Not ours</Button>
      </div>
    </Item>
  );
}
