import { S, saveDoc, saveConfig } from './store.js';
import { applyMove, registerGarments, saveGarments, alloc, product, storeById, zonesOf, pname, canManage, STATUS } from './domain.js';
import { sgtin96, rnd, ymd, uid, dur, pct, fmtN, fmtDate } from './utils.js';

/* ---------- simulated reader ---------- */
/** What the reader can physically pick up in one zone. Only the simulator uses ph, z and stay. */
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

/* ---------- counts ---------- */
export const openCount = (storeId) => Object.values(S.counts).find((c) => c.store === storeId && c.status !== 'completed');
export const lastCounts = (storeId, n = 7) => Object.values(S.counts).filter((c) => c.store === storeId && c.status === 'completed').sort((a, b) => a.snapshotAt.localeCompare(b.snapshotAt)).slice(-n);
export async function startCount(storeId, lock, me) {
  const st = storeById(storeId); const t = ymd();
  const expected = [...S.g.values()].filter((g) => g.st === 'in_stock' && g.at === storeId).map((g) => g.s);
  const c = { id: `CNT-${st.code}-${t.d}-${t.t}`, store: storeId, status: 'scanning', locked: !!lock, snapshotAt: new Date().toISOString(), startedBy: me, expected, passes: [], res: {} };
  await saveDoc('counts', c); return c;
}
export function readSet(c, kinds) { const set = new Set(); for (const p of c.passes) if (!kinds || kinds.includes(p.kind)) p.epcs.forEach((e) => set.add(e)); return set; }
export const serialOfEpc = (e) => S.byEpc.get(e) || S.retired.get(e) || null;
export const zonesDone = (c) => new Set(c.passes.filter((p) => p.kind === 'zone').map((p) => p.zone));
export const firstUndone = (c) => { const done = zonesDone(c); const i = zonesOf(c.store).findIndex((_, i) => !done.has(i)); return i < 0 ? 0 : i; };

/** Classifies everything about a count. Derived only from the count and current garments, never stored. */
export function classify(c) {
  const exp = new Set(c.expected); const reads = readSet(c); const first = readSet(c, ['zone']);
  const detected = new Set(), firstDet = new Set(), extras = [];
  for (const e of reads) { const s = serialOfEpc(e); if (s && exp.has(s)) { detected.add(s); if (first.has(e)) firstDet.add(s); } else extras.push({ e, s }); }
  const nd = [], moved = [];
  for (const s of c.expected) if (!detected.has(s)) {
    const g = S.g.get(s);
    if (c.res[s]) nd.push({ s, g, state: c.res[s] });
    else if (!g || g.st !== 'in_stock' || g.at !== c.store) moved.push(s);
    else nd.push({ s, g, state: 'open' });
  }
  const unknown = [], elsewhere = [];
  for (const x of extras) {
    if (!x.s || c.res[x.e]) { unknown.push({ e: x.e, state: c.res[x.e] || 'open' }); continue; }
    const g = S.g.get(x.s); if (g.st === 'in_stock' && g.at === c.store && !c.res[x.s]) continue;
    let why = `${STATUS[g.st][0]}${g.at ? ' at ' + storeById(g.at)?.name : ''}`, kind = 'other';
    if (g.st === 'in_transit' && g.to === c.store) { why = `On its way here from ${g.at ? storeById(g.at).name : 'the supplier'}`; kind = 'arriving'; }
    else if (g.st === 'in_transit' && g.at === c.store) { why = `Shown in transit to ${storeById(g.to).name}, but read here`; kind = 'never_left'; }
    elsewhere.push({ s: x.s, g, why, kind, state: c.res[x.s] || 'open' });
  }
  const all = [...nd, ...unknown, ...elsewhere];
  return { detected, firstDet, nd, moved, unknown, elsewhere, expected: c.expected.length,
    openItems: all.filter((x) => x.state === 'open').length, awaiting: all.filter((x) => x.state === 'awaiting').length };
}
/** Live totals during scanning, including reads not saved yet. */
export function liveStats(c, extraEpcs) {
  const exp = new Set(c.expected); const reads = readSet(c);
  if (extraEpcs) for (const e of extraEpcs) reads.add(e);
  let det = 0, unk = 0; const cats = {};
  for (const e of reads) { const s = serialOfEpc(e); if (s && exp.has(s)) { det++; const p = product(S.g.get(s).k); cats[p.category] = (cats[p.category] || 0) + 1; } else if (!s) unk++; }
  return { det, unk, cats, exp: exp.size };
}
export async function savePass(c, zone, kind, power, list, ms, me) {
  c.passes.push({ zone, kind, power, raw: list.reduce((a, x) => a + x.c, 0), unique: list.length, ms, by: me, at: new Date().toISOString(), epcs: list.map((x) => x.e) });
  await saveDoc('counts', c);
}
export async function setRes(c, key, state) { c.res[key] = state; await saveDoc('counts', c); }
export async function completeCount(c, me) {
  const k = classify(c);
  for (const x of [...k.nd, ...k.unknown, ...k.elsewhere]) if (x.state === 'open') c.res[x.s || x.e] = 'followup';
  const k2 = classify(c); const zonePasses = c.passes.filter((p) => p.kind === 'zone');
  const zs = zonesOf(c.store).map((z, i) => { const ps = c.passes.filter((p) => p.zone === i); return { zone: z.name, secs: Math.round(ps.reduce((a, p) => a + p.ms, 0) / 1000), unique: zonePasses.filter((p) => p.zone === i).reduce((a, p) => a + p.unique, 0), rescans: ps.filter((p) => p.kind === 'rescan').length, by: ps[0] ? pname(ps[0].by) : '–' }; });
  const st = (arr, v) => arr.filter((x) => x.state === v).length;
  c.totals = { expected: k2.expected, detected: k2.firstDet.size, detectedFinal: k2.detected.size, notDetected: k2.expected - k2.firstDet.size, rescanFound: k2.detected.size - k2.firstDet.size,
    found: st(k2.nd, 'found_search') + st(k2.nd, 'tag_replaced'), moved: k2.moved.length, writtenOff: st(k2.nd, 'written_off'), open: st(k2.nd, 'followup'),
    unknown: k2.unknown.length, elsewhere: k2.elsewhere.length, ms: zonePasses.reduce((a, p) => a + p.ms, 0), zones: zs };
  Object.assign(c, { status: 'completed', completedAt: new Date().toISOString(), completedBy: me });
  await saveDoc('counts', c); return c;
}
export function waText(c) {
  const t = c.totals, st = storeById(c.store);
  return `Stock count completed\n${st.name} · ${fmtDate(c.snapshotAt)}\nExpected: ${fmtN(t.expected)}\nDetected: ${fmtN(t.detected)} (${pct(t.detected, t.expected)})\nAccounted for after checks: ${fmtN(t.expected - t.open)}\nWritten off: ${t.writtenOff} · Still open: ${t.open}\nUnknown tags: ${t.unknown} · Duration: ${dur(t.ms)}`;
}

