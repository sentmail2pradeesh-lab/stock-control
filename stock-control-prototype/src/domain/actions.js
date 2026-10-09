/* User actions. Each one takes plain values (no DOM reads) and does the domain work.
 * Components wrap these in guard() so errors show as a toast. */
import { S, UI, MoveError, saveDoc, saveConfig, saveUi, toast, closeSheet, openSheet, notify, rebuildGarments } from './store.js';
import { applyMove, registerGarments, identify, scanGarment, product, storeById, zonesOf, canManage, retagGarment, currentStore } from './moves.js';
import { openCount, lockedStore, startCount, newScan, classify, savePass, setRes, completeCount, propose, decide, firstUndone, startReading, stopReading, abandonCount as abandonCountDoc } from './counts.js';
import { setupBusiness, addProducts, eraseAll } from './seed.js';
import { normEpc, ymd, rid, parseCsv, toCsv, rnd, initials } from './format.js';
import { STATUS } from './rules.js';
import { offerFile } from './files.js';

export const go = (route) => { if (globalThis.location) globalThis.location.hash = '#/' + route; };

/* ---------- who is using the app, and which store ---------- */
export function switchUser(id) { UI.me = id; UI.sheet = null; UI.storeId = currentStore(); saveUi(); notify(); }
export function switchStore(id) { UI.storeId = id; UI.cart = []; UI.tr = { dest: '', items: [] }; saveUi(); notify(); }

/* ---------- setup ---------- */
export async function setup({ business, prefix, stores, zonesText, ownerName, withDemo }) {
  if (!/^\d{6,12}$/.test(prefix)) throw new MoveError('The GS1 prefix must be 6 to 12 digits.');
  const list = stores.filter((s) => s.name && s.code);
  if (!list.length) throw new MoveError('Add at least one store.');
  if (new Set(list.map((s) => s.code.toUpperCase())).size !== list.length) throw new MoveError('Store codes must be different.');
  if (!zonesText.trim()) throw new MoveError('Add at least one zone.');
  toast('Setting up…');
  await setupBusiness({ business: business || 'My business', prefix, stores: list, zonesText, ownerName: ownerName || 'Owner' }, withDemo);
  UI.me = 'p1'; UI.storeId = S.config.stores[0].id; saveUi();
  go('overview');
}

/* ---------- scanning into a list (bill, transfer) ---------- */
/** Adds a scanned garment to a list. Product codes are accepted only when exactly one piece matches. */
export function addToList(list, code, sid, want, wantLabel) {
  const r = identify(code);
  if (r.type === 'product') {
    const n = [...S.g.values()].filter((g) => g.k === r.p.sku && g.st === want && g.at === sid);
    if (n.length !== 1) throw new MoveError(`${r.p.sku} is a product code shared by ${n.length} pieces here. Scan the serial or read the tag so the exact garment is used.`);
    return addToList(list, n[0].s, sid, want, wantLabel);
  }
  const g = scanGarment(code);
  if (g.st !== want || g.at !== sid) throw new MoveError(`${g.s} is ${STATUS[g.st][0].toLowerCase()}${g.at ? ' at ' + storeById(g.at).name : ''}, not ${wantLabel}.`);
  if (list.includes(g.s)) throw new MoveError(`${g.s} is already on the list.`);
  list.push(g.s);
}
const inStockHere = (sid) => [...S.g.values()].filter((g) => g.at === sid && g.st === 'in_stock');

/* ---------- stock movements: sale ---------- */
export const billAdd = (code) => { UI.lastBill = null; addToList(UI.cart, code, currentStore(), 'in_stock', 'in stock here'); };
export function billRandom() {
  const gs = inStockHere(currentStore()).filter((g) => !UI.cart.includes(g.s));
  if (gs.length) { UI.cart.push(gs[rnd(gs.length)].s); UI.lastBill = null; notify(); }
}
export function billRemove(serial) { UI.cart = UI.cart.filter((s) => s !== serial); notify(); }
export async function billDone() {
  const sid = currentStore();
  if (lockedStore(sid)) throw new MoveError('Billing is paused during the count.');
  const bill = 'B-' + ymd().d + '-' + rid();
  await applyMove(UI.cart, 'sale', { by: UI.me, bill, ref: bill });
  UI.cart = []; UI.lastBill = bill;
}

