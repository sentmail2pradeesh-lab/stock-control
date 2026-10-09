import { useState } from 'react';
import { S, UI, guard, openSheet, notify } from '../domain/store.js';
import { currentStore, storeById, zonesOf, gname, canWork, canManage, pname, product } from '../domain/moves.js';
import { openCount, classify, newScan, firstUndone, readSet, lastCounts, NEEDS_ACTION, outcomeLabel } from '../domain/counts.js';
import { RES } from '../domain/rules.js';
import * as A from '../domain/actions.js';
import { fmtN, fmtTime, fmtEpc, dur, pct, dayKey } from '../domain/format.js';
import { Shell } from '../ui/Shell.jsx';
import { NeedWork } from '../ui/common.jsx';
import { Btn, LinkBtn, Card, CardHead, Chip, Field, H2, H3, Kpi, Mono, Note, Row, Small, Tiny, Tabs, Stack, Between, Grid2, selectCls, textareaCls, checkCls, itemCls, EmptyItem, cx } from '../ui/primitives.jsx';

/** Step 5: start → read every zone → review → complete. The screen follows the count's state. */
export function CountPage() {
  const sid = currentStore();
  const oc = openCount(sid);
  if (!oc) return <CountStart sid={sid} />;
  if (UI.scan && UI.scan.c === oc.id) return <CountScan c={oc} />;
  if (oc.status === 'scanning') { UI.scan = newScan(oc, firstUndone(oc), 'zone'); return <CountScan c={oc} />; }
  return <CountReview c={oc} />;
}

function CountStart({ sid }) {
  const store = storeById(sid);
  const [lock, setLock] = useState(store.lock !== false);
  const expected = [...S.g.values()].filter((g) => g.st === 'in_stock' && g.at === sid).length;
  const today = dayKey(new Date().toISOString());
  const done = lastCounts(sid, 50).pop();
  const doneToday = done && dayKey(done.completedAt) === today ? done : null;
  return (
    <Shell title={'Morning count · ' + store.name} sub="Step 5 · before opening">
      <Small className="text-muted">One staff member reads every zone; the store manager reviews exceptions and completes the count.</Small>
      <NeedWork sid={sid} />
      {doneToday && (
        <Card className="flex flex-col gap-3">
          <Between><H2>Completed today</H2><Chip tone="ok">Completed</Chip></Between>
          <Kpis t={reportKpis(doneToday.totals)} />
          <div><a href={'#/reports/' + doneToday.id} className="inline-flex items-center justify-center min-h-9 px-3 rounded-[10px] border border-edge bg-surface text-ink text-sm no-underline hover:border-accent">View report</a></div>
        </Card>
      )}
      <Card className="flex flex-col gap-3">
        <H2>Start a count</H2>
        <dl className="grid grid-cols-[120px_1fr] gap-y-2 text-sm">
          <dt className="text-muted">Store</dt><dd>{store.name}</dd>
          <dt className="text-muted">Expected list</dt><dd>{fmtN(expected)} garments are frozen as the snapshot when you start.</dd>
          <dt className="text-muted">Zones</dt><dd>{zonesOf(sid).map((z) => z.name).join(', ')}</dd>
        </dl>
        <fieldset className="flex flex-col gap-2.5 m-0 p-0 border-0">
          <legend className="text-xs text-muted mb-1">During the count</legend>
          <ModeOption checked={lock} onChange={() => setLock(true)} title="Pause stock movements at this store"
            text="Billing, returns, receiving and transfers here are blocked until the manager completes the count." />
          <ModeOption checked={!lock} onChange={() => setLock(false)} title="Allow movements and reconcile"
            text="Anything sold or moved after the snapshot is explained in the review." />
        </fieldset>
        <Btn variant="primary" size="big" disabled={!(canWork(sid) && expected)} onClick={() => guard(() => A.countStart(lock))}>Start count</Btn>
      </Card>
      <ReaderHelp />
    </Shell>
  );
}

function ModeOption({ checked, onChange, title, text }) {
  return (
    <label className="flex items-start gap-2.5 cursor-pointer">
      <input type="radio" name="lock" className={cx(checkCls, 'rounded-full')} checked={checked} onChange={onChange} />
      <span className="flex flex-col gap-0.5"><b>{title}</b><Small className="text-muted">{text}</Small></span>
    </label>
  );
}

