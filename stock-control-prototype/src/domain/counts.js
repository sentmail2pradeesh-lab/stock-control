/* Morning counts, the simulated reader, classification, approvals and the WhatsApp summary. */
import { S, UI, saveDoc, notify, toast } from './store.js';
import { STATUS, RES } from './rules.js';
import { fmtN, pct, fmtDate, dur, ymd, rnd, uid } from './format.js';
import { storeById, zonesOf, pname, canManage, applyMove, registerGarments, gname } from './moves.js';

/** Outcomes that still need someone to act on them. */
export const NEEDS_ACTION = new Set(['open', 'nosignal', 'visual_damaged', 'visual_absent']);
/** Outcomes that close an item. */
export const DONE = new Set(['found_search', 'tag_replaced', 'written_off', 'received', 'corrected', 'registered', 'removed', 'restocked', 'nonsaleable', 'reinstated']);
export const outcomeLabel = (state) => (RES[state] ? RES[state][0] : state);

export const openCount = (storeId) => Object.values(S.counts).find((c) => c.store === storeId && c.status !== 'completed' && c.status !== 'abandoned');
export const lastCounts = (storeId, n = 7) => Object.values(S.counts).filter((c) => c.store === storeId && c.status === 'completed').sort((a, b) => a.snapshotAt.localeCompare(b.snapshotAt)).slice(-n);
/** A locked count pauses billing, transfers and receiving at the store. */
export const lockedStore = (storeId) => { const c = openCount(storeId); return c && c.locked ? c : undefined; };

export async function startCount(storeId, lock) {
  const st = storeById(storeId); const t = ymd();
  const expected = [...S.g.values()].filter((g) => g.st === 'in_stock' && g.at === storeId).map((g) => g.s);
  const c = { id: `CNT-${st.code}-${t.d}-${t.t}`, store: storeId, status: 'scanning', locked: !!lock, snapshotAt: new Date().toISOString(), startedBy: UI.me, expected, passes: [], res: {} };
  await saveDoc('counts', c);
  return c;
}
export const firstUndone = (c) => {
  const done = new Set(c.passes.filter((p) => p.kind === 'zone').map((p) => p.zone));
  const i = zonesOf(c.store).findIndex((_, i) => !done.has(i));
  return i < 0 ? 0 : i;
};
export const newScan = (c, zone, kind) => ({ c: c.id, zone, kind, power: kind === 'rescan' ? 'high' : 'normal', got: new Map(), reading: false, ms: 0, queue: [], t0: 0, timer: null });

export function readSet(c, kinds) {
  const set = new Set();
  for (const p of c.passes) if (!kinds || kinds.includes(p.kind)) p.epcs.forEach((e) => set.add(e));
  return set;
}

/** Classifies everything about a count. Pure: derived from the count doc and current garments. */
export function classify(c) {
  const exp = new Set(c.expected); const reads = readSet(c); const first = readSet(c, ['zone']);
  const detected = new Set(), firstDet = new Set(), extras = [];
  for (const e of reads) {
    const s = S.byEpc.get(e);
    if (s && exp.has(s)) { detected.add(s); if (first.has(e)) firstDet.add(s); }
    else extras.push({ e, s: s || null });
  }
  const nd = [], moved = [];
  for (const s of c.expected) {
    if (detected.has(s)) continue;
    const g = S.g.get(s);
    if (c.res[s]) nd.push({ s, g, state: c.res[s] });
    else if (!g || g.st !== 'in_stock' || g.at !== c.store) moved.push(s);
    else nd.push({ s, g, state: 'open' });
  }
  const unknown = [], elsewhere = [];
  for (const x of extras) {
    const retired = !x.s && S.retired.has(x.e);
    if (!x.s || c.res[x.e]) { unknown.push({ e: x.e, state: c.res[x.e] || 'open', retired }); continue; }
    const g = S.g.get(x.s);
    if (g.st === 'in_stock' && g.at === c.store && !c.res[x.s]) continue;
    let why = `${STATUS[g.st][0]}${g.at ? ' at ' + storeById(g.at)?.name : ''}`, kind = 'other';
    if (g.st === 'in_transit' && g.to === c.store) { why = `On its way here from ${g.at ? storeById(g.at).name : 'the supplier'}`; kind = 'arriving'; }
    else if (g.st === 'in_transit' && g.at === c.store) { why = `Shown in transit to ${storeById(g.to).name}, but read here`; kind = 'never_left'; }
    else if (g.st === 'sold') { why = `Sold${g.b ? ' on bill ' + g.b : ''}`; kind = 'sold'; }
    else if (g.st === 'returned') kind = 'returned';
    else if (g.st === 'written_off') kind = 'written_off';
    elsewhere.push({ s: x.s, g, why, kind, state: c.res[x.s] || 'open' });
  }
  const openItems = [...nd, ...unknown, ...elsewhere].filter((x) => NEEDS_ACTION.has(x.state)).length;
  const awaiting = [...nd, ...unknown, ...elsewhere].filter((x) => x.state === 'awaiting').length;
  return { detected, firstDet, nd, moved, unknown, elsewhere, openItems, awaiting, expected: c.expected.length };
}