/* ---------- stock movements: return ---------- */
export function retFind(code) {
  const g = scanGarment(code);
  if (g.st !== 'sold') throw new MoveError(`${g.s} is ${STATUS[g.st][0].toLowerCase()}, so it can't be returned.`);
  UI.ret = g.s;
  notify();
}
export function retRandom() {
  const gs = [...S.g.values()].filter((g) => g.st === 'sold');
  if (gs.length) { UI.ret = gs[rnd(gs.length)].s; notify(); }
}
export async function retReceive() {
  await applyMove([UI.ret], 'return_received', { by: UI.me, store: currentStore(), ref: S.g.get(UI.ret).b });
  UI.ret = null;
  toast('Return received. Inspect it below.');
}
/** Inspection of a returned garment: restock it, or write it off as not saleable. */
export async function inspect(serial, saleable) {
  const g = S.g.get(serial);
  if (saleable) { g.z = rnd(zonesOf(currentStore()).length); g.ph = 'ok'; }
  await applyMove([serial], saleable ? 'return_restocked' : 'return_rejected', { by: UI.me, ref: g.b, note: saleable ? 'Inspected: saleable' : 'Inspected: not saleable' });
  toast(saleable ? 'Back in stock' : 'Written off as not saleable');
}

/* ---------- stock movements: transfer ---------- */
export const trAdd = (code) => { UI.trDone = null; addToList(UI.tr.items, code, currentStore(), 'in_stock', 'in stock here'); };
export function trRandom() {
  const gs = inStockHere(currentStore()).filter((g) => !UI.tr.items.includes(g.s));
  if (gs.length) { UI.tr.items.push(gs[rnd(gs.length)].s); UI.trDone = null; notify(); }
}
export function trRemove(serial) { UI.tr.items = UI.tr.items.filter((s) => s !== serial); notify(); }
export async function trGo() {
  const sid = currentStore();
  if (lockedStore(sid)) throw new MoveError('Transfers are paused during the count.');
  const id = 'TRF-' + ymd().d + '-' + rid();
  await applyMove(UI.tr.items, 'transfer_out', { by: UI.me, dest: UI.tr.dest, ref: id });
  await saveDoc('inbound', { id, kind: 'transfer', source: storeById(sid).name, from: sid, to: UI.tr.dest, status: 'open', lines: [...UI.tr.items], reads: [], res: {}, by: UI.me, createdAt: new Date().toISOString() });
  UI.tr.items = []; UI.trDone = id;
}

/* ---------- stock movements: tag replacement ---------- */
export function rtFind(code) {
  const g = scanGarment(code);
  UI.retag = { s: g.s }; notify();
}
export async function rtGo(reason) {
  UI.retag.newEpc = await retagGarment(UI.retag.s, reason);
  toast('Tag replaced');
}

/* ---------- opening stock (first tagging of a store) ---------- */
export function opRead(handCount) {
  const h = Number(handCount);
  if (!h) return toast('Enter your hand count first.');
  UI.op.hand = String(h); UI.op.read = Math.random() < 0.85 ? h : h - 1; notify();
}
export async function opGo() {
  const o = UI.op;
  const r = registerGarments(o.sku, o.read, { store: currentStore(), kind: 'opening_stock', by: UI.me, ref: 'OPN-' + ymd().d });
  await r.done;
  toast(`${o.read} garments registered`);
  UI.op = { sku: o.sku, hand: '', read: null };
}

