import { useEffect, type ReactNode, type ButtonHTMLAttributes } from 'react'
import { X } from 'lucide-react'
import type { Status } from '../data/derive'

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')
export const fmt = (v: number | null | undefined, d = 0) => (v == null || Number.isNaN(v) ? '—' : v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }))

export const ST: Record<Status, { label: string; c: string; soft: string }> = {
  ok: { label: 'Normal', c: 'var(--ok)', soft: 'var(--ok-soft)' },
  warn: { label: 'Warning', c: 'var(--warn)', soft: 'var(--warn-soft)' },
  alarm: { label: 'Out of range', c: 'var(--alarm)', soft: 'var(--alarm-soft)' },
  standby: { label: 'Standby', c: 'var(--idle)', soft: 'var(--idle-soft)' },
  breakdown: { label: 'Breakdown', c: 'var(--alarm)', soft: 'var(--alarm-soft)' },
  nodata: { label: 'No data', c: 'var(--idle)', soft: 'var(--idle-soft)' },
}
export const Dot = ({ s, size = 9 }: { s: Status; size?: number }) => <span className="inline-block rounded-full shrink-0" style={{ width: size, height: size, background: s === 'nodata' ? 'transparent' : ST[s].c, boxShadow: s === 'nodata' ? `inset 0 0 0 1.5px ${ST[s].c}` : undefined }} />
export const StatusChip = ({ s, label }: { s: Status; label?: string }) => <span className="chip" style={{ background: ST[s].soft, color: ST[s].c }}><Dot s={s} size={7} />{label ?? ST[s].label}</span>
export const Chip = ({ tone = 'idle', children, className }: { tone?: 'ok' | 'warn' | 'alarm' | 'info' | 'idle' | 'primary'; children: ReactNode; className?: string }) => {
  const c = tone === 'primary' ? ['var(--primary)', 'var(--primary-soft)'] : [`var(--${tone})`, `var(--${tone}-soft)`]
  return <span className={cx('chip', className)} style={{ color: c[0], background: c[1] }}>{children}</span>
}

export function Card({ title, sub, action, children, className, pad = true }: { title?: ReactNode; sub?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={cx('card min-w-0', className)}>
      {(title || action) && (
        <header className="flex items-center justify-between gap-3 px-5 pt-4 pb-3">
          <div className="min-w-0"><h3 className="text-[15px] font-semibold text-fg truncate">{title}</h3>{sub && <p className="text-[12.5px] text-fg3 mt-0.5">{sub}</p>}</div>
          {action}
        </header>
      )}
      <div className={cx(pad && 'px-5 pb-5', !title && !action && pad && 'pt-5')}>{children}</div>
    </section>
  )
}

export function Btn({ tone = 'outline', size, className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: 'primary' | 'outline' | 'ghost' | 'danger'; size?: 'sm' | 'lg' }) {
  return <button {...p} className={cx('btn', `btn-${tone}`, size && `btn-${size}`, className)} />
}

export function Segmented<T extends string>({ value, options, onChange, size = 'md' }: { value: T; options: { v: T; label: ReactNode; c?: string }[]; onChange: (v: T) => void; size?: 'sm' | 'md' }) {
  return (
    <div role="tablist" className="inline-flex items-center rounded-[11px] p-[3px] gap-[2px]" style={{ background: 'var(--surface-3)' }}>
      {options.map(o => {
        const on = o.v === value
        return <button key={o.v} role="tab" aria-selected={on} onClick={() => onChange(o.v)} className={cx('rounded-[8px] font-semibold cursor-pointer whitespace-nowrap transition-colors', size === 'md' ? 'px-3.5 h-[34px] text-[13px]' : 'px-2.5 h-[28px] text-[12px]', on ? 'shadow-sm' : 'text-fg2 hover:text-fg')} style={on ? { background: 'var(--surface-1)', color: o.c ?? 'var(--text)', boxShadow: '0 1px 3px rgba(0,0,0,.12)' } : undefined}>{o.label}</button>
      })}
    </div>
  )
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} className="relative w-[40px] h-[22px] rounded-full cursor-pointer shrink-0 transition-colors" style={{ background: checked ? 'var(--primary)' : 'var(--surface-3)', boxShadow: 'inset 0 0 0 1px var(--line-strong)' }}>
      <span className="absolute top-[3px] size-4 rounded-full bg-white transition-all" style={{ left: checked ? 21 : 3, boxShadow: '0 1px 3px rgba(0,0,0,.3)' }} />
    </button>
  )
}

export function Modal({ open, onClose, title, children, wide, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean; footer?: ReactNode }) {
  useEffect(() => { if (!open) return; const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-[80] grid place-items-center p-4 no-print" style={{ background: 'rgba(4,20,18,.55)' }} onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-label={title} className={cx('pop card w-full max-h-[88vh] flex flex-col', wide ? 'max-w-[760px]' : 'max-w-[460px]')} style={{ boxShadow: 'var(--shadow-pop)' }}>
        <header className="flex items-center justify-between px-5 py-4 border-b hairline"><h3 className="text-[16px] font-semibold">{title}</h3><button onClick={onClose} className="text-fg3 hover:text-fg cursor-pointer p-1" aria-label="Close"><X size={18} /></button></header>
        <div className="p-5 overflow-y-auto">{children}</div>
        {footer && <footer className="px-5 py-3.5 border-t hairline flex justify-end gap-2">{footer}</footer>}
      </div>
    </div>
  )
}

export function Ring({ pct, size = 44, stroke = 5, color = 'var(--primary)' }: { pct: number; size?: number; stroke?: number; color?: string }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r
  return (
    <svg width={size} height={size} className="-rotate-90 shrink-0" aria-hidden>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-3)" strokeWidth={stroke} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - Math.max(0, Math.min(1, pct)))} style={{ transition: 'stroke-dashoffset .5s ease' }} />
    </svg>
  )
}

export function Spark({ data, w = 110, h = 34, color = 'var(--primary)' }: { data: number[]; w?: number; h?: number; color?: string }) {
  if (data.length < 2) return <div style={{ width: w, height: h }} className="grid place-items-center text-[11px] text-fg3">no trend yet</div>
  const min = Math.min(...data), max = Math.max(...data), span = max - min || 1
  const pts = data.map((v, i) => [2 + (i / (data.length - 1)) * (w - 4), h - 3 - ((v - min) / span) * (h - 6)])
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')
  const last = pts[pts.length - 1]
  return (
    <svg width={w} height={h} aria-hidden>
      <path d={`${d} L${w - 2},${h} L2,${h} Z`} fill={color} opacity={0.1} />
      <path d={d} fill="none" stroke={color} strokeWidth={1.8} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={last[0]} cy={last[1]} r={2.8} fill={color} />
    </svg>
  )
}

export function Empty({ icon, title, body, action }: { icon: ReactNode; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-12 gap-2">
      <div className="size-12 rounded-full grid place-items-center text-fg3" style={{ background: 'var(--surface-2)' }}>{icon}</div>
      <p className="text-[15px] font-semibold">{title}</p>
      {body && <p className="text-[13px] text-fg3 max-w-[340px]">{body}</p>}
      {action}
    </div>
  )
}

export function PageHead({ title, sub, action }: { title: string; sub?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
      <div><h1 className="text-[24px] font-bold tracking-tight">{title}</h1>{sub && <p className="text-[13.5px] text-fg3 mt-1">{sub}</p>}</div>
      {action}
    </div>
  )
}