function ReaderHelp() {
  return (
    <details className="bg-surface border border-line rounded-xl p-4">
      <summary className="text-[13px] cursor-pointer">How the reader connects to this app</summary>
      <Stack className="mt-2 text-[13px]">
        <p>The reader is simulated in this prototype: "Start reading" generates reads from the demo stock.</p>
        <p>With a real reader, paste its tag numbers into the reader input, or import the reader's CSV export. Each tag is counted once however often it is read.</p>
      </Stack>
    </details>
  );
}

/** Headline counts for a count in progress or a finished one. `ms` is the total scan time. */
function Kpis({ t }) {
  return (
    <div className="grid grid-cols-2 min-[900px]:grid-cols-5 gap-2.5">
      <Kpi label="Expected" value={fmtN(t.expected)} />
      <Kpi tone="ok" label="Detected" value={fmtN(t.detected)} sub={`${fmtN(t.detectedFirst)} at first pass`} />
      <Kpi tone={t.ndOpen ? 'warn' : undefined} label="Not detected · open" value={fmtN(t.ndOpen)} sub={`${fmtN(t.ndFirst)} at first pass`} />
      <Kpi label="Unexpected" value={fmtN(t.ux)} sub={t.uxOpen == null ? undefined : `${fmtN(t.uxOpen)} to resolve`} />
      <Kpi label="Scan time" value={dur(t.ms)} sub={t.raw == null ? undefined : `${fmtN(t.raw)} raw reads`} />
    </div>
  );
}

/** The same headline numbers, read from a completed count's saved totals. */
function reportKpis(t) {
  return { expected: t.expected, detected: t.detectedFinal, detectedFirst: t.detected, ndOpen: t.open, ndFirst: t.notDetected, ux: t.elsewhere, uxOpen: null, ms: t.ms, raw: null };
}

/** Live numbers while reading: expected tags read, unknown tags, and unique tags read. */
function scanStats(c) {
  const exp = new Set(c.expected); const reads = readSet(c);
  UI.scan.got.forEach((_, e) => reads.add(e));
  let det = 0, unk = 0;
  for (const e of reads) {
    const s = S.byEpc.get(e);
    if (s && exp.has(s)) det++; else if (!s) unk++;
  }
  return { det, unk, exp: exp.size, unique: reads.size };
}

