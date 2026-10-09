import { useState } from 'react';
import { S, UI, guard, notify } from '../domain/store.js';
import { currentStore, storeById, gname, pname, canWork, canManage } from '../domain/moves.js';
import { lockedStore } from '../domain/counts.js';
import { classifyCarton, cartonScan, recvRes, recvReg, recvRetag, recvAccept, opRead, opGo } from '../domain/actions.js';
import { fmtN, fmtDT, fmtEpc } from '../domain/format.js';
import { Shell } from '../ui/Shell.jsx';
import { NeedWork } from '../ui/common.jsx';
import { Btn, Card, Chip, Field, H1, H2, H3, Mono, Note, Small, Tiny, Tabs, Row, Stack, selectCls, inputCls, itemCls, cx } from '../ui/primitives.jsx';

const TABS = [['cartons', 'Cartons'], ['opening', 'Opening stock']];

/** Step 3. Cartons on their way to this store, and opening stock for a store that is being tagged for the first time. */
export function ReceivePage({ args }) {
  const sid = currentStore();
  const id = args[0];
  if (id && id !== 'opening' && S.inbound[id]) return <CartonPage d={S.inbound[id]} />;
  const tab = id === 'opening' ? 'opening' : 'cartons';
  return (
    <Shell title="Receive stock" sub={storeById(sid).name}>
      <H1>Receive stock</H1>
      <Small className="text-muted">Read each carton against its list or transfer. Resolve shortages, unknown and duplicate tags, then the store manager accepts the stock.</Small>
      <Tabs tabs={TABS} active={tab} onChange={(t) => { location.hash = t === 'opening' ? '#/receive/opening' : '#/receive'; }} />
      {tab === 'cartons' ? <CartonList sid={sid} /> : <OpeningStock sid={sid} />}
    </Shell>
  );
}

function CartonList({ sid }) {
  const docs = Object.values(S.inbound).filter((d) => d.to === sid).sort((a, b) => (a.status === 'open' ? 0 : 1) - (b.status === 'open' ? 0 : 1) || b.createdAt.localeCompare(a.createdAt));
  if (!docs.length) return <Card><Small className="text-muted">Nothing inbound for this store.</Small></Card>;
  return (
    <Card flush>
      <div className="flex flex-col">
        {docs.map((d) => (
          <a key={d.id} href={'#/receive/' + d.id} className={cx(itemCls, 'no-underline text-ink')}>
            <span className="flex flex-col gap-0.5 min-w-0">
              <span className="flex items-center gap-2.5 flex-wrap">
                <b>{d.id}</b>
                {d.status === 'open'
                  ? <Chip tone="warn">{d.reads.length ? 'Read · resolve' : 'To read'}</Chip>
                  : <Chip tone="ok">Accepted</Chip>}
              </span>
              <Small className="text-muted">{d.kind === 'transfer' ? `Transfer from ${d.source}` : `Supplier · ${d.source}`} · {fmtN(d.lines.length)} garments · {fmtDT(d.createdAt)}</Small>
            </span>
          </a>
        ))}
      </div>
    </Card>
  );
}

