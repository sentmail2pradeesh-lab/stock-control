export const TZ = 'Asia/Kolkata';
export const fmtN = (n) => Number(n || 0).toLocaleString('en-IN');
export const rupees = (p) => '₹' + fmtN(Math.round((p || 0) / 100));
export const pct = (a, b) => (b ? ((a / b) * 100).toFixed(1) + '%' : '–');
export const fmtTime = (iso) => new Date(iso).toLocaleTimeString('en-IN', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false });
export const fmtDate = (iso) => new Date(iso).toLocaleDateString('en-IN', { timeZone: TZ, day: 'numeric', month: 'short' });
export const fmtDT = (iso) => fmtDate(iso) + ', ' + fmtTime(iso);
export const dayKey = (iso) => new Date(iso).toLocaleDateString('en-CA', { timeZone: TZ });
export const todayKey = () => dayKey(new Date().toISOString());
export function ymd(d = new Date()) {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: '2-digit', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(d);
  const g = (t) => p.find((x) => x.type === t).value;
  return { d: g('year') + g('month') + g('day'), t: g('hour') + g('minute') };
}
export const rnd = (n) => Math.floor(Math.random() * n);
export const rid = (n = 4) => Array.from({ length: n }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[rnd(31)]).join('');
export const uid = () => Date.now().toString(36) + rid(6).toLowerCase();
export const hex = (n) => Array.from({ length: n }, () => '0123456789ABCDEF'[rnd(16)]).join('');
export const dur = (ms) => { const s = Math.round(ms / 1000); return Math.floor(s / 60) + 'm ' + String(s % 60).padStart(2, '0') + 's'; };
export const fmtEpc = (e) => String(e).replace(/(.{4})(?=.)/g, '$1 ');
export const normEpc = (raw) => { const s = String(raw).replace(/[\s-]/g, '').toUpperCase(); return /^[0-9A-F]{24}$/.test(s) ? s : null; };
export const normSerial = (raw) => { const m = String(raw).trim().toUpperCase().match(/^S-?(\d{1,10})$/); return m ? 'S-' + m[1].padStart(7, '0') : null; };
export const initials = (n) => n.split(/\s+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

/* GS1 SGTIN-96: header 8 | filter 3 | partition 3 | company prefix + item reference 44 | serial 38 */
const PARTS = [[40, 12, 4, 1], [37, 11, 7, 2], [34, 10, 10, 3], [30, 9, 14, 4], [27, 8, 17, 5], [24, 7, 20, 6], [20, 6, 24, 7]];
export function sgtin96(prefix, itemRef, serial) {
  const p = PARTS.findIndex((x) => x[1] === prefix.length);
  const [cb, , ib] = PARTS[p];
  let v = 0x30n; v = (v << 3n) | 1n; v = (v << 3n) | BigInt(p);
  v = (v << BigInt(cb)) | BigInt(prefix); v = (v << BigInt(ib)) | BigInt(itemRef); v = (v << 38n) | BigInt(serial);
  return v.toString(16).toUpperCase().padStart(24, '0');
}