function CountScan({ c }) {
  const sc = UI.scan; const zs = zonesOf(c.store);
  const doneZ = new Set(c.passes.filter((p) => p.kind === 'zone').map((p) => p.zone));
  const L = scanStats(c);
  const allDone = zs.every((_, i) => doneZ.has(i));
  const zoneUnique = sc.got.size;
  const work = canWork(c.store);
  const [paste, setPaste] = useState('');
  const rescan = sc.kind === 'rescan';
  const idle = sc.reading && sc.queue.length === 0;
  const loadFile = async (file) => { if (file) A.scanPaste(await file.text()); };

  return (
    <Shell title={'Read every stock zone'} sub={`${storeById(c.store).name} · ${c.id}`}>
      <Between>
        <Small className="text-muted">Started {fmtTime(c.snapshotAt)} by {pname(c.startedBy)}. {fmtN(c.expected.length)} expected garments in the snapshot. {c.locked ? 'Stock movements at this store are paused.' : 'Movements are reconciled against the snapshot.'}</Small>
        {canManage(c.store) && <AbandonButton />}
      </Between>
      {c.locked && <Chip tone="warn">Store locked: billing, receiving and transfers paused</Chip>}

      <div className="grid grid-cols-2 min-[900px]:grid-cols-4 gap-2.5">
        <Kpi label="Expected" value={fmtN(L.exp)} />
        <Kpi tone="ok" label="Expected found" value={fmtN(L.det)} sub={pct(L.det, L.exp)} />
        <Kpi label="Unique tags" value={fmtN(L.unique)} />
        <Kpi label="Unknown tags" value={fmtN(L.unk)} />
      </div>

      {rescan
        ? <Note>Rescanning {zs[sc.zone].name} at {sc.power === 'high' ? 'high' : 'normal'} power. Anything found is added to the result.</Note>
        : (
          <nav aria-label="Zones" className="grid grid-cols-2 min-[900px]:grid-cols-4 gap-2">
            {zs.map((z, i) => {
              const state = i === sc.zone ? 'now' : doneZ.has(i) ? 'done' : '';
              return (
                <button key={z.id} type="button" disabled={sc.reading} onClick={() => A.pickZone(i)}
                  className={cx('flex flex-col gap-1.5 bg-surface border border-line rounded-lg px-3 py-2 font-sans text-sm text-muted cursor-pointer text-left disabled:cursor-not-allowed',
                    state === 'done' && 'text-accent font-semibold', state === 'now' && 'text-ink font-bold border-accent')}>
                  {z.name}{doneZ.has(i) ? ' ✓' : ''}
                  <i className={cx('h-1 rounded bg-line not-italic', state === 'done' && 'bg-accent', state === 'now' && 'bg-warn')} />
                </button>
              );
            })}
          </nav>
        )}

      <Card className="flex flex-col gap-3">
        <div className="flex justify-between items-center gap-2.5 flex-wrap">
          <div className="flex flex-col gap-0.5">
            <Small className="text-muted">{sc.reading ? 'Now reading' : 'Ready to read'}</Small>
            <b>{zs[sc.zone].name} · {fmtN(zoneUnique)} tags · {dur(sc.ms)}</b>
            {idle && <Tiny className="text-muted">No new tags in range. Stop when you have covered the zone.</Tiny>}
          </div>
          <Field label="Reader power" className="w-auto">
            <select className={selectCls + ' w-auto'} value={sc.power} disabled={sc.reading} onChange={(e) => { sc.power = e.target.value; notify(); }}>
              <option value="normal">Normal</option>
              <option value="high">High, for dense stacks</option>
            </select>
          </Field>
        </div>
        <Btn variant="primary" size="big" disabled={!work} onClick={sc.reading ? A.scanStop : A.scanStart}>
          {sc.reading ? 'Stop reading' : zoneUnique ? 'Read more' : 'Start reading (simulated)'}
        </Btn>
        <Grid2>
          <Btn disabled={!(zoneUnique && !sc.reading)} onClick={() => guard(A.scanSave)}>
            {rescan ? 'Save rescan' : 'Save zone and continue'}
          </Btn>
          {rescan
            ? <Btn onClick={A.scanCancel}>Back to review</Btn>
            : <Btn variant={allDone ? 'primary' : 'default'} disabled={!(allDone && !sc.reading && !zoneUnique)} onClick={() => guard(A.scanFinish)}>Finish scanning and review</Btn>}
        </Grid2>
        {zoneUnique > 0 && !sc.reading && <LinkBtn className="self-center" onClick={A.scanDiscard}>Discard this pass</LinkBtn>}
      </Card>

      <Card className="flex flex-col gap-2.5">
        <H3>Reader input</H3>
        <textarea className={textareaCls} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="One tag number per line (keyboard-wedge output or a CSV export)" />
        <Row>
          <Btn size="sm" onClick={() => { A.scanPaste(paste); setPaste(''); }}>Add these reads</Btn>
          <label className="inline-flex items-center min-h-9 px-3 rounded-[10px] border border-edge bg-surface text-sm cursor-pointer hover:border-accent">
            Import CSV file
            <input type="file" accept=".csv,.txt" className="sr-only" onChange={(e) => loadFile(e.target.files[0])} />
          </label>
        </Row>
      </Card>
      <ReaderHelp />
    </Shell>
  );
}

/** Abandon needs a second press, so it can't happen by accident. */
function AbandonButton() {
  const [ask, setAsk] = useState(false);
  return ask
    ? <Btn size="sm" variant="danger" onClick={() => guard(A.abandonCount)}>Confirm: abandon count</Btn>
    : <Btn size="sm" variant="danger" onClick={() => setAsk(true)}>Abandon count</Btn>;
}

