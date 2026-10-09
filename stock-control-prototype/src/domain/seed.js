/* Setup and demo data. */
import { S, MoveError, LCHUNK, putMany, saveConfig, rebuildGarments } from './store.js';
import { sgtin96 } from './sgtin.js';
import { rnd, rid, ymd, initials } from './format.js';
import { product, zonesOf, putGarment, alloc } from './moves.js';

export const STYLES = [
  ['KUR1', 'Cotton straight kurta', 'Kurtas', 'Indigo', 'S M L XL', 1499], ['KUR2', 'Block-print A-line kurta', 'Kurtas', 'Olive', 'S M L XL', 1699],
  ['TOP1', 'Rayon wrap top', 'Tops', 'Maroon', 'S M L', 899], ['TOP2', 'Ribbed knit top', 'Tops', 'Olive', 'S M L', 799],
  ['SHT1', 'Linen casual shirt', 'Shirts', 'Olive', 'S M L XL', 1799], ['SHT2', 'Oxford formal shirt', 'Shirts', 'White', 'M L XL', 1599],
  ['DRS1', 'Printed midi dress', 'Dresses', 'Ivory', 'S M L', 2299], ['DRS2', 'Tiered maxi dress', 'Dresses', 'Olive', 'S M L', 2499],
  ['TRS1', 'Cotton chinos', 'Trousers', 'Black', '30 32 34', 1699], ['TRS2', 'Wide-leg palazzo', 'Trousers', 'Ivory', 'S M L', 1399],
  ['DNM1', 'Slim-fit jeans', 'Denim', 'Black', '30 32 34', 1999], ['DNM2', 'Straight jeans', 'Denim', 'Indigo', '30 32 34', 1899],
];
const hex = (n) => Array.from({ length: n }, () => '0123456789ABCDEF'[rnd(16)]).join('');
const foreignEpc = () => 'E2806894' + hex(16);

export function baseConfig({ business, prefix, stores, zonesText, ownerName }) {
  const zoneNames = zonesText.split('\n').map((z) => z.trim()).filter(Boolean);
  const st = stores.map((s) => ({ id: 'st_' + s.code.toLowerCase(), code: s.code.toUpperCase(), name: s.name, whatsapp: s.whatsapp || '', lock: true }));
  const zones = {}; st.forEach((s) => (zones[s.id] = zoneNames.map((n, i) => ({ id: 'z' + i, name: n }))));
  return {
    v: 1, business, prefix, stores: st, zones, products: [],
    people: [{ id: 'p1', name: ownerName || 'Owner', initials: initials(ownerName || 'Owner'), role: 'owner', stores: [] }],
    seq: { serial: 0, epc: 0, ledger: 0, bill: 0 }, sim: { unknown: {}, carton: {} }, createdAt: new Date().toISOString(),
  };
}

export function addProducts(rows) {
  const digits = 13 - S.config.prefix.length;
  for (const r of rows) {
    const idx = S.config.products.length + 1;
    if (String(idx).length > digits) throw new MoveError(`No item references left for a ${S.config.prefix.length}-digit GS1 prefix`);
    S.config.products.push({ sku: r.sku, style: r.style || '', name: r.name, category: r.category, colour: r.colour || '', size: r.size || '', mrp: Math.round(Number(r.mrp) * 100), ref: String(idx).padStart(digits, '0') });
  }
}

/** Writes every collection in one batch. Used after setup. */
async function writeAll() {
  const jobs = [];
  for (const [k, items] of Object.entries(S.chunks)) jobs.push(['garments/' + k, { items }]);
  for (const [k, items] of Object.entries(S.ledgerChunks)) jobs.push(['ledger/' + k, { items }]);
  for (const col of ['counts', 'inbound', 'approvals']) for (const d of Object.values(S[col])) jobs.push([col + '/' + d.id, d]);
  await putMany(jobs);
  await saveConfig();
}

export async function setupBusiness(form, withDemo) {
  S.config = baseConfig(form);
  S.chunks = {}; S.ledgerChunks = {}; S.ledger = []; S.counts = {}; S.inbound = {}; S.approvals = {};
  rebuildGarments();
  if (withDemo) seedDemo();
  await writeAll();
}

