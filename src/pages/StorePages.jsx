import React, { useEffect, useRef, useState } from 'react';
import { S } from '../lib/store.js';
import { getReaderInfo, scanSingleTag, scanBarcode, startInventorySession, subscribeTrigger, beep } from '../lib/reader.js';
import { STATUS, MoveError, identify, product, storeById, zonesOf, gname, pname, person, roleLabel, canWork, applyMove, registerGarments, lockedStore, garments } from '../lib/domain.js';
import { openCount, lastCounts, retagGarment } from '../lib/count.js';
import { saveDoc } from '../lib/store.js';
import { fmtN, rupees, fmtTime, fmtDT, pct, rnd, rid, ymd, fmtEpc, todayKey, dayKey } from '../lib/utils.js';
import { useSession, useStore, go } from '../session.jsx';
import Shell from '../components/Shell.jsx';
import { GarmentCard, VariantsCard, TagSearch, NeedWork } from '../components/shared.jsx';
import { Button, LinkBtn, Card, CardHead, Item, ItemText, Empty, Chip, Note, H1, H2, H3, Kpi, Field, ScanInput, inputCls, Row, Between, Grid, FooterBar, Mono, cx } from '../components/ui.jsx';

const IC = { receive: 'M3 8l9-5 9 5v8l-9 5-9-5z M3 8l9 5 9-5 M12 13v8', bill: 'M6 3h12v18l-3-2-3 2-3-2-3 2z M9 8h6 M9 12h6', returns: 'M9 7H5V3 M5 7a8 8 0 1 1-1 6', transfer: 'M4 8h14l-4-4 M20 16H6l4 4', find: 'M11 5a6 6 0 1 0 0 12a6 6 0 1 0 0-12 M16 16l4 4', retag: 'M3 12l9-9h8v8l-9 9z M16 7.5v1' };
const Icon = ({ k }) => <svg viewBox="0 0 24 24" aria-hidden="true" className="w-6 h-6 stroke-accent fill-none [stroke-width:1.7] [stroke-linecap:round] [stroke-linejoin:round]"><path d={IC[k]} /></svg>;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

