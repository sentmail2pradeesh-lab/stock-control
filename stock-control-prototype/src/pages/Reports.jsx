import { S, UI, notify, toast } from '../domain/store.js';
import { storeById, pname, currentStore } from '../domain/moves.js';
import { waText } from '../domain/counts.js';

const NEEDS_OR_FOLLOW = new Set(['open', 'nosignal', 'visual_damaged', 'visual_absent', 'followup']);
import { offerFile } from '../domain/files.js';
import { go } from '../domain/actions.js';
import { fmtN, fmtDate, fmtTime, fmtDT, pct, dur, toCsv, fmtEpc } from '../domain/format.js';
import { Shell } from '../ui/Shell.jsx';
import { Btn, Card, CardHead, Chip, H1, H2, H3, Kpi, Small, Tiny, Between, Row, Stack, TableWrap, thCls, tdCls, selectCls, Mono } from '../ui/primitives.jsx';

/** Step 6. Every completed count keeps its item-level report and can be sent as a WhatsApp summary. */
export function ReportsPage({ args }) {
  const id = args[0];
  if (id && S.counts[id]?.status === 'completed') return <ReportView c={S.counts[id]} />;
  const sid = currentStore();
  const f = UI.filters.rs || sid;
  const list = Object.values(S.counts).filter((c) => c.status === 'completed' && c.store === f).sort((a, b) => b.snapshotAt.localeCompare(a.snapshotAt));
  return (
    <Shell title="Reports" sub="Completed counts">
      <Between>
        <H1>Reports</H1>
        <select className={selectCls + ' w-auto'} value={f} onChange={(e) => { UI.filters.rs = e.target.value; notify(); }}>
          {S.config.stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </Between>
      <Small className="text-muted">Send the summary to WhatsApp from the report. The store manager follows up on open exceptions.</Small>
      <Card flush>
        <TableWrap>
          <table className="w-full border-collapse text-sm">
            <thead><tr>
              <th className={thCls}>Completed</th><th className={thCls}>Expected</th><th className={thCls}>Detected</th>
              <th className={thCls}>Not detected</th><th className={thCls}>Unexpected</th><th className={thCls}>Unknown</th>
              <th className={thCls}>Duration</th><th className={thCls}>Completed by</th>
            </tr></thead>
            <tbody>
              {list.map((c) => {
                const t = c.totals;
                return (
                  <tr key={c.id} onClick={() => go('reports/' + c.id)} className="cursor-pointer hover:bg-ground">
                    <td className={tdCls}>{fmtDT(c.completedAt)}</td>
                    <td className={tdCls}>{fmtN(t.expected)}</td>
                    <td className={tdCls}>{pct(t.detected, t.expected)}</td>
                    <td className={tdCls}>{t.open ? <Chip tone="warn">{t.open} open</Chip> : 0}</td>
                    <td className={tdCls}>{t.elsewhere}</td>
                    <td className={tdCls}>{t.unknown}</td>
                    <td className={tdCls}>{dur(t.ms)}</td>
                    <td className={tdCls}>{pname(c.completedBy)}</td>
                  </tr>
                );
              })}
              {list.length === 0 && <tr><td colSpan={8} className="px-3 py-2.5 text-muted">No completed counts at {storeById(f).name} yet.</td></tr>}
            </tbody>
          </table>
        </TableWrap>
      </Card>
    </Shell>
  );
}

function ReportView({ c }) {
  const t = c.totals; const st = storeById(c.store); const wa = waText(c);
  const num = (st.whatsapp || '').replace(/\D/g, '');
  const r = c.report || { nd: [], ux: [], uk: [], appr: [] };
  const copy = async () => {
    try { await navigator.clipboard.writeText(wa); toast('Copied'); }
    catch { toast('Copy not allowed here. Select the text instead.'); }
  };
  const saveCsv = () => offerFile(c.id + '.csv', toCsv([
    ['count', c.id], ['store', st.name], ['expected', t.expected], ['detected_first_pass', t.detected], ['still_open', t.open],
    ['written_off', t.writtenOff], ['unknown_tags', t.unknown], ['scan_seconds', Math.round(t.ms / 1000)], [],
    ['zone', 'seconds', 'unique_tags', 'rescans'], ...t.zones.map((z) => [z.zone, z.secs, z.unique, z.rescans || 0]),
    [], ['not_detected_serial', 'tag', 'product', 'outcome'], ...r.nd.map((x) => [x.serial, x.epc, x.name, x.outcome]),
    [], ['unexpected_serial', 'tag', 'product', 'outcome'], ...r.ux.map((x) => [x.serial, x.epc, x.name, x.outcome]),
    [], ['unknown_tag', 'outcome'], ...r.uk.map((x) => [x.epc, x.outcome]),
  ]));

  return (
    <Shell title="Count report" sub={c.id}>
      <a href="#/reports" className="text-[13px]">← All reports</a>
      <Stack className="gap-1">
        <H1>{st.name} · {fmtDate(c.snapshotAt)}</H1>
        <Small className="text-muted">{fmtTime(c.snapshotAt)}–{fmtTime(c.completedAt)} · counted by {pname(c.startedBy)} · completed by {pname(c.completedBy)} · movements {c.locked ? 'paused' : 'reconciled against the snapshot'}{c.history ? ' · sample history' : ''}</Small>
      </Stack>

      <div className="grid grid-cols-2 min-[900px]:grid-cols-5 gap-2.5">
        <Kpi label="Expected" value={fmtN(t.expected)} sub={`snapshot at ${fmtTime(c.snapshotAt)}`} />
        <Kpi label="Detected, first pass" value={fmtN(t.detected)} sub={pct(t.detected, t.expected)} />
        <Kpi tone="ok" label="Accounted for" value={fmtN(t.expected - t.open)} sub="after rescans and checks" />
        <Kpi tone={t.open ? 'warn' : undefined} label="Still open" value={t.open} sub="manager follow-up" />
        <Kpi label="Scan time" value={dur(t.ms)} sub={`${t.zones.length} zones`} />
      </div>

      <div className="grid grid-cols-1 min-[900px]:grid-cols-2 gap-4 items-start">
        <Card className="flex flex-col gap-2">
          <H2>What happened to the {fmtN(t.notDetected)} not detected</H2>
          {[['Found on rescan', t.rescanFound || 0], ['Found by tag search or retag', t.found || 0], ['Sold or moved after the snapshot', t.moved], ['Written off with approval', t.writtenOff], ['Still open', t.open]].map(([label, v]) => (
            <div key={label} className="flex justify-between items-center text-[13px]"><span>{label}</span><b>{v}</b></div>
          ))}
          <H3 className="mt-1.5">Extra tags read</H3>
          <div className="flex justify-between items-center text-[13px]"><span>Unknown tags</span><b>{t.unknown}</b></div>
          <div className="flex justify-between items-center text-[13px]"><span>Registered elsewhere</span><b>{t.elsewhere}</b></div>
        </Card>

        <Card className="flex flex-col gap-2.5">
          <Between>
            <H2>WhatsApp summary</H2>
            <Small className="text-muted">{num ? '+' + num : 'No number set'}</Small>
          </Between>
          <div className="bg-[#E7EFE9] rounded-xl p-3">
            <p className="bg-white text-[#1A1F1C] rounded-[10px] p-3 whitespace-pre-line text-sm">{wa}</p>
          </div>
          <Row>
            <a href={`https://wa.me/${num}?text=${encodeURIComponent(wa)}`} target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center justify-center min-h-11 px-4 rounded-[10px] bg-accent border border-accent text-white font-semibold no-underline">
              Open in WhatsApp
            </a>
            <Btn onClick={copy}>Copy message</Btn>
          </Row>
          <Tiny className="text-muted">{num ? '' : "Add the store's WhatsApp number in Settings. "}The real system sends this automatically through the WhatsApp Business Platform.</Tiny>
        </Card>
      </div>

      <ItemTable title={`Not detected · ${r.nd.length}`} empty="Every expected garment was detected."
        head={['Serial', 'Tag', 'Product', 'Outcome']}
        rows={r.nd.map((x) => [<Mono key="s">{x.serial}</Mono>, <Mono key="e" className="text-muted">{fmtEpc(x.epc)}</Mono>, x.name, <Chip key="o" tone={NEEDS_OR_FOLLOW.has(x.tone) ? 'warn' : 'neutral'}>{x.outcome}</Chip>])} />
      <ItemTable title={`Unexpected registered · ${r.ux.length}`} empty="No registered garments turned up where they should not be."
        head={['Serial', 'Tag', 'Product', 'Outcome']}
        rows={r.ux.map((x) => [<Mono key="s">{x.serial}</Mono>, <Mono key="e" className="text-muted">{fmtEpc(x.epc)}</Mono>, x.name, x.outcome])} />
      <ItemTable title={`Unknown tags · ${r.uk.length}`} empty="No unknown tags were read."
        head={['Tag', 'Outcome']}
        rows={r.uk.map((x) => [<Mono key="e">{fmtEpc(x.epc)}</Mono>, x.outcome])} />
      <ItemTable title={`Approvals · ${r.appr.length}`} empty="No approvals were needed for this count."
        head={['Change', 'Subject', 'Reason', 'Proposed by', 'Decision']}
        rows={r.appr.map((a) => [a.kind.replace(/_/g, ' '), <Mono key="s">{/^S-/.test(a.subject) ? a.subject : fmtEpc(a.subject)}</Mono>, a.reason, pname(a.by),
          a.status === 'approved' ? `Approved by ${pname(a.decidedBy)}` : a.status === 'rejected' ? `Rejected by ${pname(a.decidedBy)}` : 'Pending'])} />

      <Card flush>
        <CardHead title="Zones"><Btn size="sm" onClick={saveCsv}>Download CSV</Btn></CardHead>
        <TableWrap>
          <table className="w-full border-collapse text-sm">
            <thead><tr><th className={thCls}>Zone</th><th className={thCls}>Time</th><th className={thCls}>Unique tags</th><th className={thCls}>Rescans</th></tr></thead>
            <tbody>
              {t.zones.map((z) => (
                <tr key={z.zone}>
                  <td className={tdCls}><b>{z.zone}</b></td>
                  <td className={tdCls}>{dur(z.secs * 1000)}</td>
                  <td className={tdCls}>{fmtN(z.unique)}</td>
                  <td className={tdCls}>{z.rescans || '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
      </Card>
    </Shell>
  );
}

function ItemTable({ title, head, rows, empty }) {
  return (
    <Card flush>
      <CardHead title={title} />
      <TableWrap>
        <table className="w-full border-collapse text-sm">
          <thead><tr>{head.map((h) => <th key={h} className={thCls}>{h}</th>)}</tr></thead>
          <tbody>
            {rows.map((cells, i) => <tr key={i}>{cells.map((cell, j) => <td key={j} className={tdCls}>{cell}</td>)}</tr>)}
            {rows.length === 0 && <tr><td colSpan={head.length} className="px-3 py-2.5 text-muted">{empty}</td></tr>}
          </tbody>
        </table>
      </TableWrap>
    </Card>
  );
}
