import { useState } from 'react';
import { S, UI, guard, notify } from '../domain/store.js';
import { person, zonesOf, roleLabel } from '../domain/moves.js';
import { saveSettings, addPerson, checkProductLines, importCsv, backupDownload, eraseEverything } from '../domain/actions.js';
import { fmtN, rupees } from '../domain/format.js';
import { Shell } from '../ui/Shell.jsx';
import { Btn, Card, CardHead, Field, H1, H2, Note, Row, Small, Tabs, Tiny, Stack, TableWrap, thCls, tdCls, inputCls, selectCls, textareaCls, Mono } from '../ui/primitives.jsx';

const TABS = [['stores', 'Stores'], ['catalogue', 'Catalogue'], ['people', 'People & access'], ['data', 'Data']];

export function SettingsPage({ args }) {
  const tab = TABS.some(([k]) => k === args[0]) ? args[0] : 'stores';
  const body = { stores: <StoresTab />, catalogue: <CatalogueTab />, people: <PeopleTab />, data: <DataTab /> }[tab];
  return (
    <Shell title="Settings" sub={S.config.business}>
      <H1>Settings</H1>
      <Tabs tabs={TABS} active={tab} onChange={(k) => { location.hash = '#/settings/' + k; }} />
      {body}
    </Shell>
  );
}

function StoresTab() {
  const own = person(UI.me).role === 'owner';
  const [business, setBusiness] = useState(S.config.business);
  const [whatsapp, setWhatsapp] = useState(() => Object.fromEntries(S.config.stores.map((s) => [s.id, s.whatsapp || ''])));
  const [lock, setLock] = useState(() => Object.fromEntries(S.config.stores.map((s) => [s.id, s.lock !== false])));
  return (
    <Stack>
      {!own && <Note tone="warn">Only the owner can change settings.</Note>}
      <Card className="flex flex-col gap-3">
        <H2>Business</H2>
        <Field label="Business name">
          <input className={inputCls} value={business} disabled={!own} onChange={(e) => setBusiness(e.target.value)} />
        </Field>
      </Card>
      {S.config.stores.map((s) => (
        <Card key={s.id} className="flex flex-col gap-3">
          <H2>{s.name} · {s.code}</H2>
          <Field label="WhatsApp number for count summaries">
            <input className={inputCls} value={whatsapp[s.id]} placeholder="+91" disabled={!own} onChange={(e) => setWhatsapp({ ...whatsapp, [s.id]: e.target.value })} />
          </Field>
          <label className="flex items-center gap-2.5 cursor-pointer text-[15px]">
            <input type="checkbox" className="w-5 h-5 m-0 accent-accent" checked={lock[s.id]} disabled={!own} onChange={(e) => setLock({ ...lock, [s.id]: e.target.checked })} />
            Pause stock movements during a count by default
          </label>
          <Small className="text-muted">Zones: {zonesOf(s.id).map((z) => z.name).join(' → ')}</Small>
        </Card>
      ))}
      <Card className="flex flex-col gap-1">
        <Small className="text-muted">GS1 prefix: <Mono>{S.config.prefix}</Mono>. Product tag numbers are tied to it, so it can't be changed here.</Small>
      </Card>
      {own && <Btn variant="primary" className="self-start" onClick={() => guard(() => saveSettings(business.trim(), whatsapp, lock))}>Save changes</Btn>}
    </Stack>
  );
}

/** Products, one per line. The whole list is checked before anything is saved. */
function CatalogueTab() {
  const can = person(UI.me).role === 'owner' || person(UI.me).role === 'manager';
  const [text, setText] = useState('');
  const [result, setResult] = useState(null);
  const q = (UI.filters.cq || '').trim().toUpperCase();
  const products = S.config.products.filter((p) => !q || p.sku.includes(q) || p.name.toUpperCase().includes(q)).slice(0, 100);
  const check = () => {
    if (!text.trim()) return;
    const r = checkProductLines(text);
    setResult(r);
    if (!r.errors.length && r.ok.length) guard(async () => { await importCsv(r); setText(''); setResult(null); });
  };
  const loadFile = async (file) => { if (file) setText(await file.text()); };
  return (
    <Stack>
      {can && (
        <Card className="flex flex-col gap-2.5">
          <H2>Add products</H2>
          <Small className="text-muted">One product per line: SKU, name, category, colour, size, price in rupees. Nothing is saved until every line is clean.</Small>
          <textarea className={textareaCls} value={text} onChange={(e) => setText(e.target.value)} placeholder="KUR3-IND-M, Cotton kurta, Kurtas, Indigo, M, 1499" />
          <Row>
            <Btn variant="primary" disabled={!text.trim()} onClick={check}>Check and save products</Btn>
            <label className="inline-flex items-center min-h-9 px-3 rounded-[10px] border border-edge bg-surface text-sm cursor-pointer hover:border-accent">
              Load CSV file
              <input type="file" accept=".csv,.txt" className="sr-only" onChange={(e) => loadFile(e.target.files[0])} />
            </label>
          </Row>
          {result && result.errors.length > 0 && (
            <Note tone="bad">
              {result.errors.slice(0, 8).map((e, i) => <div key={i}>Row {e.row}: {e.msg}</div>)}
            </Note>
          )}
        </Card>
      )}
      <Field label={`Search ${fmtN(S.config.products.length)} products`}>
        <input className={inputCls} type="search" value={UI.filters.cq || ''} placeholder="SKU or name"
          onChange={(e) => { UI.filters.cq = e.target.value; notify(); }} />
      </Field>
      <Card flush>
        <TableWrap>
          <table className="w-full border-collapse text-sm">
            <thead><tr>
              <th className={thCls}>SKU</th><th className={thCls}>Name</th><th className={thCls}>Category</th>
              <th className={thCls}>Colour</th><th className={thCls}>Size</th><th className={thCls}>Price</th>
            </tr></thead>
            <tbody>
              {products.map((p) => (
                <tr key={p.sku}>
                  <td className={tdCls}><Mono>{p.sku}</Mono></td><td className={tdCls}>{p.name}</td><td className={tdCls}>{p.category}</td>
                  <td className={tdCls}>{p.colour}</td><td className={tdCls}>{p.size}</td><td className={tdCls}>{rupees(p.mrp)}</td>
                </tr>
              ))}
              {products.length === 0 && <tr><td colSpan={6} className="px-3 py-2.5 text-muted">No products match.</td></tr>}
            </tbody>
          </table>
        </TableWrap>
      </Card>
    </Stack>
  );
}

