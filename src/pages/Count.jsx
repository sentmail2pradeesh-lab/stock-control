import React, { useEffect, useRef, useState } from 'react';
import { S, saveDoc } from '../lib/store.js';
import { storeById, zonesOf, gname, product, canWork, canManage, applyMove, garments } from '../lib/domain.js';
import { openCount, lastCounts, startCount, liveStats, savePass, classify, setRes, completeCount, propose, retagGarment, removeUnknownTag, zonesDone, firstUndone, serialOfEpc } from '../lib/count.js';
import { getReaderInfo, startInventorySession, subscribeTrigger, beep } from '../lib/reader.js';
import { fmtN, fmtDate, fmtTime, dur, pct, fmtEpc, normEpc } from '../lib/utils.js';
import { useSession, useStore, go } from '../session.jsx';
import Shell from '../components/Shell.jsx';
import { NeedWork, TagSearch } from '../components/shared.jsx';
import { Button, LinkBtn, TextBtn, Card, Item, ItemText, Empty, Chip, Note, H3, Kpi, Field, Tabs, FooterBar, Grid, Row, Between, Mono, inputCls, areaCls, cx } from '../components/ui.jsx';

const RES = { found_search: ['Found by tag search', 'ok'], tag_replaced: ['Found, tag replaced', 'ok'], awaiting: ['Awaiting approval', 'neutral'], written_off: ['Written off', 'bad'], followup: ['Follow up', 'warn'], registered: ['Registered', 'ok'], removed: ['Tag removed', 'ok'], corrected: ['Corrected', 'ok'], received: ['Received', 'ok'], open: ['Investigate', 'warn'] };
const ResChip = ({ state }) => <Chip kind={RES[state][1]}>{RES[state][0]}</Chip>;

export function Count({ param }) {
  const sid = useStore(); const oc = openCount(sid); const [rescan, setRescan] = useState(null);
  if (!oc) return <CountStart sid={sid} />;
  if (oc.status === 'scanning') return <Scan key={oc.id + ':' + oc.passes.length} c={oc} kind="zone" />;
  if (rescan) return <Scan key={'r' + rescan.n} c={oc} kind="rescan" zone={rescan.zone} onDone={() => setRescan(null)} />;
  if (param === 'complete') return <Complete c={oc} />;
  return <Review c={oc} onRescan={(zone) => setRescan({ zone, n: Date.now() })} />;
}

function CountStart({ sid }) {
  const { me, run } = useSession(); const [lock, setLock] = useState(true);
  const exp = garments().filter((g) => g.st === 'in_stock' && g.at === sid).length; const last = lastCounts(sid, 1)[0];
  return (
    <Shell title="Morning count" sub={storeById(sid).name} narrow>
      <NeedWork sid={sid} />
      <Card className="flex flex-col gap-1"><span className="text-[13px] text-muted">The count will check</span><b className="text-[40px] leading-none">{fmtN(exp)}</b><span className="text-[13px]">garments the system shows in stock here right now. This list is frozen when you start.</span></Card>
      <H3>Zones, in walking order</H3>
      <Card flush>{zonesOf(sid).map((z, i) => <Item key={z.id} className="justify-start"><Chip kind="ok">{i + 1}</Chip>{z.name}</Item>)}</Card>
      <label className="bg-surface border border-line rounded-xl p-4 flex items-start gap-2.5 cursor-pointer"><input type="checkbox" checked={lock} onChange={(e) => setLock(e.target.checked)} /><span className="flex flex-col gap-0.5"><b>Pause sales and transfers</b><span className="text-[13px] text-muted">Recommended before opening. Billing here stays blocked until a manager completes the count.</span></span></label>
      <Note tone="warn">Not detected means a garment needs checking. It is not proof of theft, and stock only changes through approved actions.</Note>
      {last && <span className="text-[13px] text-muted">Last count: {fmtDate(last.snapshotAt)}, {dur(last.totals.ms)}, {pct(last.totals.detected, last.totals.expected)} detected on the first pass.</span>}
      <FooterBar><Button variant="primary" size="lg" disabled={!canWork(me, sid) || !exp} onClick={() => run(() => startCount(sid, lock, me))}>Start count</Button></FooterBar>
    </Shell>
  );
}

