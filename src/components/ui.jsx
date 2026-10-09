import React from 'react';

export const cx = (...a) => a.filter(Boolean).join(' ');

const BTN = {
  base: 'inline-flex items-center justify-center gap-1.5 rounded-[10px] border text-center no-underline cursor-pointer transition disabled:opacity-50 disabled:cursor-not-allowed',
  size: { md: 'min-h-11 px-4 text-[15px]', sm: 'min-h-9 px-3 text-sm', lg: 'min-h-14 px-4 text-[17px] w-full' },
  variant: {
    default: 'bg-surface text-ink border-field hover:border-accent hover:text-ink',
    primary: 'bg-accent text-white border-accent font-semibold hover:brightness-110 hover:text-white',
    danger: 'bg-surface text-bad border-bad hover:text-bad',
    hero: 'bg-white text-[#0F5F5A] border-white font-semibold hover:text-[#0A4441]',
  },
};
export const btnCls = (variant = 'default', size = 'md', className) => cx(BTN.base, BTN.size[size], BTN.variant[variant], className);
export function Button({ variant, size, className, ...p }) { return <button type="button" className={btnCls(variant, size, className)} {...p} />; }
export function LinkBtn({ variant, size, className, ...p }) { return <a className={btnCls(variant, size, className)} {...p} />; }
export function TextBtn({ className, ...p }) { return <button type="button" className={cx('bg-transparent border-0 p-0 text-accent underline cursor-pointer min-h-8', className)} {...p} />; }

const CHIP = { ok: 'bg-accent-soft text-accent-ink', warn: 'bg-warn-soft text-warn', bad: 'bg-bad-soft text-bad', info: 'bg-info-soft text-info', neutral: 'bg-line2 text-ink2' };
export const Chip = ({ kind = 'neutral', children }) => <span className={cx('inline-block text-xs font-semibold px-2 py-0.5 rounded-full whitespace-nowrap', CHIP[kind])}>{children}</span>;

export const Card = ({ flush, className, children, ...p }) => <section className={cx('bg-surface border border-line rounded-xl', flush ? 'overflow-hidden' : 'p-4', className)} {...p}>{children}</section>;
export const CardHead = ({ title, right, className }) => <div className={cx('flex justify-between items-center gap-2 px-4 py-3.5 border-b border-line2', className)}><H2>{title}</H2>{right}</div>;
export const CardFoot = ({ children }) => <div className="flex justify-between items-center gap-2 px-4 py-3 border-t border-line2 text-[13px] text-muted">{children}</div>;
export const Item = ({ className, children, ...p }) => <div className={cx('flex justify-between items-center gap-2.5 px-4 py-3 border-t border-line2 first:border-t-0', className)} {...p}>{children}</div>;
export const ItemText = ({ title, sub, mono, children }) => <span className="flex flex-col gap-0.5 min-w-0"><b className="font-semibold">{title}</b>{sub && <span className={mono ? 'font-mono text-[13px] text-muted' : 'text-[13px] text-muted'}>{sub}</span>}{children}</span>;
export const Empty = ({ children }) => <Item className="text-muted">{children}</Item>;

export const H1 = ({ children }) => <h1 className="text-2xl font-bold leading-tight m-0">{children}</h1>;
export const H2 = ({ children }) => <h2 className="text-[17px] font-semibold m-0">{children}</h2>;
export const H3 = ({ children, className }) => <h3 className={cx('text-[13px] font-semibold text-muted m-0', className)}>{children}</h3>;
export const Mono = ({ children, className }) => <span className={cx('font-mono text-[13px]', className)}>{children}</span>;
export const Small = ({ children, className }) => <span className={cx('text-[13px] text-muted', className)}>{children}</span>;

