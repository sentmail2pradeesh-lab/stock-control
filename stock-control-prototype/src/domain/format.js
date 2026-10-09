/* Formatting, random ids and CSV helpers. No React and no state in here. */
export const fmtN = (n) => Number(n || 0).toLocaleString('en-IN');
export const rupees = (p) => '₹' + fmtN(Math.round((p || 0) / 100));
export const pct = (a, b) => (b ? ((a / b) * 100).toFixed(1) + '%' : '–');
export const TZ = 'Asia/Kolkata';
export const fmtTime = (iso) => new Date(iso).toLocaleTimeString('en-IN', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false });
export const fmtDate = (iso) => new Date(iso).toLocaleDateString('en-IN', { timeZone: TZ, day: 'numeric', month: 'short' });
export const fmtDT = (iso) => fmtDate(iso) + ', ' + fmtTime(iso);
export const dayKey = (iso) => new Date(iso).toLocaleDateString('en-CA', { timeZone: TZ });
export const ymd = (d = new Date()) => {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: '2-digit', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(d);
  const g = (t) => p.find((x) => x.type === t).value;
  return { d: g('year') + g('month') + g('day'), t: g('hour') + g('minute') };
};
export const rnd = (n) => Math.floor(Math.random() * n);
export const rid = (n = 4) => Array.from({ length: n }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[rnd(31)]).join('');
export const uid = () => Date.now().toString(36) + rid(6).toLowerCase();
export const dur = (ms) => { const s = Math.round(ms / 1000); return Math.floor(s / 60) + 'm ' + String(s % 60).padStart(2, '0') + 's'; };
export const fmtEpc = (e) => String(e).replace(/(.{4})(?=.)/g, '$1 ');
export const normEpc = (raw) => { const s = String(raw).replace(/[\s-]/g, '').toUpperCase(); return /^[0-9A-F]{24}$/.test(s) ? s : null; };
export const normSerial = (raw) => { const m = String(raw).trim().toUpperCase().match(/^S-?(\d{1,10})$/); return m ? 'S-' + m[1].padStart(7, '0') : null; };
export const initials = (n) => n.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

export const csvCell = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
export const toCsv = (rows) => rows.map((r) => r.map(csvCell).join(',')).join('\n');
export function parseCsv(text) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"' && text[i + 1] === '"') { f += '"'; i++; } else if (ch === '"') q = false; else f += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { row.push(f); f = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
    else f += ch;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}
