/* Garments, lookups, roles and the one function that changes a garment's status. */
import { S, UI, MoveError, CHUNK, LCHUNK, putMany, saveConfig, saveGarments } from './store.js';
import { T, STATUS, KIND } from './rules.js';
import { sgtin96 } from './sgtin.js';
import { rnd, normEpc, normSerial } from './format.js';

/* ---------- lookups ---------- */
export const product = (sku) => S.config.products.find((p) => p.sku === sku);
export const storeById = (id) => S.config.stores.find((s) => s.id === id);
export const zonesOf = (id) => S.config.zones[id] || [];
export const person = (id) => S.config.people.find((p) => p.id === id) || { name: 'Someone', role: 'viewer', initials: '?', stores: [] };
export const pname = (id) => (id ? person(id).name : '–');
export const gname = (g) => { const p = product(g.k); return p ? `${p.name} · ${p.colour} · ${p.size}` : g.k; };
export const roleLabel = (p) => (p.role === 'owner' ? 'Owner · all stores' : `${p.role[0].toUpperCase() + p.role.slice(1)} · ${p.stores.map((s) => storeById(s)?.name).join(', ')}`);
export const serialOfEpc = (e) => S.byEpc.get(e) || null;

/* ---------- roles ---------- */
export const myStores = () => (person(UI.me).role === 'owner' ? S.config.stores : S.config.stores.filter((s) => person(UI.me).stores.includes(s.id)));
export const currentStore = () => (storeById(UI.storeId) ? UI.storeId : myStores()[0]?.id);
export function roleIn(storeId) { const me = person(UI.me); if (me.role === 'owner') return 'owner'; return me.stores.includes(storeId) ? me.role : null; }
export const canManage = (storeId) => ['owner', 'manager'].includes(roleIn(storeId));
export const canWork = (storeId) => ['owner', 'manager', 'staff'].includes(roleIn(storeId)) && !S.readOnly;

/** What a scan or typed code refers to: a garment, a product code, an unknown tag, or nothing. */
export function identify(code) {
  const c = String(code || '').trim(); if (!c) return { type: 'none' };
  const ser = normSerial(c); if (ser && S.g.has(ser)) return { type: 'garment', g: S.g.get(ser) };
  const e = normEpc(c);
  if (e) {
    if (S.byEpc.has(e)) return { type: 'garment', g: S.g.get(S.byEpc.get(e)) };
    if (S.retired.has(e)) return { type: 'retired', serial: S.retired.get(e) };
    return { type: 'unknown', epc: e };
  }
  const sku = c.toUpperCase(); if (product(sku)) return { type: 'product', p: product(sku) };
  return { type: 'none' };
}
/** For scans that move a garment: refuses retired tags, unknown tags and anything that isn't a garment. */
export function scanGarment(code) {
  const r = identify(code);
  if (r.type === 'garment') return r.g;
  if (r.type === 'retired') throw new MoveError(`This tag was retired and replaced. Use serial ${r.serial} or the garment's new tag.`);
  if (r.type === 'unknown') throw new MoveError("That tag isn't registered.");
  throw new MoveError(`Nothing matches "${code}".`);
}

/* ---------- writes ---------- */
export function alloc(kind, n = 1) { const seq = S.config.seq; const start = (seq[kind] || 0) + 1; seq[kind] = start + n - 1; return start; }
export function putGarment(g) {
  const c = 'c' + Math.floor((g.n - 1) / CHUNK);
  (S.chunks[c] ||= []).push(g); S.g.set(g.s, g); S.byEpc.set(g.e, g.s);
}
/** Appends movement rows to the ledger, which is never edited or deleted. */
export function appendLedger(entries) {
  const touched = new Set();
  for (const e of entries) {
    const i = S.config.seq.ledger = (S.config.seq.ledger || 0) + 1;
    const k = 'L' + Math.floor((i - 1) / LCHUNK);
    (S.ledgerChunks[k] ||= []).push({ i, ...e }); touched.add(k); S.ledger.push({ i, ...e });
  }
  return putMany([...touched].map((k) => ['ledger/' + k, { items: S.ledgerChunks[k] }]));
}

/** The only place a garment's status changes. Checks every garment first, then applies all or nothing. */
export function applyMove(serials, kind, ctx = {}) {
  const rule = T[kind]; const bad = [];
  for (const s of serials) {
    const g = S.g.get(s);
    if (!g) bad.push(`${s} not found`);
    else if (!rule[0].includes(g.st)) bad.push(`${s} is ${STATUS[g.st][0].toLowerCase()}`);
  }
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

/** Creates garments with new serials and tag numbers (or the supplied tag numbers).
 *  kind 'opening_stock': in stock at the store. kind 'registered': in transit from the supplier to the store. */
export function registerGarments(sku, qty, { store, kind, by, ref, epcs }) {
  const p = product(sku); if (!p) throw new MoveError(`Unknown SKU ${sku}`);
  const n = epcs ? epcs.length : qty;
  const s0 = alloc('serial', n), e0 = epcs ? 0 : alloc('epc', n);
  const at = new Date().toISOString(); const out = []; const entries = [];
  for (let i = 0; i < n; i++) {
    const num = s0 + i; const serial = 'S-' + String(num).padStart(7, '0');
    const inStock = kind === 'opening_stock';
    const g = {
      s: serial, n: num, e: epcs ? epcs[i] : sgtin96(S.config.prefix, p.ref, e0 + i), k: sku,
      st: inStock ? 'in_stock' : 'in_transit', at: inStock ? store : null, to: inStock ? null : store,
      b: null, z: rnd(zonesOf(store).length || 1), ph: 'ok',
    };
    putGarment(g); out.push(serial);
    entries.push({ at, k: kind, s: serial, f: null, t: g.st, st: store, by, ap: null, ref: ref || null, n: null });
  }
  return { serials: out, done: Promise.all([saveGarments(out), appendLedger(entries), saveConfig()]) };
}

/** Gives a garment a new tag number and retires the old one for good. */
export async function retagGarment(serial, reason) {
  const g = S.g.get(serial); const p = product(g.k);
  const newEpc = sgtin96(S.config.prefix, p.ref, alloc('epc'));
  await applyMove([serial], 'retag', { by: UI.me, newEpc, note: reason });
  g.ph = 'ok'; await saveGarments([serial]);
  return newEpc;
}