/* ---------- garments: register a delivery ---------- */
const EPC_LINE = /^[0-9A-F]{24}$/;
/** Lines are "SKU, quantity" or "SKU, EPC" (a supplier pre-encoded tag). */
export async function registerDelivery({ to, source, lines: text }) {
  const rows = text.split('\n').map((l) => l.split(',').map((x) => x.trim())).filter((l) => l[0]);
  if (!rows.length) throw new MoveError('Add at least one line, for example "KUR1-IND-M, 12".');
  const parsed = rows.map(([sku, b = '1']) => {
    const e = normEpc(b);
    if (b && EPC_LINE.test(e) && b.replace(/[\s-]/g, '').length >= 24) return { sku: sku.toUpperCase(), epc: e };
    return { sku: sku.toUpperCase(), qty: parseInt(b, 10) || 0 };
  });
  const seen = new Set();
  for (const l of parsed) {
    if (!product(l.sku)) throw new MoveError(`Unknown SKU ${l.sku}. Add it to the catalogue first.`);
    if (l.epc) {
      if (S.byEpc.has(l.epc) || S.retired.has(l.epc) || seen.has(l.epc)) throw new MoveError(`Tag ${l.epc} is already in use. Each garment needs its own tag.`);
      seen.add(l.epc);
    } else if (!(l.qty > 0 && l.qty <= 500)) throw new MoveError(`Check the quantity for ${l.sku}: 1 to 500 per line.`);
  }
  const total = parsed.reduce((a, l) => a + (l.epc ? 1 : l.qty), 0);
  if (total > 3000) throw new MoveError('Register at most 3,000 garments per delivery.');
  const id = 'DLV-' + ymd().d + '-' + rid();
  const doc = { id, kind: 'delivery', source: source || 'Supplier', from: null, to, status: 'open', lines: [], reads: [], res: {}, by: UI.me, createdAt: new Date().toISOString() };
  for (const l of parsed) {
    const r = registerGarments(l.sku, l.epc ? 1 : l.qty, { store: to, kind: 'registered', by: UI.me, ref: id, epcs: l.epc ? [l.epc] : undefined });
    doc.lines.push(...r.serials);
    await r.done;
  }
  await saveDoc('inbound', doc);
  UI.newDoc = id;
  return id;
}
export function tagFile(docId) {
  const doc = S.inbound[docId];
  return offerFile(docId + '-tags.csv', toCsv([
    ['serial', 'epc', 'sku', 'name', 'colour', 'size', 'mrp'],
    ...doc.lines.map((s) => { const g = S.g.get(s), p = product(g.k); return [g.s, g.e, g.k, p.name, p.colour, p.size, p.mrp / 100]; }),
  ]));
}

/* ---------- receiving: carton outcomes ---------- */
export const pendingLines = (d) => d.lines.filter((s) => { const g = S.g.get(s); return g && g.st === 'in_transit' && g.to === d.to; });

/** Matches a carton's reads against its list. Shortages, unknown and duplicate tags each need a decision. */
export function classifyCarton(d) {
  const lines = pendingLines(d);
  const reads = new Set(d.reads);
  const lineEpc = new Set(lines.map((s) => S.g.get(s).e));
  const matched = lines.filter((s) => reads.has(S.g.get(s).e));
  const short = lines.filter((s) => !reads.has(S.g.get(s).e));
  const unknown = [], dup = [];
  for (const e of reads) {
    if (lineEpc.has(e)) continue;
    if (S.byEpc.has(e)) dup.push(e);
    else unknown.push(e);
  }
  const undecided = short.filter((s) => !d.res[s]).length + unknown.filter((e) => !d.res[e]).length + dup.filter((e) => !d.res[e]).length;
  return { lines, matched, short, unknown, dup, scanned: d.reads.length > 0, undecided };
}