/** Tags the reader can pick up in one zone. Only the simulator knows about ph/z/stay. */
export function simZoneTags(storeId, zone, power) {
  const p = power === 'high' ? 0.998 : 0.985; const out = [];
  for (const g of S.g.values()) {
    const here = (g.st === 'in_stock' && g.at === storeId) || (g.stay && g.at === storeId);
    if (!here || g.z !== zone || g.ph !== 'ok') continue;
    if (Math.random() < p) out.push({ e: g.e, c: 1 + rnd(6) });
  }
  for (const u of S.config.sim.unknown[storeId] || []) if (u.z === zone && Math.random() < p) out.push({ e: u.e, c: 1 + rnd(4) });
  return out.sort(() => Math.random() - 0.5);
}

/** Starts the simulated reader for a scan. Reads trickle in every 140 ms until stopped. */
export function startReading(sc) {
  const c = S.counts[sc.c];
  sc.reading = true;
  sc.queue = simZoneTags(c.store, sc.zone, sc.power).filter((x) => !sc.got.has(x.e));
  sc.t0 = Date.now() - sc.ms;
  clearInterval(sc.timer);
  sc.timer = setInterval(() => {
    if (UI.scan !== sc || !sc.reading) return clearInterval(sc.timer);
    const batch = sc.queue.splice(0, 18 + rnd(18));
    batch.forEach((x) => sc.got.set(x.e, (sc.got.get(x.e) || 0) + x.c));
    sc.got.forEach((v, k) => { if (Math.random() < 0.05) sc.got.set(k, v + 1); });
    sc.ms = Date.now() - sc.t0;
    notify();
  }, 140);
}
export function stopReading(sc) { sc.reading = false; clearInterval(sc.timer); sc.ms = Date.now() - sc.t0; }

export async function savePass(c, zone, kind, power, epcsWithCounts, ms) {
  c.passes.push({ zone, kind, power, raw: epcsWithCounts.reduce((a, x) => a + x.c, 0), unique: epcsWithCounts.length, ms, by: UI.me, at: new Date().toISOString(), epcs: epcsWithCounts.map((x) => x.e) });
  await saveDoc('counts', c);
}
export const setRes = async (c, key, state) => { c.res[key] = state; await saveDoc('counts', c); };

/** Ends the count. Open items are kept as follow-ups, and the report lists are saved with the count. */
export async function completeCount(c) {
  const k = classify(c);
  for (const x of [...k.nd, ...k.unknown, ...k.elsewhere]) if (NEEDS_ACTION.has(x.state)) c.res[x.s || x.e] = 'followup';
  const k2 = classify(c); const zonePasses = c.passes.filter((p) => p.kind === 'zone');
  const zs = zonesOf(c.store).map((z, i) => {
    const ps = c.passes.filter((p) => p.zone === i);
    return { zone: z.name, secs: Math.round(ps.reduce((a, p) => a + p.ms, 0) / 1000), unique: zonePasses.filter((p) => p.zone === i).reduce((a, p) => a + p.unique, 0), rescans: ps.filter((p) => p.kind === 'rescan').length, by: ps[0] ? pname(ps[0].by) : '–' };
  });
  const count = (arr, v) => arr.filter((x) => x.state === v).length;
  const openNow = (arr) => arr.filter((x) => x.state === 'followup').length;
  c.totals = {
    expected: k2.expected, detected: k2.firstDet.size, detectedFinal: k2.detected.size, notDetected: k2.expected - k2.firstDet.size, rescanFound: k2.detected.size - k2.firstDet.size,
    found: count(k2.nd, 'found_search') + count(k2.nd, 'tag_replaced'), moved: k2.moved.length, writtenOff: count(k2.nd, 'written_off'), open: openNow(k2.nd),
    unknown: k2.unknown.length, elsewhere: k2.elsewhere.length, ms: zonePasses.reduce((a, p) => a + p.ms, 0), zones: zs,
  };
  c.report = {
    nd: k2.nd.map((x) => ({ serial: x.s, epc: x.g.e, name: gname(x.g), outcome: outcomeLabel(x.state), tone: x.state })),
    ux: k2.elsewhere.map((x) => ({ serial: x.s, epc: x.g.e, name: gname(x.g), outcome: outcomeLabel(x.state), why: x.why })),
    uk: k2.unknown.map((x) => ({ epc: x.e, outcome: x.retired ? 'Retired tag still in use' : outcomeLabel(x.state) })),
    appr: Object.values(S.approvals).filter((a) => a.count === c.id).map((a) => ({ id: a.id, kind: a.kind, subject: a.subject, reason: (a.payload && (a.payload.reason || a.payload.sku)) || '', by: a.by, decidedBy: a.decidedBy, status: a.status })),
  };
  c.status = 'completed'; c.completedAt = new Date().toISOString(); c.completedBy = UI.me;
  await saveDoc('counts', c);
  return c;
}