function seedDemo() {
  const C = S.config; const [A, B] = C.stores; const now = Date.now(); const day = 864e5;
  C.people.push({ id: 'p2', name: 'Priya K.', initials: 'PK', role: 'staff', stores: [A.id] }, { id: 'p3', name: 'Arun S.', initials: 'AS', role: 'staff', stores: [A.id] });
  if (B) C.people.push({ id: 'p4', name: 'Karthik N.', initials: 'KN', role: 'manager', stores: [B.id] });
  addProducts(STYLES.flatMap(([code, name, category, colour, sizes, mrp]) => sizes.split(' ').map((size) => ({ sku: `${code}-${colour.slice(0, 3).toUpperCase()}-${size}`, style: code, name, category, colour, size, mrp }))));
  const owner = 'p1'; const old = new Date(now - 30 * day).toISOString();
  const raw = (st, sku, qty, kind, at, ref) => registerGarmentsRaw(sku, qty, st, kind, at, ref);
  // opening stock
  for (const s of C.stores) for (const p of C.products) {
    const qty = s === A ? 12 + rnd(13) : 8 + rnd(11);
    raw(s.id, p.sku, qty, 'opening_stock', old).forEach((serial) => { const g = S.g.get(serial); const x = Math.random(); g.ph = x < 0.01 ? 'missing' : x < 0.014 ? 'dead' : 'ok'; });
  }
  // sales history and returns
  for (const s of C.stores) {
    const pool = [...S.g.values()].filter((g) => g.at === s.id && g.st === 'in_stock' && g.ph === 'ok');
    for (let i = 0; i < (s === A ? 34 : 22); i++) {
      const g = pool.splice(rnd(pool.length), 1)[0];
      const at = new Date(now - (1 + rnd(6)) * day - rnd(8) * 36e5).toISOString();
      const bill = 'B-' + ymd(new Date(at)).d + '-' + rid();
      g.st = 'sold'; g.b = bill;
      ledgerRaw({ at, k: 'sale', s: g.s, f: 'in_stock', t: 'sold', st: s.id, by: s === A ? 'p3' : 'p4', ref: bill });
    }
  }
  const soldA = [...S.g.values()].filter((g) => g.at === A.id && g.st === 'sold').slice(0, 2);
  soldA.forEach((g) => { g.st = 'returned'; ledgerRaw({ at: new Date(now - 3 * 36e5).toISOString(), k: 'return_received', s: g.s, f: 'sold', t: 'returned', st: A.id, by: 'p2', ref: g.b }); });
  // a supplier delivery on its way to store A, with 2 pieces short and a stray tag in the carton
  const dl = { id: 'DLV-' + ymd().d + '-' + rid(), kind: 'delivery', source: 'Sample supplier', from: null, to: A.id, status: 'open', lines: [], reads: [], res: {}, by: owner, createdAt: new Date(now - 5 * 36e5).toISOString() };
  [['SHT1-OLI-L', 12], ['SHT1-OLI-M', 12], ['KUR1-IND-S', 24]].forEach(([sku, q]) => dl.lines.push(...raw(A.id, sku, q, 'registered', dl.createdAt, dl.id)));
  dl.lines.slice(5, 7).forEach((s) => (S.g.get(s).ph = 'missing'));
  C.sim.carton[dl.id] = { unknown: [foreignEpc()] }; S.inbound[dl.id] = dl;
  if (B) {
    // transfer from B to A, on its way
    const tr = { id: 'TRF-' + ymd().d + '-' + rid(), kind: 'transfer', source: B.name, from: B.id, to: A.id, status: 'open', lines: [], reads: [], res: {}, by: 'p4', createdAt: new Date(now - 2 * 36e5).toISOString() };
    const pick = [...S.g.values()].filter((g) => g.at === B.id && g.st === 'in_stock' && g.ph === 'ok').slice(0, 6);
    pick.forEach((g) => { g.st = 'in_transit'; g.to = A.id; tr.lines.push(g.s); ledgerRaw({ at: tr.createdAt, k: 'transfer_out', s: g.s, f: 'in_stock', t: 'in_transit', st: B.id, by: 'p4', ref: tr.id }); });
    S.inbound[tr.id] = tr;
    // a transfer from A to B where one piece never left the shop
    const tr2 = { id: 'TRF-' + ymd(new Date(now - day)).d + '-' + rid(), kind: 'transfer', source: A.name, from: A.id, to: B.id, status: 'open', lines: [], reads: [], res: {}, by: 'p2', createdAt: new Date(now - day).toISOString() };
    const pick2 = [...S.g.values()].filter((g) => g.at === A.id && g.st === 'in_stock' && g.ph === 'ok').slice(10, 14);
    pick2.forEach((g, i) => { g.st = 'in_transit'; g.to = B.id; if (i === 0) g.stay = true; tr2.lines.push(g.s); ledgerRaw({ at: tr2.createdAt, k: 'transfer_out', s: g.s, f: 'in_stock', t: 'in_transit', st: A.id, by: 'p2', ref: tr2.id }); });
    S.inbound[tr2.id] = tr2;
  }
  // tags in the shop that belong to nothing
  for (const s of C.stores) C.sim.unknown[s.id] = Array.from({ length: s === A ? 3 : 1 }, () => ({ e: foreignEpc(), z: rnd(zonesOf(s.id).length) }));
  // count history
  for (const s of C.stores) for (let d = 7; d >= 1; d--) {
    const exp = [...S.g.values()].filter((g) => g.at === s.id && g.st === 'in_stock').length + rnd(20);
    const first = 0.978 + Math.random() * 0.018; const det = Math.round(exp * first); const open = rnd(3); const wo = rnd(3);
    const id = 'CNT-' + s.code + '-' + ymd(new Date(now - d * day)).d + '-0915';
    const zs = zonesOf(s.id).map((z, i) => ({ zone: z.name, secs: [150, 130, 220, 40][i % 4] + rnd(40), unique: Math.round(det * [0.44, 0.31, 0.21, 0.04][i % 4]) }));
    S.counts[id] = {
      id, store: s.id, status: 'completed', locked: true, snapshotAt: new Date(now - d * day).toISOString(), completedAt: new Date(now - d * day + 47 * 6e4).toISOString(),
      startedBy: s === A ? 'p2' : 'p4', completedBy: s === A ? 'p1' : 'p4', history: true,
      totals: { expected: exp, detected: det, notDetected: exp - det, found: exp - det - open - wo - 3, moved: 3, writtenOff: wo, open, unknown: rnd(3), elsewhere: rnd(2), ms: zs.reduce((a, z) => a + z.secs, 0) * 1000, zones: zs },
    };
  }
}