export async function cartonScan(id) {
  const doc = S.inbound[id];
  const tags = pendingLines(doc).map((s) => S.g.get(s)).filter((g) => g.ph === 'ok' && !g.stay && Math.random() < 0.995).map((g) => g.e);
  doc.reads = [...tags, ...((S.config.sim.carton[doc.id] || {}).unknown || [])];
  await saveDoc('inbound', doc);
}
/** Shortage outcome: found, await (supplier), cancel (short-shipped) or lost. Unknown tags: notours. */
export async function recvRes(docId, key, value) { const doc = S.inbound[docId]; doc.res[key] = value; await saveDoc('inbound', doc); }
/** Unknown tag: register it as a new garment on this carton. */
export async function recvReg(docId, epc, sku) {
  const doc = S.inbound[docId];
  const r = registerGarments(sku, null, { store: doc.to, kind: 'registered', by: UI.me, ref: docId, epcs: [epc] });
  doc.lines.push(r.serials[0]); doc.res[epc] = 'reg:' + sku;
  await r.done;
  await saveDoc('inbound', doc);
}
/** Duplicate tag (already on another garment): issue this garment a new tag and receive it in its place. */
export async function recvRetag(docId, epc, sku) {
  const doc = S.inbound[docId];
  const r = registerGarments(sku, 1, { store: doc.to, kind: 'registered', by: UI.me, ref: docId });
  const serial = r.serials[0]; const newEpc = S.g.get(serial).e;
  doc.lines.push(serial); doc.reads = [...doc.reads, newEpc]; doc.res[epc] = 'retag:' + sku;
  await r.done;
  await saveDoc('inbound', doc);
  toast('Replacement tag issued. Attach it to the garment.');
}
export async function recvAccept(docId) {
  const doc = S.inbound[docId];
  if (!canManage(doc.to)) throw new MoveError('Accepting needs a manager.');
  if (lockedStore(doc.to)) throw new MoveError('Receiving is paused while the count is running.');
  const c = classifyCarton(doc);
  if (!c.scanned) throw new MoveError('Scan the carton before accepting it.');
  if (c.undecided) throw new MoveError(`${c.undecided} item(s) still need a decision before the stock can be accepted.`);
  const res = doc.res;
  const take = c.matched.concat(c.short.filter((s) => res[s] === 'found'));
  const cancel = c.short.filter((s) => res[s] === 'cancel');
  const lost = c.short.filter((s) => res[s] === 'lost');
  const awaiting = c.short.filter((s) => res[s] === 'await');
  take.forEach((s) => { const g = S.g.get(s); g.z = rnd(zonesOf(doc.to).length); g.ph = 'ok'; });
  if (take.length) await applyMove(take, 'received', { by: UI.me, store: doc.to, dest: null, ref: doc.id });
  if (cancel.length) await applyMove(cancel, 'short_cancel', { by: UI.me, ap: UI.me, ref: doc.id, note: 'Short shipped. Supplier claim raised' });
  if (lost.length) await applyMove(lost, 'write_off', { by: UI.me, ap: UI.me, ref: doc.id, note: 'Missing in transit' });
  Object.assign(doc, {
    status: 'accepted', acceptedBy: UI.me, acceptedAt: new Date().toISOString(),
    summary: { received: take.length, awaiting: awaiting.length, cancelled: cancel.length, lost: lost.length },
  });
  await saveDoc('inbound', doc);
  toast(`${take.length} garments in stock${awaiting.length ? `, ${awaiting.length} awaiting the supplier` : ''}`);
}