function Ring({ done, total }) {
  const r = 42, C = 2 * Math.PI * r, f = total ? done / total : 0;
  return (
    <svg width="104" height="104" viewBox="0 0 104 104" role="img" aria-label={`${fmtN(total - done)} still to find`} className="shrink-0">
      <circle cx="52" cy="52" r={r} fill="none" stroke="#33413B" strokeWidth="9" />
      <circle cx="52" cy="52" r={r} fill="none" stroke="#5CC2B5" strokeWidth="9" strokeLinecap="round" strokeDasharray={`${(C * f).toFixed(1)} ${C.toFixed(1)}`} transform="rotate(-90 52 52)" />
      <text x="52" y="54" textAnchor="middle" fontSize="20" fontWeight="700" fill="#fff">{fmtN(total - done)}</text>
      <text x="52" y="71" textAnchor="middle" fontSize="11" fill="#CFE7E3">to find</text>
    </svg>
  );
}

/** Reading one zone. Uses the native UHF reader when ready, otherwise the simulator. */
function Scan({ c, kind, zone: rescanZone, onDone }) {
  const { me, run, toast } = useSession(); const zs = zonesOf(c.store); const done = zonesDone(c);
  const [zone, setZone] = useState(kind === 'rescan' ? rescanZone : firstUndone(c));
  const [power, setPower] = useState(kind === 'rescan' ? 'high' : 'normal');
  const [reading, setReading] = useState(false); const [ms, setMs] = useState(0); const [, tick] = useState(0); const [paste, setPaste] = useState('');
  const [reader, setReader] = useState({ mode: 'sim', ready: false, message: '' });
  const got = useRef(new Map()); const meta = useRef(new Map()); const sessionRef = useRef(null); const readingRef = useRef(false); const t0 = useRef(0); const [drained, setDrained] = useState(false);
  useEffect(() => {
    let alive = true;
    getReaderInfo().then((info) => { if (alive) setReader(info); });
    return () => { alive = false; };
  }, []);
  useEffect(() => {
    if (!reading) return;
    const t = setInterval(() => setMs(Date.now() - t0.current), 140);
    return () => clearInterval(t);
  }, [reading]);
  useEffect(() => () => { readingRef.current = false; sessionRef.current?.stop?.(); sessionRef.current = null; }, []);
  const stop = async () => {
    readingRef.current = false;
    setReading(false);
    setMs(Date.now() - t0.current);
    const s = sessionRef.current; sessionRef.current = null;
    if (s) await s.stop();
  };
  const start = async () => {
    if (readingRef.current || !canWork(me, c.store)) return;
    readingRef.current = true;
    t0.current = Date.now() - ms;
    setDrained(false);
    setReading(true);
    try {
      const s = await startInventorySession({
        storeId: c.store,
        zone,
        power,
        alreadyRead: new Set(got.current.keys()),
        onBatch: (batch) => {
          let sawNew = false;
          batch.forEach((x) => {
            const prev = got.current.get(x.e) || 0;
            if (!prev) sawNew = true;
            got.current.set(x.e, prev + (x.c || 1));
            const m = meta.current.get(x.e);
            meta.current.set(x.e, {
              e: x.e,
              c: prev + (x.c || 1),
              rssi: x.rssi ?? m?.rssi,
              rssiRaw: x.rssiRaw ?? m?.rssiRaw,
              at: Date.now(),
            });
          });
          if (sawNew) beep();
          tick((n) => n + 1);
        },
        onDrained: () => setDrained(true),
        onError: (err) => toast(err?.message || 'Reader error'),
      });
      if (!readingRef.current) { await s.stop(); return; }
      sessionRef.current = s;
    } catch {
      readingRef.current = false;
      setReading(false);
    }
  };
  const startRef = useRef(start); const stopRef = useRef(stop);
  startRef.current = start; stopRef.current = stop;
  useEffect(() => {
    let unsub = () => {};
    subscribeTrigger((state) => {
      if (state === 'down') startRef.current();
      if (state === 'up') stopRef.current();
    }).then((fn) => { unsub = fn; });
    return () => unsub();
  }, []);
  const save = () => run(async () => {
    await savePass(c, zone, kind, power, [...got.current].map(([e, n]) => ({ e, c: n })), ms, me);
    if (kind === 'rescan') { toast(`Rescan saved. ${classify(c).nd.filter((x) => x.state === 'open').length} still to investigate.`); onDone(); } else toast('Zone saved');
  });
  const finish = () => run(async () => { c.status = 'review'; await saveDoc('counts', c); });
  const addPaste = () => { const eps = paste.split(/[\s,;]+/).map(normEpc).filter(Boolean); eps.forEach((e) => { const c = (got.current.get(e) || 0) + 1; got.current.set(e, c); meta.current.set(e, { e, c, at: Date.now() }); }); setPaste(''); toast(`${eps.length} reads added`); tick((n) => n + 1); };
  const L = liveStats(c, got.current.keys()); const n = got.current.size; const allDone = zs.every((_, i) => done.has(i));
  const cats = [...new Set(S.config.products.map((p) => p.category))];
  const expSet = new Set(c.expected);
  const liveRows = [...meta.current.values()].sort((a, b) => b.at - a.at).slice(0, 12);
  return (
    <Shell title={'Morning count · ' + storeById(c.store).name} sub={c.id} narrow>
      {c.locked && <div><Chip kind="warn">Store locked: billing and transfers paused</Chip></div>}
      {kind === 'rescan' ? <Note>Rescanning {zs[zone].name} at high power. Anything found is added to the result.</Note> : (
        <nav aria-label="Zones" className="grid gap-1.5 [grid-template-columns:repeat(auto-fit,minmax(70px,1fr))]">
          {zs.map((z, i) => (
            <button key={z.id} type="button" disabled={reading} onClick={() => (n ? toast('Save or discard this pass first.') : setZone(i))} className={cx('flex flex-col gap-1.5 bg-transparent border-0 p-0 text-xs text-left cursor-pointer', i === zone ? 'text-ink font-bold' : done.has(i) ? 'text-accent font-semibold' : 'text-muted')}>
              <i className={cx('h-1.5 rounded', i === zone ? 'bg-[#E08A2E]' : done.has(i) ? 'bg-accent' : 'bg-line')} />{z.name}{done.has(i) ? ' ✓' : ''}
            </button>
          ))}
        </nav>
      )}
      <section className="bg-hero text-white rounded-2xl p-[18px] flex items-center justify-between gap-3">
        <div className="flex flex-col gap-1"><span className="text-xs text-[#B9C2BC]">Whole store</span><span className="text-[44px] sm:text-[52px] leading-none font-bold tracking-tight">{fmtN(L.det)}</span><span className="text-[13px] text-[#CFE7E3]">read of {fmtN(L.exp)} expected</span></div>
        <Ring done={L.det} total={L.exp} />
      </section>
      <Card className="flex flex-wrap justify-between items-center gap-2.5">
        <span className="flex flex-col gap-0.5"><span className="text-[13px] text-muted">{reading ? 'Now reading' : 'Ready to read'}</span><b>{zs[zone].name} · {fmtN(n)} tags</b>{reading && drained && <span className="text-xs text-muted">No new tags in range. Stop when you have covered the zone.</span>}</span>
        <span className="text-[13px] text-muted">{dur(ms)}</span>
      </Card>
      <Between><H3>By category</H3>{L.unk > 0 && <Chip kind="warn">{L.unk} unknown tag{L.unk > 1 ? 's' : ''}</Chip>}</Between>
      <Grid cols={3}>{cats.map((k) => <div key={k} className="bg-surface border border-line rounded-xl px-3 py-2.5"><span className="block text-xs text-muted">{k}</span><b className="text-xl font-semibold">{fmtN(L.cats[k] || 0)}</b></div>)}</Grid>
      {liveRows.length > 0 && (
        <Card flush>
          <div className="flex justify-between items-center px-4 py-2.5 border-b border-line2">
            <H3 className="m-0">Recent scanned tags</H3>
            <span className="text-xs text-muted">{fmtN(n)} unique</span>
          </div>
          <div className="max-h-56 overflow-y-auto divide-y divide-line2">
            {liveRows.map((row) => {
              const serial = serialOfEpc(row.e);
              const isExp = serial && expSet.has(serial);
              const sig = typeof row.rssi === 'number' && row.rssi < 0 ? `${row.rssi} dBm` : typeof row.rssiRaw === 'number' ? `RSSI ${row.rssiRaw}` : '';
              return (
                <div key={row.e} className="flex items-center justify-between gap-2 px-4 py-2 text-xs">
                  <div className="min-w-0 flex flex-col gap-0.5">
                    <Mono className="truncate">{fmtEpc(row.e)}</Mono>
                    <span className="text-muted">×{row.c}{sig ? ` · ${sig}` : ''}</span>
                  </div>
                  <Chip kind={isExp ? 'ok' : serial ? 'info' : 'warn'}>{isExp ? 'Expected' : serial ? 'Other' : 'Unknown'}</Chip>
                </div>
              );
            })}
          </div>
        </Card>
      )}
      <Field label="Reader power"><select className={inputCls} value={power} disabled={reading} onChange={(e) => setPower(e.target.value)}><option value="normal">Normal (26 dBm)</option><option value="high">High (30 dBm) for dense stacks</option></select></Field>
      <details className="bg-surface border border-line rounded-xl p-4"><summary className="text-[13px] cursor-pointer">Using a real reader? Paste or type its reads here</summary>
        <textarea className={cx(areaCls, 'mt-2')} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="One tag number per line (keyboard-wedge output or a CSV export)" />
        <Button size="sm" className="mt-2" onClick={addPaste}>Add these reads</Button></details>
      <FooterBar>
        <Button variant="primary" size="lg" disabled={!canWork(me, c.store)} onClick={reading ? stop : start}>{reading ? 'Stop reading' : n ? 'Read more' : reader.ready ? 'Start reading' : 'Start reading (simulated)'}</Button>
        {reader.mode === 'native-stub' && <span className="text-xs text-muted text-center">Android shell active · vendor UHF SDK not wired yet (using simulator).</span>}
        <Grid>
          <Button disabled={!n || reading} onClick={save}>{kind === 'rescan' ? 'Save rescan' : 'Save zone and continue'}</Button>
          {kind === 'rescan' ? <Button onClick={onDone}>Back to review</Button> : <Button variant={allDone ? 'primary' : 'default'} disabled={!allDone || reading || n > 0} onClick={finish}>Finish scanning</Button>}
        </Grid>
        {n > 0 && !reading && <TextBtn onClick={() => { got.current = new Map(); meta.current = new Map(); setMs(0); tick((x) => x + 1); }}>Discard this pass</TextBtn>}
      </FooterBar>
    </Shell>
  );
}

