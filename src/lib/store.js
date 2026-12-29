import { useSyncExternalStore } from 'react';
import { isSupabaseConfigured, getSupabaseClient } from './supabase.js';

/** All app data, kept in memory and mirrored to storage. Components read it and re-render on notify(). */
export const S = { store: null, ready: false, seen: new Set(), config: null, chunks: {}, g: new Map(), byEpc: new Map(), retired: new Map(), ledgerChunks: {}, ledger: [], counts: {}, inbound: {}, approvals: {}, readOnly: false, authEmail: null };
export const COLS = ['app', 'garments', 'ledger', 'counts', 'inbound', 'approvals'];
export const CHUNK = 500, LCHUNK = 700;

let version = 0; const listeners = new Set();
export function notify() { version++; listeners.forEach((l) => l()); }
export const subscribeData = (l) => { listeners.add(l); return () => listeners.delete(l); };
/** Re-renders the calling component whenever data changes. */
export const useData = () => useSyncExternalStore(subscribeData, () => version);

export const events = { onWriteError: (e) => console.error(e) };

/* ---------- storage adapters ---------- */
export function LocalStore() {
  let ls = null; try { ls = window.localStorage; ls.setItem('sc:probe', '1'); ls.removeItem('sc:probe'); } catch { ls = null; }
  const mem = new Map(); const subs = {};
  const keys = () => (ls ? Object.keys(ls).filter((k) => k.startsWith('sc:d:')) : [...mem.keys()]);
  const get = (k) => { const v = ls ? ls.getItem(k) : mem.get(k); return v ? JSON.parse(v) : null; };
  const emit = (col) => { const pre = 'sc:d:' + col + '/'; const docs = keys().filter((k) => k.startsWith(pre)).map((k) => ({ id: k.slice(pre.length), data: get(k) })); (subs[col] || []).forEach((cb) => cb(docs)); };
  return {
    mode: ls ? 'local' : 'memory',
    subscribe(col, cb) { (subs[col] ||= []).push(cb); setTimeout(() => emit(col), 0); },
    async set(path, data) { const k = 'sc:d:' + path; const v = JSON.stringify(data); if (ls) ls.setItem(k, v); else mem.set(k, v); emit(path.split('/')[0]); },
    async del(path) { const k = 'sc:d:' + path; if (ls) ls.removeItem(k); else mem.delete(k); emit(path.split('/')[0]); },
  };
}
/** The Claude artifact's shared database. One write at a time per document; later writes replace queued ones. */
export function ClaudeStore(db) {
  const chains = new Map(); const latest = new Map();
  return {
    mode: 'shared',
    subscribe(col, cb, onErr) { db.collection(col).onSnapshot((snap) => cb(snap.docs.map((d) => ({ id: d.id, data: d.data() })).filter((d) => d.data)), (e) => onErr && onErr(e)); },
    set(path, data) {
      latest.set(path, data);
      const run = (chains.get(path) || Promise.resolve()).then(async () => { if (!latest.has(path)) return; const d = latest.get(path); latest.delete(path); await db.doc(path).set(d); });
      const safe = run.catch((e) => events.onWriteError(e));
      chains.set(path, safe); return safe;
    },
    async del(path) { await (chains.get(path) || Promise.resolve()); try { await db.doc(path).delete(); } catch (e) { events.onWriteError(e); } },
  };
}