/** Stops a count without a report. Its snapshot is kept but it no longer locks the store. */
export async function abandonCount(c) {
  UI.scan = null;
  c.status = 'abandoned'; c.abandonedAt = new Date().toISOString(); c.abandonedBy = UI.me;
  await saveDoc('counts', c);
  toast('Count abandoned. The store is no longer paused.');
}

export function waText(c) {
  const t = c.totals, st = storeById(c.store);
  return `Stock count completed\n${st.name} · ${fmtDate(c.snapshotAt)}\nExpected: ${fmtN(t.expected)}\nDetected: ${fmtN(t.detected)} (${pct(t.detected, t.expected)})\nAccounted for after checks: ${fmtN(t.expected - t.open)}\nWritten off: ${t.writtenOff} · Still open: ${t.open}\nUnknown tags: ${t.unknown} · Duration: ${dur(t.ms)}`;
}

/* ---------- approvals ---------- */
/** Creates an approval request. A manager's own request is approved straight away and still recorded. */
export async function propose(kind, storeId, subject, payload, countId) {
  const a = { id: 'APR-' + uid(), kind, store: storeId, subject, payload: payload || {}, count: countId || null, status: 'pending', by: UI.me, createdAt: new Date().toISOString() };
  if (countId) await setRes(S.counts[countId], subject, 'awaiting');
  await saveDoc('approvals', a);
  if (canManage(storeId)) await decide(a.id, true, 'Proposed by a manager');
  return a;
}

export async function decide(id, approve, note) {
  const a = S.approvals[id]; const c = a.count && S.counts[a.count];
  if (approve) {
    const ctx = { by: a.by, ap: UI.me, ref: a.count || a.id, note: note || null };
    if (a.kind === 'write_off') { await applyMove([a.subject], 'write_off', ctx); if (c) c.res[a.subject] = 'written_off'; }
    if (a.kind === 'reinstate') { await applyMove([a.subject], 'reinstated', ctx); if (c) c.res[a.subject] = 'reinstated'; }
    if (a.kind === 'transfer_correction') {
      const g = S.g.get(a.subject); delete g.stay;
      await applyMove([a.subject], 'transfer_correction', { ...ctx, dest: null });
      if (c) c.res[a.subject] = 'corrected';
    }
    if (a.kind === 'register_unknown') {
      const r = registerGarments(a.payload.sku, null, { store: a.store, kind: 'opening_stock', by: a.by, ref: ctx.ref, epcs: [a.subject] });
      const g = S.g.get(r.serials[0]);
      const u = (S.config.sim.unknown[a.store] || []).find((x) => x.e === a.subject);
      if (u) { g.z = u.z; S.config.sim.unknown[a.store] = S.config.sim.unknown[a.store].filter((x) => x.e !== a.subject); }
      await r.done;
      if (c) c.res[a.subject] = 'registered';
    }
  } else if (c) c.res[a.subject] = 'open';
  Object.assign(a, { status: approve ? 'approved' : 'rejected', decidedBy: UI.me, decidedAt: new Date().toISOString(), note: note || null });
  await saveDoc('approvals', a);
  if (c) await saveDoc('counts', c);
}