function CountReview({ c }) {
  const k = classify(c); const work = canWork(c.store) && c.status === 'review';
  const zs = zonesOf(c.store);
  const tab = UI.tab || 'nd';
  const tabLabel = (l, n, open) => `${l} · ${n}${open ? ` (${open} open)` : ''}`;
  const ndOpen = k.nd.filter((x) => NEEDS_ACTION.has(x.state)).length;
  const uxOpen = k.elsewhere.filter((x) => NEEDS_ACTION.has(x.state)).length;
  const ukOpen = k.unknown.filter((x) => NEEDS_ACTION.has(x.state)).length;
  const t = { expected: k.expected, detected: k.detected.size, detectedFirst: k.firstDet.size, ndOpen, ndFirst: k.expected - k.firstDet.size, ux: k.elsewhere.length, uxOpen, ms: c.passes.reduce((a, p) => a + p.ms, 0), raw: c.passes.reduce((a, p) => a + (p.raw || 0), 0) };
  const pending = Object.values(S.approvals).filter((a) => a.count === c.id && a.status === 'pending');
  const canComplete = canManage(c.store) && !k.awaiting && !S.readOnly;
  const rescans = c.passes.filter((p) => p.kind === 'rescan').length;

  return (
    <Shell title="Review the result" sub={`${storeById(c.store).name} · ${c.id}`}>
      <Between>
        <Small className="text-muted">Compare expected and detected tags. Rescan affected shelves, search for specific tags, and check recent sales, transfers and receiving. {c.locked ? 'Stock movements are paused.' : `Movements after ${fmtTime(c.snapshotAt)} are reconciled automatically.`}</Small>
        {canManage(c.store) && c.status === 'review' && <AbandonButton />}
      </Between>
      <Kpis t={t} />
      <Card className="border-l-4 border-l-warn flex flex-col gap-1.5">
        <b>Key control.</b>
        <Small>Not detected means a garment needs investigation. It is not automatic proof of theft. Expected stock never changes from a raw scan; it changes only through approved, logged actions.</Small>
      </Card>

      {work && <RescanPanel c={c} zs={zs} rescans={rescans} />}

      <Tabs tabs={[['nd', tabLabel('Not detected', k.nd.length, ndOpen)], ['ux', tabLabel('Unexpected registered', k.elsewhere.length, uxOpen)], ['uk', tabLabel('Unknown tags', k.unknown.length, ukOpen)]]}
        active={tab} onChange={A.tab} />

      <Card flush>
        {tab === 'nd' && k.nd.map((x) => <NotDetectedRow key={x.s} c={c} x={x} work={work} />)}
        {tab === 'ux' && k.elsewhere.map((x) => <ExtraRow key={x.s} c={c} x={x} work={work} />)}
        {tab === 'uk' && k.unknown.map((x) => <UnknownRow key={x.e} c={c} x={x} work={work} />)}
        {tab === 'nd' && k.nd.length === 0 && <EmptyItem>Every expected garment was detected.</EmptyItem>}
        {tab === 'ux' && k.elsewhere.length === 0 && <EmptyItem>No registered garments turned up where they should not be.</EmptyItem>}
        {tab === 'uk' && k.unknown.length === 0 && <EmptyItem>No unknown tags were read.</EmptyItem>}
      </Card>

      <Card flush>
        <CardHead title="Approvals for this count">{!canManage(c.store) && <Chip tone="warn">Store manager only</Chip>}</CardHead>
        <div className="flex flex-col">
          {pending.map((a) => <ApprovalRow key={a.id} a={a} c={c} />)}
          {pending.length === 0 && <EmptyItem>Nothing is waiting for approval.</EmptyItem>}
        </div>
      </Card>

      <Card className="flex flex-col gap-2.5">
        <Between><H2>Complete the count</H2>{canManage(c.store) ? null : <Chip tone="warn">Store manager only</Chip>}</Between>
        <Small className="text-muted">
          {ndOpen + uxOpen + ukOpen
            ? `${ndOpen + uxOpen + ukOpen} item(s) are still open. They stay on the report for follow-up.`
            : 'Nothing is left open.'}
        </Small>
        <Btn variant="primary" size="big" disabled={!canComplete || c.status !== 'review'} onClick={() => guard(A.countDone)}>
          Complete count and create report
        </Btn>
        {k.awaiting > 0 && <Tiny className="text-warn text-center">{k.awaiting} item{k.awaiting > 1 ? 's are' : ' is'} waiting for approval.</Tiny>}
        <Tiny className="text-muted text-center">{canManage(c.store) ? 'Completing saves the report with staff, times, totals and open items.' : 'Ask a store manager to complete the count.'}</Tiny>
      </Card>
    </Shell>
  );
}

