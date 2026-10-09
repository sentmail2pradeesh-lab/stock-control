/* Shared state, storage adapters and the write path.
 * `notify()` tells React to re-render. Call it after any change to S, UI or TOAST. */

export class MoveError extends Error {}
export const COLS = ['app', 'garments', 'ledger', 'counts', 'inbound', 'approvals'];
export const CHUNK = 500, LCHUNK = 700;

/* ---------- change notification (React subscribes with useSyncExternalStore) ---------- */
const listeners = new Set();
let version = 0;
export const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const getVersion = () => version;
export function notify() { version++; listeners.forEach((fn) => fn()); }

/* ---------- state ---------- */
export const S = {
  store: null, ready: false, seen: new Set(), config: null, chunks: {}, g: new Map(), byEpc: new Map(), retired: new Map(),
  ledgerChunks: {}, ledger: [], counts: {}, inbound: {}, approvals: {}, readOnly: false,
};
const readSavedUi = () => { try { return JSON.parse(globalThis.localStorage?.getItem('sc:ui') || '{}'); } catch { return {}; } };
const saved = readSavedUi();
/** UI-only state: who is signed in, which store, and transient form state. */
export const UI = {
  me: saved.me || 'p1', storeId: saved.storeId || null, cart: [], tr: { dest: '', items: [] }, trDone: null,
  scan: null, sheet: null, found: '', filters: {}, navOpen: false, lastBill: null, newDoc: null,
  retag: null, op: null, ret: null, tab: 'nd', atab: 'p', csv: null,
};
export const saveUi = () => { try { globalThis.localStorage?.setItem('sc:ui', JSON.stringify({ me: UI.me, storeId: UI.storeId })); } catch {} };

export const openSheet = (sheet) => { UI.sheet = sheet; notify(); };
export const closeSheet = () => { UI.sheet = null; notify(); };

export const TOAST = { msg: '' };
let toastTimer;
export function toast(msg) {
  TOAST.msg = msg; clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { TOAST.msg = ''; notify(); }, 3200);
  notify();
}

/** Runs a user action. Shows a toast on failure and always re-renders afterwards. */
export async function guard(fn) {
  try { await fn(); }
  catch (e) {
    if (e instanceof MoveError) toast(e.message);
    else { console.error(e); toast('Something went wrong: ' + (e.message || e)); }
  }
  notify();
}

/* ---------- storage adapters ---------- */
const probeLocalStorage = () => { try { const ls = globalThis.localStorage; ls.setItem('sc:probe', '1'); ls.removeItem('sc:probe'); return ls; } catch { return null; } };

/** Browser storage. Pass null to keep everything in memory. */
export function LocalStore(ls = probeLocalStorage()) {
  const mem = new Map(); const subs = {};
  const keys = () => (ls ? Object.keys(ls).filter((k) => k.startsWith('sc:d:')) : [...mem.keys()]);
  const get = (k) => { const v = ls ? ls.getItem(k) : mem.get(k); return v ? JSON.parse(v) : null; };
  const emit = (col) => {
    const docs = keys().filter((k) => k.startsWith('sc:d:' + col + '/')).map((k) => ({ id: k.slice(('sc:d:' + col + '/').length), data: get(k) }));
    (subs[col] || []).forEach((cb) => cb(docs));
  };
  return {
    mode: ls ? 'local' : 'memory',
    subscribe(col, cb) { (subs[col] ||= []).push(cb); setTimeout(() => emit(col), 0); },
    async set(path, data) { const k = 'sc:d:' + path; const v = JSON.stringify(data); if (ls) ls.setItem(k, v); else mem.set(k, v); emit(path.split('/')[0]); },
    async del(path) { const k = 'sc:d:' + path; if (ls) ls.removeItem(k); else mem.delete(k); emit(path.split('/')[0]); },
  };
}

