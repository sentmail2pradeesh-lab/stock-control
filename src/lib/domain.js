import { S, CHUNK, LCHUNK, putMany, saveConfig } from './store.js';
import { sgtin96, normEpc, normSerial, rnd } from './utils.js';

/* ---------- garment state machine ---------- */
export const T = {
  registered: [[null], 'in_transit'], opening_stock: [[null], 'in_stock'], received: [['in_transit'], 'in_stock'],
  transfer_out: [['in_stock'], 'in_transit'], sale: [['in_stock'], 'sold'], return_received: [['sold'], 'returned'],
  return_restocked: [['returned'], 'in_stock'], return_rejected: [['returned'], 'written_off'],
  write_off: [['in_stock', 'in_transit'], 'written_off'], reinstated: [['written_off'], 'in_stock'],
  transfer_correction: [['in_transit'], 'in_stock'], retag: [['in_transit', 'in_stock', 'sold', 'returned', 'written_off'], null],
};
export const STATUS = { in_stock: ['In stock', 'ok'], in_transit: ['In transit', 'info'], sold: ['Sold', 'neutral'], returned: ['Returned · inspect', 'warn'], written_off: ['Written off', 'bad'] };
export const KIND = { registered: 'Registered', opening_stock: 'Opening stock', received: 'Received', transfer_out: 'Transfer out', sale: 'Sale', return_received: 'Return received', return_restocked: 'Return restocked', return_rejected: 'Return not saleable', write_off: 'Write-off', reinstated: 'Reinstated', transfer_correction: 'Transfer correction', retag: 'Tag replaced' };
export const KINDCHIP = { sale: 'ok', received: 'ok', opening_stock: 'ok', return_restocked: 'ok', write_off: 'bad', return_rejected: 'bad', transfer_out: 'info', registered: 'info', transfer_correction: 'warn', reinstated: 'warn', return_received: 'warn', retag: 'neutral' };
export class MoveError extends Error {}

/* ---------- lookups ---------- */
export const product = (sku) => S.config.products.find((p) => p.sku === sku);
export const storeById = (id) => S.config.stores.find((s) => s.id === id);
export const zonesOf = (id) => S.config.zones[id] || [];
export const person = (id) => S.config.people.find((p) => p.id === id) || { name: 'Someone', role: 'viewer', initials: '?', stores: [] };
export const pname = (id) => (id ? person(id).name : '–');
export const gname = (g) => { const p = product(g.k); return p ? `${p.name} · ${p.colour} · ${p.size}` : g.k; };
export const garments = () => [...S.g.values()];
export function identify(code) {
  const c = String(code || '').trim(); if (!c) return { type: 'none' };
  const ser = normSerial(c); if (ser && S.g.has(ser)) return { type: 'garment', g: S.g.get(ser), by: 'serial' };
  const e = normEpc(c);
  if (e) { if (S.byEpc.has(e)) return { type: 'garment', g: S.g.get(S.byEpc.get(e)), by: 'epc' }; if (S.retired.has(e)) return { type: 'garment', g: S.g.get(S.retired.get(e)), by: 'retired' }; return { type: 'unknown', epc: e }; }
  const sku = c.toUpperCase(); if (product(sku)) return { type: 'product', p: product(sku) };
  return { type: 'none' };
}

/* ---------- roles ---------- */
export function roleIn(me, storeId) { const p = person(me); if (p.role === 'owner') return 'owner'; return p.stores.includes(storeId) ? p.role : null; }
export const canManage = (me, storeId) => ['owner', 'manager'].includes(roleIn(me, storeId)) && !S.readOnly;
export const canWork = (me, storeId) => ['owner', 'manager', 'staff'].includes(roleIn(me, storeId)) && !S.readOnly;
export const myStores = (me) => (person(me).role === 'owner' ? S.config.stores : S.config.stores.filter((s) => person(me).stores.includes(s.id)));
export const roleLabel = (p) => (p.role === 'owner' ? 'Owner · all stores' : `${p.role[0].toUpperCase() + p.role.slice(1)} · ${p.stores.map((s) => storeById(s)?.name).join(', ')}`);