/* ---------- reading snapshots ---------- */
export function rebuildGarments() {
  S.g = new Map(); S.byEpc = new Map(); S.retired = new Map();
  for (const items of Object.values(S.chunks)) for (const g of items) { S.g.set(g.s, g); S.byEpc.set(g.e, g.s); for (const r of g.r || []) S.retired.set(r, g.s); }
}
/** Paths with a local write in flight. Incoming snapshots don't overwrite them, so local changes win until saved. */
const PENDING = new Map();
const pend = (col, id) => PENDING.has(col + '/' + id);
function merged(col, docs, current, pick) {
  const next = {}; for (const d of docs) next[d.id] = pend(col, d.id) && current[d.id] !== undefined ? current[d.id] : pick(d.data);
  for (const id of Object.keys(current)) if (!(id in next) && pend(col, id)) next[id] = current[id];
  return next;
}
export function onCollection(col, docs) {
  if (col === 'app' && !pend('app', 'config')) S.config = (docs.find((d) => d.id === 'config') || {}).data || null;
  if (col === 'garments') { S.chunks = merged(col, docs, S.chunks, (d) => d.items || []); rebuildGarments(); }
  if (col === 'ledger') { S.ledgerChunks = merged(col, docs, S.ledgerChunks, (d) => d.items || []); S.ledger = Object.keys(S.ledgerChunks).sort((a, b) => +a.slice(1) - +b.slice(1)).flatMap((k) => S.ledgerChunks[k]); }
  if (['counts', 'inbound', 'approvals'].includes(col)) S[col] = merged(col, docs, S[col], (d) => d);
  S.seen.add(col);
  if (!S.ready && COLS.every((c) => S.seen.has(c))) S.ready = true;
  notify();
}
/** Supabase PostgreSQL store with live Realtime sync across CX1000, PC, and Vercel. */
export function SupabaseStore(client, table = 'rfid_docs') {
  const chains = new Map();
  const latest = new Map();
  const cache = new Map();
  const splitPath = (path) => {
    const i = path.indexOf('/');
    return [path.slice(0, i), path.slice(i + 1)];
  };
  const emit = (col, cb) => {
    const m = cache.get(col) || new Map();
    cb([...m.entries()].map(([id, data]) => ({ id, data })));
  };
  const channels = [];
  return {
    mode: 'supabase',
    subscribe(col, cb, onErr) {
      if (!cache.has(col)) cache.set(col, new Map());
      // Initial load
      client.from(table).select('id,data').eq('col', col).then(({ data, error }) => {
        if (error) { onErr?.(error); cb([]); return; }
        const m = new Map();
        for (const row of data || []) if (row.data) m.set(row.id, row.data);
        cache.set(col, m);
        emit(col, cb);
      }, (e) => { onErr?.(e); cb([]); });
      // Live changes from other devices
      const ch = client
        .channel(`rfid_docs:${col}`)
        .on('postgres_changes', { event: '*', schema: 'public', table, filter: `col=eq.${col}` }, (payload) => {
          const m = cache.get(col) || new Map();
          if (payload.eventType === 'DELETE') {
            if (payload.old?.id) m.delete(payload.old.id);
          } else if (payload.new?.id && payload.new.data) {
            m.set(payload.new.id, payload.new.data);
          }
          cache.set(col, m);
          emit(col, cb);
        })
        .subscribe();
      channels.push(ch);
    },
    disconnect() {
      channels.forEach((ch) => { try { client.removeChannel(ch); } catch { /* noop */ } });
      channels.length = 0;
    },
    set(path, data) {
      latest.set(path, data);
      const run = (chains.get(path) || Promise.resolve()).then(async () => {
        if (!latest.has(path)) return;
        const d = latest.get(path);
        latest.delete(path);
        const [col, id] = splitPath(path);
        const m = cache.get(col) || new Map();
        m.set(id, d);
        cache.set(col, m);
        const { error } = await client.from(table).upsert({ col, id, data: d }, { onConflict: 'col,id' });
        if (error) throw error;
      });
      const safe = run.catch((e) => events.onWriteError(e));
      chains.set(path, safe);
      return safe;
    },
    async del(path) {
      await (chains.get(path) || Promise.resolve());
      const [col, id] = splitPath(path);
      const m = cache.get(col);
      if (m) m.delete(id);
      try {
        const { error } = await client.from(table).delete().eq('col', col).eq('id', id);
        if (error) throw error;
      } catch (e) {
        events.onWriteError(e);
      }
    },
  };
}
/** Connects to storage: Supabase (if configured), Claude artifact DB, or browser localStorage. */
export async function connect(adapter) {
  let store = adapter;
  if (!store && isSupabaseConfigured()) {
    try {
      const client = await getSupabaseClient();
      if (client) store = SupabaseStore(client);
    } catch (e) {
      console.warn('Supabase init failed, falling back to LocalStore:', e);
    }
  }
  if (!store) {
    let db = null;
    try { if (typeof window !== 'undefined' && window.claude && window.claude.use) db = await window.claude.use('db'); } catch (e) { console.warn(e); }
    store = db ? ClaudeStore(db) : LocalStore();
  }
  S.store = store;
  COLS.forEach((col) => store.subscribe(col, (docs) => onCollection(col, docs), (e) => events.onWriteError(e)));
  return store;
}
export function disconnect() {
  try { S.store?.disconnect?.(); } catch { /* noop */ }
  S.store = null;
  S.ready = false;
  S.seen = new Set();
  S.authEmail = null;
  resetMemory();
  notify();
}
export function resetMemory() { S.config = null; S.chunks = {}; S.ledgerChunks = {}; S.ledger = []; S.counts = {}; S.inbound = {}; S.approvals = {}; rebuildGarments(); }

/* ---------- writing ---------- */
/** Marks every path in the batch as in flight before writing any of them. */
export async function putMany(pairs) {
  pairs.forEach(([p]) => PENDING.set(p, (PENDING.get(p) || 0) + 1));
  notify();
  try { await Promise.all(pairs.map(([p, d]) => S.store.set(p, d))); }
  finally { pairs.forEach(([p]) => { const n = PENDING.get(p) - 1; if (n) PENDING.set(p, n); else PENDING.delete(p); }); notify(); }
}
export const put = (path, data) => putMany([[path, data]]);
export const saveConfig = () => put('app/config', S.config);
export const saveDoc = (col, obj) => { S[col][obj.id] = obj; return put(col + '/' + obj.id, obj); };