/* ---------- morning count ---------- */
export async function countStart(lock) {
  const c = await startCount(currentStore(), lock);
  UI.scan = newScan(c, 0, 'zone');
}
export function pickZone(zone) {
  if (UI.scan.got.size) return toast('Save or discard this pass first.');
  UI.scan.zone = +zone; notify();
}
export function scanStart() { startReading(UI.scan); notify(); }
export function scanStop() { stopReading(UI.scan); notify(); }
/** Reads typed or pasted in, or loaded from a CSV file. */
export function scanPaste(text) {
  const codes = text.split(/[\s,;]+/).map(normEpc).filter(Boolean);
  codes.forEach((e) => UI.scan.got.set(e, (UI.scan.got.get(e) || 0) + 1));
  toast(`${codes.length} reads added`); notify();
}
export function scanDiscard() { UI.scan.got = new Map(); UI.scan.ms = 0; notify(); }
export function scanCancel() { clearInterval(UI.scan?.timer); UI.scan = null; notify(); }
export async function scanSave() {
  const sc = UI.scan; const c = S.counts[sc.c];
  await savePass(c, sc.zone, sc.kind, sc.power, [...sc.got].map(([e, n]) => ({ e, c: n })), sc.ms);
  if (sc.kind === 'rescan') { const before = classify(c); UI.scan = null; toast(`Rescan saved. ${before.nd.length} still not detected.`); return; }
  const next = firstUndone(c);
  const done = new Set(c.passes.filter((p) => p.kind === 'zone').map((p) => p.zone));
  UI.scan = newScan(c, done.has(next) ? sc.zone : next, 'zone');
  toast('Zone saved');
}
export async function scanFinish() {
  const c = S.counts[UI.scan.c];
  c.status = 'review'; UI.scan = null;
  await saveDoc('counts', c);
}
export function rescanZone(zone) {
  const c = openCount(currentStore());
  UI.scan = newScan(c, +zone, 'rescan'); closeSheet();
}
export const tab = (t) => { UI.tab = t; notify(); };
export const searchTagFor = (serial) => openSheet({ kind: 'tagSearch', serial, countId: openCount(currentStore()).id });
/** Tag search outcome: the tag was found, or nothing was heard. */
export async function recordSearch(serial, countId, outcome) {
  closeSheet();
  await setRes(S.counts[countId], serial, outcome === 'found' ? 'found_search' : 'nosignal');
  toast(outcome === 'found' ? 'Marked as found' : 'Recorded: no signal');
}
/** Visual check on the shelf: found with a damaged tag, or not on the shelf at all. */
export async function visualCheck(serial, outcome) {
  const c = openCount(currentStore());
  await setRes(c, serial, outcome === 'damaged' ? 'visual_damaged' : 'visual_absent');
}
export async function replaceInCount(serial) {
  const c = openCount(currentStore());
  await retagGarment(serial, 'Found during count, tag damaged');
  await setRes(c, serial, 'tag_replaced');
  toast('Tag replaced. Attach the new tag before putting it back.');
}
export async function propWO(serial, reason) {
  const c = openCount(currentStore());
  await propose('write_off', c.store, serial, { reason }, c.id);
  toast(canManage(c.store) ? 'Written off' : 'Sent for approval');
}
export async function keepOpen(serial) { await setRes(openCount(currentStore()), serial, 'followup'); }
export async function propReg(epc, sku) {
  const c = openCount(currentStore());
  await propose('register_unknown', c.store, epc, { sku }, c.id);
  toast(canManage(c.store) ? 'Registered' : 'Sent for approval');
}
/** Marks an unknown or retired tag as removed from the store. */
export async function tagRemoved(epc) {
  const c = openCount(currentStore());
  S.config.sim.unknown[c.store] = (S.config.sim.unknown[c.store] || []).filter((u) => u.e !== epc);
  await saveConfig();
  await setRes(c, epc, 'removed');
}
export async function recvNow(serial) {
  const c = openCount(currentStore());
  await applyMove([serial], 'received', { by: UI.me, store: c.store, dest: null, ref: c.id, note: 'Read during count' });
  await setRes(c, serial, 'received');
}
export async function propTC(serial) {
  const c = openCount(currentStore());
  await propose('transfer_correction', c.store, serial, { reason: 'Read here during count' }, c.id);
  toast(canManage(c.store) ? 'Corrected' : 'Sent for approval');
}
/** A sold garment came back: receive it as a return at this store. */
export async function returnNow(serial) {
  const c = openCount(currentStore());
  await applyMove([serial], 'return_received', { by: UI.me, store: c.store, ref: S.g.get(serial).b });
  await setRes(c, serial, 'received');
}
/** A returned garment found in the count: restock it or mark it not saleable. */
export async function inspectNow(serial, saleable) {
  const c = openCount(currentStore());
  await inspect(serial, saleable);
  await setRes(c, serial, saleable ? 'restocked' : 'nonsaleable');
}
/** A written-off garment was read on the floor: reinstate it, with approval. */
export async function reinstateProposal(serial) {
  const c = openCount(currentStore());
  await propose('reinstate', c.store, serial, { reason: 'Read on the floor during count' }, c.id);
  toast(canManage(c.store) ? 'Reinstated' : 'Sent for approval');
}
export async function followUp(serial) { await setRes(openCount(currentStore()), serial, 'followup'); }
export async function abandonCount() {
  const c = openCount(currentStore());
  await abandonCountDoc(c);
}
export async function countDone() {
  const c = openCount(currentStore());
  if (classify(c).awaiting) throw new MoveError('Decide the items waiting for approval first.');
  const done = await completeCount(c);
  go('reports/' + done.id);
}
export const decideApproval = (id, ok) => decide(id, !!ok).then(() => toast(ok ? 'Approved' : 'Rejected'));