export const inputCls = 'w-full min-h-11 px-2.5 rounded-lg border border-field bg-surface text-ink text-[15px] disabled:opacity-60';
export const scanCls = 'w-full min-h-13 px-3 rounded-lg border-2 border-accent bg-surface text-ink font-mono text-[15px]';
export const areaCls = 'w-full min-h-24 p-2.5 rounded-lg border border-field bg-surface text-ink font-mono text-sm leading-relaxed';
export const Field = ({ label, hint, className, children }) => <label className={cx('flex flex-col gap-1 text-[13px] text-ink2', className)}>{label}{children}{hint && <span className="text-xs text-muted">{hint}</span>}</label>;
/** Input that runs onEnter when Enter is pressed (scanners send Enter after each code). */
export const ScanInput = ({ onEnter, className, ...p }) => <input className={cx(scanCls, className)} autoComplete="off" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); onEnter?.(); } }} {...p} />;

const KPI = { none: 'bg-surface border border-line', warn: 'bg-warn-soft text-warn', ok: 'bg-accent-soft text-accent-ink' };
export const Kpi = ({ label, value, sub, tone = 'none' }) => (
  <div className={cx('flex flex-col gap-0.5 rounded-xl px-4 py-3.5', KPI[tone])}>
    <span className={cx('text-[13px]', tone === 'none' && 'text-muted')}>{label}</span><b className="text-[26px] font-semibold leading-tight">{value}</b>{sub != null && <span className={cx('text-[13px]', tone === 'none' && 'text-muted')}>{sub}</span>}
  </div>
);
const NOTE = { ok: 'bg-accent-soft text-accent-ink', warn: 'bg-warn-soft text-warn', bad: 'bg-bad-soft text-bad' };
export const Note = ({ tone = 'ok', children, className }) => <p className={cx('text-sm rounded-[10px] px-3 py-2.5 m-0', NOTE[tone], className)}>{children}</p>;

export function Tabs({ tabs, value, onChange }) {
  return (
    <div role="tablist" className="flex flex-wrap border-b border-line">
      {tabs.map(([id, label]) => (
        <button key={id} role="tab" type="button" aria-selected={value === id} onClick={() => onChange(id)} className={cx('bg-transparent border-0 border-b-[3px] px-3 py-2.5 cursor-pointer text-[15px]', value === id ? 'border-accent font-semibold text-ink' : 'border-transparent text-ink2')}>{label}</button>
      ))}
    </div>
  );
}
export const Table = ({ head, minW = 0, children }) => (
  <div className="overflow-x-auto"><table className="w-full border-collapse text-sm" style={{ minWidth: minW }}><thead><tr>{head.map((h, i) => <th key={i} className="text-left font-medium text-[13px] text-muted px-3 py-2.5 whitespace-nowrap">{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div>
);
export const Td = ({ className, children, ...p }) => <td className={cx('px-3 py-2.5 border-t border-line2 align-top', className)} {...p}>{children}</td>;
export const Tr = ({ onClick, children }) => <tr onClick={onClick} onKeyDown={onClick ? (e) => e.key === 'Enter' && onClick() : undefined} tabIndex={onClick ? 0 : undefined} className={onClick ? 'cursor-pointer hover:bg-ground' : undefined}>{children}</tr>;
export const FooterBar = ({ children }) => <div className="sticky bottom-0 bg-ground pt-3 pb-1 flex flex-col gap-2 [padding-bottom:calc(4px+env(safe-area-inset-bottom,0px))]">{children}</div>;
export const Row = ({ className, children }) => <div className={cx('flex flex-wrap items-center gap-2.5', className)}>{children}</div>;
export const Between = ({ className, children }) => <div className={cx('flex flex-wrap items-center justify-between gap-2.5', className)}>{children}</div>;
export const Stack = ({ className, children }) => <div className={cx('flex flex-col gap-2.5', className)}>{children}</div>;
export const Grid = ({ cols = 2, className, children }) => <div className={cx('grid gap-2.5', cols === 2 ? 'grid-cols-2' : cols === 3 ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-2 sm:grid-cols-4', className)}>{children}</div>;
export const Kpis = ({ children }) => <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(170px,1fr))]">{children}</div>;
export const Split = ({ children }) => <div className="flex flex-wrap gap-4 items-start [&>*]:flex-[1_1_340px] [&>*]:min-w-0">{children}</div>;
