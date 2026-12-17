import { useEffect, useRef, useState } from 'react'
import { fmtDT, fmtDate, fmtTime } from '../lib/time'

export interface Pt { ts: number; v: number | null; sub?: string }
export interface Ser { name: string; color: string; pts: Pt[] }

const niceTicks = (lo: number, hi: number, n = 5) => {
  const span = hi - lo || 1, raw = span / n, mag = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / mag
  const step = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * mag
  const out: number[] = []
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(10))
  return { ticks: out, step }
}

/** Manual-reading chart: solid line between consecutive readings, dashed bridge across missing rounds. */
export function LineChart({ series, band, limits, unit = '', d = 1, height = 320, xMin, xMax, gapMs = 3 * 3600_000 }: { series: Ser[]; band?: [number, number]; limits?: [number | undefined, number | undefined]; unit?: string; d?: number; height?: number; xMin?: number; xMax?: number; gapMs?: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(800)
  const [hover, setHover] = useState<{ x: number; pts: { s: Ser; p: Pt }[] } | null>(null)
  useEffect(() => { const el = ref.current; if (!el) return; const ro = new ResizeObserver(e => setW(Math.max(300, e[0].contentRect.width))); ro.observe(el); return () => ro.disconnect() }, [])

  const all = series.flatMap(s => s.pts.filter(p => p.v != null) as { ts: number; v: number }[])
  if (!all.length) return <div ref={ref} className="grid place-items-center text-fg3 text-[13px]" style={{ height }}>No readings in this period</div>
  const m = { l: 52, r: 16, t: 14, b: 30 }
  const x0 = xMin ?? Math.min(...all.map(p => p.ts)), x1 = Math.max(xMax ?? Math.max(...all.map(p => p.ts)), x0 + 3600_000)
  let lo = Math.min(...all.map(p => p.v), band?.[0] ?? Infinity), hi = Math.max(...all.map(p => p.v), band?.[1] ?? -Infinity)
  const pad = (hi - lo || 1) * 0.12; lo -= pad; hi += pad
  const { ticks } = niceTicks(lo, hi)
  const X = (t: number) => m.l + ((t - x0) / (x1 - x0)) * (w - m.l - m.r)
  const Y = (v: number) => height - m.b - ((v - lo) / (hi - lo)) * (height - m.t - m.b)
  const spanD = (x1 - x0) / 86400_000
  const nt = Math.min(7, Math.max(3, Math.floor((w - 80) / 110)))
  const xt: number[] = Array.from({ length: nt }, (_, i) => x0 + ((x1 - x0) * i) / (nt - 1))
  const lbl = (t: number) => (spanD <= 1.5 ? fmtTime(t) : spanD <= 5 ? `${fmtDate(t)} ${fmtTime(t)}` : fmtDate(t))

  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), k = r.width / (e.currentTarget.clientWidth || r.width) || 1, px = (e.clientX - r.left) / k
    let best: number | null = null
    for (const p of all) if (best === null || Math.abs(X(p.ts) - px) < Math.abs(X(best) - px)) best = p.ts
    if (best === null) return
    setHover({ x: X(best), pts: series.map(s => ({ s, p: s.pts.find(p => p.ts === best && p.v != null)! })).filter(o => o.p) })
  }

  return (
    <div ref={ref} className="relative w-full" style={{ height }}>
      <svg width={w} height={height} onMouseMove={onMove} onMouseLeave={() => setHover(null)} role="img" aria-label="Trend chart">
        {band && <rect x={m.l} y={Y(band[1])} width={w - m.l - m.r} height={Math.max(1, Y(band[0]) - Y(band[1]))} fill="var(--ok)" opacity={0.09} />}
        {ticks.map(t => <g key={t}><line x1={m.l} x2={w - m.r} y1={Y(t)} y2={Y(t)} stroke="var(--line)" /><text x={m.l - 8} y={Y(t) + 4} textAnchor="end" fontSize={11} fontFamily="var(--font-mono)" fill="var(--text-3)">{+t.toFixed(2)}</text></g>)}
        {limits?.map((l, i) => l != null && l >= lo && l <= hi && <g key={i}><line x1={m.l} x2={w - m.r} y1={Y(l)} y2={Y(l)} stroke="var(--alarm)" strokeDasharray="5 4" opacity={0.55} /><text x={w - m.r - 4} y={Y(l) - 4} textAnchor="end" fontSize={10} fill="var(--alarm)">{i ? 'max' : 'min'} {l}</text></g>)}
        {band && <text x={m.l + 6} y={Y(band[1]) + 13} fontSize={10.5} fill="var(--ok)" opacity={0.9}>normal {band[0]}–{band[1]}</text>}
        {xt.map((t, i) => <text key={i} x={X(t)} y={height - 9} textAnchor={i === 0 ? 'start' : i === xt.length - 1 ? 'end' : 'middle'} fontSize={11} fontFamily="var(--font-mono)" fill="var(--text-3)">{lbl(t)}</text>)}
        {series.map(s => {
          const pts = s.pts.filter(p => p.v != null) as { ts: number; v: number }[]
          const segs: { a: typeof pts[0]; b: typeof pts[0]; gap: boolean }[] = []
          for (let i = 1; i < pts.length; i++) segs.push({ a: pts[i - 1], b: pts[i], gap: pts[i].ts - pts[i - 1].ts > gapMs })
          return (
            <g key={s.name}>
              {segs.map((g, i) => <line key={i} x1={X(g.a.ts)} y1={Y(g.a.v)} x2={X(g.b.ts)} y2={Y(g.b.v)} stroke={s.color} strokeWidth={g.gap ? 1.4 : 2.2} strokeDasharray={g.gap ? '4 5' : undefined} opacity={g.gap ? 0.55 : 1} strokeLinecap="round" />)}
              {pts.map(p => { const out = band && (p.v < band[0] || p.v > band[1]); return <circle key={p.ts} cx={X(p.ts)} cy={Y(p.v)} r={pts.length > 120 ? 1.6 : 3.4} fill={out ? 'var(--warn)' : s.color} stroke="var(--surface-1)" strokeWidth={1.2} /> })}
            </g>
          )
        })}
        {hover && <line x1={hover.x} x2={hover.x} y1={m.t} y2={height - m.b} stroke="var(--text-3)" strokeDasharray="3 3" />}
      </svg>
      {hover && (
        <div className="absolute pointer-events-none card px-3 py-2 text-[12px] z-10" style={{ left: Math.min(Math.max(8, hover.x + 12), w - 190), top: 8, boxShadow: 'var(--shadow-pop)' }}>
          <p className="num text-fg3">{fmtDT(hover.pts[0].p.ts)}</p>
          {hover.pts.map(o => <p key={o.s.name} className="flex items-center gap-2 mt-0.5"><span className="size-2 rounded-full" style={{ background: o.s.color }} /><span className="text-fg2">{o.s.name}</span><span className="num font-semibold ml-auto pl-3">{o.p.v!.toFixed(d)} {unit}</span></p>)}
          {hover.pts[0].p.sub && <p className="text-fg3 mt-1">{hover.pts[0].p.sub}</p>}
        </div>
      )}
    </div>
  )
}