/* ---------- catalogue ---------- */
export function checkProduct(r, seen) {
  const errs = []; r.sku = (r.sku || '').trim().toUpperCase();
  if (!r.sku) errs.push('SKU is missing');
  if (!r.name) errs.push('name is missing');
  if (!r.category) errs.push('category is missing');
  if (!(+r.mrp > 0)) errs.push('MRP must be above zero');
  if (seen && seen.has(r.sku)) errs.push('SKU appears twice in the file');
  seen && seen.add(r.sku);
  const ex = product(r.sku);
  const existing = S.config.products.find((p) => p.category.toLowerCase() === (r.category || '').trim().toLowerCase());
  if (existing) r.category = existing.category;
  if (ex) {
    const same = ex.name === r.name && ex.category === r.category && ex.mrp === Math.round(+r.mrp * 100) && ex.colour === (r.colour || '') && ex.size === (r.size || '');
    return same ? { skip: true } : { errs: ['already exists with different details; edit it instead'] };
  }
  return { errs };
}
export async function addOneProduct(r) {
  const c = checkProduct(r);
  if (c.skip || c.errs.length) throw new MoveError(c.skip ? 'That product already exists.' : 'Fix: ' + c.errs.join(', '));
  addProducts([r]); await saveConfig();
  closeSheet(); toast('Product added');
}
/** Parses and checks a CSV file. Nothing is saved until the whole file is clean. */
export function checkCsv(text) {
  const rows = parseCsv(text); const head = (rows.shift() || []).map((h) => h.trim().toLowerCase().replace('style_code', 'style'));
  const out = { text, ok: [], skip: 0, errors: [] }; const seen = new Set();
  if (!['sku', 'name', 'category', 'mrp'].every((h) => head.includes(h))) out.errors.push({ row: 1, msg: 'The header must include sku, name, category and mrp.' });
  else rows.forEach((r, i) => {
    const o = {}; head.forEach((h, j) => (o[h] = (r[j] || '').trim()));
    const c = checkProduct(o, seen);
    if (c.skip) out.skip++;
    else if (c.errs.length) out.errors.push({ row: i + 2, msg: c.errs.join(', ') });
    else out.ok.push({ ...o, style: (o.style || '').toUpperCase() });
  });
  if (rows.length > 5000) out.errors.push({ row: 0, msg: 'At most 5,000 rows per file.' });
  return out;
}
/** Product lines typed in one per line: SKU, name, category, colour, size, price in rupees. */
export function checkProductLines(text) { return checkCsv('sku,name,category,colour,size,mrp\n' + text); }
export async function importCsv(csv) {
  addProducts(csv.ok); await saveConfig();
  toast(`${csv.ok.length} products imported`);
}

/* ---------- settings ---------- */
/** whatsapp and lock are keyed by store id. */
export async function saveSettings(business, whatsapp, lock) {
  S.config.business = business || S.config.business;
  S.config.stores.forEach((s) => {
    if (whatsapp[s.id] !== undefined) s.whatsapp = whatsapp[s.id];
    if (lock[s.id] !== undefined) s.lock = !!lock[s.id];
  });
  await saveConfig(); toast('Saved');
}
export async function addPerson({ name, role, store }) {
  if (!name) throw new MoveError('Enter a name.');
  S.config.people.push({ id: 'p' + rid(8).toLowerCase(), name, initials: initials(name), role, stores: [store] });
  await saveConfig(); toast(name + ' added');
}
/** Everything the app holds, as one JSON file. */
export function backupText() {
  return JSON.stringify({
    exportedAt: new Date().toISOString(), config: S.config, garments: [...S.g.values()], ledger: S.ledger,
    counts: Object.values(S.counts), inbound: Object.values(S.inbound), approvals: Object.values(S.approvals),
  }, null, 2);
}
export function backupDownload() { return offerFile(`${S.config.business.replace(/\W+/g, '-').toLowerCase()}-backup.json`, backupText()); }
export async function eraseEverything() {
  closeSheet();
  await eraseAll();
  S.config = null; S.chunks = {}; S.ledgerChunks = {}; S.ledger = []; S.counts = {}; S.inbound = {}; S.approvals = {};
  rebuildGarments();
  go('overview');
}