/* ---------- writes ---------- */
export function saveGarments(serials) {
  const touched = [...new Set(serials.map((s) => 'c' + Math.floor((S.g.get(s).n - 1) / CHUNK)))];
  return putMany(touched.map((c) => ['garments/' + c, { items: S.chunks[c] }]));
}
export function alloc(kind, n = 1) { const seq = S.config.seq; const start = (seq[kind] || 0) + 1; seq[kind] = start + n - 1; return start; }
export function putGarment(g) { const c = 'c' + Math.floor((g.n - 1) / CHUNK); (S.chunks[c] ||= []).push(g); S.g.set(g.s, g); S.byEpc.set(g.e, g.s); }
export function ledgerRaw(e) { const i = (S.config.seq.ledger = (S.config.seq.ledger || 0) + 1); const k = 'L' + Math.floor((i - 1) / LCHUNK); const row = { i, ap: null, n: null, ...e }; (S.ledgerChunks[k] ||= []).push(row); S.ledger.push(row); return k; }
export function appendLedger(entries) { const touched = new Set(entries.map(ledgerRaw)); return putMany([...touched].map((k) => ['ledger/' + k, { items: S.ledgerChunks[k] }])); }
export const lockedStore = (storeId) => Object.values(S.counts).find((c) => c.store === storeId && c.status !== 'completed' && c.locked);

/** The only place a garment's status changes. Checks every garment first, then applies all or nothing, and logs each change. */
export function applyMove(serials, kind, ctx = {}) {
  const rule = T[kind]; const bad = [];
  for (const s of serials) { const g = S.g.get(s); if (!g) bad.push(`${s} not found`); else if (!rule[0].includes(g.st)) bad.push(`${s} is ${STATUS[g.st][0].toLowerCase()}`); }
  if (bad.length) throw new MoveError(`${KIND[kind]} not allowed: ${bad.slice(0, 3).join('; ')}${bad.length > 3 ? ` and ${bad.length - 3} more` : ''}`);
  const at = new Date().toISOString(); const entries = [];
  for (const s of serials) {
    const g = S.g.get(s); const from = g.st;
    if (rule[1]) g.st = rule[1];
    if (ctx.store !== undefined) g.at = ctx.store;
    if (ctx.dest !== undefined) g.to = ctx.dest;
    if (ctx.bill !== undefined) g.b = ctx.bill;
    if (kind === 'retag') { (g.r ||= []).push(g.e); S.retired.set(g.e, g.s); S.byEpc.delete(g.e); g.e = ctx.newEpc; S.byEpc.set(g.e, g.s); }
    entries.push({ at, k: kind, s, f: from, t: g.st, st: g.at, by: ctx.by, ap: ctx.ap || null, ref: ctx.ref || null, n: ctx.note || null });
  }
  return Promise.all([saveGarments(serials), appendLedger(entries), saveConfig()]);
}
/** kind 'opening_stock': in stock at store. kind 'registered': in transit from the supplier to store. Supplied EPCs are used as-is. */
export function registerGarments(sku, qty, { store, kind, by, ref, epcs, note }) {
  const p = product(sku); if (!p) throw new MoveError(`Unknown SKU ${sku}`);
  const n = epcs ? epcs.length : qty;
  const s0 = alloc('serial', n), e0 = epcs ? 0 : alloc('epc', n);
  const at = new Date().toISOString(); const out = []; const entries = [];
  for (let i = 0; i < n; i++) {
    const num = s0 + i; const serial = 'S-' + String(num).padStart(7, '0');
    const opening = kind === 'opening_stock';
    const g = { s: serial, n: num, e: epcs ? epcs[i] : sgtin96(S.config.prefix, p.ref, e0 + i), k: sku, st: opening ? 'in_stock' : 'in_transit', at: opening ? store : null, to: opening ? null : store, b: null, z: rnd(zonesOf(store).length || 1), ph: 'ok' };
    putGarment(g); out.push(serial);
    entries.push({ at, k: kind, s: serial, f: null, t: g.st, st: store, by, ap: null, ref: ref || null, n: note || null });
  }
  return { serials: out, done: Promise.all([saveGarments(out), appendLedger(entries), saveConfig()]) };
}
