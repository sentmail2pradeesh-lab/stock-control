// End-to-end flow through the domain layer, in the order the seven workflow steps run.
// Runs twice: once on browser storage (what you get opening the app directly), once on a simulated shared database with network delays (what runs inside Claude).
import { describe, it, expect, beforeEach, vi } from 'vitest';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Simulated shared database: same surface as the Claude artifact database (collection/doc with onSnapshot, set, delete). */
function fakeDb() {
  const docs = new Map(); const subs = new Map();
  const snap = (col) => ({ docs: [...docs].filter(([p]) => p.split('/')[0] === col).map(([p, d]) => ({ id: p.split('/')[1], data: () => JSON.parse(d) })) });
  const notify = (col) => (subs.get(col) || []).forEach((cb) => setTimeout(() => cb(snap(col)), 3 + Math.random() * 15));
  return {
    collection: (col) => ({ onSnapshot(cb) { (subs.has(col) || subs.set(col, []), subs.get(col).push(cb)); setTimeout(() => cb(snap(col)), 5); return () => {}; } }),
    doc: (path) => ({
      async set(d) {
        await sleep(5 + Math.random() * 25);
        const v = JSON.stringify(d);
        if (v.length > 262144) throw { code: 'invalid_argument', message: 'too big ' + v.length };
        docs.set(path, v); notify(path.split('/')[0]);
      },
      async delete() { await sleep(5); docs.delete(path); notify(path.split('/')[0]); },
    }),
  };
}

const MODES = [['browser storage', false], ['shared database', true]];