function registerGarmentsRaw(sku, qty, storeId, kind, at, ref) {
  const p = product(sku); const out = [];
  for (let i = 0; i < qty; i++) {
    const num = alloc('serial'); const serial = 'S-' + String(num).padStart(7, '0');
    const inStock = kind === 'opening_stock';
    const g = {
      s: serial, n: num, e: sgtin96(S.config.prefix, p.ref, alloc('epc')), k: sku,
      st: inStock ? 'in_stock' : 'in_transit', at: inStock ? storeId : null, to: inStock ? null : storeId,
      b: null, z: rnd(zonesOf(storeId).length || 1), ph: 'ok',
    };
    putGarment(g); out.push(serial);
    ledgerRaw({ at, k: kind, s: serial, f: null, t: g.st, st: storeId, by: 'p1', ref: ref || null });
  }
  return out;
}

function ledgerRaw(e) {
  const i = S.config.seq.ledger = (S.config.seq.ledger || 0) + 1;
  const k = 'L' + Math.floor((i - 1) / LCHUNK);
  const row = { i, ap: null, n: null, ...e };
  (S.ledgerChunks[k] ||= []).push(row); S.ledger.push(row);
}

/** Removes everything, in storage and in memory. */
export async function eraseAll() {
  const w = [];
  for (const k of Object.keys(S.chunks)) w.push(S.store.del('garments/' + k));
  for (const k of Object.keys(S.ledgerChunks)) w.push(S.store.del('ledger/' + k));
  for (const col of ['counts', 'inbound', 'approvals']) for (const id of Object.keys(S[col])) w.push(S.store.del(col + '/' + id));
  await Promise.all(w);
  await S.store.del('app/config');
}