/* ---------- approvals ---------- */
export async function propose(kind, storeId, subject, payload, countId, me) {
  const a = { id: 'APR-' + uid(), kind, store: storeId, subject, payload: payload || {}, count: countId || null, status: 'pending', by: me, createdAt: new Date().toISOString() };
  if (countId) await setRes(S.counts[countId], subject, 'awaiting');
  await saveDoc('approvals', a);
  if (canManage(me, storeId)) await decide(a.id, true, 'Proposed by a manager', me);
  return a;
}
export async function decide(id, approve, note, me) {
  const a = S.approvals[id]; const c = a.count && S.counts[a.count];
  if (approve) {
    const ctx = { by: a.by, ap: me, ref: a.count || a.id, note: note || null };
    if (a.kind === 'write_off') { await applyMove([a.subject], 'write_off', ctx); if (c) c.res[a.subject] = 'written_off'; }
    if (a.kind === 'transfer_correction') { delete S.g.get(a.subject).stay; await applyMove([a.subject], 'transfer_correction', { ...ctx, dest: null }); if (c) c.res[a.subject] = 'corrected'; }
    if (a.kind === 'register_unknown') {
      const r = registerGarments(a.payload.sku, null, { store: a.store, kind: 'opening_stock', by: a.by, ref: ctx.ref, epcs: [a.subject], note: 'Unknown tag registered' });
      const g = S.g.get(r.serials[0]); const u = (S.config.sim.unknown[a.store] || []).find((x) => x.e === a.subject);
      if (u) { g.z = u.z; S.config.sim.unknown[a.store] = S.config.sim.unknown[a.store].filter((x) => x.e !== a.subject); }
      await r.done; if (c) c.res[a.subject] = 'registered';
    }
  } else if (c) c.res[a.subject] = 'open';
  Object.assign(a, { status: approve ? 'approved' : 'rejected', decidedBy: me, decidedAt: new Date().toISOString(), note: note || null });
  await saveDoc('approvals', a); if (c) await saveDoc('counts', c);
}
export async function retagGarment(serial, reason, me) {
  const g = S.g.get(serial); const p = product(g.k);
  const newEpc = sgtin96(S.config.prefix, p.ref, alloc('epc'));
  await applyMove([serial], 'retag', { by: me, newEpc, note: reason });
  g.ph = 'ok'; await saveGarments([serial]); return newEpc;
}
export async function removeUnknownTag(c, epc) {
  S.config.sim.unknown[c.store] = (S.config.sim.unknown[c.store] || []).filter((u) => u.e !== epc);
  await saveConfig(); await setRes(c, epc, 'removed');
}