describe.each(MODES)('demo flow on %s', (_label, shared) => {
  let store, S, UI, actions, counts, moves, seed, format;

  beforeEach(async () => {
    vi.resetModules();
    store = await import('../src/domain/store.js');
    actions = await import('../src/domain/actions.js');
    counts = await import('../src/domain/counts.js');
    moves = await import('../src/domain/moves.js');
    seed = await import('../src/domain/seed.js');
    format = await import('../src/domain/format.js');
    S = store.S; UI = store.UI;
    if (shared) store.connect(store.ClaudeStore(fakeDb()));
    else { localStorage.clear(); store.connect(store.LocalStore()); }
    for (let i = 0; i < 200 && !S.ready; i++) await sleep(5);
  });

  it('runs the whole flow', async () => {
    expect(S.ready).toBe(true);
    expect(S.config).toBeNull();

    // ---- setup with demo data ----
    await actions.setup({ business: 'Demo Fashion', prefix: '0614141', stores: [{ name: 'Indiranagar', code: 'IND', whatsapp: '+919900000001' }, { name: 'Koramangala', code: 'KRM' }], zonesText: 'Display racks\nFolded stacks\nStockroom\nTrial rooms', ownerName: 'Meera R.', withDemo: true });
    await sleep(shared ? 600 : 20);
    expect(S.g.size).toBeGreaterThan(600);
    expect(S.config.stores.length).toBe(2);
    expect(S.config.stores[0].whatsapp).toBe('+919900000001');
    expect(S.config.stores[0].lock).toBe(true);

    const sid = S.config.stores[0].id;
    UI.storeId = sid;

    // ---- step 5: morning count as Priya (staff) ----
    UI.me = 'p2';
    await actions.countStart(true);
    const cid = counts.openCount(sid).id;
    expect(cid).toBeTruthy();
    expect(counts.lockedStore(sid)).toBeTruthy();

    for (let z = 0; z < moves.zonesOf(sid).length; z++) {
      UI.scan.zone = z;
      UI.scan.got = new Map(counts.simZoneTags(sid, z, 'normal').map((x) => [x.e, x.c]));
      UI.scan.ms = 60000 + z * 1000;
      await actions.scanSave();
    }
    await actions.scanFinish();
    const k = counts.classify(counts.openCount(sid));
    expect(k.detected.size).toBeGreaterThan(k.expected * 0.95);

    // rescan zone 0 at high power
    UI.scan = counts.newScan(counts.openCount(sid), 0, 'rescan');
    UI.scan.got = new Map(counts.simZoneTags(sid, 0, 'high').map((x) => [x.e, x.c]));
    UI.scan.ms = 30000;
    await actions.scanSave();
    const k2 = counts.classify(counts.openCount(sid));
    expect(k2.nd.length).toBeLessThanOrEqual(k.nd.length);

    // not-detected outcomes: visual check, replace, tag search, write-off with a reason
    const nds = k2.nd.map((x) => x.s);
    const byPh = (ph) => nds.find((s) => S.g.get(s).ph === ph);
    const missing = byPh('missing'), dead = byPh('dead'), okmiss = byPh('ok');
    if (missing) {
      await actions.visualCheck(missing, 'absent');
      expect(counts.openCount(sid).res[missing]).toBe('visual_absent');
      await actions.propWO(missing, 'Missing after investigation');
      expect(counts.openCount(sid).res[missing]).toBe('awaiting');
    }
    if (dead) {
      await actions.visualCheck(dead, 'damaged');
      await actions.replaceInCount(dead);
      expect(counts.openCount(sid).res[dead]).toBe('tag_replaced');
      expect(S.g.get(dead).r.length).toBe(1);
    }
    if (okmiss) {
      await actions.recordSearch(okmiss, cid, 'found');
      expect(counts.openCount(sid).res[okmiss]).toBe('found_search');
    }

    // extra tags: unknown registration, removal, and a transfer that never left
    const unk = counts.classify(counts.openCount(sid)).unknown.filter((x) => !x.retired);
    if (unk.length) {
      await actions.propReg(unk[0].e, S.config.products[0].sku);
      expect(counts.openCount(sid).res[unk[0].e]).toBe('awaiting');
      if (unk[1]) await actions.tagRemoved(unk[1].e);
    }
    const nl = counts.classify(counts.openCount(sid)).elsewhere.find((x) => x.kind === 'never_left');
    if (nl) { await actions.propTC(nl.s); expect(counts.openCount(sid).res[nl.s]).toBe('awaiting'); }

    // staff cannot complete; the count waits for approvals
    expect(moves.canManage(sid)).toBe(false);
    await expect(actions.countDone()).rejects.toThrow(/approval/);

    // manager approves everything waiting
    UI.me = 'p1';
    const pend = Object.values(S.approvals).filter((a) => a.status === 'pending').map((a) => a.id);
    expect(pend.length).toBeGreaterThanOrEqual(1);
    for (const id of pend) await actions.decideApproval(id, true);
    if (missing) expect(S.g.get(missing).st).toBe('written_off');
    if (nl) expect(S.g.get(nl.s).st).toBe('in_stock');
    if (unk.length) expect(S.byEpc.has(unk[0].e)).toBe(true);

    await actions.countDone();
    await sleep(shared ? 50 : 0);
    const c = S.counts[cid];
    expect(c.status).toBe('completed');
    expect(c.report.nd.length).toBe(counts.classify(c).nd.length);
    expect(counts.lockedStore(sid)).toBeFalsy();
    expect(counts.waText(c)).toContain('Stock count completed');

    // ---- step 3: receive a delivery ----
    const dl = Object.values(S.inbound).find((d) => d.kind === 'delivery' && d.status === 'open').id;
    await actions.cartonScan(dl);
    const doc = S.inbound[dl];
    const cc = actions.classifyCarton(doc);
    const shorts = cc.short;
    for (const [i, s2] of shorts.entries()) await actions.recvRes(dl, s2, i === 0 ? 'await' : i === 1 ? 'lost' : 'cancel');
    for (const e of cc.unknown) await actions.recvReg(dl, e, 'KUR1-IND-M');
    expect(actions.classifyCarton(S.inbound[dl]).undecided).toBe(0);
    await actions.recvAccept(dl);
    expect(S.inbound[dl].status).toBe('accepted');
    expect(S.g.get(shorts[0]).st).toBe('in_transit');
    shorts.slice(1).forEach((s2) => expect(S.g.get(s2).st).toBe('written_off'));

    // a duplicate tag on a carton: re-tag the piece and receive it
    const dupDoc = { id: 'DUP-1', kind: 'delivery', source: 'Test', from: null, to: sid, status: 'open', lines: [], reads: [], res: {}, by: 'p1', createdAt: new Date().toISOString() };
    const r = moves.registerGarments('KUR1-IND-M', 1, { store: sid, kind: 'registered', by: 'p1', ref: 'DUP-1' });
    dupDoc.lines.push(...r.serials); await r.done;
    const existing = [...S.g.values()].find((g) => g.st === 'in_stock' && g.at === sid).e;
    dupDoc.reads = [S.g.get(r.serials[0]).e, existing];
    S.inbound['DUP-1'] = dupDoc;
    expect(actions.classifyCarton(dupDoc).dup).toEqual([existing]);
    await actions.recvRetag('DUP-1', existing, 'KUR1-IND-M');
    expect(actions.classifyCarton(S.inbound['DUP-1']).undecided).toBe(0);
    await actions.recvAccept('DUP-1');
    expect(S.inbound['DUP-1'].status).toBe('accepted');

    // ---- step 4: bill ----
    UI.me = 'p3';
    UI.storeId = sid;
    actions.billRandom(); actions.billRandom();
    const cart = UI.cart.slice();
    expect(cart.length).toBe(2);
    await actions.billDone();
    expect(cart.every((s) => S.g.get(s).st === 'sold')).toBe(true);
    expect(UI.lastBill).toMatch(/^B-/);

    // shared SKU is refused
    expect(() => actions.billAdd('KUR1-IND-M')).toThrow(/shared by/);

    // a retired tag is refused at scan
    const retiredGarment = S.g.get(dead ?? cart[0]);
    if (retiredGarment.r && retiredGarment.r.length) {
      expect(() => actions.billAdd(retiredGarment.r[0])).toThrow(/retired/);
    }

    // cross-chunk sale: garments in chunk 1 and chunk 3
    const pool = [...S.g.values()].filter((g) => g.st === 'in_stock' && g.at === sid);
    const pick = [pool.find((g) => g.n <= 500).s, pool.find((g) => g.n > 1000).s];
    UI.cart = pick.slice();
    await actions.billDone();
    expect(pick.every((s) => S.g.get(s).st === 'sold')).toBe(true);

    // ---- returns ----
    UI.ret = cart[0];
    await actions.retReceive();
    expect(S.g.get(cart[0]).st).toBe('returned');
    await actions.inspect(cart[0], true);
    expect(S.g.get(cart[0]).st).toBe('in_stock');

    // ---- transfer ----
    UI.tr.dest = S.config.stores[1].id;
    actions.trRandom(); actions.trRandom();
    const items = UI.tr.items.slice();
    await actions.trGo();
    const trId = UI.trDone;
    expect(items.every((s) => S.g.get(s).st === 'in_transit')).toBe(true);
    UI.me = 'p4'; UI.storeId = S.config.stores[1].id;
    await actions.cartonScan(trId);
    await actions.recvAccept(trId);
    expect(items.every((s) => S.g.get(s).at === S.config.stores[1].id && S.g.get(s).st === 'in_stock')).toBe(true);

    // ---- tag replacement ----
    UI.me = 'p1'; UI.storeId = sid;
    const g0 = [...S.g.values()].find((g) => g.st === 'in_stock' && g.at === sid).s;
    actions.rtFind(g0);
    await actions.rtGo('Damaged');
    expect(moves.identify(S.g.get(g0).r[0]).type).toBe('retired');

    // ---- opening stock ----
    UI.op = { sku: S.config.products[0].sku, hand: '', read: 5 };
    const before = S.g.size;
    await actions.opGo();
    expect(S.g.size).toBe(before + 5);

    // ---- garments: register a delivery with a quantity line and a pre-encoded tag line ----
    const tagLine = '3034 0F2E 1C40 0000 0000 0123';
    const newId = await actions.registerDelivery({ to: sid, source: 'Sample', lines: `SHT1-OLI-M, 6` });
    expect(S.inbound[newId].lines.length).toBe(6);
    await expect(actions.registerDelivery({ to: sid, source: 'x', lines: 'NOPE-1, 2' })).rejects.toThrow(/Unknown SKU/);
    await expect(actions.registerDelivery({ to: sid, source: 'x', lines: `KUR1-IND-M, ${tagLine.replace(/\s/g, '')}` })).resolves.toBeTruthy();

    // ---- catalogue: lines typed in ----
    const pl = actions.checkProductLines('SHT3-BLU-M, Poplin shirt, Shirts, Blue, M, 1299\nSHT3-BLU-L, Poplin shirt, Shirts, Blue, L, 1299\nKUR1-IND-M, Cotton straight kurta, Kurtas, Indigo, M, 1499');
    expect(pl.ok.length).toBe(2);
    expect(pl.skip).toBe(1);
    expect(pl.errors.length).toBe(0);
    await actions.importCsv(pl);
    expect(moves.product('SHT3-BLU-M').category).toBe('Shirts');

    // ---- abandon a count: the store is released ----
    await actions.countStart(true);
    expect(counts.lockedStore(sid)).toBeTruthy();
    await actions.abandonCount();
    expect(counts.openCount(sid)).toBeUndefined();
    expect(counts.lockedStore(sid)).toBeFalsy();

    // ---- backup is valid JSON with the ledger in it ----
    const backup = JSON.parse(actions.backupText());
    expect(backup.ledger.length).toBeGreaterThan(1000);

    // ---- ledger and erase ----
    expect(S.ledger.length).toBeGreaterThan(1000);
    await seed.eraseAll();
  }, 60000);

  it('refuses a bad GS1 prefix with a clear message', async () => {
    await expect(actions.setup({ prefix: '12', stores: [{ name: 'X', code: 'X' }], zonesText: 'A', withDemo: false })).rejects.toThrow(/6 to 12 digits/);
  });

  it('catalogue rejects a duplicate SKU in the file', async () => {
    await actions.setup({ business: 'B', prefix: '0614141', stores: [{ name: 'X', code: 'X' }], zonesText: 'A', withDemo: false });
    const r = actions.checkCsv('sku,name,category,mrp\nA-1,Shirt,Shirts,100\nA-1,Shirt,Shirts,100');
    expect(r.ok.length).toBe(1);
    expect(r.errors[0].msg).toMatch(/appears twice/);
  });

  it('format helpers', () => {
    expect(format.toCsv([['a,b', 'c"d']])).toBe('"a,b","c""d"');
    expect(format.parseCsv('a,"b,c"\n1,2')).toEqual([['a', 'b,c'], ['1', '2']]);
    expect(format.normSerial('s-12')).toBe('S-0000012');
    expect(format.normEpc('3074 2f0a-1b2c 3d4e 5f6a 7b8c')).toBe('30742F0A1B2C3D4E5F6A7B8C');
    expect(format.normEpc('not a tag')).toBeNull();
  });
});
