import { useState } from 'react';
import { S, UI, guard, notify, openSheet } from '../domain/store.js';
import { product, storeById, currentStore, canManage } from '../domain/moves.js';
import { registerDelivery, tagFile } from '../domain/actions.js';
import { fmtN, fmtEpc } from '../domain/format.js';
import { Shell } from '../ui/Shell.jsx';
import { StatusChip } from '../ui/GarmentCard.jsx';
import { MgrNote } from '../ui/common.jsx';
import { Btn, Card, Field, H1, Note, Small, Tabs, TableWrap, thCls, tdCls, inputCls, selectCls, textareaCls, Mono, Stack } from '../ui/primitives.jsx';

const PER_PAGE = 50;
const TABS = [['', 'All'], ['in_stock', 'In stock'], ['in_transit', 'In transit'], ['sold', 'Sold'], ['returned', 'Returned'], ['written_off', 'Written off']];

/** Step 1–2: every garment at this store, its tag and status, plus the form to register a delivery. */
export function GarmentsPage() {
  const sid = currentStore();
  const f = UI.filters;
  const scoped = [...S.g.values()].filter((g) => g.at === sid || g.to === sid);
  const q = (f.gq || '').trim().toUpperCase().replace(/\s+/g, '');
  const epc = q.replace(/-/g, '');
  const matches = (g) => !q || g.s.includes(q) || g.e.includes(epc) || (g.r || []).includes(epc)
    || g.k.includes(q) || (product(g.k)?.name || '').toUpperCase().includes(q);
  const status = f.gst || '';
  const counts = Object.fromEntries(TABS.map(([k]) => [k, scoped.filter((g) => (!k || g.st === k) && matches(g)).length]));
  const rows = scoped.filter((g) => (!status || g.st === status) && matches(g)).sort((a, b) => (a.s < b.s ? 1 : -1));
  const pages = Math.max(1, Math.ceil(rows.length / PER_PAGE));
  const page = Math.min(f.gpage || 0, pages - 1);
  const shown = rows.slice(page * PER_PAGE, page * PER_PAGE + PER_PAGE);
  const setFilter = (patch) => { Object.assign(UI.filters, patch, { gpage: 0 }); notify(); };

  return (
    <Shell title="Garments" sub={`${storeById(sid).name} · ${fmtN(scoped.length)} garments`}>
      <H1>Garments</H1>
      <Field label="Search serial, tag number, SKU, product or an old tag">
        <input className={inputCls} type="search" value={f.gq || ''} placeholder="S-0000123, tag number, SKU or name"
          onChange={(e) => setFilter({ gq: e.target.value })} />
      </Field>
      <Tabs
        tabs={TABS.map(([k, label]) => [k || 'all', `${label} · ${fmtN(counts[k])}`])}
        active={status || 'all'}
        onChange={(k) => setFilter({ gst: k === 'all' ? '' : k })}
      />

      <Card flush>
        <TableWrap>
          <table className="w-full border-collapse text-sm">
            <thead><tr>
              <th className={thCls}>Serial</th><th className={thCls}>Tag</th><th className={thCls}>Product</th>
              <th className={thCls}>Size</th><th className={thCls}>Where</th><th className={thCls}>Status</th>
            </tr></thead>
            <tbody>
              {shown.map((g) => {
                const p = product(g.k);
                const where = g.st === 'in_transit' ? `${storeById(g.at)?.code || 'Supplier'} → ${storeById(g.to)?.code}` : storeById(g.at)?.name || '–';
                const open = () => openSheet({ kind: 'garment', serial: g.s });
                return (
                  <tr key={g.s} tabIndex={0} onClick={open} onKeyDown={(e) => { if (e.key === 'Enter') open(); }} className="cursor-pointer hover:bg-ground">
                    <td className={tdCls}><Mono>{g.s}</Mono></td>
                    <td className={tdCls}><Mono className="text-muted">{fmtEpc(g.e)}</Mono></td>
                    <td className={tdCls}>{p?.name} · {p?.colour}</td>
                    <td className={tdCls}>{p?.size}</td>
                    <td className={tdCls}>{where}</td>
                    <td className={tdCls}><StatusChip status={g.st} /></td>
                  </tr>
                );
              })}
              {shown.length === 0 && <tr><td colSpan={6} className="px-3 py-2.5 text-muted">No garments match.</td></tr>}
            </tbody>
          </table>
        </TableWrap>
        <div className="flex justify-between items-center gap-2.5 px-4 py-3 border-t border-line2 flex-wrap">
          <Small className="text-muted">{rows.length ? `Showing ${fmtN(page * PER_PAGE + 1)}–${fmtN(page * PER_PAGE + shown.length)} of ${fmtN(rows.length)}` : 'No garments'}</Small>
          <div className="flex gap-2.5">
            <Btn size="sm" disabled={page === 0} onClick={() => { UI.filters.gpage = page - 1; notify(); }}>Previous</Btn>
            <Btn size="sm" disabled={page >= pages - 1} onClick={() => { UI.filters.gpage = page + 1; notify(); }}>Next</Btn>
          </div>
        </div>
      </Card>

      <RegisterDelivery sid={sid} />
    </Shell>
  );
}

/** Tagged garments come in as a delivery. Each line is a SKU with a quantity, or a SKU with a supplier's pre-encoded tag. */
function RegisterDelivery({ sid }) {
  const [to, setTo] = useState(sid);
  const [source, setSource] = useState('');
  const [lines, setLines] = useState(S.config.products.slice(0, 2).map((p) => p.sku + ', 12').join('\n'));
  const can = canManage(sid) && !S.readOnly;
  return (
    <Card className="flex flex-col gap-3">
      <details>
        <summary className="cursor-pointer font-semibold text-[15px]">Register a delivery of newly tagged garments</summary>
        <Stack className="mt-3">
          <MgrNote sid={sid} />
          <Small className="text-muted">Each garment gets its own serial and tag and starts In transit to the store. It joins stock after the receiving scan. One line per SKU with a quantity, or one line per supplier pre-encoded tag with its tag number.</Small>
          <Field label="Lines">
            <textarea className={textareaCls} value={lines} placeholder={'KUR1-IND-M, 12\nSHT1-OLI-L, 30340F2E1C40000000000123'} onChange={(e) => setLines(e.target.value)} />
          </Field>
          <div className="grid grid-cols-1 min-[900px]:grid-cols-[1fr_1fr_auto] gap-2.5 items-end">
            <Field label="Destination">
              <select className={selectCls} value={to} onChange={(e) => setTo(e.target.value)}>
                {S.config.stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </Field>
            <Field label="Supplier">
              <input className={inputCls} value={source} placeholder="Supplier name" onChange={(e) => setSource(e.target.value)} />
            </Field>
            <Btn variant="primary" disabled={!can} onClick={() => guard(() => registerDelivery({ to, source: source.trim(), lines }))}>Register delivery</Btn>
          </div>
          <Small className="text-muted">{fmtN(S.config.products.length)} SKUs in the catalogue. Add SKUs in Settings.</Small>
          {UI.newDoc && (
            <Stack className="gap-2">
              <Note>Registered {UI.newDoc}. Print and attach the tags, then receive the carton at the store.</Note>
              <Btn className="self-start" onClick={() => tagFile(UI.newDoc)}>Download tag file (CSV)</Btn>
            </Stack>
          )}
        </Stack>
      </details>
    </Card>
  );
}

