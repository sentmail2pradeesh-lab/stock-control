/* Small building blocks shared by every screen. Each one is a thin wrapper around Tailwind classes,
 * so the look is defined in one place. */

export const cx = (...c) => c.filter(Boolean).join(' ');

const BTN_BASE = 'inline-flex items-center justify-center gap-1.5 min-h-11 px-4 rounded-[10px] border border-edge bg-surface text-ink text-[15px] font-sans cursor-pointer text-center no-underline hover:border-accent disabled:opacity-50 disabled:cursor-not-allowed';
const BTN_VARIANT = {
  default: '',
  primary: 'bg-accent border-accent text-white font-semibold hover:bg-accent-ink hover:border-accent-ink',
  danger: 'text-bad border-bad',
  hero: 'bg-white text-[#0F5F5A] border-white font-semibold hover:border-white',
};
const BTN_SIZE = { md: '', sm: 'min-h-9 text-sm px-3', big: 'min-h-14 text-[17px] w-full' };
export const btnCls = ({ variant = 'default', size = 'md', className } = {}) => cx(BTN_BASE, BTN_VARIANT[variant], BTN_SIZE[size], className);

export function Btn({ variant, size, className, type = 'button', ...rest }) {
  return <button type={type} className={btnCls({ variant, size, className })} {...rest} />;
}

/** A text-style button, used for inline actions such as "Discard this pass". */
export function LinkBtn({ className, type = 'button', ...rest }) {
  return <button type={type} className={cx('bg-transparent border-0 p-0 font-sans text-accent underline min-h-8 cursor-pointer text-[15px]', className)} {...rest} />;
}

export function Card({ flush, className, as: Tag = 'section', ...rest }) {
  return <Tag className={cx('bg-surface border border-line rounded-xl', flush ? 'overflow-hidden' : 'p-4', className)} {...rest} />;
}

/** Card header with a title on the left and optional content on the right. */
export function CardHead({ title, children, className }) {
  return (
    <div className={cx('flex justify-between items-center gap-2 px-4 py-3.5 border-b border-line2', className)}>
      {typeof title === 'string' ? <h2 className="text-[17px] font-semibold m-0">{title}</h2> : title}
      {children}
    </div>
  );
}

export const Stack = ({ className, ...rest }) => <div className={cx('flex flex-col gap-2.5', className)} {...rest} />;
export const Row = ({ className, ...rest }) => <div className={cx('flex gap-2.5 items-center flex-wrap', className)} {...rest} />;
export const Between = ({ className, ...rest }) => <div className={cx('flex justify-between items-center gap-2.5 flex-wrap', className)} {...rest} />;
export const Grid2 = ({ className, ...rest }) => <div className={cx('grid grid-cols-2 gap-2.5', className)} {...rest} />;
export const Grid3 = ({ className, ...rest }) => <div className={cx('grid grid-cols-2 min-[900px]:grid-cols-3 gap-2.5', className)} {...rest} />;

export const H1 = ({ className, ...rest }) => <h1 className={cx('text-2xl font-bold leading-tight m-0', className)} {...rest} />;
export const H2 = ({ className, ...rest }) => <h2 className={cx('text-[17px] font-semibold m-0', className)} {...rest} />;
export const H3 = ({ className, ...rest }) => <h3 className={cx('text-[13px] font-semibold text-muted m-0', className)} {...rest} />;

export const Mono = ({ className, ...rest }) => <span className={cx('font-mono text-[13px]', className)} {...rest} />;
export const Muted = ({ className, ...rest }) => <span className={cx('text-muted', className)} {...rest} />;
export const Small = ({ className, ...rest }) => <span className={cx('text-[13px]', className)} {...rest} />;
export const Tiny = ({ className, ...rest }) => <span className={cx('text-xs', className)} {...rest} />;

const CHIP_TONE = {
  neutral: 'bg-line2 text-ink2', ok: 'bg-accent-soft text-accent-ink', warn: 'bg-warn-soft text-warn',
  bad: 'bg-bad-soft text-bad', info: 'bg-info-soft text-info',
};
export function Chip({ tone = 'neutral', className, children }) {
  return <span className={cx('inline-block text-xs font-semibold px-2 py-[3px] rounded-full whitespace-nowrap', CHIP_TONE[tone] || CHIP_TONE.neutral, className)}>{children}</span>;
}

const NOTE_TONE = { ok: 'bg-accent-soft text-accent-ink', warn: 'bg-warn-soft text-warn', bad: 'bg-bad-soft text-bad' };
export function Note({ tone = 'ok', className, children, ...rest }) {
  return <div className={cx('text-sm rounded-[10px] px-3 py-2.5', NOTE_TONE[tone], className)} {...rest}>{children}</div>;
}

const KPI_BOX = { warn: 'bg-warn-soft border-transparent text-warn', ok: 'bg-accent-soft border-transparent text-accent-ink' };
export function Kpi({ tone, label, value, sub }) {
  return (
    <div className={cx('bg-surface border border-line rounded-xl px-4 py-3.5 flex flex-col gap-0.5', KPI_BOX[tone])}>
      <span className={cx('text-[13px]', !tone && 'text-muted')}>{label}</span>
      <b className="text-[26px] font-semibold">{value}</b>
      {sub && <span className={cx('text-[13px]', !tone && 'text-muted')}>{sub}</span>}
    </div>
  );
}

/** A labelled form field. */
export function Field({ label, className, children }) {
  return (
    <label className={cx('flex flex-col gap-1 text-[13px] text-ink2', className)}>
      <span>{label}</span>
      {children}
    </label>
  );
}

export const inputCls = 'text-[15px] text-ink bg-surface border border-edge rounded-lg min-h-11 px-2.5 w-full font-sans';
export const textareaCls = 'text-sm text-ink bg-surface border border-edge rounded-lg px-2.5 py-2 min-h-24 w-full font-mono leading-normal';
export const selectCls = inputCls;
/** The large, outlined field used for scanning or typing a code. */
export const scanCls = 'text-[15px] text-ink bg-surface border-2 border-accent rounded-lg min-h-13 px-2.5 w-full font-mono';
export const checkCls = 'w-5 h-5 m-0 shrink-0 accent-accent';

/** Items inside a flush card: rows separated by a rule. */
export const itemCls = 'flex justify-between items-center gap-2.5 px-4 py-3 border-t border-line2 first:border-t-0';
export const EmptyItem = ({ children }) => <div className={cx(itemCls, 'text-muted')}>{children}</div>;

/** Tab strip with an underline on the active tab. */
export function Tabs({ tabs, active, onChange, role = 'tablist' }) {
  return (
    <div role={role} className="flex gap-0 border-b border-line">
      {tabs.map(([id, label]) => (
        <button
          key={id} type="button" role="tab" aria-selected={active === id}
          onClick={() => onChange(id)}
          className={cx('bg-transparent border-0 font-sans text-[15px] px-3 py-2.5 cursor-pointer', active === id ? 'font-semibold border-b-[3px] border-accent text-ink' : 'text-ink2')}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/** A table inside a card. */
export const TableWrap = ({ className, ...rest }) => <div className={cx('overflow-x-auto', className)} {...rest} />;
export const thCls = 'text-left font-medium text-[13px] text-muted px-3 py-2.5 whitespace-nowrap';
export const tdCls = 'px-3 py-2.5 border-t border-line2 align-top';