function Review({ c, onRescan }) {
  const { me, run, toast, openSheet } = useSession(); const [tab, setTab] = useState('nd'); const [skus, setSkus] = useState({});
  const k = classify(c); const zs = zonesOf(c.store); const work = canWork(me, c.store); const mgr = canManage(me, c.store);
  const needs = k.nd.filter((x) => x.state === 'open').length;
  const after = (msgMgr, msgStaff) => toast(mgr ? msgMgr : msgStaff);
  const rescanSheet = () => openSheet(() => (
    <>
      <h2 className="text-[17px] font-semibold m-0">Rescan a zone</h2>
      <p className="text-[13px] text-muted m-0">Reads at high power. Use it on shelves where garments weren't detected.</p>
      <div className="bg-surface border border-line rounded-xl overflow-hidden">{zs.map((z, i) => { const n = classify(c).nd.filter((x) => x.g?.z === i && x.state === 'open').length; return (
        <RescanRow key={z.id} name={z.name} n={n} onPick={() => onRescan(i)} />); })}</div>
    </>
  ));
  const list = tab === 'nd' ? (k.nd.length ? k.nd.map((x) => (
    <Item key={x.s} className="flex-wrap items-start">
      <ItemText title={gname(x.g)} sub={x.s} mono><span className="text-[13px] text-muted">Usually in {zs[x.g.z]?.name || '–'}</span></ItemText><ResChip state={x.state} />
      {x.state === 'open' && work && <div className="grid grid-cols-2 gap-2 w-full">
        <Button size="sm" variant="primary" onClick={() => openSheet(() => <TagSearch serial={x.s} countId={c.id} />)}>Tag search</Button>
        <Button size="sm" onClick={() => run(async () => { await retagGarment(x.s, 'Found during count, tag dead', me); await setRes(c, x.s, 'tag_replaced'); toast('Tag replaced. Attach the new tag before putting it back.'); })}>Found, tag dead</Button>
        <Button size="sm" variant="danger" className="col-span-2" onClick={() => run(async () => { await propose('write_off', c.store, x.s, { reason: 'Not found in count' }, c.id, me); after('Written off', 'Sent for approval'); })}>Not on the floor: propose write-off</Button>
      </div>}
    </Item>)) : <Empty>Every expected garment was read.</Empty>)
    : tab === 'unk' ? (k.unknown.length ? k.unknown.map((x) => (
      <Item key={x.e} className="flex-wrap items-start">
        <ItemText title={<Mono>{fmtEpc(x.e)}</Mono>} sub="Read in the store, not registered to any garment" /><ResChip state={x.state} />
        {x.state === 'open' && work && <div className="flex flex-col gap-2 w-full">
          <Field label="Which product is it?"><select className={inputCls} value={skus[x.e] || S.config.products[0].sku} onChange={(e) => setSkus({ ...skus, [x.e]: e.target.value })}>{S.config.products.map((p) => <option key={p.sku} value={p.sku}>{p.sku} · {p.name}</option>)}</select></Field>
          <Grid><Button size="sm" variant="primary" onClick={() => run(async () => { await propose('register_unknown', c.store, x.e, { sku: skus[x.e] || S.config.products[0].sku }, c.id, me); after('Registered', 'Sent for approval'); })}>Register garment</Button><Button size="sm" onClick={() => run(() => removeUnknownTag(c, x.e))}>Tag removed</Button></Grid>
        </div>}
      </Item>)) : <Empty>No unknown tags.</Empty>)
    : (k.elsewhere.length ? k.elsewhere.map((x) => (
      <Item key={x.s} className="flex-wrap items-start">
        <ItemText title={gname(x.g)} sub={x.s} mono><span className="text-[13px]">{x.why}</span></ItemText><ResChip state={x.state} />
        {x.state === 'open' && work && <div className="w-full">
          {x.kind === 'arriving' ? <Button size="sm" variant="primary" onClick={() => run(async () => { await applyMove([x.s], 'received', { by: me, store: c.store, dest: null, ref: c.id, note: 'Read during count' }); await setRes(c, x.s, 'received'); })}>Receive it now</Button>
            : x.kind === 'never_left' ? <Button size="sm" onClick={() => run(async () => { await propose('transfer_correction', c.store, x.s, { reason: 'Read here during count' }, c.id, me); after('Corrected', 'Sent for approval'); })}>Propose transfer correction</Button>
            : <Button size="sm" onClick={() => run(() => setRes(c, x.s, 'followup'))}>Mark for follow-up</Button>}
        </div>}
      </Item>)) : <Empty>Nothing read that belongs somewhere else.</Empty>);
  return (
    <Shell title="Review the count" sub={`${c.id} · ${zs.length} zones`} narrow>
      <Grid cols={3}>
        <Kpi label="Detected" value={fmtN(k.detected.size)} sub={'of ' + fmtN(k.expected)} />
        <Kpi tone={needs ? 'warn' : 'ok'} label="Not detected" value={k.nd.length} sub={`${needs} need a decision`} />
        <Kpi label="Extra tags" value={k.unknown.length + k.elsewhere.length} sub={`${k.unknown.length} unknown · ${k.elsewhere.length} elsewhere`} />
      </Grid>
      {k.moved.length > 0 && <Note>{k.moved.length} garment{k.moved.length > 1 ? 's were' : ' was'} sold or moved after the count started, so {k.moved.length > 1 ? 'they are' : 'it is'} excused automatically.</Note>}
      <Tabs value={tab} onChange={setTab} tabs={[['nd', `Not detected · ${k.nd.length}`], ['unk', `Unknown · ${k.unknown.length}`], ['else', `Elsewhere · ${k.elsewhere.length}`]]} />
      <Card flush>{list}</Card>
      <FooterBar>
        <Grid><Button disabled={!work} onClick={rescanSheet}>Rescan a zone</Button><Button variant="primary" disabled={!mgr} onClick={() => go('count/complete')}>Complete count</Button></Grid>
        <span className="text-xs text-muted text-center">{mgr ? (k.awaiting ? `${k.awaiting} item${k.awaiting > 1 ? 's' : ''} waiting for approval.` : 'Anything still open is marked for follow-up when you complete.') : 'A manager completes the count.'}</span>
      </FooterBar>
    </Shell>
  );
}
function RescanRow({ name, n, onPick }) {
  const { closeSheet } = useSession();
  return <button type="button" onClick={() => { closeSheet(); onPick(); }} className="w-full flex justify-between items-center gap-2 px-4 py-3 border-0 border-t border-line2 first:border-t-0 bg-transparent text-ink cursor-pointer"><b>{name}</b>{n > 0 && <Chip kind="warn">{n} not detected</Chip>}</button>;
}

