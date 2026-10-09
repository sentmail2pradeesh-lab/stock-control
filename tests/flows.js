// Shared flow suite: run against browser storage and a simulated shared database.
import { describe, it, expect, beforeAll } from 'vitest';
import { S, connect, LocalStore } from '../src/lib/store.js';
import { identify, applyMove, registerGarments, canManage, lockedStore, garments, MoveError } from '../src/lib/domain.js';
import { setupBusiness, eraseAll } from '../src/lib/seed.js';
import { readSet, startCount, simZoneTags, savePass, classify, setRes, propose, decide, completeCount, retagGarment, removeUnknownTag, openCount } from '../src/lib/count.js';
import { pending } from '../src/pages/Receive.jsx';
import { previewCsv } from '../src/pages/ManagePages.jsx';
import { addProducts } from '../src/lib/seed.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f) => { for (let i = 0; i < 200 && !f(); i++) await sleep(10); };
const form = { business: 'Test Fashion', prefix: '0614141', stores: [{ name: 'Indiranagar', code: 'IND' }, { name: 'Koramangala', code: 'KRM' }], zonesText: 'Display racks\nFolded stacks\nStockroom\nTrial rooms', ownerName: 'Meera R.' };

/**
 * A stand-in for the Claude artifact database. Like the real one, a write shows up in this
 * client's snapshots straight away (latency compensation) and the promise resolves after a delay.
 * Snapshots are computed when delivered, so they are never older than this client's own writes.
 */
export function fakeDb() {
  const docs = new Map(); const subs = new Map();
  const snap = (col) => ({ docs: [...docs].filter(([p]) => p.split('/')[0] === col).map(([p, d]) => ({ id: p.split('/')[1], data: () => JSON.parse(d) })) });
  const notify = (col) => (subs.get(col) || []).forEach((cb) => setTimeout(() => cb(snap(col)), 2 + Math.random() * 10));
  return {
    collection: (col) => ({ onSnapshot(cb) { if (!subs.has(col)) subs.set(col, []); subs.get(col).push(cb); setTimeout(() => cb(snap(col)), 3); return () => {}; } }),
    doc: (path) => ({
      async set(d) { const v = JSON.stringify(d); if (v.length > 262144) throw Object.assign(new Error('too big'), { code: 'invalid_argument' }); docs.set(path, v); notify(path.split('/')[0]); await sleep(2 + Math.random() * 15); },
      async delete() { docs.delete(path); notify(path.split('/')[0]); await sleep(2); },
    }),
  };
}

