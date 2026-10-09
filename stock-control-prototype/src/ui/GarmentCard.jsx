import { S } from '../domain/store.js';
import { KIND, STATUS } from '../domain/rules.js';
import { gname, product, storeById, pname } from '../domain/moves.js';
import { fmtDT, fmtEpc, rupees } from '../domain/format.js';
import { Card, Chip, Mono, Small, Tiny, H3 } from './primitives.jsx';

export function StatusChip({ status }) {
  const [label, tone] = STATUS[status];
  return <Chip tone={tone}>{label}</Chip>;
}

/** Everything about one garment: where it is, its tag history and its last four movements. */
export function GarmentCard({ g, by }) {
  if (!g) return null;
  const p = product(g.k);
  const hist = S.ledger.filter((e) => e.s === g.s).slice(-4).reverse();
  const where = g.st === 'in_transit'
    ? `In transit${g.at ? ' from ' + storeById(g.at)?.name : ''} to ${storeById(g.to)?.name}`
    : g.at ? storeById(g.at)?.name : '';
  return (
    <Card className="flex flex-col gap-1.5">
      <div className="flex justify-between items-center gap-2.5 flex-wrap">
        <b className="text-[17px]">{gname(g)}</b>
        <StatusChip status={g.st} />
      </div>
      <Mono className="text-muted">{g.s} · {g.k} · {rupees(p?.mrp)}</Mono>
      <Small>{where}{g.b ? ` · bill ${g.b}` : ''}</Small>
      {by === 'retired' && <p className="text-sm rounded-[10px] px-3 py-2.5 bg-warn-soft text-warn">That tag was retired. This garment's current tag is below.</p>}
      <Tiny className="text-muted mt-1.5">Current tag</Tiny>
      <Mono>{fmtEpc(g.e)}</Mono>
      {(g.r || []).map((r) => <Mono key={r} className="text-muted line-through">{fmtEpc(r)}</Mono>)}
      {hist.length > 0 && (
        <>
          <H3 className="mt-2">Recent movements</H3>
          {hist.map((e) => (
            <div key={e.i} className="text-[13px]">
              <b>{KIND[e.k]}</b> <span className="text-muted">· {fmtDT(e.at)} · {pname(e.by)}{e.ref ? ' · ' + e.ref : ''}</span>
            </div>
          ))}
        </>
      )}
    </Card>
  );
}
