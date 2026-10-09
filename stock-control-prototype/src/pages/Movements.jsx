import { useState } from 'react';
import { S, UI, guard, notify } from '../domain/store.js';
import { currentStore, storeById, gname, product, pname, canWork } from '../domain/moves.js';
import { lockedStore } from '../domain/counts.js';
import { billAdd, billRandom, billRemove, billDone, retFind, retRandom, retReceive, inspect, trAdd, trRandom, trRemove, trGo, rtFind, rtGo } from '../domain/actions.js';
import { KIND, KINDCHIP } from '../domain/rules.js';
import { fmtN, fmtDT, fmtEpc, dayKey, rupees } from '../domain/format.js';
import { Shell } from '../ui/Shell.jsx';
import { NeedWork } from '../ui/common.jsx';
import { GarmentCard } from '../ui/GarmentCard.jsx';
import { Btn, Card, CardHead, Chip, Field, H1, H2, Mono, Note, Row, Small, Tiny, Tabs, Stack, TableWrap, thCls, tdCls, scanCls, selectCls, EmptyItem, itemCls, cx } from '../ui/primitives.jsx';

const TABS = [['sale', 'Sale'], ['return', 'Return'], ['transfer', 'Transfer'], ['tag', 'Tag replacement'], ['ledger', 'Ledger']];
const LEDGER_DAYS = 7;

/** Step 4. Billing, returns, transfers and tag replacements update each garment's record. */
export function MovementsPage({ args }) {
  const sid = currentStore();
  const tab = TABS.some(([k]) => k === args[0]) ? args[0] : 'sale';
  const body = { sale: <SaleTab sid={sid} />, return: <ReturnTab sid={sid} />, transfer: <TransferTab sid={sid} />, tag: <TagTab sid={sid} />, ledger: <LedgerTab sid={sid} /> }[tab];
  return (
    <Shell title="Stock movements" sub={storeById(sid).name}>
      <H1>Stock movements</H1>
      <Small className="text-muted">Billing, returns, transfers and tag replacements update each garment's record. Together they decide which tags should be present in each store.</Small>
      <Tabs tabs={TABS.map(([k, l]) => [k, l])} active={tab} onChange={(k) => { location.hash = '#/movements/' + k; }} />
      {body}
    </Shell>
  );
}

/** One garment line: product, tag, status and where it is. */
function Line({ g, action }) {
  const p = product(g.k);
  return (
    <div className={itemCls + ' flex-wrap'}>
      <span className="flex flex-col gap-0.5 min-w-0">
        <span className="flex items-center gap-2 flex-wrap"><b>{p?.name}</b><span className="text-muted text-sm">· {p?.colour} · {p?.size} · {rupees(p?.mrp)}</span></span>
        <span className="flex items-center gap-2.5 flex-wrap text-sm"><Mono>{g.s}</Mono><Mono className="text-muted">{fmtEpc(g.e)}</Mono><Chip>{g.st.replace('_', ' ')}</Chip></span>
      </span>
      {action}
    </div>
  );
}

function SaleTab({ sid }) {
  const [text, setText] = useState('');
  const lock = lockedStore(sid);
  const items = UI.cart.map((s) => S.g.get(s)).filter(Boolean);
  const total = items.reduce((a, g) => a + (product(g.k)?.mrp || 0), 0);
  const today = dayKey(new Date().toISOString());
  const soldToday = S.ledger.filter((e) => e.k === 'sale' && e.st === sid && dayKey(e.at) === today).slice(-20).reverse();
  const add = () => { const c = text; setText(''); guard(() => billAdd(c)); };
  return (
    <div className="grid grid-cols-1 min-[900px]:grid-cols-2 gap-4 items-start">
      <Card className="flex flex-col gap-3">
        <H2>Bill at {storeById(sid).name}</H2>
        <NeedWork sid={sid} />
        {lock && <Note tone="warn">Billing is paused while the morning count is running.</Note>}
        {UI.lastBill && <Note>Sale saved as bill {UI.lastBill}.</Note>}
        <Field label="Scan the serial barcode or read the garment's tag">
          <input className={scanCls} value={text} placeholder="S-0000123 or tag number" onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} />
        </Field>
        <Row>
          <Btn variant="primary" onClick={add}>Add to bill</Btn>
          <Btn onClick={billRandom}>Simulate a scan</Btn>
        </Row>
        <Small className="text-muted">A SKU barcode is refused: it cannot tell which garment left the store. The POS normally sends sales; use this for the pilot or when the POS is down.</Small>
        <div className="flex flex-col border border-line rounded-xl overflow-hidden">
          {items.map((g) => (
            <Line key={g.s} g={g} action={<Btn size="sm" onClick={() => billRemove(g.s)}>Remove</Btn>} />
          ))}
          {items.length === 0 && <EmptyItem>No garments on this bill yet.</EmptyItem>}
        </div>
        <div className="flex justify-between items-center gap-2.5 flex-wrap">
          <b className="tabular-nums">Total {rupees(total)}</b>
          <Btn variant="primary" disabled={!(items.length && !lock && canWork(sid))} onClick={() => guard(billDone)}>Complete billing</Btn>
        </div>
      </Card>

      <Card flush>
        <CardHead title="Sold today here" />
        <div className="flex flex-col">
          {soldToday.map((e) => {
            const g = S.g.get(e.s);
            return g ? (
              <div key={e.i} className={itemCls}>
                <span className="flex flex-col gap-0.5 min-w-0"><b>{gname(g)}</b><Mono className="text-muted">{g.s}</Mono></span>
                <Small className="text-muted text-right">{e.ref} · {fmtDT(e.at).split(', ').pop()}</Small>
              </div>
            ) : null;
          })}
          {soldToday.length === 0 && <EmptyItem>No sales today.</EmptyItem>}
        </div>
      </Card>
    </div>
  );
}