/** Rescan one zone at a chosen reader power. Results are added to the count. */
function RescanPanel({ c, zs, rescans }) {
  const [zone, setZone] = useState(zs[0].id);
  const [power, setPower] = useState('high');
  const idx = zs.findIndex((z) => z.id === zone);
  return (
    <Card className="flex flex-col gap-2.5">
      <Between><H3>Rescan a zone</H3><Tiny className="text-muted">{rescans} rescan{rescans === 1 ? '' : 's'} so far. Use high power for dense stacks.</Tiny></Between>
      <Row>
        {zs.map((z, i) => (
          <button key={z.id} type="button" onClick={() => setZone(z.id)} aria-pressed={zone === z.id}
            className={cx('min-h-9 px-3 rounded-full border text-sm cursor-pointer', zone === z.id ? 'bg-accent text-white border-accent' : 'bg-surface border-edge text-ink')}>
            {z.name}
          </button>
        ))}
      </Row>
      <Row>
        <Field label="Reader power" className="w-auto">
          <select className={selectCls + ' w-auto'} value={power} onChange={(e) => setPower(e.target.value)}>
            <option value="normal">Normal</option>
            <option value="high">High, for dense stacks</option>
          </select>
        </Field>
        <Btn variant="primary" onClick={() => { A.rescanZone(idx); if (UI.scan) UI.scan.power = power; notify(); }}>Start rescan</Btn>
      </Row>
    </Card>
  );
}

/** Not-detected garment: tag search, visual check, then replace the tag, propose a write-off, or keep it open. */
function NotDetectedRow({ c, x, work }) {
  const it = x.g; const p = product(it.k);
  const state = x.state;
  const [reason, setReason] = useState('Missing after investigation');
  const open = NEEDS_ACTION.has(state);
  const tone = RES[state] ? RES[state][1] : 'warn';
  return (
    <div className={cx(itemCls, 'flex-wrap items-start')}>
      <span className="flex flex-col gap-1 min-w-0">
        <span className="flex items-center gap-2 flex-wrap"><Chip tone={tone}>{outcomeLabel(state)}</Chip><b>{p?.name}</b><Small className="text-muted">· {p?.colour} · {p?.size}</Small></span>
        <span className="flex items-center gap-2.5 flex-wrap text-sm"><Mono>{x.s}</Mono><Small className="text-muted">Usually in {zonesOf(c.store)[it.z]?.name || '–'}</Small></span>
      </span>
      {work && (
        <div className="flex flex-col gap-2 w-full">
          {(state === 'open') && (
            <Row>
              <Btn size="sm" variant="primary" onClick={() => openSheet({ kind: 'tagSearch', serial: x.s, countId: c.id })}>Tag search</Btn>
              <Btn size="sm" onClick={() => guard(() => A.visualCheck(x.s, 'damaged'))}>Found · tag damaged</Btn>
              <Btn size="sm" onClick={() => guard(() => A.visualCheck(x.s, 'absent'))}>Not on the shelf</Btn>
            </Row>
          )}
          {state === 'nosignal' && (
            <Row>
              <Btn size="sm" onClick={() => guard(() => A.visualCheck(x.s, 'damaged'))}>Found · tag damaged</Btn>
              <Btn size="sm" onClick={() => guard(() => A.visualCheck(x.s, 'absent'))}>Not on the shelf</Btn>
            </Row>
          )}
          {state === 'visual_damaged' && <Row><Btn size="sm" variant="primary" onClick={() => guard(() => A.replaceInCount(x.s))}>Replace tag</Btn></Row>}
          {state === 'visual_absent' && (
            <Row>
              <Field label="Reason" className="flex-1 min-w-[220px]">
                <select className={selectCls} value={reason} onChange={(e) => setReason(e.target.value)}>
                  <option>Missing after investigation</option>
                  <option>Never received (receiving error)</option>
                </select>
              </Field>
              <Btn size="sm" variant="danger" onClick={() => guard(() => A.propWO(x.s, reason))}>{canManage(c.store) ? 'Write off' : 'Propose write-off'}</Btn>
            </Row>
          )}
          {open && <Row><LinkBtn onClick={() => guard(() => A.keepOpen(x.s))}>Keep open</LinkBtn></Row>}
        </div>
      )}
    </div>
  );
}