export function runFlows(name, makeAdapter, settle = 0) {
  const wait = () => sleep(settle);
  describe(`flows (${name})`, () => {
    let A, B, cid;
    beforeAll(async () => { await connect(makeAdapter()); await until(() => S.ready); await setupBusiness(form, true); await wait(); A = S.config.stores[0].id; B = S.config.stores[1].id; });

    it('seeds two stores with stock, history and work in flight', () => {
      expect(S.g.size).toBeGreaterThan(600);
      expect(Object.keys(S.inbound)).toHaveLength(3);
      expect(Object.values(S.counts).filter((c) => c.status === 'completed')).toHaveLength(14);
    });
    it('counts a store, classifies exceptions and locks billing', async () => {
      const c = await startCount(A, true, 'p2'); cid = c.id;
      expect(lockedStore(A)).toBeTruthy();
      for (let z = 0; z < 4; z++) await savePass(c, z, 'zone', 'normal', simZoneTags(A, z, 'normal'), 60000, 'p2');
      // The reader catches each tag 98.5% of the time. Make sure the stray garment is read, as staff would on a rescan.
      const stray = garments().find((g) => g.stay && g.at === A);
      if (!readSet(c).has(stray.e)) await savePass(c, stray.z, 'rescan', 'high', [{ e: stray.e, c: 1 }], 5000, 'p2');
      c.status = 'review';
      const k = classify(c);
      expect(k.detected.size / k.expected).toBeGreaterThan(0.9); // simulated reads are random; real stores target 95%+
      expect(k.unknown.length).toBeGreaterThan(0);
      expect(k.elsewhere.some((x) => x.kind === 'never_left')).toBe(true);
      const before = k.nd.length;
      await savePass(c, 0, 'rescan', 'high', simZoneTags(A, 0, 'high'), 30000, 'p2');
      expect(classify(c).nd.length).toBeLessThanOrEqual(before);
    });
    it('staff propose, managers approve, and every decision is logged', async () => {
      const c = S.counts[cid]; const k = classify(c);
      const missing = k.nd.find((x) => x.g.ph === 'missing'); const dead = k.nd.find((x) => x.g.ph === 'dead'); const nl = k.elsewhere.find((x) => x.kind === 'never_left'); const unk = k.unknown[0];
      expect(canManage('p2', A)).toBe(false);
      if (missing) await propose('write_off', A, missing.s, {}, cid, 'p2');
      if (dead) { await retagGarment(dead.s, 'Found during count, tag dead', 'p2'); await setRes(c, dead.s, 'tag_replaced'); expect(identify(S.g.get(dead.s).r[0]).by).toBe('retired'); }
      await propose('transfer_correction', A, nl.s, {}, cid, 'p2');
      await propose('register_unknown', A, unk.e, { sku: 'KUR1-IND-M' }, cid, 'p2');
      if (k.unknown[1]) await removeUnknownTag(c, k.unknown[1].e);
      const pend = Object.values(S.approvals).filter((a) => a.status === 'pending');
      expect(pend.length).toBeGreaterThanOrEqual(2);
      for (const a of pend) await decide(a.id, true, null, 'p1');
      if (missing) { expect(S.g.get(missing.s).st).toBe('written_off'); expect(S.ledger.some((e) => e.s === missing.s && e.k === 'write_off' && e.ap === 'p1' && e.by === 'p2')).toBe(true); }
      expect(S.g.get(nl.s).st).toBe('in_stock');
      expect(S.byEpc.has(unk.e)).toBe(true);
    });
    it('completes the count with honest totals and unlocks the store', async () => {
      const c = await completeCount(S.counts[cid], 'p1'); await wait();
      const t = c.totals;
      expect(c.status).toBe('completed');
      expect(t.writtenOff + t.found + t.open + t.rescanFound + t.moved).toBeLessThanOrEqual(t.notDetected);
      expect(t.unknown).toBeGreaterThan(0); expect(t.elsewhere).toBeGreaterThan(0);
      expect(lockedStore(A)).toBeFalsy(); expect(openCount(A)).toBeFalsy();
    });
    it('receives a delivery with shortages and an unknown tag', async () => {
      const d = Object.values(S.inbound).find((x) => x.kind === 'delivery' && x.status === 'open');
      d.reads = [...pending(d).map((s) => S.g.get(s)).filter((g) => g.ph === 'ok').map((g) => g.e), ...S.config.sim.carton[d.id].unknown];
      const reads = new Set(d.reads); const short = pending(d).filter((s) => !reads.has(S.g.get(s).e));
      expect(short.length).toBeGreaterThanOrEqual(2);
      const inn = pending(d).filter((s) => reads.has(S.g.get(s).e));
      await applyMove(inn, 'received', { by: 'p1', store: A, dest: null, ref: d.id });
      for (const s of short) await applyMove([s], 'write_off', { by: 'p1', ap: 'p1', ref: d.id, note: 'Short-shipped' });
      expect(inn.every((s) => S.g.get(s).st === 'in_stock' && S.g.get(s).at === A)).toBe(true);
      expect(short.every((s) => S.g.get(s).st === 'written_off')).toBe(true);
    });
    it('sells garments from different storage chunks without losing either', async () => {
      const a = garments().filter((g) => g.st === 'in_stock' && g.at === A);
      const pick = [a.find((g) => g.n <= 500).s, a.find((g) => g.n > 1000).s];
      await applyMove(pick, 'sale', { by: 'p3', bill: 'B-TEST', ref: 'B-TEST' }); await wait();
      expect(pick.every((s) => S.g.get(s).st === 'sold')).toBe(true);
    });
    it('refuses moves the state machine does not allow, all or nothing', async () => {
      const sold = garments().find((g) => g.st === 'sold'); const ok = garments().find((g) => g.st === 'in_stock');
      const before = S.ledger.length;
      expect(() => applyMove([ok.s, sold.s], 'sale', { by: 'p3' })).toThrow(MoveError);
      expect(S.g.get(ok.s).st).toBe('in_stock'); expect(S.ledger.length).toBe(before);
    });
    it('takes a return, inspects it and restocks it', async () => {
      const s = garments().find((x) => x.st === 'sold').s; const bill = S.g.get(s).b;
      await applyMove([s], 'return_received', { by: 'p2', store: A, ref: bill }); await wait(); expect(S.g.get(s).st).toBe('returned');
      await applyMove([s], 'return_restocked', { by: 'p2', ref: bill }); await wait(); expect(S.g.get(s).st).toBe('in_stock');
    });
    it('transfers between stores', async () => {
      const items = garments().filter((g) => g.st === 'in_stock' && g.at === A).slice(0, 3).map((g) => g.s);
      await applyMove(items, 'transfer_out', { by: 'p2', dest: B, ref: 'TRF-TEST' }); await wait();
      expect(items.every((s) => S.g.get(s).st === 'in_transit' && S.g.get(s).to === B)).toBe(true);
      await applyMove(items, 'received', { by: 'p4', store: B, dest: null, ref: 'TRF-TEST' }); await wait();
      expect(items.every((s) => S.g.get(s).at === B && S.g.get(s).st === 'in_stock')).toBe(true);
    });
    it('identifies serials, tags and product codes', () => {
      const g = garments()[0];
      expect(identify(g.s.replace(/S-0+/, 'S-')).g.s).toBe(g.s);
      expect(identify(g.e.toLowerCase().replace(/(.{4})/g, '$1 ')).by).toBe('epc');
      expect(identify('kur1-ind-m').type).toBe('product');
      expect(identify('nothing').type).toBe('none');
    });
    it('registers opening stock with valid SGTIN-96 tags', async () => {
      const before = S.g.size; const r = registerGarments('SHT1-OLI-M', 5, { store: A, kind: 'opening_stock', by: 'p1' }); await r.done;
      expect(S.g.size).toBe(before + 5); expect(S.g.get(r.serials[0]).e.startsWith('3034257BF4')).toBe(true);
    });
    it('imports a CSV catalogue: new rows, unchanged rows, case-insensitive SKU and category', async () => {
      const p = previewCsv('sku,name,category,mrp,colour,size,style\nsht3-blu-m,Poplin shirt,shirts,1299,Blue,M,SHT3\nSHT3-BLU-M,Poplin shirt,Shirts,1299,Blue,M,SHT3\nKUR1-IND-M,Cotton straight kurta,Kurtas,1499,Indigo,M,KUR1');
      expect(p.errors.map((e) => e.msg)).toEqual(['SKU appears twice in the file']);
      const q = previewCsv('sku,name,category,mrp,colour,size\nsht3-blu-m,Poplin shirt,shirts,1299,Blue,M\nKUR1-IND-M,Cotton straight kurta,Kurtas,1499,Indigo,M');
      expect(q.ok).toHaveLength(1); expect(q.skip).toBe(1); expect(q.ok[0].sku).toBe('SHT3-BLU-M'); expect(q.ok[0].category).toBe('Shirts');
      addProducts(q.ok);
    });
    it('keeps every stored document under the 256 KiB limit', async () => {
      await wait();
      if (S.store.mode === 'local') { const max = Math.max(...Object.keys(localStorage).filter((k) => k.startsWith('sc:d:')).map((k) => localStorage.getItem(k).length)); expect(max).toBeLessThan(250000); }
    });
    it('erases everything', async () => { await eraseAll(); await wait(); expect(S.config).toBeNull(); expect(S.g.size).toBe(0); });
  });
}