function ReturnTab({ sid }) {
  const [text, setText] = useState('');
  const can = canWork(sid);
  const m = UI.ret ? S.g.get(UI.ret) : null;
  const sale = m && S.ledger.filter((e) => e.s === m.s && e.k === 'sale').pop();
  const waiting = [...S.g.values()].filter((g) => g.st === 'returned' && g.at === sid);
  const find = () => { const c = text; setText(''); guard(() => retFind(c)); };
  return (
    <div className="grid grid-cols-1 min-[900px]:grid-cols-2 gap-4 items-start">
      <Card className="flex flex-col gap-3">
        <H2>Match a returned garment</H2>
        <NeedWork sid={sid} />
        <Field label="Scan the serial barcode or read the tag">
          <input className={scanCls} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); find(); } }} />
        </Field>
        <Row>
          <Btn variant="primary" onClick={find}>Find sale</Btn>
          <Btn onClick={retRandom}>Simulate a scan</Btn>
        </Row>
        {m && (
          <>
            <div className={itemCls + ' border border-line rounded-xl'}><Line g={m} /></div>
            {m.st === 'sold' ? (
              <>
                <Small>Sold on bill <b>{m.b || '–'}</b>{sale ? ` at ${storeById(sale.st)?.name}, ${fmtDT(sale.at)}` : ''}.</Small>
                <Btn variant="primary" disabled={!can} onClick={() => guard(retReceive)}>Receive return at {storeById(sid).name}</Btn>
              </>
            ) : <Note tone="warn">{m.s} is {m.st.replace('_', ' ')}, so there is no sale to return against.</Note>}
          </>
        )}
      </Card>

      <Card flush>
        <CardHead title="Waiting for inspection"><Small className="text-muted">{waiting.length}</Small></CardHead>
        <div className="flex flex-col">
          {waiting.map((g) => (
            <Line key={g.s} g={g} action={
              <span className="flex gap-2.5 flex-wrap">
                <Btn size="sm" variant="primary" disabled={!can} onClick={() => guard(() => inspect(g.s, true))}>Restock · saleable</Btn>
                <Btn size="sm" variant="danger" disabled={!can} onClick={() => guard(() => inspect(g.s, false))}>Not saleable</Btn>
              </span>
            } />
          ))}
          {waiting.length === 0 && <EmptyItem>Nothing waiting.</EmptyItem>}
        </div>
        <div className="px-4 py-3 border-t border-line2"><Tiny className="text-muted">A saleable piece goes back into stock. A damaged piece moves to not saleable and leaves the expected list.</Tiny></div>
      </Card>
    </div>
  );
}