/* ---------- home ---------- */
export function Home() {
  const { me } = useSession(); const sid = useStore(); const st = storeById(sid); const gs = garments();
  const inStock = gs.filter((g) => g.st === 'in_stock' && g.at === sid).length;
  if (!S.config.products.length || !gs.some((g) => g.at === sid || g.to === sid)) {
    return (
      <Shell title={st.name} sub="Home" narrow>
        <H1>Welcome, {person(me).name.split(' ')[0]}</H1>
        <section className="bg-accent text-white rounded-2xl p-4 flex flex-col gap-2.5">
          <H2>No stock registered yet</H2>
          <p className="m-0">{S.config.products.length ? 'Tag and register the garments already in this store. That becomes your opening stock, and daily counts start from it.' : 'Add your products in the catalogue first, then register opening stock.'}</p>
          <LinkBtn variant="hero" href={S.config.products.length ? '#/opening' : '#/catalogue'}>{S.config.products.length ? 'Start opening stock' : 'Open catalogue'}</LinkBtn>
        </section>
      </Shell>
    );
  }
  const oc = openCount(sid); const today = lastCounts(sid, 1).find((c) => dayKey(c.snapshotAt) === todayKey());
  const inb = Object.values(S.inbound).filter((d) => d.status === 'open' && d.to === sid);
  const ret = gs.filter((g) => g.st === 'returned' && g.at === sid).length;
  const soldToday = S.ledger.filter((e) => e.k === 'sale' && e.st === sid && dayKey(e.at) === todayKey()).length;
  const last = lastCounts(sid, 1)[0];
  const Hero = ({ title, text, href, cta }) => <section className="bg-accent text-white rounded-2xl p-4 flex flex-col gap-2.5"><H2>{title}</H2><p className="m-0">{text}</p><LinkBtn variant="hero" href={href}>{cta}</LinkBtn></section>;
  return (
    <Shell title={st.name} sub="Home" narrow>
      <Between><H1>{new Date().toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'long', day: 'numeric', month: 'short' })}</H1><span className="text-[13px] text-muted">{roleLabel(person(me))}</span></Between>
      {oc ? <Hero title="Count in progress" text={`${oc.status === 'scanning' ? 'Scanning zones.' : 'Reviewing the result.'} Started ${fmtTime(oc.snapshotAt)} by ${pname(oc.startedBy)}.`} href="#/count" cta="Continue count" />
        : today ? <Card className="flex flex-wrap justify-between items-center gap-2.5"><span className="flex flex-col"><b>Today's count is done</b><span className="text-[13px] text-muted">{pct(today.totals.detected, today.totals.expected)} detected on the first pass · {today.totals.open} still open</span></span><LinkBtn size="sm" href={'#/reports/' + today.id}>View report</LinkBtn></Card>
        : <Hero title="Morning count not started" text={`${fmtN(inStock)} garments expected across ${zonesOf(sid).length} zones.${last ? ` Last count took ${Math.round(last.totals.ms / 60000)} min.` : ''}`} href="#/count" cta="Start count" />}
      {(inb.length > 0 || ret > 0) && (
        <Card flush>
          {inb.length > 0 && <a href="#/receive" className="flex justify-between items-center gap-2.5 px-4 py-3 no-underline text-ink hover:text-ink"><ItemText title={`${plural(inb.length, 'carton')} to receive`} sub={inb.map((d) => (d.kind === 'transfer' ? 'transfer from ' + d.source : 'delivery')).join(' · ')} /><Chip kind="warn">Open</Chip></a>}
          {ret > 0 && <a href="#/returns" className="flex justify-between items-center gap-2.5 px-4 py-3 border-t border-line2 no-underline text-ink hover:text-ink"><ItemText title={`${plural(ret, 'return')} to inspect`} sub="Matched to their original bills" /><Chip kind="warn">Inspect</Chip></a>}
        </Card>
      )}
      <div className="grid grid-cols-3 gap-2.5">
        {[['receive', 'Receive'], ['bill', 'Bill'], ['returns', 'Returns'], ['transfer', 'Transfer'], ['find', 'Find garment'], ['retag', 'Replace tag']].map(([k, l]) => (
          <a key={k} href={'#/' + k} className="bg-surface border border-line rounded-xl min-h-20 flex flex-col items-center justify-center gap-1.5 text-ink no-underline text-sm font-medium hover:border-accent hover:text-ink p-2 text-center"><Icon k={k} />{l}</a>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-2.5"><Kpi label="In stock" value={fmtN(inStock)} /><Kpi label="On the way here" value={fmtN(gs.filter((g) => g.st === 'in_transit' && g.to === sid).length)} /><Kpi label="Sold today" value={soldToday} /></div>
    </Shell>
  );
}

/* ---------- find ---------- */
export function Find() {
  const sid = useStore(); const { openSheet, toast } = useSession(); const [code, setCode] = useState(''); const [found, setFound] = useState('');
  const [reader, setReader] = useState({ ready: false }); const [scanning, setScanning] = useState(false);
  useEffect(() => { let alive = true; getReaderInfo().then((i) => { if (alive) setReader(i); }); return () => { alive = false; }; }, []);
  const r = found ? identify(found) : null;
  const random = () => { const gs = garments().filter((g) => g.at === sid && g.st === 'in_stock'); if (gs.length) { const s = gs[rnd(gs.length)].s; setCode(s); setFound(s); } };
  const hwScan = async () => {
    if (scanning) return;
    setScanning(true);
    try {
      const epc = await scanSingleTag({ power: 'test', durationMs: 650, onError: (e) => toast(e?.message || 'Scan failed') });
      if (epc) { setCode(epc); setFound(epc); } else toast('No tag detected nearby.');
    } finally { setScanning(false); }
  };
  const hwRef = useRef(hwScan); hwRef.current = hwScan;
  useEffect(() => {
    let unsub = () => {};
    subscribeTrigger((state) => { if (state === 'down') hwRef.current(); }).then((fn) => { unsub = fn; });
    return () => unsub();
  }, []);
  const bcScan = async () => {
    if (scanning) return;
    setScanning(true);
    try {
      const bc = await scanBarcode({ onError: (e) => toast(e?.message || 'Barcode scan failed') });
      if (bc) { setCode(bc); setFound(bc); } else toast('No barcode detected.');
    } finally { setScanning(false); }
  };
  return (
    <Shell title="Find a garment" sub={storeById(sid).name} narrow>
      <Field label="Scan the serial, read the tag or type a product code"><ScanInput value={code} onChange={(e) => setCode(e.target.value)} onEnter={() => setFound(code)} placeholder="S-0000123, tag number or SKU" /></Field>
      <Row><Button variant="primary" onClick={() => setFound(code)}>Find</Button>{reader.ready ? <><Button disabled={scanning} onClick={hwScan}>{scanning ? 'Scanning…' : 'Scan tag'}</Button><Button disabled={scanning} onClick={bcScan}>Barcode / QR</Button></> : <Button onClick={random}>Simulate a scan</Button>}</Row>
      {r?.type === 'garment' && <><GarmentCard g={r.g} by={r.by} /><Grid><Button variant="primary" onClick={() => openSheet(() => <TagSearch serial={r.g.s} />)}>Tag search</Button><Button onClick={() => go('retag/' + r.g.s)}>Replace tag</Button></Grid></>}
      {r?.type === 'product' && <VariantsCard p={r.p} sid={sid} />}
      {r?.type === 'unknown' && <Note tone="warn">Tag {fmtEpc(r.epc)} isn't registered to any garment.</Note>}
      {r?.type === 'none' && <Note tone="warn">Nothing matches "{found}". Try a serial like S-0000123, a tag number or a SKU.</Note>}
    </Shell>
  );
}

/** Adds a scanned garment to a list, refusing product codes that match several pieces. */
function addToList(list, code, sid, want, wantLabel) {
  const r = identify(code);
  if (r.type === 'product') {
    const n = garments().filter((g) => g.k === r.p.sku && g.st === want && g.at === sid);
    if (n.length !== 1) throw new MoveError(`${r.p.sku} is a product code shared by ${n.length} pieces here. Scan the serial or read the tag so the exact garment is used.`);
    return addToList(list, n[0].s, sid, want, wantLabel);
  }
  if (r.type !== 'garment') throw new MoveError(r.type === 'unknown' ? "That tag isn't registered." : `Nothing matches "${code}".`);
  const g = r.g;
  if (g.st !== want || g.at !== sid) throw new MoveError(`${g.s} is ${STATUS[g.st][0].toLowerCase()}${g.at ? ' at ' + storeById(g.at).name : ''}, not ${wantLabel}.`);
  if (list.includes(g.s)) throw new MoveError(`${g.s} is already on the list.`);
  return [...list, g.s];
}
const randomInStock = (sid, exclude) => { const gs = garments().filter((g) => g.at === sid && g.st === 'in_stock' && !exclude.includes(g.s)); return gs.length ? gs[rnd(gs.length)].s : null; };
function GarmentList({ title, items, onRemove }) {
  return (
    <Card flush>
      <CardHead title={title} right={<span className="text-[13px] text-muted">{plural(items.length, 'piece')}</span>} />
      {items.length ? items.map((g) => <Item key={g.s}><ItemText title={gname(g)} sub={g.s} mono /><Row>{g.price}<Button size="sm" onClick={() => onRemove(g.s)} aria-label={'Remove ' + gname(g)}>Remove</Button></Row></Item>) : <Empty>Nothing scanned yet.</Empty>}
    </Card>
  );
}

/* ---------- bill ---------- */
export function Bill() {
  const sid = useStore(); const { me, run, toast } = useSession(); const lk = lockedStore(sid);
  const [cart, setCart] = useState([]); const [code, setCode] = useState(''); const [last, setLast] = useState(null);
  const [reader, setReader] = useState({ ready: false }); const [scanning, setScanning] = useState(false);
  useEffect(() => { let alive = true; getReaderInfo().then((i) => { if (alive) setReader(i); }); return () => { alive = false; }; }, []);
  const items = cart.map((s) => S.g.get(s)).filter(Boolean); const total = items.reduce((a, g) => a + (product(g.k)?.mrp || 0), 0);
  const add = (val) => run(async () => { const c = val ?? code; setLast(null); setCart((prev) => addToList(prev, c, sid, 'in_stock', 'in stock here')); setCode(''); });
  const hwScan = async () => {
    if (scanning) return;
    setScanning(true);
    try {
      const epc = await scanSingleTag({ power: 'test', durationMs: 650, onError: (e) => toast(e?.message || 'Scan failed') });
      if (epc) { setCode(epc); await add(epc); } else toast('No tag detected nearby.');
    } finally { setScanning(false); }
  };
  const hwRef = useRef(hwScan); hwRef.current = hwScan;
  useEffect(() => {
    let unsub = () => {};
    subscribeTrigger((state) => { if (state === 'down') hwRef.current(); }).then((fn) => { unsub = fn; });
    return () => unsub();
  }, []);
  const bcScan = async () => {
    if (scanning) return;
    setScanning(true);
    try {
      const bc = await scanBarcode({ onError: (e) => toast(e?.message || 'Barcode scan failed') });
      if (bc) { setCode(bc); await add(bc); } else toast('No barcode detected.');
    } finally { setScanning(false); }
  };
  const done = () => run(async () => {
    if (lockedStore(sid)) throw new MoveError('Billing is paused during the count.');
    const bill = 'B-' + ymd().d + '-' + rid(); await applyMove(cart, 'sale', { by: me, bill, ref: bill }); setCart([]); setLast(bill);
  });
  return (
    <Shell title="Bill" sub={storeById(sid).name} narrow>
      <NeedWork sid={sid} />
      {lk && <Note tone="warn">Billing is paused while the morning count is running ({lk.id}).</Note>}
      {last && <Note>Sale saved as bill {last}.</Note>}
      <Field label="Scan the serial barcode or read the tag"><ScanInput id="bill-in" value={code} onChange={(e) => setCode(e.target.value)} onEnter={() => add()} placeholder="S-0000123 or tag number" /></Field>
      <Row><Button variant="primary" onClick={() => add()}>Add</Button>{reader.ready ? <><Button disabled={scanning} onClick={hwScan}>{scanning ? 'Scanning…' : 'Scan tag'}</Button><Button disabled={scanning} onClick={bcScan}>Barcode / QR</Button></> : <Button onClick={() => { const s = randomInStock(sid, cart); if (s) { setCart([...cart, s]); setLast(null); } }}>Simulate a scan</Button>}</Row>
      <Card flush>
        <CardHead title="On this bill" right={<span className="text-[13px] text-muted">{plural(items.length, 'piece')}</span>} />
        {items.length ? items.map((g) => <Item key={g.s}><ItemText title={gname(g)} sub={g.s} mono /><Row><b>{rupees(product(g.k).mrp)}</b><Button size="sm" onClick={() => setCart(cart.filter((x) => x !== g.s))} aria-label={'Remove ' + gname(g)}>Remove</Button></Row></Item>) : <Empty>Nothing scanned yet.</Empty>}
        <div className="flex justify-between items-center px-4 py-3 border-t border-line"><span>Total at MRP</span><b className="text-xl">{rupees(total)}</b></div>
      </Card>
      <span className="text-[13px] text-muted">Take payment on the POS as usual. This only records which garments left the store.</span>
      <FooterBar><Button variant="primary" size="lg" onClick={done} disabled={!items.length || !!lk || !canWork(me, sid)}>Complete sale · {plural(items.length, 'piece')}</Button></FooterBar>
    </Shell>
  );
}

/* ---------- returns ---------- */
export function Returns() {
  const sid = useStore(); const { me, run, toast } = useSession(); const [code, setCode] = useState(''); const [ret, setRet] = useState(null);
  const [reader, setReader] = useState({ ready: false }); const [scanning, setScanning] = useState(false);
  useEffect(() => { let alive = true; getReaderInfo().then((i) => { if (alive) setReader(i); }); return () => { alive = false; }; }, []);
  const waiting = garments().filter((g) => g.st === 'returned' && g.at === sid); const work = canWork(me, sid);
  const m = ret ? S.g.get(ret) : null; const sale = m && S.ledger.filter((e) => e.s === m.s && e.k === 'sale').pop();
  const look = (c) => run(async () => { const r = identify(c); if (r.type !== 'garment') throw new MoveError('No garment matches that.'); if (r.g.st !== 'sold') throw new MoveError(`${r.g.s} is ${STATUS[r.g.st][0].toLowerCase()}, so it can't be returned.`); setRet(r.g.s); });
  const hwScan = async () => {
    if (scanning) return;
    setScanning(true);
    try {
      const epc = await scanSingleTag({ power: 'test', durationMs: 650, onError: (e) => toast(e?.message || 'Scan failed') });
      if (epc) { setCode(epc); await look(epc); } else toast('No tag detected nearby.');
    } finally { setScanning(false); }
  };
  const hwRef = useRef(hwScan); hwRef.current = hwScan;
  useEffect(() => {
    let unsub = () => {};
    subscribeTrigger((state) => { if (state === 'down') hwRef.current(); }).then((fn) => { unsub = fn; });
    return () => unsub();
  }, []);
  const bcScan = async () => {
    if (scanning) return;
    setScanning(true);
    try {
      const bc = await scanBarcode({ onError: (e) => toast(e?.message || 'Barcode scan failed') });
      if (bc) { setCode(bc); await look(bc); } else toast('No barcode detected.');
    } finally { setScanning(false); }
  };
  const receive = () => run(async () => { await applyMove([ret], 'return_received', { by: me, store: sid, ref: S.g.get(ret).b }); setRet(null); toast('Return received. Inspect it below.'); });
  const inspect = (s, ok) => run(async () => { const g = S.g.get(s); if (ok) { g.z = rnd(zonesOf(sid).length); g.ph = 'ok'; } await applyMove([s], ok ? 'return_restocked' : 'return_rejected', { by: me, ref: g.b, note: ok ? 'Inspected: saleable' : 'Inspected: not saleable' }); toast(ok ? 'Back in stock' : 'Written off as not saleable'); });
  return (
    <Shell title="Returns" sub={storeById(sid).name} narrow>
      <NeedWork sid={sid} />
      <Card className="flex flex-col gap-2.5">
        <H2>Take back a garment</H2>
        <Field label="Scan its serial barcode or read the tag"><ScanInput value={code} onChange={(e) => setCode(e.target.value)} onEnter={() => look(code)} /></Field>
        <Row><Button variant="primary" onClick={() => look(code)}>Look up</Button>{reader.ready ? <><Button disabled={scanning} onClick={hwScan}>{scanning ? 'Scanning…' : 'Scan tag'}</Button><Button disabled={scanning} onClick={bcScan}>Barcode / QR</Button></> : <Button onClick={() => { const gs = garments().filter((g) => g.st === 'sold'); if (gs.length) setRet(gs[rnd(gs.length)].s); }}>Simulate a scan</Button>}</Row>
        {m && <><div className="bg-accent-soft text-accent-ink rounded-[10px] px-3 py-2.5 flex flex-col gap-0.5 text-sm"><b>Matched to bill {m.b || '–'}</b><span>{gname(m)} · {rupees(product(m.k).mrp)}</span>{sale && <span className="text-[13px]">Sold {fmtDT(sale.at)} at {storeById(sale.st)?.name} by {pname(sale.by)}</span>}</div><Button variant="primary" onClick={receive} disabled={!work}>Receive return</Button></>}
      </Card>
      <Card flush>
        <CardHead title="Waiting for inspection" right={<span className="text-[13px] text-muted">{waiting.length}</span>} />
        {waiting.length ? waiting.map((g) => <Item key={g.s} className="flex-wrap"><ItemText title={gname(g)} sub={`${g.s} · bill ${g.b || '–'}`} /><Row><Button size="sm" variant="primary" disabled={!work} onClick={() => inspect(g.s, true)}>Saleable, restock</Button><Button size="sm" variant="danger" disabled={!work} onClick={() => inspect(g.s, false)}>Not saleable</Button></Row></Item>) : <Empty>Nothing waiting.</Empty>}
      </Card>
    </Shell>
  );
}

/* ---------- transfer ---------- */
export function Transfer() {
  const sid = useStore(); const { me, run } = useSession(); const lk = lockedStore(sid);
  const dests = S.config.stores.filter((s) => s.id !== sid);
  const [dest, setDest] = useState(dests[0]?.id); const [items, setItems] = useState([]); const [code, setCode] = useState(''); const [done, setDone] = useState(null);
  if (!dests.length) return <Shell title="Transfer" sub={storeById(sid).name} narrow><Note>Add a second store in Settings to transfer stock.</Note></Shell>;
  const to = dests.find((s) => s.id === dest) ? dest : dests[0].id;
  const gs = items.map((s) => S.g.get(s)).filter(Boolean);
  const add = () => run(async () => { setDone(null); setItems(addToList(items, code, sid, 'in_stock', 'in stock here')); setCode(''); });
  const dispatch = () => run(async () => {
    if (lockedStore(sid)) throw new MoveError('Transfers are paused during the count.');
    const id = 'TRF-' + ymd().d + '-' + rid(); await applyMove(items, 'transfer_out', { by: me, dest: to, ref: id });
    await saveDoc('inbound', { id, kind: 'transfer', source: storeById(sid).name, from: sid, to, status: 'open', lines: [...items], reads: [], res: {}, by: me, createdAt: new Date().toISOString() });
    setItems([]); setDone(id);
  });
  return (
    <Shell title="Transfer" sub={storeById(sid).name} narrow>
      <NeedWork sid={sid} />
      {lk && <Note tone="warn">Transfers are paused while the count is running.</Note>}
      {done && <Note>Dispatched as {done}. It shows in {storeById(to).name}'s Receive list.</Note>}
      <Field label="Send to"><select className={inputCls} value={to} onChange={(e) => setDest(e.target.value)}>{dests.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
      <Field label="Scan each garment going in the carton"><ScanInput value={code} onChange={(e) => setCode(e.target.value)} onEnter={add} placeholder="Serial barcode or tag" /></Field>
      <Row><Button variant="primary" onClick={add}>Add</Button><Button onClick={() => { const s = randomInStock(sid, items); if (s) { setItems([...items, s]); setDone(null); } }}>Simulate a scan</Button></Row>
      <GarmentList title="In this carton" items={gs} onRemove={(s) => setItems(items.filter((x) => x !== s))} />
      <span className="text-[13px] text-muted">These garments show as in transit until {storeById(to).name} scans the carton and accepts it.</span>
      <FooterBar><Button variant="primary" size="lg" onClick={dispatch} disabled={!gs.length || !!lk || !canWork(me, sid)}>Dispatch {plural(gs.length, 'garment')}</Button></FooterBar>
    </Shell>
  );
}

/* ---------- replace tag ---------- */
const REASONS = ["Tag is damaged or won't read", 'Tag fell off or was removed', 'Tag number duplicates another garment'];
export function Retag({ param }) {
  const sid = useStore(); const { me, run, toast } = useSession();
  const [code, setCode] = useState(param || ''); const [serial, setSerial] = useState(param && S.g.has(param) ? param : null); const [why, setWhy] = useState(REASONS[0]); const [newEpc, setNewEpc] = useState(null);
  const [reader, setReader] = useState({ ready: false }); const [scanning, setScanning] = useState(false);
  useEffect(() => { let alive = true; getReaderInfo().then((i) => { if (alive) setReader(i); }); return () => { alive = false; }; }, []);
  const g = serial ? S.g.get(serial) : null;
  const look = (val) => run(async () => { const r = identify(val ?? code); if (r.type !== 'garment') throw new MoveError("Scan a serial barcode. A product code or unknown tag can't be used."); setSerial(r.g.s); setNewEpc(null); });
  const bcScan = async () => {
    if (scanning) return;
    setScanning(true);
    try {
      const bc = await scanBarcode({ onError: (e) => toast(e?.message || 'Barcode scan failed') });
      if (bc) { setCode(bc); await look(bc); } else toast('No barcode detected.');
    } finally { setScanning(false); }
  };
  return (
    <Shell title="Replace a tag" sub={storeById(sid).name} narrow>
      <NeedWork sid={sid} />
      <Field label="Scan the serial barcode on the garment's label"><ScanInput value={code} onChange={(e) => setCode(e.target.value)} onEnter={() => look()} /></Field>
      <Row><Button variant="primary" onClick={() => look()}>Look up</Button>{reader.ready && <Button disabled={scanning} onClick={bcScan}>{scanning ? 'Scanning…' : 'Barcode / QR'}</Button>}</Row>
      {g && <>
        <GarmentCard g={g} />
        <fieldset className="bg-surface border border-line rounded-xl p-4 m-0 flex flex-col gap-2.5"><legend className="text-[13px] px-1">Why is it being replaced?</legend>
          {REASONS.map((r) => <label key={r} className="flex items-center gap-2.5 cursor-pointer"><input type="radio" name="why" checked={why === r} onChange={() => setWhy(r)} /> {r}</label>)}</fieldset>
        {newEpc ? <Card className="flex flex-col gap-1.5 border-2 border-dashed border-accent"><H3>New tag number</H3><Mono className="text-[15px]">{fmtEpc(newEpc)}</Mono><span className="text-[13px]">Encode this on a blank tag and attach it. The old number is retired for good.</span></Card>
          : <Button variant="primary" size="lg" disabled={!canWork(me, sid)} onClick={() => run(async () => { setNewEpc(await retagGarment(serial, why, me)); toast('Tag replaced'); })}>Replace tag</Button>}
      </>}
    </Shell>
  );
}

/* ---------- opening stock ---------- */
export function Opening() {
  const sid = useStore(); const { me, run, toast } = useSession();
  const [sku, setSku] = useState(S.config.products[0]?.sku); const [hand, setHand] = useState(''); const [read, setRead] = useState(null);
  const [reader, setReader] = useState({ ready: false }); const [reading, setReading] = useState(false);
  const [epcs, setEpcs] = useState([]); // real EPCs scanned on hardware
  const [skipped, setSkipped] = useState([]); // already-registered EPCs seen
  const sessionRef = useRef(null); const readingRef = useRef(false); const seenRef = useRef(new Set()); const skippedRef = useRef(new Set());
  useEffect(() => { let alive = true; getReaderInfo().then((i) => { if (alive) setReader(i); }); return () => { alive = false; }; }, []);
  useEffect(() => () => { readingRef.current = false; sessionRef.current?.stop?.(); sessionRef.current = null; }, []);
  const stopScan = async () => {
    readingRef.current = false;
    setReading(false);
    const s = sessionRef.current; sessionRef.current = null;
    if (s) await s.stop();
  };
  const startScan = async () => {
    if (readingRef.current || !canWork(me, sid) || !reader.ready) return;
    readingRef.current = true;
    setReading(true);
    try {
      const s = await startInventorySession({
        storeId: sid,
        zone: 0,
        power: 'test',
        alreadyRead: new Set([...seenRef.current, ...skippedRef.current]),
        onBatch: (batch) => {
          let addedNew = false;
          const nextNew = [];
          const nextSkip = [];
          for (const x of batch) {
            if (seenRef.current.has(x.e) || skippedRef.current.has(x.e)) continue;
            if (S.byEpc.has(x.e) || S.retired.has(x.e)) {
              skippedRef.current.add(x.e);
              nextSkip.push(x.e);
            } else {
              seenRef.current.add(x.e);
              nextNew.push(x.e);
              addedNew = true;
            }
          }
          if (nextNew.length) {
            setEpcs([...seenRef.current]);
            setRead(seenRef.current.size);
          }
          if (nextSkip.length) setSkipped([...skippedRef.current]);
          if (addedNew) beep();
        },
        onError: (err) => toast(err?.message || 'Scan failed'),
      });
      if (!readingRef.current) { await s.stop(); return; }
      sessionRef.current = s;
    } catch {
      readingRef.current = false;
      setReading(false);
    }
  };
  const startRef = useRef(startScan); const stopRef = useRef(stopScan);
  startRef.current = startScan; stopRef.current = stopScan;
  useEffect(() => {
    let unsub = () => {};
    subscribeTrigger((state) => {
      if (state === 'down') startRef.current();
      if (state === 'up') stopRef.current();
    }).then((fn) => { unsub = fn; });
    return () => unsub();
  }, []);
  const clearPile = () => { seenRef.current = new Set(); skippedRef.current = new Set(); setEpcs([]); setSkipped([]); setRead(null); };
  const removeEpc = (e) => { seenRef.current.delete(e); const next = [...seenRef.current]; setEpcs(next); setRead(next.length || null); };
  if (!S.config.products.length) return <Shell title="Opening stock" sub={storeById(sid).name} narrow><Note>Add products in the <a href="#/catalogue">catalogue</a> first.</Note></Shell>;
  const done = garments().filter((g) => g.at === sid && g.st === 'in_stock').length; const match = read != null && Number(hand) === read && read > 0;
  const register = () => run(async () => {
    if (reader.ready) {
      if (!epcs.length) throw new MoveError('Scan at least one new tag first.');
      const r = registerGarments(sku, null, { store: sid, kind: 'opening_stock', by: me, ref: 'OPN-' + ymd().d, epcs: [...epcs] });
      await r.done;
      toast(`${epcs.length} real tag${epcs.length > 1 ? 's' : ''} registered to ${sku}`);
    } else {
      const r = registerGarments(sku, read, { store: sid, kind: 'opening_stock', by: me, ref: 'OPN-' + ymd().d });
      await r.done;
      toast(`${read} garments registered`);
    }
    setHand(''); clearPile();
  });
  return (
    <Shell title="Opening stock" sub={storeById(sid).name} narrow>
      <NeedWork sid={sid} />
      <span className="text-[13px] text-muted">Tag and register what is already in the store, one pile at a time. {fmtN(done)} garments registered here so far.</span>
      <Field label="1. Pick the product on this pile"><select className={inputCls} value={sku} disabled={reading} onChange={(e) => { setSku(e.target.value); clearPile(); }}>{S.config.products.map((p) => <option key={p.sku} value={p.sku}>{p.sku} · {p.name} · {p.size}</option>)}</select></Field>
      <Field label="2. How many pieces did you count by hand?"><input type="number" min="1" max="500" inputMode="numeric" className={cx(inputCls, 'max-w-40')} value={hand} onChange={(e) => setHand(e.target.value)} /></Field>
      <Card className="flex flex-col gap-2.5">
        <span className="text-[13px]">3. Attach one tag per piece, then read only this pile{reader.ready ? ' (20 dBm close range)' : ''}</span>
        <div className="flex items-baseline gap-2.5"><b className="text-5xl leading-none">{read ?? '–'}</b><span>new tag{read === 1 ? '' : 's'} read</span></div>
        {read != null && <div><Chip kind={match ? 'ok' : 'warn'}>{match ? 'Matches your hand count' : `Doesn't match: you counted ${hand || 0}`}</Chip></div>}
        {reader.ready ? (
          <Row>
            <Button variant={reading ? 'danger' : 'primary'} disabled={!canWork(me, sid)} onClick={reading ? stopScan : startScan}>{reading ? 'Stop reading' : epcs.length ? 'Read more' : 'Scan pile'}</Button>
            {(epcs.length > 0 || skipped.length > 0) && !reading && <Button onClick={clearPile}>Clear</Button>}
          </Row>
        ) : (
          <Button onClick={() => { const h = Number(hand); if (!h) return toast('Enter your hand count first.'); setRead(Math.random() < 0.85 ? h : h - 1); }}>Read the pile (simulated)</Button>
        )}
      </Card>
      {epcs.length > 0 && (
        <Card flush>
          <CardHead title="New tags to register" right={<span className="text-xs text-muted">{epcs.length}</span>} />
          <div className="max-h-56 overflow-y-auto divide-y divide-line2">
            {epcs.map((e) => (
              <div key={e} className="flex items-center justify-between gap-2 px-4 py-2 text-xs">
                <Mono className="truncate">{fmtEpc(e)}</Mono>
                <Row><Chip kind="ok">New</Chip>{!reading && <Button size="sm" onClick={() => removeEpc(e)}>Remove</Button>}</Row>
              </div>
            ))}
          </div>
        </Card>
      )}
      {skipped.length > 0 && (
        <Card flush>
          <CardHead title="Already registered (skipped)" right={<span className="text-xs text-muted">{skipped.length}</span>} />
          <div className="max-h-40 overflow-y-auto divide-y divide-line2">
            {skipped.map((e) => {
              const s = S.byEpc.get(e); const g = s ? S.g.get(s) : null;
              return (
                <div key={e} className="flex items-center justify-between gap-2 px-4 py-2 text-xs">
                  <div className="min-w-0 flex flex-col gap-0.5"><Mono className="truncate">{fmtEpc(e)}</Mono>{g && <span className="text-muted">{gname(g)} · {g.s}</span>}</div>
                  <Chip kind="warn">Registered</Chip>
                </div>
              );
            })}
          </div>
        </Card>
      )}
      {read != null && !match && <Note tone="warn">Recount the pile (or enter the matching hand count above) before registering. The baseline must be checked by hand.</Note>}
      <FooterBar><Button variant="primary" size="lg" disabled={!match || reading || !canWork(me, sid)} onClick={register}>Register {read || ''} garment{read === 1 ? '' : 's'}</Button></FooterBar>
    </Shell>
  );
}
