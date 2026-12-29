import React, { useState } from 'react';
import { S, saveConfig, saveDoc } from '../lib/store.js';
import { STATUS, KIND, KINDCHIP, MoveError, product, storeById, zonesOf, gname, pname, person, roleLabel, canManage, registerGarments, garments } from '../lib/domain.js';
import { openCount, lastCounts, classify, decide, waText } from '../lib/count.js';
import { openExternal, isNativePlatform } from '../lib/reader.js';
import { addProducts, eraseAll } from '../lib/seed.js';
import { toCsv, parseCsv, offerFile } from '../lib/files.js';
import { exportBackupJson, backupFilename, validateBackup, restoreBackup } from '../lib/backup.js';
import { fmtN, rupees, pct, fmtDate, fmtTime, fmtDT, dur, ymd, rid, uid, initials, normEpc, dayKey, todayKey } from '../lib/utils.js';
import { useSession, useStore, go } from '../session.jsx';
import Shell from '../components/Shell.jsx';
import { GarmentCard, StatusChip } from '../components/shared.jsx';
import { Button, LinkBtn, TextBtn, Card, CardHead, CardFoot, Item, ItemText, Empty, Chip, Note, H1, H2, H3, Kpi, Kpis, Field, Tabs, Table, Td, Tr, Row, Between, Split, Grid, Mono, inputCls, areaCls, cx } from '../components/ui.jsx';