function TransferTab({ sid }) {
  const [text, setText] = useState('');
  const others = S.config.stores.filter((s) => s.id !== sid);
  if (!others.length) return <Card><Small>Add a second store in Settings to move stock between stores.</Small></Card>;
  if (!others.find((s) => s.id === UI.tr.dest)) UI.tr.dest = others[0].id;
  const lock = lockedStore(sid);
  const items = UI.tr.items.map((s) => S.g.get(s)).filter(Boolean);
  const inbound = Object.values(S.inbound).filter((d) => d.kind === 'transfer' && d.to === sid && d.status === 'open');
  const add = () => { const c = text; setText(''); guard(() => trAdd(c)); };
  return (
    <div className="grid grid-cols-1 min-[900px]:grid-cols-2 gap-4 items-start">
      <Card className="flex flex-col gap-3">
        <H2>Dispatch from {storeById(sid).name}</H2>
        <NeedWork sid={sid} />
        {lock && <Note tone="warn">Transfers are paused while the count is running.</Note>}
        {UI.trDone && <Note>Dispatched as {UI.trDone}. It shows in {storeById(UI.tr.dest).name}'s receive list.</Note>}
        <Field label="Scan the serial barcode or read the tag">
          <input className={scanCls} value={text} placeholder="Serial barcode or tag" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} />
        </Field>
        <Row>
          <Btn variant="primary" onClick={add}>Add</Btn>
          <Btn onClick={trRandom}>Simulate a scan</Btn>
        </Row>
        <div className="flex flex-col border border-line rounded-xl overflow-hidden">
          {items.map((g) => <Line key={g.s} g={g} action={<Btn size="sm" onClick={() => trRemove(g.s)}>Remove</Btn>} />)}
          {items.length === 0 && <EmptyItem>No garments added.</EmptyItem>}
        </div>
        <Field label="Destination">
          <select className={selectCls} value={UI.tr.dest} onChange={(e) => { UI.tr.dest = e.target.value; notify(); }}>
            {others.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>
        <Btn variant="primary" disabled={!(items.length && !lock && canWork(sid))} onClick={() => guard(trGo)}>
          Dispatch {items.length || ''} garment{items.length === 1 ? '' : 's'}
        </Btn>
        <Tiny className="text-muted">Dispatch marks each piece In transit. The receiving scan at the destination puts it into that store's stock.</Tiny>
      </Card>

      <Card flush>
        <CardHead title={`Inbound to ${storeById(sid).name}`} />
        <div className="flex flex-col">
          {inbound.map((d) => (
            <a key={d.id} href={'#/receive/' + d.id} className={cx(itemCls, 'no-underline text-ink')}>
              <span className="flex flex-col gap-0.5 min-w-0"><b>{d.id}</b><Small className="text-muted">From {storeById(d.from)?.name} · {d.lines.length} garments · {fmtDT(d.createdAt)}</Small></span>
              <Chip tone="warn">Receive</Chip>
            </a>
          ))}
          {inbound.length === 0 && <EmptyItem>Nothing inbound from another store.</EmptyItem>}
        </div>
      </Card>
    </div>
  );
}

function TagTab({ sid }) {
  const [text, setText] = useState(UI.retag?.s || '');
  const [reason, setReason] = useState('Damaged');
  const g = UI.retag?.s ? S.g.get(UI.retag.s) : null;
  const can = canWork(sid);
  const find = () => guard(() => rtFind(text));
  return (
    <div className="grid grid-cols-1 min-[900px]:grid-cols-2 gap-4 items-start">
      <Card className="flex flex-col gap-3">
        <H2>Replace a damaged or detached tag</H2>
        <NeedWork sid={sid} />
        <Field label="Scan the serial barcode on the garment's label">
          <input className={scanCls} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); find(); } }} />
        </Field>
        <Btn variant="primary" onClick={find}>Find garment</Btn>
        {g && (
          <>
            <GarmentCard g={g} />
            {UI.retag.newEpc ? (
              <Note>
                <p>The old tag <Mono>{fmtEpc(g.r ? g.r[g.r.length - 1] : '')}</Mono> is retired.<br />Write this tag number to the replacement: <b><Mono>{fmtEpc(UI.retag.newEpc)}</Mono></b></p>
              </Note>
            ) : (
              <>
                <Field label="Reason">
                  <select className={selectCls} value={reason} onChange={(e) => setReason(e.target.value)}>
                    <option>Damaged</option><option>Detached</option><option>Unreadable</option>
                  </select>
                </Field>
                <Btn variant="primary" disabled={!can} onClick={() => guard(() => rtGo(reason))}>Issue replacement tag</Btn>
              </>
            )}
          </>
        )}
      </Card>
      <Card className="flex flex-col gap-2">
        <H2>How replacement works</H2>
        <Small className="text-muted">The old tag number is retired and linked to the same garment, so both never appear as active stock. A retired tag that turns up in a count is flagged for removal.</Small>
      </Card>
    </div>
  );
}

function LedgerTab({ sid }) {
  const since = Date.now() - LEDGER_DAYS * 864e5;
  const rows = S.ledger.filter((e) => e.st === sid && new Date(e.at).getTime() >= since).slice().reverse();
  return (
    <Stack>
      <Small className="text-muted">Last {LEDGER_DAYS} days at {storeById(sid).name}. The ledger is append-only: every change is a new entry with who did it and who approved it.</Small>
      <Card flush>
        <TableWrap>
          <table className="w-full border-collapse text-sm">
            <thead><tr>
              <th className={thCls}>When</th><th className={thCls}>Movement</th><th className={thCls}>Garment</th>
              <th className={thCls}>Reference</th><th className={thCls}>By</th><th className={thCls}>Note</th>
            </tr></thead>
            <tbody>
              {rows.slice(0, 300).map((e) => (
                <tr key={e.i}>
                  <td className={tdCls + ' whitespace-nowrap'}>{fmtDT(e.at)}</td>
                  <td className={tdCls}><Chip tone={KINDCHIP[e.k]}>{KIND[e.k]}</Chip></td>
                  <td className={tdCls}><Mono>{e.s}</Mono></td>
                  <td className={tdCls}><Mono>{e.ref || '–'}</Mono></td>
                  <td className={tdCls}>{pname(e.by)}{e.ap ? <div className="text-xs text-muted">approved: {pname(e.ap)}</div> : null}</td>
                  <td className={tdCls}><span className="text-[13px] text-muted">{e.n || ''}</span></td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={6} className="px-3 py-2.5 text-muted">No movements in the last {LEDGER_DAYS} days.</td></tr>}
            </tbody>
          </table>
        </TableWrap>
        <div className="px-4 py-3 border-t border-line2"><Small className="text-muted">{fmtN(rows.length)} entries{rows.length > 300 ? ', showing the latest 300' : ''}</Small></div>
      </Card>
    </Stack>
  );
}