/** One carton: what matched, and the decision for every item that didn't. */
function CartonPage({ d }) {
  const c = classifyCarton(d);
  const work = canWork(d.to);
  const locked = lockedStore(d.to);
  const accepted = d.status !== 'open';
  const undecided = c.undecided;
  return (
    <Shell title={d.kind === 'transfer' ? 'Receive transfer' : 'Receive delivery'} sub={`${d.id} · ${d.source}`}>
      <NeedWork sid={d.to} />
      {locked && <Note tone="warn">Receiving is paused while the count runs ({locked.id}).</Note>}
      {accepted && (
        <Note>Accepted {fmtDT(d.acceptedAt)} by {pname(d.acceptedBy)}.{d.summary?.awaiting ? ` ${d.summary.awaiting} awaiting the supplier.` : ''}</Note>
      )}

      <Card className="flex flex-col gap-2.5">
        <div className="flex justify-between items-center gap-2.5 flex-wrap">
          <H2>{d.reads.length ? 'Carton scanned' : 'Scan the carton'}</H2>
          <Small className="text-muted">{d.reads.length ? `${fmtN(d.reads.length)} tags read` : 'No need to open it'}</Small>
        </div>
        <div className="grid grid-cols-2 min-[900px]:grid-cols-4 gap-2.5">
          <Figure label="On list" value={c.lines.length} />
          <Figure label="Matched" value={d.reads.length ? c.matched.length : '–'} tone="ok" />
          <Figure label="Short" value={d.reads.length ? c.short.length : '–'} tone="warn" />
          <Figure label="Unknown or duplicate" value={d.reads.length ? c.unknown.length + c.dup.length : '–'} tone="warn" />
        </div>
        {!accepted && (
          <Btn variant={d.reads.length ? 'default' : 'primary'} disabled={!work || !!locked} onClick={() => guard(() => cartonScan(d.id))}>
            {d.reads.length ? 'Scan again' : 'Scan carton (simulated)'}
          </Btn>
        )}
      </Card>

      {d.reads.length > 0 && c.short.length > 0 && (
        <>
          <H3>Shortages · on the list, not read</H3>
          <Card flush>
            {c.short.map((s) => (
              <div key={s} className={cx(itemCls, 'flex-wrap')}>
                <span className="flex flex-col gap-0.5 min-w-0"><b>{gname(S.g.get(s))}</b><Mono className="text-muted">{s}</Mono></span>
                <div className="grid grid-cols-1 min-[900px]:grid-cols-4 gap-2 w-full">
                  <Outcome docId={d.id} k={s} v="found" current={d.res[s]} disabled={!work || accepted} label="Found in carton" />
                  <Outcome docId={d.id} k={s} v="await" current={d.res[s]} disabled={!work || accepted} label="Awaiting supplier" />
                  <Outcome docId={d.id} k={s} v="cancel" current={d.res[s]} disabled={!work || accepted} label="Cancel · short shipped" />
                  <Outcome docId={d.id} k={s} v="lost" current={d.res[s]} disabled={!work || accepted} label="Lost in transit" />
                </div>
              </div>
            ))}
          </Card>
        </>
      )}

      {d.reads.length > 0 && c.unknown.length > 0 && (
        <>
          <H3>Unknown tags · read, not registered</H3>
          <Card flush>
            {c.unknown.map((e) => <TagDecision key={e} d={d} epc={e} kind="unknown" work={work && !accepted} />)}
          </Card>
        </>
      )}

      {d.reads.length > 0 && c.dup.length > 0 && (
        <>
          <H3>Duplicate tags · already on another garment</H3>
          <Card flush>
            {c.dup.map((e) => <TagDecision key={e} d={d} epc={e} kind="dup" work={work && !accepted} />)}
          </Card>
        </>
      )}

      {!accepted && (
        <Stack className="sticky bottom-0 bg-ground pt-3 pb-1">
          <Btn variant="primary" size="big" disabled={!(c.scanned && !undecided && canManage(d.to) && !locked)} onClick={() => guard(() => recvAccept(d.id))}>
            Accept {fmtN(c.matched.length + c.short.filter((s) => d.res[s] === 'found').length)} into stock
          </Btn>
          <Tiny className="text-muted text-center">
            {!c.scanned ? 'Scan the carton first.' : undecided ? `Decide on ${undecided} more item${undecided > 1 ? 's' : ''}.` : canManage(d.to) ? 'Ready to accept.' : 'Accepting needs a manager.'}
          </Tiny>
        </Stack>
      )}
    </Shell>
  );
}

function Figure({ label, value, tone }) {
  return (
    <div>
      <Tiny className={cx('text-muted', tone === 'ok' && 'text-accent-ink', tone === 'warn' && 'text-warn')}>{label}</Tiny><br />
      <b className="text-xl">{value}</b>
    </div>
  );
}

/** A shortage decision: found in the carton, awaiting the supplier, cancelled as short-shipped, or lost. */
function Outcome({ docId, k, v, current, disabled, label }) {
  const selected = current === v;
  return (
    <label className={cx('flex items-center gap-2 min-h-10 px-2.5 border rounded-lg text-[13px]', disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
      selected ? 'border-accent bg-accent-soft' : 'border-line')}>
      <input type="radio" name={`r-${k}`} className="w-5 h-5 m-0 accent-accent" checked={selected} disabled={disabled}
        onChange={() => guard(() => recvRes(docId, k, v))} />
      {label}
    </label>
  );
}