/** Shared database provided by the Claude artifact host. */
export function ClaudeStore(db) {
  const chains = new Map(); const latest = new Map();
  return {
    mode: 'shared',
    subscribe(col, cb, onErr) { db.collection(col).onSnapshot((snap) => cb(snap.docs.map((d) => ({ id: d.id, data: d.data() })).filter((d) => d.data)), (e) => onErr && onErr(e)); },
    set(path, data) {
      latest.set(path, data);
      const run = (chains.get(path) || Promise.resolve()).then(async () => { if (!latest.has(path)) return; const d = latest.get(path); latest.delete(path); await db.doc(path).set(d); });
      const safe = run.catch((e) => { handleWriteError(e); });
      chains.set(path, safe); return safe;
    },
    async del(path) { await (chains.get(path) || Promise.resolve()); try { await db.doc(path).delete(); } catch (e) { handleWriteError(e); } },
  };
}

function handleWriteError(e) {
  console.error(e);
  if (e && e.code === 'invalid_argument') { S.readOnly = true; toast('You can view this demo but not change it. Ask the owner for Contributor access.'); }
  else toast('Could not save. Check your connection and try again.');
}

/** Wires every collection to the store. Snapshots arrive through onCollection. */
export function connect(store) {
  S.store = store;
  COLS.forEach((col) => store.subscribe(col, (docs) => onCollection(col, docs), (e) => { console.error(e); toast('Lost the connection to shared data. Reload the page.'); }));
}
/** Starts storage in the browser: shared database when the host provides one, otherwise local. */
export async function startStore() {
  let db = null;
  try { if (window.claude && window.claude.use) db = await window.claude.use('db'); } catch (e) { console.warn(e); }
  connect(db ? ClaudeStore(db) : LocalStore());
}

/* ---------- garment index ---------- */
/** Rebuilds the serial, tag-number and retired-tag lookups from the garment chunks. */
export function rebuildGarments() {
  S.g = new Map(); S.byEpc = new Map(); S.retired = new Map();
  for (const items of Object.values(S.chunks)) for (const g of items) { S.g.set(g.s, g); S.byEpc.set(g.e, g.s); for (const r of g.r || []) S.retired.set(r, g.s); }
}

/* ---------- incoming snapshots ---------- */
/** Paths with a local write in flight. Incoming snapshots don't overwrite them, so local changes win until saved. */
const PENDING = new Map();
const pend = (col, id) => PENDING.has(col + '/' + id);
function merged(col, docs, current, pick) {
  const next = {};
  for (const d of docs) next[d.id] = pend(col, d.id) && current[d.id] !== undefined ? current[d.id] : pick(d.data);
  for (const id of Object.keys(current)) if (!(id in next) && pend(col, id)) next[id] = current[id];
  return next;
}
export function onCollection(col, docs) {
  if (col === 'app' && !pend('app', 'config')) S.config = (docs.find((d) => d.id === 'config') || {}).data || null;
  if (col === 'garments') { S.chunks = merged(col, docs, S.chunks, (d) => d.items || []); rebuildGarments(); }
  if (col === 'ledger') {
    S.ledgerChunks = merged(col, docs, S.ledgerChunks, (d) => d.items || []);
    S.ledger = Object.keys(S.ledgerChunks).sort((a, b) => +a.slice(1) - +b.slice(1)).flatMap((k) => S.ledgerChunks[k]);
  }
  if (['counts', 'inbound', 'approvals'].includes(col)) S[col] = merged(col, docs, S[col], (d) => d);
  S.seen.add(col);
  if (!S.ready && COLS.every((c) => S.seen.has(c))) S.ready = true;
  notify();
}

/* ---------- writes ---------- */
/** Marks every path in the batch as in flight before writing any of them. */
export async function putMany(pairs) {
  pairs.forEach(([p]) => PENDING.set(p, (PENDING.get(p) || 0) + 1));
  try { await Promise.all(pairs.map(([p, d]) => S.store.set(p, d))); }
  finally { pairs.forEach(([p]) => { const n = PENDING.get(p) - 1; if (n) PENDING.set(p, n); else PENDING.delete(p); }); }
}
export const put = (path, data) => putMany([[path, data]]);
export const saveConfig = () => put('app/config', S.config);
export const saveDoc = (col, obj) => { S[col][obj.id] = obj; return put(col + '/' + obj.id, obj); };
/** Saves only the garment chunks that contain the given serials. */
export function saveGarments(serials) {
  const touched = [...new Set(serials.map((s) => 'c' + Math.floor((S.g.get(s).n - 1) / CHUNK)))];
  return putMany(touched.map((c) => ['garments/' + c, { items: S.chunks[c] }]));
}