function PeopleTab() {
  const me = person(UI.me);
  const own = me.role === 'owner';
  const [np, setNp] = useState({ name: '', role: 'staff', store: S.config.stores[0].id });
  return (
    <Stack>
      <Card flush>
        <CardHead title="Who can do what" />
        <TableWrap>
          <table className="w-full border-collapse text-sm">
            <thead><tr><th className={thCls}>Role</th><th className={thCls}>Can do</th></tr></thead>
            <tbody>
              <tr><td className={tdCls}><b>Owner</b></td><td className={tdCls}>Everything, in every store: settings, catalogue, deliveries, accepting stock, approving changes, completing counts, erasing data.</td></tr>
              <tr><td className={tdCls}><b>Manager</b></td><td className={tdCls}>Their store: deliveries, accepting stock, approving changes, completing counts, catalogue.</td></tr>
              <tr><td className={tdCls}><b>Staff</b></td><td className={tdCls}>Read zones and cartons, bill, returns, transfers, tag replacement, investigate exceptions, propose changes.</td></tr>
              <tr><td className={tdCls}><b>Viewer</b></td><td className={tdCls}>See stock, counts and reports. No changes.</td></tr>
            </tbody>
          </table>
        </TableWrap>
        <div className="px-4 py-3 border-t border-line2"><Tiny className="text-muted">You are signed in as {me.name} · {roleLabel(me)}. Switch user from the avatar at the top right.</Tiny></div>
      </Card>

      <Card flush>
        <CardHead title="People" />
        <div className="flex flex-col">
          {S.config.people.map((p) => (
            <div key={p.id} className="flex justify-between items-center gap-2.5 px-4 py-3 border-t border-line2 first:border-t-0">
              <b>{p.name}</b><Small className="text-muted">{roleLabel(p)}</Small>
            </div>
          ))}
        </div>
        {own && (
          <div className="grid grid-cols-1 min-[900px]:grid-cols-[2fr_1fr_1fr_auto] gap-2.5 items-end px-4 py-3.5 border-t border-line2">
            <Field label="Name"><input className={inputCls} value={np.name} onChange={(e) => setNp({ ...np, name: e.target.value })} /></Field>
            <Field label="Role">
              <select className={selectCls} value={np.role} onChange={(e) => setNp({ ...np, role: e.target.value })}>
                <option value="staff">Staff</option><option value="manager">Manager</option><option value="viewer">Viewer</option>
              </select>
            </Field>
            <Field label="Store">
              <select className={selectCls} value={np.store} onChange={(e) => setNp({ ...np, store: e.target.value })}>
                {S.config.stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </Field>
            <Btn onClick={() => guard(async () => { await addPerson({ name: np.name.trim(), role: np.role, store: np.store }); setNp({ ...np, name: '' }); })}>Add person</Btn>
          </div>
        )}
      </Card>
    </Stack>
  );
}

function DataTab() {
  const owner = person(UI.me).role === 'owner';
  const [typed, setTyped] = useState('');
  const garments = S.g.size;
  return (
    <Stack>
      <Card className="flex flex-col gap-2.5">
        <H2>Backup</H2>
        <Small className="text-muted">Download everything (stores, catalogue, garments, counts, receiving, approvals and the ledger) as one JSON file. Keep a copy off this device.</Small>
        <Btn className="self-start" onClick={() => backupDownload()}>Download backup</Btn>
      </Card>
      <Card className="flex flex-col gap-1">
        <H2>Storage</H2>
        <Small className="text-muted">{fmtN(garments)} garments, {fmtN(S.ledger.length)} ledger entries, {fmtN(Object.keys(S.counts).length)} counts, {fmtN(Object.keys(S.inbound).length)} receiving lists.</Small>
      </Card>
      {owner && (
        <Card className="border-bad flex flex-col gap-2.5">
          <H2>Erase all data</H2>
          <Small className="text-muted">Deletes every store, product, garment, count, report and ledger entry. Use it to clear trial data before going live. This cannot be undone.</Small>
          <Field label="Type ERASE to confirm">
            <input className={inputCls} value={typed} autoComplete="off" onChange={(e) => setTyped(e.target.value)} />
          </Field>
          <Btn variant="danger" className="self-start" disabled={typed !== 'ERASE'} onClick={() => guard(eraseEverything)}>Erase everything</Btn>
        </Card>
      )}
    </Stack>
  );
}

