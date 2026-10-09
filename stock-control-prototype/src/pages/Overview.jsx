import { S } from '../domain/store.js';
import { currentStore, storeById, zonesOf } from '../domain/moves.js';
import { openCount, lastCounts } from '../domain/counts.js';
import { switchStore } from '../domain/actions.js';
import { fmtN, fmtDate, fmtTime, dayKey, dur } from '../domain/format.js';
import { Shell } from '../ui/Shell.jsx';
import { Card, CardHead, Chip, H1, H2, Kpi, Small, Tiny, Muted, Between, Grid2, TableWrap, thCls, tdCls, cx } from '../ui/primitives.jsx';

/** Store overview: the day at a glance, the count accuracy trend, and every store side by side. */
export function OverviewPage() {
  const sid = currentStore(); const st = storeById(sid);
  const counts = storeCounts(sid);
  const done = lastCounts(sid, 50).reverse();
  const last = done[done.length - 1];
  const active = openCount(sid);
  return (
    <Shell title={st.name} sub="Store overview">
      <Between>
        <div className="flex flex-col gap-0.5">
          <Tiny className="text-muted uppercase tracking-[0.08em]">Store overview</Tiny>
          <H1>{st.name}</H1>
        </div>
        <a href="#/count" className="inline-flex items-center justify-center min-h-11 px-4 rounded-[10px] bg-accent border border-accent text-white font-semibold no-underline">
          {active ? 'Open count' : 'Morning count'}
        </a>
      </Between>

      <div className="grid grid-cols-2 min-[900px]:grid-cols-4 gap-3">
        <Kpi label="In stock" value={fmtN(counts.inStock)} sub="Garments the system expects here" />
        <Kpi label="Inbound" value={fmtN(counts.inbound)} sub="In transit here, waiting to be received" />
        <Kpi tone={counts.returned ? 'warn' : undefined} label="Returns to inspect" value={fmtN(counts.returned)} sub="Received back, not yet restocked" />
        <Kpi tone={last && last.totals.open ? 'warn' : undefined} label="Open count exceptions"
          value={last ? last.totals.open : 0} sub={last ? `Left open on ${fmtDate(last.completedAt)}` : 'No completed count yet'} />
      </div>

      <div className="grid grid-cols-1 min-[900px]:grid-cols-2 gap-4 items-start">
        <TodayCard sid={sid} active={active} done={done} />
        <AccuracyCard list={done.slice(-7)} />
      </div>

      {S.config.stores.length > 1 && (
        <Card flush>
          <CardHead title="All stores" />
          <TableWrap>
            <table className="w-full border-collapse text-sm">
              <thead><tr>
                <th className={thCls}>Store</th><th className={thCls}>In stock</th><th className={thCls}>Inbound</th>
                <th className={thCls}>Last count</th><th className={thCls}>Accuracy</th><th className={thCls}>Open exceptions</th><th className={thCls}>Now</th>
              </tr></thead>
              <tbody>
                {S.config.stores.map((s) => {
                  const k = storeCounts(s.id); const l = lastCounts(s.id, 50).pop(); const a = openCount(s.id);
                  return (
                    <tr key={s.id} onClick={() => switchStore(s.id)} className={cx('cursor-pointer hover:bg-ground', s.id === sid && 'font-semibold')}>
                      <td className={tdCls}>{s.name}</td>
                      <td className={tdCls}>{fmtN(k.inStock)}</td>
                      <td className={tdCls}>{fmtN(k.inbound)}</td>
                      <td className={tdCls}>{l ? `${fmtDate(l.completedAt)}, ${fmtTime(l.completedAt)}` : 'None'}</td>
                      <td className={tdCls}>{l ? ratio(l).toFixed(2) + '%' : '–'}</td>
                      <td className={tdCls}>{l ? l.totals.open : '–'}</td>
                      <td className={tdCls}>{a ? <Chip tone="warn">{a.status === 'scanning' ? 'Scanning' : 'In review'}</Chip> : <Chip>Idle</Chip>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableWrap>
        </Card>
      )}

      <Card className="border-l-4 border-l-warn flex flex-col gap-1.5">
        <b>Key control.</b>
        <Small>Not detected means a garment needs investigation. It is not automatic proof of theft. Expected stock never changes from a raw scan; it changes only through approved, logged actions.</Small>
      </Card>
      {!last && <Tiny className="text-muted">Accuracy appears after two completed counts. {zonesOf(sid).length} zones at this store.</Tiny>}
    </Shell>
  );
}

/** Detected as a percentage of expected, for accuracy figures. */
function ratio(c) { return c.totals.expected ? (c.totals.detected / c.totals.expected) * 100 : 0; }

function storeCounts(storeId) {
  let inStock = 0, inbound = 0, returned = 0;
  for (const g of S.g.values()) {
    if (g.st === 'in_stock' && g.at === storeId) inStock++;
    else if (g.st === 'in_transit' && g.to === storeId) inbound++;
    else if (g.st === 'returned' && g.at === storeId) returned++;
  }
  return { inStock, inbound, returned };
}

function TodayCard({ sid, active, done }) {
  const today = dayKey(new Date().toISOString());
  const l = done[done.length - 1];
  if (active) {
    const zonesDone = new Set(active.passes.filter((p) => p.kind === 'zone').map((p) => p.zone)).size;
    return (
      <Card className="flex flex-col gap-2.5">
        <Between><H2>Count in progress</H2><Chip tone="warn">{active.status === 'scanning' ? 'Scanning' : 'In review'}</Chip></Between>
        <p>Started {fmtTime(active.snapshotAt)} by {S.config.people.find((p) => p.id === active.startedBy)?.name || 'Someone'}. {zonesDone} of {zonesOf(sid).length} zones scanned. {active.locked ? 'Stock movements are paused.' : 'Movements are reconciled against the snapshot.'}</p>
        <div><a href="#/count" className="inline-flex items-center justify-center min-h-9 px-3 rounded-[10px] border border-edge bg-surface text-ink text-sm no-underline hover:border-accent">Continue count</a></div>
      </Card>
    );
  }
  if (l && dayKey(l.completedAt) === today) {
    return (
      <Card className="flex flex-col gap-2.5">
        <Between><H2>Today's count</H2><Chip tone="ok">Completed</Chip></Between>
        <Grid2>
          <Kpi label="Detected" value={fmtN(l.totals.detected)} sub={`of ${fmtN(l.totals.expected)} expected`} />
          <Kpi label="Still open" value={fmtN(l.totals.open)} sub={`${dur(l.totals.ms)} scan time`} />
        </Grid2>
        <div><a href={'#/reports/' + l.id} className="inline-flex items-center justify-center min-h-9 px-3 rounded-[10px] border border-edge bg-surface text-ink text-sm no-underline hover:border-accent">View report</a></div>
      </Card>
    );
  }
  return (
    <Card className="flex flex-col gap-2.5">
      <Between><H2>Today's count</H2><Chip>Not started</Chip></Between>
      <p>Run the count before the store opens. One staff member reads every zone; the store manager reviews exceptions and completes the count.</p>
      <div><a href="#/count" className="inline-flex items-center justify-center min-h-11 px-4 rounded-[10px] bg-accent border border-accent text-white font-semibold no-underline">Start morning count</a></div>
    </Card>
  );
}

/** Detected-expected accuracy over the last counts, as a line. */
function AccuracyCard({ list }) {
  if (list.length < 2) {
    return <Card className="flex flex-col gap-2"><H2>Count accuracy</H2><Muted>Accuracy appears after two completed counts.</Muted></Card>;
  }
  const vals = list.map(ratio);
  const W = 460, H = 140, PL = 8, PR = 70, PT = 14, PB = 24;
  const lo = Math.min(...vals), hi = Math.max(...vals), span = Math.max(hi - lo, 0.05);
  const x = (i) => PL + i * (W - PL - PR) / (vals.length - 1);
  const y = (v) => PT + (1 - (v - lo) / span) * (H - PT - PB);
  const pts = vals.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const last = vals[vals.length - 1];
  return (
    <Card className="flex flex-col gap-2">
      <Between><H2>Count accuracy</H2><Small className="text-muted">Detected ÷ expected</Small></Between>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`Accuracy over the last ${vals.length} counts, latest ${last.toFixed(2)} percent`}>
        <polygon points={`${PL},${H - PB} ${pts} ${x(vals.length - 1)},${H - PB}`} className="fill-accent-soft" />
        <polyline points={pts} fill="none" strokeWidth="2" className="stroke-accent" />
        <circle cx={x(vals.length - 1)} cy={y(last)} r="4" className="fill-accent" />
        <text x={x(vals.length - 1) + 8} y={y(last) + 4} fontSize="12" fontWeight="700" className="fill-ink">{last.toFixed(2)}%</text>
        {list.map((c, i) => (
          <text key={c.id} x={x(i)} y={H - 6} fontSize="10" textAnchor="middle" className="fill-muted">{fmtDate(c.completedAt)}</text>
        ))}
      </svg>
    </Card>
  );
}