/** An unknown tag (not in the system) or a duplicate (already on another garment). */
function TagDecision({ d, epc, kind, work }) {
  const current = d.res[epc] || '';
  const [sku, setSku] = useState(S.config.products[0]?.sku || '');
  const decided = current.startsWith('reg:') || current.startsWith('retag:') || current === 'notours';
  return (
    <div className={cx(itemCls, 'flex-wrap')}>
      <span className="flex flex-col gap-0.5 min-w-0">
        <Mono>{fmtEpc(epc)}</Mono>
        <Small className="text-muted">{kind === 'dup' ? 'Already on another garment. Issue this piece a new tag, or mark it not ours.' : 'Not registered to any garment. Register it on this carton, or mark it not ours.'}</Small>
      </span>
      <div className="flex gap-2.5 items-center w-full flex-wrap">
        <select className={cx(selectCls, 'flex-1 min-w-[180px]')} value={sku} disabled={!work} onChange={(e) => setSku(e.target.value)}>
          {S.config.products.map((p) => <option key={p.sku} value={p.sku}>{p.sku} · {p.name}</option>)}
        </select>
        {kind === 'dup'
          ? <Btn size="sm" variant={decided ? 'primary' : 'default'} disabled={!work} onClick={() => guard(() => recvRetag(d.id, epc, sku))}>Issue new tag and receive</Btn>
          : <Btn size="sm" variant={decided ? 'primary' : 'default'} disabled={!work} onClick={() => guard(() => recvReg(d.id, epc, sku))}>Register garment</Btn>}
        <Btn size="sm" variant={current === 'notours' ? 'primary' : 'default'} disabled={!work} onClick={() => guard(() => recvRes(d.id, epc, 'notours'))}>Not ours</Btn>
      </div>
    </div>
  );
}

/** First tagging of a store: count a pile by hand, read the same number of tags, then register them. */
function OpeningStock({ sid }) {
  if (!UI.op) UI.op = { sku: S.config.products[0]?.sku, hand: '', read: null };
  const o = UI.op;
  if (!S.config.products.length) return <Card><Small>Add products in <a href="#/settings/catalogue">Settings → Catalogue</a> first.</Small></Card>;
  const done = [...S.g.values()].filter((g) => g.at === sid && g.st === 'in_stock').length;
  const match = o.read != null && Number(o.hand) === o.read;
  const can = match && canWork(sid);
  return (
    <Stack>
      <Small className="text-muted">Tag and register what is already in the store, one pile at a time. {fmtN(done)} garments registered here so far.</Small>
      <Field label="1. Pick the product on this pile">
        <select className={selectCls} value={o.sku} onChange={(e) => { UI.op.sku = e.target.value; UI.op.read = null; notify(); }}>
          {S.config.products.map((p) => <option key={p.sku} value={p.sku}>{p.sku} · {p.name} · {p.size}</option>)}
        </select>
      </Field>
      <Field label="2. How many pieces did you count by hand?">
        <input className={inputCls} type="number" min="1" max="500" inputMode="numeric" value={o.hand} style={{ maxWidth: 160 }}
          onChange={(e) => { UI.op.hand = e.target.value; notify(); }} />
      </Field>
      <Card className="flex flex-col gap-2.5">
        <Small>3. Attach one tag per piece, then read only this pile</Small>
        <Row className="items-baseline"><b className="text-5xl leading-none">{o.read ?? '–'}</b><span>new tags read</span></Row>
        {o.read != null && <Chip tone={match ? 'ok' : 'warn'}>{match ? 'Matches your hand count' : `Doesn't match: you counted ${o.hand || 0}`}</Chip>}
        <Btn onClick={() => opRead(o.hand)}>Read the pile (simulated)</Btn>
      </Card>
      {o.read != null && !match && <Note tone="warn">Recount the pile before registering. The baseline must be checked by hand.</Note>}
      <Btn variant="primary" size="big" disabled={!can} onClick={() => guard(opGo)}>Register {o.read || ''} garments</Btn>
    </Stack>
  );
}