/** A registered garment that is somewhere it shouldn't be. The action follows where it actually is. */
function ExtraRow({ c, x, work }) {
  const g = x.g; const p = product(g.k);
  const open = NEEDS_ACTION.has(x.state);
  const action = (() => {
    switch (x.kind) {
      case 'arriving': return <Btn size="sm" variant="primary" onClick={() => guard(() => A.recvNow(x.s))}>Receive it now</Btn>;
      case 'never_left': return <Btn size="sm" onClick={() => guard(() => A.propTC(x.s))}>{canManage(c.store) ? 'Record transfer correction' : 'Propose transfer correction'}</Btn>;
      case 'sold': return <Btn size="sm" onClick={() => guard(() => A.returnNow(x.s))}>Receive as return</Btn>;
      case 'returned': return (
        <span className="flex gap-2.5 flex-wrap">
          <Btn size="sm" variant="primary" onClick={() => guard(() => A.inspectNow(x.s, true))}>Restock · saleable</Btn>
          <Btn size="sm" variant="danger" onClick={() => guard(() => A.inspectNow(x.s, false))}>Not saleable</Btn>
        </span>
      );
      case 'written_off': return <Btn size="sm" onClick={() => guard(() => A.reinstateProposal(x.s))}>{canManage(c.store) ? 'Reinstate' : 'Propose reinstatement'}</Btn>;
      default: return <Btn size="sm" onClick={() => guard(() => A.followUp(x.s))}>Mark for follow-up</Btn>;
    }
  })();
  return (
    <div className={cx(itemCls, 'flex-wrap items-start')}>
      <span className="flex flex-col gap-1 min-w-0">
        <span className="flex items-center gap-2 flex-wrap"><Chip tone={RES[x.state] ? RES[x.state][1] : 'warn'}>{outcomeLabel(x.state)}</Chip><b>{p?.name}</b><Small className="text-muted">· {p?.colour} · {p?.size}</Small></span>
        <span className="flex items-center gap-2.5 flex-wrap text-sm"><Mono>{x.s}</Mono><Small>{x.why}</Small></span>
      </span>
      {open && work && <div className="w-full">{action}</div>}
    </div>
  );
}

/** A tag read here that no garment carries. Retired tags are flagged; new ones are registered or removed. */
function UnknownRow({ c, x, work }) {
  const [sku, setSku] = useState(S.config.products[0]?.sku || '');
  const open = NEEDS_ACTION.has(x.state);
  return (
    <div className={cx(itemCls, 'flex-wrap items-start')}>
      <span className="flex flex-col gap-1 min-w-0">
        <span className="flex items-center gap-2 flex-wrap"><Chip tone={RES[x.state] ? RES[x.state][1] : 'warn'}>{x.retired ? 'Retired tag still in use' : outcomeLabel(x.state)}</Chip></span>
        <Mono>{fmtEpc(x.e)}</Mono>
        <Small className="text-muted">{x.retired ? 'This tag was retired when its garment was re-tagged. Remove it from the garment.' : 'Read in the store and not registered to any garment.'}</Small>
      </span>
      {open && work && (x.retired
        ? <Btn size="sm" onClick={() => guard(() => A.tagRemoved(x.e))}>Remove old tag</Btn>
        : (
          <div className="flex gap-2.5 items-center w-full flex-wrap">
            <select className={cx(selectCls, 'flex-1 min-w-[180px]')} value={sku} onChange={(e) => setSku(e.target.value)}>
              {S.config.products.map((p) => <option key={p.sku} value={p.sku}>{p.sku} · {p.name}</option>)}
            </select>
            <Btn size="sm" variant="primary" onClick={() => guard(() => A.propReg(x.e, sku))}>{canManage(c.store) ? 'Register' : 'Propose registration'}</Btn>
            <Btn size="sm" onClick={() => guard(() => A.tagRemoved(x.e))}>Tag removed</Btn>
          </div>
        ))}
    </div>
  );
}

/** A proposal waiting for a manager. Managers can approve or reject it here. */
function ApprovalRow({ a, c }) {
  const g = a.subject && S.g.get(a.subject);
  const what = { write_off: 'Write off', transfer_correction: 'Transfer correction', reinstate: 'Reinstate in stock', register_unknown: `Register unknown tag as ${a.payload.sku}` }[a.kind] || a.kind;
  const can = canManage(c.store);
  return (
    <div className={cx(itemCls, 'flex-wrap')}>
      <span className="flex flex-col gap-0.5 min-w-0">
        <b>{what}</b>
        <Small className="text-muted">{g ? <>{gname(g)} · <Mono>{g.s}</Mono></> : <Mono>{fmtEpc(a.subject)}</Mono>}{a.payload.reason ? ` · ${a.payload.reason}` : ''} · proposed by {pname(a.by)}</Small>
      </span>
      {can
        ? <span className="flex gap-2.5"><Btn size="sm" onClick={() => guard(() => A.decideApproval(a.id, false))}>Reject</Btn><Btn size="sm" variant="primary" onClick={() => guard(() => A.decideApproval(a.id, true))}>Approve</Btn></span>
        : <Small className="text-muted">Waiting for the store manager</Small>}
    </div>
  );
}