function Complete({ c }) {
  const { me, run } = useSession(); const k = classify(c);
  const open = [...k.nd.filter((x) => x.state === 'open'), ...k.unknown.filter((x) => x.state === 'open'), ...k.elsewhere.filter((x) => x.state === 'open')];
  const Line = ({ l, v, cls }) => <div className="flex justify-between text-[13px] py-1.5"><span className="text-muted">{l}</span><b className={cls}>{v}</b></div>;
  return (
    <Shell title="Complete the count" sub={c.id} narrow>
      <Card>
        <Line l="Expected" v={fmtN(k.expected)} /><Line l="Detected" v={fmtN(k.detected.size)} />
        <Line l="Accounted for" v={fmtN(k.expected - k.nd.filter((x) => x.state === 'open').length)} cls="text-accent-ink" />
        <Line l="Written off with approval" v={k.nd.filter((x) => x.state === 'written_off').length} />
        <Line l="Still open" v={open.length} cls={open.length ? 'text-warn' : ''} />
        <Line l="Scan time" v={dur(c.passes.filter((p) => p.kind === 'zone').reduce((a, p) => a + p.ms, 0))} />
      </Card>
      {k.awaiting > 0 && <Note tone="warn">{k.awaiting} item{k.awaiting > 1 ? 's are' : ' is'} waiting for approval. Decide {k.awaiting > 1 ? 'them' : 'it'} in <a href="#/approvals">Approvals</a> first.</Note>}
      {open.length > 0 && <><H3>Marked for follow-up after opening · {open.length}</H3>
        <Card flush>{open.slice(0, 30).map((x) => <Item key={x.s || x.e}><ItemText title={x.g ? gname(x.g) : 'Unknown tag'} sub={x.s || fmtEpc(x.e)} mono /><Chip kind="warn">Follow up</Chip></Item>)}{open.length > 30 && <Empty>and {open.length - 30} more</Empty>}</Card></>}
      <FooterBar>
        <Button variant="primary" size="lg" disabled={!canManage(me, c.store) || k.awaiting > 0} onClick={() => run(async () => { const done = await completeCount(c, me); go('reports/' + done.id); })}>Complete count and create report</Button>
        <LinkBtn href="#/count">Back to review</LinkBtn>
        <span className="text-xs text-muted text-center">Billing and transfers unlock. The report includes a WhatsApp summary.</span>
      </FooterBar>
    </Shell>
  );
}