const MgrNote = ({ sid }) => { const { me } = useSession(); return canManage(me, sid) ? null : <Note tone="warn">Only a manager or the owner can make changes here. Switch user from the avatar.</Note>; };
const Sel = ({ value, onChange, children, className }) => <select className={cx(inputCls, className)} value={value} onChange={(e) => onChange(e.target.value)}>{children}</select>;
const StoreOptions = ({ all }) => <>{all && <option value="">All stores</option>}{S.config.stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</>;
/** Offers a file; where downloads aren't possible, shows the text to copy instead. */
function useFile() {
  const { openSheet } = useSession();
  return async (name, text) => { if (!(await offerFile(name, text))) openSheet(() => <><H2>{name}</H2><p className="text-[13px] text-muted m-0">Downloads aren't available here. Copy the text below into a file.</p><textarea readOnly className={cx(areaCls, 'min-h-60')} value={text} /></>); };
}

/* ---------- dashboard ---------- */
export function Dashboard() {
  const [ds, setDs] = useState(S.config.stores[0].id); const gs = garments(); const month = todayKey().slice(0, 7);
  const recent = S.config.stores.flatMap((s) => lastCounts(s.id, 7)); const avg = recent.length ? recent.reduce((a, c) => a + c.totals.detected / c.totals.expected, 0) / recent.length : 0;
  const wo = S.ledger.filter((e) => ['write_off', 'return_rejected'].includes(e.k) && e.at.startsWith(month));
  const woVal = wo.reduce((a, e) => a + (product(S.g.get(e.s)?.k)?.mrp || 0), 0);
  const pend = Object.values(S.approvals).filter((a) => a.status === 'pending');
  const bars = lastCounts(ds, 7);
  return (
    <Shell title="Dashboard" sub={S.config.business}>
      <H1>All stores</H1>
      <Kpis>
        <Kpi label="In stock" value={fmtN(gs.filter((g) => g.st === 'in_stock').length)} sub={`${S.config.stores.length} stores`} />
        <Kpi label="In transit" value={fmtN(gs.filter((g) => g.st === 'in_transit').length)} sub={`${Object.values(S.inbound).filter((d) => d.status === 'open').length} open cartons`} />
        <Kpi label="First-pass detection, 7 days" value={recent.length ? (avg * 100).toFixed(1) + '%' : '–'} sub={`${recent.length} counts`} />
        <Kpi label="Written off this month" value={wo.length} sub={rupees(woVal) + ' at MRP'} />
      </Kpis>
      <Card flush><CardHead title="Stores today" />
        <Table head={['Store', 'In stock', 'Morning count', 'Detected', 'Open items', 'Inbound']} minW={640}>
          {S.config.stores.map((s) => { const oc = openCount(s.id); const t = lastCounts(s.id, 1).find((c) => dayKey(c.snapshotAt) === todayKey()); const k = oc ? classify(oc) : null; return (
            <tr key={s.id}><Td><b>{s.name}</b></Td><Td>{fmtN(gs.filter((g) => g.st === 'in_stock' && g.at === s.id).length)}</Td>
              <Td>{oc ? <Chip kind="warn">{oc.status === 'scanning' ? 'Scanning' : 'In review'}</Chip> : t ? <Chip kind="ok">Completed {fmtTime(t.completedAt)}</Chip> : <Chip>Not started</Chip>}</Td>
              <Td>{oc ? pct(k.detected.size, k.expected) : t ? pct(t.totals.detected, t.totals.expected) : '–'}</Td><Td>{oc ? k.openItems : t ? t.totals.open : '–'}</Td>
              <Td>{Object.values(S.inbound).filter((d) => d.status === 'open' && d.to === s.id).length} cartons</Td></tr>); })}
        </Table></Card>
      <Split>
        <Card flush><CardHead title="Waiting for approval" right={<a href="#/approvals" className="text-[13px]">See all</a>} />{pend.length ? pend.slice(0, 4).map((a) => <ApprovalRow key={a.id} a={a} compact />) : <Empty>Nothing waiting.</Empty>}</Card>
        <Card className="flex flex-col gap-2.5">
          <Between><H2>First-pass detection</H2><Sel className="w-auto" value={ds} onChange={setDs}><StoreOptions /></Sel></Between>
          {bars.length ? <>
            <div className="h-36 grid grid-flow-col auto-cols-fr gap-2 items-end border-b border-line">{bars.map((c, i) => { const v = c.totals.detected / c.totals.expected; return <div key={c.id} title={`${fmtDate(c.snapshotAt)}: ${(v * 100).toFixed(1)}%`} className={cx('rounded-t min-h-0.5', i === bars.length - 1 ? 'bg-accent' : 'bg-[#9CC9C2]')} style={{ height: `${Math.max(4, ((v - 0.95) / 0.05) * 100)}%` }} />; })}</div>
            <div className="flex justify-between text-xs text-muted">{bars.map((c) => <span key={c.id}>{fmtDate(c.snapshotAt)}</span>)}</div>
            <span className="text-[13px] text-muted">Scale 95–100%. Latest {pct(bars.at(-1).totals.detected, bars.at(-1).totals.expected)}.</span>
          </> : <span className="text-[13px] text-muted">No completed counts yet.</span>}
        </Card>
      </Split>
    </Shell>
  );
}

/* ---------- approvals ---------- */
function ApprovalRow({ a, compact }) {
  const { me, run, toast } = useSession(); const g = S.g.get(a.subject); const c = a.count && S.counts[a.count];
  const what = a.kind === 'register_unknown' ? `Register unknown tag as ${a.payload.sku}` : a.kind === 'write_off' ? `Write off · ${g ? gname(g) : a.subject}` : `Transfer correction · ${g ? gname(g) : a.subject}`;
  const ev = a.kind === 'write_off' && c ? (() => { const n = c.passes.length, r = c.passes.filter((p) => p.kind === 'rescan' && p.zone === g?.z).length; return `Not read in ${n} pass${n > 1 ? 'es' : ''}${r ? `, including ${r} high-power rescan${r > 1 ? 's' : ''} of its zone` : ''}.`; })()
    : a.kind === 'transfer_correction' ? 'Read on the shop floor during the count.' : 'Tag read in the store and checked by hand.';
  const can = canManage(me, a.store);
  return (
    <Item className="flex-wrap">
      <ItemText title={what} sub={`${storeById(a.store)?.name} · proposed by ${pname(a.by)} at ${fmtTime(a.createdAt)}${a.count ? ' · ' + a.count : ''}`}>{!compact && <span className="text-[13px]">{ev}</span>}</ItemText>
      {a.status === 'pending' ? <Row><Button size="sm" disabled={!can} onClick={() => run(async () => { await decide(a.id, false, null, me); toast('Rejected'); })}>Reject</Button><Button size="sm" variant="primary" disabled={!can} onClick={() => run(async () => { await decide(a.id, true, null, me); toast('Approved'); })}>Approve</Button></Row>
        : <Chip kind={a.status === 'approved' ? 'ok' : 'neutral'}>{a.status === 'approved' ? 'Approved' : 'Rejected'} by {pname(a.decidedBy)}</Chip>}
    </Item>
  );
}
export function Approvals() {
  const [tab, setTab] = useState('p'); const all = Object.values(S.approvals).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const list = all.filter((a) => (tab === 'p' ? a.status === 'pending' : a.status !== 'pending'));
  return (
    <Shell title="Approvals" sub="Changes to stock that need a manager">
      <span className="text-[13px] text-muted">Write-offs, registering unknown tags and transfer corrections need a manager. A manager's own proposal is approved straight away and still recorded.</span>
      <Tabs value={tab} onChange={setTab} tabs={[['p', `Waiting · ${all.filter((a) => a.status === 'pending').length}`], ['d', 'Decided']]} />
      <Card flush>{list.length ? list.map((a) => <ApprovalRow key={a.id} a={a} />) : <Empty>{tab === 'p' ? 'Nothing waiting.' : 'Nothing decided yet.'}</Empty>}</Card>
    </Shell>
  );
}

/* ---------- garments ---------- */
export function Garments() {
  const { openSheet } = useSession(); const [q, setQ] = useState(''); const [query, setQuery] = useState(''); const [st, setSt] = useState(''); const [stat, setStat] = useState('');
  const Q = query.trim().toUpperCase(); const e = normEpc(Q);
  let rows = garments().filter((g) => (!st || g.at === st || g.to === st) && (!stat || g.st === stat));
  if (Q) rows = rows.filter((g) => g.s.includes(Q) || (e ? g.e === e || (g.r || []).includes(e) : g.e.includes(Q.replace(/\s/g, ''))) || g.k.includes(Q) || product(g.k)?.name.toUpperCase().includes(Q));
  return (
    <Shell title="Garments" sub={`${fmtN(S.g.size)} garments`}>
      <H1>Garments</H1>
      <Row className="items-end">
        <Field label="Search" className="flex-[3_1_220px]"><input className={inputCls} value={q} onChange={(ev) => setQ(ev.target.value)} onKeyDown={(ev) => ev.key === 'Enter' && setQuery(q)} placeholder="Serial, tag number, SKU or name" /></Field>
        <Field label="Store" className="flex-[1_1_150px]"><Sel value={st} onChange={setSt}><StoreOptions all /></Sel></Field>
        <Field label="Status" className="flex-[1_1_150px]"><Sel value={stat} onChange={setStat}><option value="">Any status</option>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}</Sel></Field>
        <Button onClick={() => setQuery(q)}>Search</Button>
      </Row>
      <Card flush>
        <Table head={['Serial', 'Product', 'Size', 'Where', 'Status']} minW={560}>
          {rows.slice(0, 200).map((g) => { const p = product(g.k); return (
            <Tr key={g.s} onClick={() => openSheet(() => <GarmentCard g={S.g.get(g.s)} />)}><Td className="font-mono">{g.s}</Td><Td>{p?.name} · {p?.colour}</Td><Td>{p?.size}</Td><Td>{g.st === 'in_transit' ? `${storeById(g.at)?.code || 'Supplier'} → ${storeById(g.to)?.code}` : storeById(g.at)?.name || '–'}</Td><Td><StatusChip st={g.st} /></Td></Tr>); })}
        </Table>
        <CardFoot>{rows.length > 200 ? `Showing 200 of ${fmtN(rows.length)}. Narrow the search to see more.` : `${fmtN(rows.length)} garments`}</CardFoot>
      </Card>
    </Shell>
  );
}

/* ---------- deliveries ---------- */
export function Deliveries() {
  const sid = useStore(); const { me, run } = useSession(); const file = useFile();
  const [to, setTo] = useState(sid); const [src, setSrc] = useState(''); const [lines, setLines] = useState(S.config.products.slice(0, 2).map((p) => p.sku + ', 12').join('\n')); const [newDoc, setNewDoc] = useState(null);
  const docs = Object.values(S.inbound).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const register = () => run(async () => {
    const rows = lines.split('\n').map((l) => l.split(',').map((x) => x.trim())).filter((l) => l[0]);
    const bad = rows.filter(([sku, q]) => !product(sku.toUpperCase()) || !(+q > 0 && +q <= 500)); if (bad.length) throw new MoveError(`Check these lines: ${bad.map((b) => b.join(', ')).join('; ')}`);
    const id = 'DLV-' + ymd().d + '-' + rid();
    const doc = { id, kind: 'delivery', source: src.trim() || 'Supplier', from: null, to, status: 'open', lines: [], reads: [], res: {}, by: me, createdAt: new Date().toISOString() };
    for (const [sku, q] of rows) { const r = registerGarments(sku.toUpperCase(), +q, { store: to, kind: 'registered', by: me, ref: id }); doc.lines.push(...r.serials); await r.done; }
    await saveDoc('inbound', doc); setNewDoc(id);
  });
  const tagFile = () => { const d = S.inbound[newDoc]; file(d.id + '-tags.csv', toCsv([['serial', 'epc', 'sku', 'name', 'colour', 'size', 'mrp'], ...d.lines.map((s) => { const g = S.g.get(s), p = product(g.k); return [g.s, g.e, g.k, p.name, p.colour, p.size, p.mrp / 100]; })])); };
  return (
    <Shell title="Deliveries & transfers" sub="Stock coming into a store">
      <H1>Deliveries &amp; transfers</H1>
      <div className="flex flex-wrap gap-4 items-start">
        <Card flush className="flex-[3_1_480px] min-w-0"><CardHead title="Open and recent" />
          <Table head={['ID', 'From', 'To', 'Pieces', 'Status', 'Date']} minW={560}>
            {docs.map((d) => <Tr key={d.id} onClick={() => go('receive/' + d.id)}><Td className="font-mono">{d.id}</Td><Td>{d.kind === 'transfer' ? d.source : 'Supplier · ' + d.source}</Td><Td>{storeById(d.to)?.name}</Td><Td>{d.lines.length}</Td><Td>{d.status === 'open' ? <Chip kind={d.reads.length ? 'warn' : 'info'}>{d.reads.length ? 'Scanned' : 'On the way'}</Chip> : <Chip kind="ok">Accepted</Chip>}</Td><Td>{fmtDate(d.createdAt)}</Td></Tr>)}
          </Table></Card>
        <Card className="flex-[2_1_300px] min-w-0 flex flex-col gap-2.5"><H2>Register a delivery</H2><MgrNote sid={sid} />
          <Field label="Deliver to"><Sel value={to} onChange={setTo}><StoreOptions /></Sel></Field>
          <Field label="Supplier"><input className={inputCls} value={src} onChange={(e) => setSrc(e.target.value)} placeholder="Supplier name" /></Field>
          <Field label="What's in it" hint="One line per product: SKU, quantity. New tag numbers are created for every piece."><textarea id="dl-lines" className={areaCls} value={lines} onChange={(e) => setLines(e.target.value)} /></Field>
          <Button variant="primary" disabled={!canManage(me, sid)} onClick={register}>Register delivery</Button>
          {newDoc && <><Note>Registered {newDoc}. Print and attach the tags, then receive the carton at the store.</Note><Button onClick={tagFile}>Download tag file (CSV)</Button></>}
        </Card>
      </div>
    </Shell>
  );
}

/* ---------- catalogue ---------- */
function checkProduct(r, seen) {
  const errs = []; r.sku = (r.sku || '').trim().toUpperCase();
  if (!r.sku) errs.push('SKU is missing'); if (!r.name) errs.push('name is missing'); if (!r.category) errs.push('category is missing'); if (!(+r.mrp > 0)) errs.push('MRP must be above zero');
  if (seen) { if (seen.has(r.sku)) errs.push('SKU appears twice in the file'); seen.add(r.sku); }
  const sameCat = S.config.products.find((p) => p.category.toLowerCase() === (r.category || '').trim().toLowerCase()); if (sameCat) r.category = sameCat.category;
  const ex = product(r.sku);
  if (ex) { const same = ex.name === r.name && ex.category === r.category && ex.mrp === Math.round(+r.mrp * 100) && ex.colour === (r.colour || '') && ex.size === (r.size || ''); return same ? { skip: true, errs: [] } : { errs: ['already exists with different details; edit it instead'] }; }
  return { errs };
}
export function previewCsv(text) {
  const rows = parseCsv(text); const head = (rows.shift() || []).map((h) => h.trim().toLowerCase().replace('style_code', 'style'));
  const out = { ok: [], skip: 0, errors: [] }; const seen = new Set();
  if (!['sku', 'name', 'category', 'mrp'].every((h) => head.includes(h))) out.errors.push({ row: 1, msg: 'The header must include sku, name, category and mrp.' });
  else rows.forEach((r, i) => { const o = {}; head.forEach((h, j) => (o[h] = (r[j] || '').trim())); const c = checkProduct(o, seen); if (c.skip) out.skip++; else if (c.errs.length) out.errors.push({ row: i + 2, msg: c.errs.join(', ') }); else out.ok.push({ ...o, style: (o.style || '').toUpperCase() }); });
  if (rows.length > 5000) out.errors.push({ row: 0, msg: 'At most 5,000 rows per file.' });
  return out;
}
function CsvSheet() {
  const { run, toast, closeSheet } = useSession();
  const [text, setText] = useState('sku,name,category,mrp,colour,size,style\nSHT3-BLU-M,Poplin shirt,Shirts,1299,Blue,M,SHT3\nSHT3-BLU-L,Poplin shirt,Shirts,1299,Blue,L,SHT3'); const [p, setP] = useState(null);
  return (
    <>
      <H2>Import products from CSV</H2>
      <p className="text-[13px] text-muted m-0">Columns: sku, name, category, mrp (in rupees), and optionally style, colour, size. Paste the file's contents below.</p>
      <textarea className={cx(areaCls, 'min-h-40')} value={text} onChange={(e) => { setText(e.target.value); setP(null); }} />
      <Button onClick={() => setP(previewCsv(text))}>Check file</Button>
      {p && <>
        <Note tone={p.errors.length ? 'bad' : 'ok'}>{p.ok.length} new · {p.skip} unchanged · {p.errors.length} with errors</Note>
        {p.errors.slice(0, 8).map((e) => <div key={e.row + e.msg} className="text-[13px]">Row {e.row}: {e.msg}</div>)}
        <Button variant="primary" disabled={!p.ok.length || p.errors.length > 0} onClick={() => run(async () => { addProducts(p.ok); await saveConfig(); toast(`${p.ok.length} products imported`); closeSheet(); })}>Import {p.ok.length} products</Button>
        {p.errors.length > 0 && <span className="text-xs text-muted">Fix every error first. Nothing is saved until the whole file is clean.</span>}
      </>}
    </>
  );
}
function AddProductSheet() {
  const { run, toast, closeSheet } = useSession(); const [f, setF] = useState({ sku: '', style: '', name: '', category: '', mrp: '', colour: '', size: '' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value }); const cats = [...new Set(S.config.products.map((p) => p.category))];
  const save = () => run(async () => { const r = { ...f, style: f.style.toUpperCase() }; const c = checkProduct(r); if (c.skip || c.errs.length) throw new MoveError(c.skip ? 'That product already exists.' : 'Fix: ' + c.errs.join(', ')); addProducts([r]); await saveConfig(); closeSheet(); toast('Product added'); });
  return (
    <>
      <H2>Add product</H2>
      <Grid><Field label="SKU"><input className={inputCls} value={f.sku} onChange={set('sku')} placeholder="SHT3-BLU-M" /></Field><Field label="Style (groups sizes)"><input className={inputCls} value={f.style} onChange={set('style')} placeholder="SHT3" /></Field></Grid>
      <Field label="Name"><input className={inputCls} value={f.name} onChange={set('name')} /></Field>
      <Grid><Field label="Category"><input className={inputCls} list="cats" value={f.category} onChange={set('category')} /></Field><Field label="MRP (₹)"><input className={inputCls} type="number" min="1" value={f.mrp} onChange={set('mrp')} /></Field></Grid>
      <datalist id="cats">{cats.map((c) => <option key={c} value={c} />)}</datalist>
      <Grid><Field label="Colour"><input className={inputCls} value={f.colour} onChange={set('colour')} /></Field><Field label="Size"><input className={inputCls} value={f.size} onChange={set('size')} /></Field></Grid>
      <Button variant="primary" onClick={save}>Add product</Button>
    </>
  );
}
export function Catalogue() {
  const sid = useStore(); const { me, openSheet } = useSession(); const [q, setQ] = useState('');
  const Q = q.trim().toUpperCase(); const ps = S.config.products.filter((p) => !Q || p.sku.includes(Q) || p.name.toUpperCase().includes(Q));
  const stock = {}; for (const g of S.g.values()) if (g.st === 'in_stock') stock[g.k] = (stock[g.k] || 0) + 1;
  return (
    <Shell title="Catalogue" sub={`${S.config.products.length} products`}>
      <Between><H1>Catalogue</H1><Row><Button disabled={!canManage(me, sid)} onClick={() => openSheet(() => <CsvSheet />)}>Import CSV</Button><Button variant="primary" disabled={!canManage(me, sid)} onClick={() => openSheet(() => <AddProductSheet />)}>Add product</Button></Row></Between>
      <MgrNote sid={sid} />
      <Field label="Search products" className="max-w-[420px]"><input className={inputCls} value={q} onChange={(e) => setQ(e.target.value)} placeholder="SKU or name" /></Field>
      <Card flush><Table head={['SKU', 'Name', 'Category', 'Colour', 'Size', 'MRP', 'In stock']} minW={640}>
        {ps.length ? ps.map((p) => <tr key={p.sku}><Td className="font-mono">{p.sku}</Td><Td>{p.name}</Td><Td>{p.category}</Td><Td>{p.colour}</Td><Td>{p.size}</Td><Td>{rupees(p.mrp)}</Td><Td>{stock[p.sku] || 0}</Td></tr>) : <tr><Td colSpan={7} className="text-muted">No products yet. Import a CSV or add one.</Td></tr>}
      </Table></Card>
    </Shell>
  );
}

/* ---------- reports ---------- */
export function Reports({ param }) {
  const [st, setSt] = useState('');
  if (param && S.counts[param]?.totals) return <Report c={S.counts[param]} />;
  const list = Object.values(S.counts).filter((c) => c.status === 'completed' && (!st || c.store === st)).sort((a, b) => b.snapshotAt.localeCompare(a.snapshotAt));
  return (
    <Shell title="Counts & reports" sub="Completed counts">
      <Between><H1>Counts &amp; reports</H1><Sel className="w-auto" value={st} onChange={setSt}><StoreOptions all /></Sel></Between>
      <Card flush><Table head={['Date', 'Store', 'Expected', 'First pass', 'Still open', 'Written off', 'Time']} minW={640}>
        {list.length ? list.map((c) => <Tr key={c.id} onClick={() => go('reports/' + c.id)}><Td>{fmtDate(c.snapshotAt)}</Td><Td>{storeById(c.store)?.name}</Td><Td>{fmtN(c.totals.expected)}</Td><Td>{pct(c.totals.detected, c.totals.expected)}</Td><Td>{c.totals.open ? <Chip kind="warn">{c.totals.open}</Chip> : 0}</Td><Td>{c.totals.writtenOff}</Td><Td>{dur(c.totals.ms)}</Td></Tr>) : <tr><Td colSpan={7} className="text-muted">No completed counts yet.</Td></tr>}
      </Table></Card>
    </Shell>
  );
}
function Report({ c }) {
  const { toast } = useSession(); const file = useFile(); const t = c.totals; const st = storeById(c.store); const wa = waText(c); const num = (st.whatsapp || '').replace(/\D/g, '');
  const parts = [['Found on rescan', t.rescanFound || 0], ['Found by tag search or retag', t.found || 0], ['Sold or moved after the snapshot', t.moved], ['Written off with approval', t.writtenOff], ['Still open', t.open]];
  const copy = async () => { try { await navigator.clipboard.writeText(wa); toast('Copied'); } catch { toast('Copy not allowed here. Select the text instead.'); } };
  const csv = () => file(c.id + '.csv', toCsv([['count', c.id], ['store', st.name], ['expected', t.expected], ['detected_first_pass', t.detected], ['still_open', t.open], ['written_off', t.writtenOff], ['unknown_tags', t.unknown], ['scan_seconds', Math.round(t.ms / 1000)], [], ['zone', 'seconds', 'unique_tags', 'rescans'], ...t.zones.map((z) => [z.zone, z.secs, z.unique, z.rescans || 0])]));
  return (
    <Shell title="Count report" sub={c.id}>
      <a href="#/reports" className="text-[13px]">All reports</a>
      <div className="flex flex-col gap-1"><H1>Morning count · {st.name}</H1><span className="text-[13px] text-muted">{fmtDate(c.snapshotAt)} · started {fmtTime(c.snapshotAt)}, completed {fmtTime(c.completedAt)} · completed by {pname(c.completedBy)}{c.history ? ' · sample history' : ''}</span></div>
      <Kpis>
        <Kpi label="Expected" value={fmtN(t.expected)} sub={'snapshot at ' + fmtTime(c.snapshotAt)} />
        <Kpi label="Detected, first pass" value={fmtN(t.detected)} sub={pct(t.detected, t.expected)} />
        <Kpi tone="ok" label="Accounted for" value={fmtN(t.expected - t.open)} sub="after rescans and checks" />
        <Kpi tone={t.open ? 'warn' : 'none'} label="Still open" value={t.open} sub="manager follow-up" />
        <Kpi label="Scan time" value={dur(t.ms)} sub={`${t.zones.length} zones`} />
      </Kpis>
      <Split>
        <Card className="flex flex-col gap-2.5"><H2>What happened to the {fmtN(t.notDetected)} not detected</H2>
          {parts.map(([l, v]) => <div key={l} className="flex justify-between text-[13px]"><span>{l}</span><b>{v}</b></div>)}
          <H3 className="mt-1.5">Extra tags read</H3>
          <div className="flex justify-between text-[13px]"><span>Unknown tags</span><b>{t.unknown}</b></div><div className="flex justify-between text-[13px]"><span>Belonging elsewhere</span><b>{t.elsewhere}</b></div>
        </Card>
        <Card className="flex flex-col gap-2.5">
          <Between><H2>WhatsApp summary</H2><span className="text-[13px] text-muted">{num ? '+' + num : 'No number set'}</span></Between>
          <div className="bg-[#E7EFE9] rounded-xl p-3"><p className="bg-white text-[#1A1F1C] rounded-[10px] p-3 whitespace-pre-line text-sm m-0">{wa}</p></div>
          <Row>{isNativePlatform()
            ? <Button variant="primary" onClick={() => openExternal(`https://wa.me/${num}?text=${encodeURIComponent(wa)}`)}>Open in WhatsApp</Button>
            : <LinkBtn variant="primary" href={`https://wa.me/${num}?text=${encodeURIComponent(wa)}`} target="_blank" rel="noopener">Open in WhatsApp</LinkBtn>}
            <Button onClick={copy}>Copy message</Button></Row>
          <span className="text-xs text-muted">{num ? '' : "Add the store's WhatsApp number in Settings. "}The real system sends this automatically through the WhatsApp Business Platform.</span>
        </Card>
      </Split>
      <Card flush><CardHead title="Zones" right={<Button size="sm" onClick={csv}>Download CSV</Button>} />
        <Table head={['Zone', 'Time', 'Unique tags', 'Rescans']}>{t.zones.map((z) => <tr key={z.zone}><Td><b>{z.zone}</b></Td><Td>{dur(z.secs * 1000)}</Td><Td>{fmtN(z.unique)}</Td><Td>{z.rescans || '–'}</Td></tr>)}</Table></Card>
    </Shell>
  );
}

/* ---------- movement log ---------- */
export function Movements() {
  const file = useFile(); const [st, setSt] = useState(''); const [kind, setKind] = useState(''); const [q, setQ] = useState(''); const [query, setQuery] = useState('');
  const Q = query.trim().toUpperCase();
  const rows = S.ledger.filter((e) => (!st || e.st === st) && (!kind || e.k === kind) && (!Q || e.s.includes(Q) || String(e.ref || '').toUpperCase().includes(Q))).slice().reverse();
  const csv = () => file('movements.csv', toCsv([['time', 'store', 'type', 'serial', 'from', 'to', 'reference', 'by', 'approved_by', 'note'], ...S.ledger.map((e) => [e.at, storeById(e.st)?.code || '', KIND[e.k], e.s, e.f || '', e.t, e.ref || '', pname(e.by), e.ap ? pname(e.ap) : '', e.n || ''])]));
  return (
    <Shell title="Movement log" sub="Every change to stock">
      <Between><H1>Movement log</H1><Button onClick={csv}>Download CSV</Button></Between>
      <span className="text-[13px] text-muted">Newest first. Entries can't be edited or deleted.</span>
      <Row className="items-end">
        <Field label="Store" className="flex-[1_1_150px]"><Sel value={st} onChange={setSt}><StoreOptions all /></Sel></Field>
        <Field label="Type" className="flex-[1_1_150px]"><Sel value={kind} onChange={setKind}><option value="">All movements</option>{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Sel></Field>
        <Field label="Garment or reference" className="flex-[2_1_200px]"><input className={inputCls} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && setQuery(q)} placeholder="Serial, bill or count ID" /></Field>
        <Button onClick={() => setQuery(q)}>Search</Button>
      </Row>
      <Card flush>
        <Table head={['When', 'Store', 'Type', 'Garment', 'Reference', 'By', 'Approved by', 'Note']} minW={900}>
          {rows.slice(0, 300).map((e) => <tr key={e.i}><Td className="whitespace-nowrap">{fmtDT(e.at)}</Td><Td>{storeById(e.st)?.code || '–'}</Td><Td><Chip kind={KINDCHIP[e.k]}>{KIND[e.k]}</Chip></Td><Td className="font-mono">{e.s}</Td><Td className="font-mono">{e.ref || '–'}</Td><Td>{pname(e.by)}</Td><Td>{e.ap ? pname(e.ap) : '–'}</Td><Td className="text-[13px]">{e.n || ''}</Td></tr>)}
        </Table>
        <CardFoot>{rows.length > 300 ? `Showing the latest 300 of ${fmtN(rows.length)}` : `${fmtN(rows.length)} movements`}</CardFoot>
      </Card>
    </Shell>
  );
}

/* ---------- settings ---------- */
export function Settings() {
  const { me, run, toast, openSheet, closeSheet } = useSession(); const own = person(me).role === 'owner' && !S.readOnly;
  const [biz, setBiz] = useState(S.config.business); const [wa, setWa] = useState(Object.fromEntries(S.config.stores.map((s) => [s.id, s.whatsapp])));
  const [np, setNp] = useState({ name: '', role: 'staff', store: S.config.stores[0].id });
  const save = () => run(async () => { S.config.business = biz.trim() || S.config.business; S.config.stores.forEach((s) => (s.whatsapp = (wa[s.id] || '').trim())); await saveConfig(); toast('Saved'); });
  const addPerson = () => run(async () => { if (!np.name.trim()) throw new MoveError('Enter a name.'); S.config.people.push({ id: 'p' + uid(), name: np.name.trim(), initials: initials(np.name), role: np.role, stores: [np.store] }); await saveConfig(); toast(np.name + ' added'); setNp({ ...np, name: '' }); });
  const erase = () => openSheet(() => (
    <><H2>Erase all data?</H2><p className="m-0">This can't be undone. Everything is removed{S.store.mode === 'supabase' ? ' from the cloud database for all devices' : S.store.mode === 'shared' ? ' for everyone who opens this page' : ''}, and you'll start again from setup.</p>
      <Grid><Button onClick={closeSheet}>Keep data</Button><Button variant="danger" onClick={() => run(async () => { closeSheet(); await eraseAll(); go('home'); })}>Erase everything</Button></Grid></>
  ));
  const exportBackup = () => run(async () => {
    const json = exportBackupJson();
    const ok = await offerFile(backupFilename(), json, 'application/json');
    if (ok) toast('Backup downloaded');
    else openSheet(() => <><H2>Copy backup JSON</H2><textarea className={areaCls} readOnly value={json} onFocus={(e) => e.target.select()} /><Button onClick={closeSheet}>Close</Button></>);
  });
  const openRestore = () => openSheet(() => <RestoreSheet />);
  const perms = [['Scan, bill, return, transfer, replace tags', 'Yes', 'Yes', 'No'], ['Run counts and propose write-offs', 'Yes', 'Yes', 'No'], ['Accept deliveries, approve, complete counts', 'Yes', 'No', 'No'], ['Register deliveries, edit catalogue', 'Yes', 'No', 'No'], ['See reports and the movement log', 'Yes', 'Yes', 'Yes']];
  return (
    <Shell title="Settings" sub={S.config.business}>
      <H1>Settings</H1>
      {!own && <Note tone="warn">Only the owner can change settings.</Note>}
      <Card className="flex flex-col gap-2.5"><H2>Business</H2><Field label="Business name"><input className={inputCls} value={biz} disabled={!own} onChange={(e) => setBiz(e.target.value)} /></Field>
        <span className="text-[13px] text-muted">GS1 prefix: <Mono>{S.config.prefix}</Mono>. Product item references are tied to it, so it can't be changed here.</span></Card>
      <Card flush><CardHead title="Stores" />{S.config.stores.map((s) => (
        <Item key={s.id} className="flex-wrap"><ItemText title={`${s.name} · ${s.code}`} sub={zonesOf(s.id).map((z) => z.name).join(' → ')} />
          <Field label="WhatsApp for count summaries" className="flex-[1_1_220px]"><input className={inputCls} value={wa[s.id] || ''} placeholder="+91" disabled={!own} onChange={(e) => setWa({ ...wa, [s.id]: e.target.value })} /></Field></Item>))}</Card>
      {own && <Button variant="primary" className="self-start" onClick={save}>Save changes</Button>}
      <Card flush><CardHead title="People" />
        <Table head={['Name', 'Role']}>{S.config.people.map((p) => <tr key={p.id}><Td><b>{p.name}</b></Td><Td>{roleLabel(p)}</Td></tr>)}</Table>
        {own && <div className="flex flex-wrap items-end gap-2.5 px-4 py-3.5 border-t border-line2">
          <Field label="Name" className="flex-[2_1_160px]"><input className={inputCls} value={np.name} onChange={(e) => setNp({ ...np, name: e.target.value })} /></Field>
          <Field label="Role" className="flex-[1_1_120px]"><Sel value={np.role} onChange={(v) => setNp({ ...np, role: v })}><option value="staff">Staff</option><option value="manager">Manager</option><option value="viewer">Viewer</option></Sel></Field>
          <Field label="Store" className="flex-[1_1_140px]"><Sel value={np.store} onChange={(v) => setNp({ ...np, store: v })}><StoreOptions /></Sel></Field>
          <Button onClick={addPerson}>Add person</Button></div>}
      </Card>
      <Card flush><CardHead title="Who can do what" />
        <Table head={['Action', 'Manager', 'Staff', 'Viewer']}>{perms.map((r) => <tr key={r[0]}>{r.map((c, i) => <Td key={i}>{i ? c : <b>{c}</b>}</Td>)}</tr>)}</Table>
        <p className="text-[13px] text-muted px-4 pb-3.5 m-0">The owner can do everything, in every store.</p></Card>
      <Card className="flex flex-wrap justify-between items-center gap-2.5">
        <span className="flex flex-col gap-0.5"><H2>Backup & restore</H2><span className="text-[13px] text-muted">Download a JSON copy of all stores, products, garments, counts and movements.</span></span>
        <Row>
          <Button onClick={exportBackup}>Export JSON backup</Button>
          {own && <Button onClick={openRestore}>Restore backup</Button>}
        </Row>
      </Card>
      {own && <Card className="flex flex-wrap justify-between items-center gap-2.5 border-bad"><span className="flex flex-col gap-0.5"><H2>Erase all data</H2><span className="text-[13px] text-muted">Removes stores, products, garments, counts and the movement log{S.store.mode === 'supabase' ? ' from the cloud database for all devices' : S.store.mode === 'shared' ? ' for everyone who uses this page' : ' from this browser'}. Use it to start again.</span></span><Button variant="danger" onClick={erase}>Erase all data</Button></Card>}
    </Shell>
  );
}
function RestoreSheet() {
  const { run, toast, closeSheet, setStoreId } = useSession();
  const [text, setText] = useState('');
  const [checked, setChecked] = useState(null);
  const [err, setErr] = useState('');
  const check = (raw) => {
    setErr('');
    try {
      setChecked(validateBackup(raw));
    } catch (e) {
      setChecked(null);
      setErr(e?.message || 'Invalid backup file.');
    }
  };
  const onFile = (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => { const s = String(reader.result || ''); setText(s); check(s); };
    reader.readAsText(f);
  };
  const apply = () => run(async () => {
    await restoreBackup(checked.data);
    const first = checked.data.app.config.stores[0]?.id;
    if (first) setStoreId(first);
    closeSheet();
    toast(`Restored ${checked.summary.garments} garments`);
    go('home');
  });
  return (
    <>
      <H2>Restore from JSON backup</H2>
      <p className="text-[13px] text-muted m-0">Replaces current data{S.store.mode === 'supabase' ? ' in the cloud database for all devices' : ''}. Export a fresh backup first if unsure.</p>
      <input type="file" accept=".json,application/json" onChange={onFile} className="text-sm" />
      <textarea className={areaCls} value={text} onChange={(e) => { setText(e.target.value); setChecked(null); setErr(''); }} placeholder="Or paste backup JSON here" />
      {err && <Note tone="warn">{err}</Note>}
      {checked && (
        <Note>
          Ready to restore <b>{checked.summary.business}</b>: {checked.summary.stores} store{checked.summary.stores === 1 ? '' : 's'}, {checked.summary.products} product{checked.summary.products === 1 ? '' : 's'}, {checked.summary.garments} garment{checked.summary.garments === 1 ? '' : 's'}, {checked.summary.counts} count{checked.summary.counts === 1 ? '' : 's'}, {checked.summary.movements} movement{checked.summary.movements === 1 ? '' : 's'}.
        </Note>
      )}
      <Grid>
        <Button onClick={closeSheet}>Cancel</Button>
        {checked
          ? <Button variant="danger" onClick={apply}>Restore & replace data</Button>
          : <Button variant="primary" disabled={!text.trim()} onClick={() => check(text)}>Check backup</Button>}
      </Grid>
    </>
  );
}
