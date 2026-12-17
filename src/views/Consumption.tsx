import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowRight, ArrowUp, Clock, Download, Droplets, Flame, FlaskConical, Fuel, Gauge, Minus, Printer, Search, TriangleAlert, Wind, Zap, RotateCcw } from 'lucide-react'
import { ALL_ASSETS, AREA_OF, fieldOf } from '../data/schema'
import { useList, useSnap } from '../data/hooks'
import { num } from '../data/derive'
import { computeAll, GROUPS, METERS, type Bucket, type RowRes, type ShiftSel } from '../data/consumption'
import { useNav } from '../ui/nav'
import { Chip, cx, fmt, Spark } from '../ui/kit'
import { download, toCsv } from '../lib/files'
import { addDays, fmtDate, fmtDay, fmtDT, parseYmd, ymd } from '../lib/time'

type Preset = 'today' | 'yesterday' | 'week' | 'month' | 'last30' | 'custom'
const PRESETS: [Preset, string][] = [['today', 'Today'], ['yesterday', 'Yesterday'], ['week', 'Last 7 days'], ['month', 'This month'], ['last30', 'Last 30 days'], ['custom', 'Pick dates']]
export const rangeOf = (preset: Preset, today: string, cf: string, ct: string): [string, string] => preset === 'today' ? [today, today] : preset === 'yesterday' ? [addDays(today, -1), addDays(today, -1)] : preset === 'week' ? [addDays(today, -6), today] : preset === 'month' ? [today.slice(0, 8) + '01', today] : preset === 'last30' ? [addDays(today, -29), today] : cf <= ct ? [cf, ct] : [ct, cf]
const daysBetween = (a: string, b: string) => Math.round((parseYmd(b).getTime() - parseYmd(a).getTime()) / 86400000) + 1
const ICON: Record<string, typeof Zap> = { steam: Flame, gas: Wind, diesel: Fuel, fw: Droplets, gasMain: Wind, chkwh: Zap, grid: Zap, genkwh: Zap, raw: Droplets, ro: Droplets, mk: Droplets, n2: Wind, chem: FlaskConical, hrsCh: Clock, hrsAir: Clock, hrsGen: Clock }
const TONE: Record<string, string> = { steam: 'var(--primary)', gas: 'var(--info)', diesel: 'var(--warn)', chkwh: 'var(--alarm)', grid: 'var(--alarm)', ro: 'var(--info)', raw: 'var(--info)' }
const bShort = (b: Bucket) => (b.iso && !b.label.startsWith('Shift') ? fmtDate(parseYmd(b.iso).getTime()) + (b.sh ? ` · ${b.sh}` : '') : b.label)
const bLong = (b: Bucket) => (b.iso && !b.label.startsWith('Shift') ? fmtDay(b.iso) + (b.sh ? ` · Shift ${b.sh}` : '') : `${b.label}`)

function Delta({ cur, prev }: { cur: number | null; prev: number | null }) {
  if (cur == null || prev == null || prev <= 0) return null
  const p = (cur - prev) / prev, flat = Math.abs(p) < 0.005, Ic = flat ? Minus : p > 0 ? ArrowUp : ArrowDown
  return <span className="inline-flex items-center gap-0.5 text-[12px] font-semibold num" style={{ color: flat ? 'var(--text-3)' : p > 0 ? 'var(--warn)' : 'var(--ok)' }}><Ic size={12} />{flat ? 'same' : `${Math.abs(p * 100).toFixed(Math.abs(p) < 0.1 ? 1 : 0)}%`}</span>
}

/* one-series bar chart: bars = this period, small tick = previous period */
function Bars({ labels, longs, vals, prev, unit, d, height = 270 }: { labels: string[]; longs: string[]; vals: (number | null)[]; prev?: (number | null)[]; unit: string; d: number; height?: number }) {
  const ref = useRef<HTMLDivElement>(null), [w, setW] = useState(700), [hi, setHi] = useState<number | null>(null)
  useEffect(() => { const el = ref.current; if (!el) return; const ro = new ResizeObserver(e => setW(Math.max(280, e[0].contentRect.width))); ro.observe(el); return () => ro.disconnect() }, [])
  const nums = [...vals, ...(prev ?? [])].filter((x): x is number => x != null)
  if (!nums.length) return <div ref={ref} className="grid place-items-center text-fg3 text-[13px]" style={{ height }}>No consumption could be worked out for this period yet</div>
  const m = { l: 56, r: 12, t: 12, b: 30 }, mx0 = Math.max(...nums, 1e-9)
  const step = (() => { const raw = mx0 / 4, mag = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / mag; return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * mag })()
  const top = Math.ceil(mx0 / step) * step, ticks: number[] = []; for (let v = 0; v <= top + 1e-9; v += step) ticks.push(v)
  const n = vals.length, slot = (w - m.l - m.r) / n, bw = Math.max(4, Math.min(46, slot * 0.62))
  const X = (i: number) => m.l + slot * i + slot / 2, Y = (v: number) => height - m.b - (v / top) * (height - m.t - m.b)
  const real = vals.filter((x): x is number => x != null), avg = real.length ? real.reduce((a, b) => a + b, 0) / real.length : null
  const every = Math.ceil(n / Math.max(2, Math.floor((w - m.l) / 62)))
  return (
    <div ref={ref} className="relative" onMouseLeave={() => setHi(null)}>
      <svg width={w} height={height} className="block">
        {ticks.map(t => <g key={t}><line x1={m.l} x2={w - m.r} y1={Y(t)} y2={Y(t)} stroke="var(--line)" strokeWidth={1} /><text x={m.l - 8} y={Y(t) + 4} textAnchor="end" className="num" fontSize={11} fill="var(--text-3)">{fmt(t, step < 1 ? 1 : 0)}</text></g>)}
        {vals.map((v, i) => <g key={i}>
          {hi === i && <rect x={m.l + slot * i} y={m.t} width={slot} height={height - m.t - m.b} fill="var(--surface-2)" />}
          {v != null && v > 0 && <path d={`M${X(i) - bw / 2},${Y(0)} V${Y(v) + 4} a4,4 0 0 1 4,-4 h${bw - 8} a4,4 0 0 1 4,4 V${Y(0)} Z`} fill="var(--primary)" opacity={hi == null || hi === i ? 1 : 0.55} />}
          {v === 0 && <rect x={X(i) - bw / 2} y={Y(0) - 2} width={bw} height={2} rx={1} fill="var(--text-3)" />}
          {prev && prev[i] != null && <line x1={X(i) - bw / 2 - 3} x2={X(i) + bw / 2 + 3} y1={Y(prev[i]!)} y2={Y(prev[i]!)} stroke="var(--text)" strokeWidth={2} strokeLinecap="round" opacity={0.7} />}
          {i % every === 0 && <text x={X(i)} y={height - 10} textAnchor="middle" fontSize={11} fill="var(--text-3)">{labels[i]}</text>}
          <rect x={m.l + slot * i} y={m.t} width={slot} height={height - m.t - m.b} fill="transparent" onMouseEnter={() => setHi(i)} onMouseMove={() => setHi(i)} />
        </g>)}
        {avg != null && n > 1 && <g><line x1={m.l} x2={w - m.r} y1={Y(avg)} y2={Y(avg)} stroke="var(--text-2)" strokeWidth={1.2} strokeDasharray="5 4" /></g>}
      </svg>
      {hi != null && <div className="absolute pointer-events-none rounded-xl px-3 py-2 text-[12.5px] shadow-lg" style={{ left: Math.min(Math.max(X(hi) - 80, 4), w - 176), top: 4, width: 168, background: 'var(--surface-1)', border: '1px solid var(--line-strong)' }}>
        <p className="font-semibold">{longs[hi]}</p>
        <p className="num mt-0.5">{vals[hi] != null ? <><b className="text-[15px]">{fmt(vals[hi], d)}</b> <span className="text-fg3">{unit}</span></> : <span className="text-fg3">no reading</span>}</p>
        {prev && prev[hi] != null && <p className="num text-fg3">before: {fmt(prev[hi], d)} {unit}</p>}
      </div>}
    </div>
  )
}

function Hero({ r, p, sel, onClick, shift }: { r: RowRes; p?: RowRes; sel: boolean; onClick: () => void; shift: ShiftSel }) {
  const Ic = ICON[r.row.id] ?? Gauge, tone = TONE[r.row.id] ?? 'var(--primary)', has = r.used != null, trend = r.buckets.filter((x): x is number => x != null)
  return (
    <button onClick={onClick} className="card p-4 text-left cursor-pointer transition" style={sel ? { boxShadow: `0 0 0 2px ${tone}` } : undefined}>
      <div className="flex items-center gap-2.5"><span className="size-9 rounded-xl grid place-items-center shrink-0" style={{ background: `color-mix(in oklab, ${tone} 14%, transparent)`, color: tone }}><Ic size={18} /></span><p className="text-[12.5px] font-semibold text-fg3 leading-tight">{r.row.label}</p></div>
      <div className="flex items-end justify-between gap-2 mt-3.5">
        <div><p className="num text-[30px] font-bold leading-none">{has ? fmt(r.used, r.row.d) : '—'}<span className="text-[13px] text-fg3 font-semibold ml-1.5">{r.row.unit}</span></p>
          <div className="mt-2 h-[18px]">{has && p && <Delta cur={r.used} prev={p.used} />}</div></div>
        {trend.length > 1 && <Spark data={trend} w={84} h={34} color={tone} />}
      </div>
      <p className="text-[12px] text-fg3 mt-2 num truncate">{shift !== 'all' ? `Shift ${shift} only, added up day by day` : r.now != null ? <>{r.prev != null && r.row.kind === 'total' ? <>{fmt(r.prev, r.row.d)} <ArrowRight size={10} className="inline" /> </> : null}{fmt(r.now, r.row.d)}</> : r.prev != null ? `Last total ${fmt(r.prev, r.row.d)} · no new reading` : 'No meter reading yet'}</p>
    </button>
  )
}

function Tile({ label, value, unit, sub }: { label: string; value: string; unit: string; sub?: string }) {
  return <div className="rounded-2xl px-4 py-3" style={{ background: 'var(--surface-2)' }}><p className="text-[12px] font-semibold text-fg3">{label}</p><p className="num text-[22px] font-bold leading-tight mt-0.5">{value} <span className="text-[12px] text-fg3 font-semibold">{unit}</span></p>{sub && <p className="text-[11.5px] text-fg3">{sub}</p>}</div>
}

const Lbl = ({ t, children, className }: { t: string; children: ReactNode; className?: string }) => <div className={className}><p className="label mb-1">{t}</p>{children}</div>

type Tab = 'dash' | 'meters' | 'days' | 'sp'

export default function Consumption() {
  const list = useList(), snap = useSnap(), go = useNav(s => s.go), openLog = useNav(s => s.openLog)
  const today = ymd(Date.now())
  const [preset, setPreset] = useState<Preset>('week'), [cf, setCf] = useState(addDays(today, -6)), [ct, setCt] = useState(today)
  const [shift, setShift] = useState<ShiftSel>('all'), [group, setGroup] = useState('all'), [eq, setEq] = useState('all'), [cmp, setCmp] = useState(true)
  const [fOpen, setFOpen] = useState(false), [tab, setTab] = useState<Tab>('dash'), [metric, setMetric] = useState('steam'), [q, setQ] = useState(''), [spF, setSpF] = useState<'all' | 'off' | 'slight' | 'none'>('all')
  const [from, to] = rangeOf(preset, today, cf, ct)
  const days = daysBetween(from, to), pTo = addDays(from, -1), pFrom = addDays(from, -days)
  const C = useMemo(() => computeAll(list, from, to, { shift, eq }), [list, from, to, shift, eq])
  const P = useMemo(() => {
    if (!cmp) return null
    const r = computeAll(list, pFrom, pTo, { shift, eq })
    /* the period before is only a fair comparison when most of it has readings; otherwise show nothing instead of a wrong % */
    r.rows.forEach(x => { const n = x.buckets.filter(v => v != null).length; if (n < 0.8 * x.buckets.length) x.used = null })
    return r
  }, [list, pFrom, pTo, shift, eq, cmp])
  const label = from === to ? fmtDay(from) : `${fmtDay(from)} → ${fmtDay(to)}`
  const scope = [eq !== 'all' ? ALL_ASSETS.find(a => a.id === eq)?.name : 'All equipment', shift !== 'all' ? `Shift ${shift} only` : 'All shifts', group !== 'all' ? group : null].filter(Boolean).join(' · ')
  const filtered = group !== 'all' || eq !== 'all' || shift !== 'all' || q !== ''
  const reset = () => { setGroup('all'); setEq('all'); setShift('all'); setQ('') }

  /* setpoint vs actual rows */
  const spAll = useMemo(() => {
    const pairs: [string, string, string][] = []
    ALL_ASSETS.forEach(a => {
      if (a.area === 'boiler') pairs.push([a.id, 'setP', 'steamP'])
      if (a.area === 'chillers') pairs.push([a.id, 'setT', 'cwOut'])
      if (a.area === 'compressors' && a.id !== 'HDR') pairs.push([a.id, 'setP', 'unloadP'])
      if (a.area === 'hotwater') pairs.push([a.id, 'setT', 'outT'])
      if (a.area === 'ahu') { pairs.push([a.id, 'setT', 'sat']); pairs.push([a.id, 'setRH', 'rh']) }
      if (a.id === 'NPG50') pairs.push([a.id, 'setP', 'press'])
    })
    return pairs.map(([id, s, a]) => { const st = snap[id], spv = num(st, s), av = num(st, a), fa = fieldOf(id, a)!, fs = fieldOf(id, s)!, as = ALL_ASSETS.find(x => x.id === id)!
      const dev = spv != null && av != null ? av - spv : null, rel = dev != null && spv ? Math.abs(dev) / Math.abs(spv) : null
      return { id, name: as.name, area: AREA_OF[as.area].name, spL: fs.label, actL: fa.label, unit: fa.unit ?? '', d: fa.d ?? 1, spv, av, dev, rel, idle: !!st?.idle } })
  }, [snap])
  const spKind = (x: (typeof spAll)[number]) => (x.idle ? 'idle' : x.spv == null ? 'none' : x.rel == null ? 'none' : x.rel <= 0.05 ? 'ok' : x.rel <= 0.1 ? 'slight' : 'off')
  const spRows = spAll.filter(x => (eq === 'all' || x.id === eq) && (spF === 'all' || (spF === 'none' ? spKind(x) === 'none' : spKind(x) === spF)))
  const spCount = (k: string) => spAll.filter(x => (eq === 'all' || x.id === eq) && spKind(x) === k).length

  /* equipment choices: anything with a meter or a setpoint */
  const eqOpts = useMemo(() => {
    const ids = new Set<string>([...METERS.flatMap(m => m.parts.map(p => p.asset)), ...spAll.map(x => x.id)])
    const byArea = new Map<string, { id: string; name: string }[]>()
    ALL_ASSETS.filter(a => ids.has(a.id)).forEach(a => { const n = AREA_OF[a.area].name; byArea.set(n, [...(byArea.get(n) ?? []), { id: a.id, name: a.name }]) })
    return [...byArea.entries()]
  }, [spAll])

  const rowsF = C.rows.filter(r => (group === 'all' || r.row.group === group) && (!q || r.row.label.toLowerCase().includes(q.toLowerCase())))
  const withData = rowsF.filter(r => r.row.kind === 'total' && r.buckets.some(x => x != null))
  const heroRows = group === 'all' && !q ? (['steam', 'gas', 'diesel', 'chkwh', 'ro', 'raw'] as const).filter(id => C.has(id)).map(id => C.by(id)) : rowsF.filter(r => r.row.main).concat(rowsF.filter(r => !r.row.main)).slice(0, 8)
  const trendRows = rowsF.filter(r => r.row.kind === 'total')
  const cur = trendRows.find(r => r.row.id === metric) ?? trendRows.find(r => r.buckets.some(x => x != null)) ?? trendRows[0]
  const curP = cur && P ? P.rows.find(r => r.row.id === cur.row.id) : undefined
  const anyData = C.rows.some(r => r.now != null || r.prev != null)
  const real = cur ? cur.buckets.filter((x): x is number => x != null) : []
  const hiI = cur && real.length ? cur.buckets.indexOf(Math.max(...real)) : -1, loI = cur && real.length ? cur.buckets.indexOf(Math.min(...real)) : -1
  const split = cur && cur.parts.length > 1 ? cur.parts.filter(p => p.used != null && p.used > 0) : []
  const splitTot = split.reduce((a, p) => a + (p.used ?? 0), 0)
  const bucketUnit = shift !== 'all' || from !== to ? 'day' : 'shift'

  const csv = () => download(`consumption_${from}_${to}.csv`, toCsv([['Group', 'Meter', 'Unit', 'Previous total', 'Latest total', 'Consumption', ...(P ? ['Before (same length)'] : []), ...C.buckets.map(bLong)],
    ...rowsF.flatMap(r => [[r.row.group, r.row.label, r.row.unit, r.prev ?? '', r.now ?? '', r.used ?? '', ...(P ? [P.rows.find(x => x.row.id === r.row.id)?.used ?? ''] : []), ...r.buckets.map(x => x ?? '')], ...(r.row.parts.length > 1 ? r.parts.map(p => ['', `   ${p.part.name}`, r.row.unit, p.prev ?? '', p.now ?? '', p.used ?? '', ...(P ? [''] : []), ...p.vals.map(x => x ?? '')]) : [])])]), 'text/csv')

  const xlsx = async () => {
    const { buildConsumptionXlsx } = await import('../lib/consumptionXlsx')
    const blob = buildConsumptionXlsx({
      C, P, rows: rowsF, hero: heroRows, dayCols: withData.filter(r => r.row.main).length >= 3 ? withData.filter(r => r.row.main) : withData.slice(0, 12), bucketLabels: C.buckets.map(bLong), bucketWord: bucketUnit,
      sp: spAll.filter(x => eq === 'all' || x.id === eq).map(x => ({ name: x.name, area: x.area, spL: x.spL, actL: x.actL, unit: x.unit, d: x.d, spv: x.spv, av: x.av, kind: spKind(x) })),
      days, shift, scope, label, cmpLabel: cmp ? (days === 1 ? fmtDay(pFrom) : `${fmtDay(pFrom)} → ${fmtDay(pTo)}`) : null, generated: new Date().toLocaleString('en-GB'),
    })
    download(`NFL_Consumption_${from}_to_${to}.xlsx`, blob)
  }

  const tiles = [
    C.gasPerTon != null && { l: 'Gas per ton of steam', v: fmt(C.gasPerTon, 0), u: 'Sm³/t' },
    C.dslPerTon != null && (C.by('diesel').used ?? 0) > 0 && { l: 'Diesel per ton of steam', v: fmt(C.dslPerTon, 1), u: 'L/t' },
    C.steamRate != null && { l: 'Average steam rate', v: fmt(C.steamRate, 1), u: 't/h' },
    C.fwPerTon != null && { l: 'Feed water per ton of steam', v: fmt(C.fwPerTon, 2), u: 'm³/t' },
    C.roRecovery != null && { l: 'RO product ÷ raw water', v: fmt(C.roRecovery * 100, 0), u: '%' },
  ].filter(Boolean) as { l: string; v: string; u: string }[]

  const tabs: [Tab, string][] = [['dash', 'Dashboard'], ['meters', 'All meters'], ['days', from === to ? 'Shift by shift' : 'Day by day'], ['sp', 'Setpoints vs actual']]
  const dayCols = (withData.filter(r => r.row.main).length >= 3 ? withData.filter(r => r.row.main) : withData).slice(0, 8)

  return (
    <div className="space-y-5 print-area">
      {/* ───────── filters ───────── */}
      <div className="card p-4 space-y-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="pillbar max-md:!flex-nowrap max-md:overflow-x-auto max-md:w-full max-md:pb-1">{PRESETS.map(([v, l]) => <button key={v} onClick={() => setPreset(v)} className={cx('pill !h-[38px] !text-[13px] shrink-0', preset === v && 'pill-on')}>{l}</button>)}</div>
          {preset === 'custom' && <div className="flex items-center gap-2"><input type="date" className="input !w-[160px]" value={cf} max={today} onChange={e => setCf(e.target.value)} /><span className="text-fg3">to</span><input type="date" className="input !w-[160px]" value={ct} max={today} onChange={e => setCt(e.target.value)} /></div>}
          <div className="ml-auto max-md:ml-0 max-md:w-full flex gap-2 no-print"><button onClick={() => setFOpen(o => !o)} className="btn btn-outline md:!hidden flex-1 justify-center">Filters{filtered ? ' ●' : ''}</button><button onClick={xlsx} className="btn btn-primary"><Download size={15} />Excel report (.xlsx)</button><button onClick={csv} className="btn btn-outline max-md:!hidden"><Download size={15} />CSV</button><button onClick={() => window.print()} className="btn btn-outline max-md:!hidden"><Printer size={15} />Print</button></div>
        </div>
        <div className={cx("flex flex-wrap items-end gap-3 no-print", !fOpen && "max-md:hidden")}>
          <Lbl t="Shift"><div className="pillbar !gap-1.5">{(['all', 'A', 'B', 'C'] as const).map(s => <button key={s} onClick={() => setShift(s)} className={cx('pill !h-[38px] !px-4 !text-[13px]', shift === s && 'pill-on')}>{s === 'all' ? 'All shifts' : `Shift ${s}`}</button>)}</div></Lbl>
          <Lbl t="Equipment" className="min-w-[210px]"><select className="input !font-sans" value={eq} onChange={e => setEq(e.target.value)}><option value="all">All equipment</option>{eqOpts.map(([a, os]) => <optgroup key={a} label={a}>{os.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</optgroup>)}</select></Lbl>
          <Lbl t="Find a meter" className="min-w-[180px]"><div className="relative"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-fg3" /><input className="input !font-sans !pl-9" placeholder="e.g. gas, water" value={q} onChange={e => setQ(e.target.value)} /></div></Lbl>
          <label className="flex items-center gap-2 h-[44px] cursor-pointer text-[13.5px] font-medium"><input type="checkbox" className="size-4 accent-[var(--primary)]" checked={cmp} onChange={e => setCmp(e.target.checked)} />Compare with the period before</label>
          {filtered && <button onClick={reset} className="btn btn-ghost h-[44px]"><RotateCcw size={14} />Clear filters</button>}
        </div>
        <div className={cx("flex flex-wrap items-center gap-2 no-print", !fOpen && "max-md:hidden")}><span className="label mr-1">Type</span>
          {['all', ...GROUPS].map(g => <button key={g} onClick={() => setGroup(g)} className={cx('pill !h-[34px] !px-3.5 !text-[12.5px]', group === g && 'pill-on')}>{g === 'all' ? 'Everything' : g}</button>)}</div>
        <p className="text-[13px] text-fg3"><b className="text-fg2">{scope}</b> · {label} · {days} day{days > 1 ? 's' : ''}{cmp && <span className="max-md:hidden"> · compared with {days === 1 ? fmtDay(pFrom) : `${fmtDate(parseYmd(pFrom).getTime())} → ${fmtDate(parseYmd(pTo).getTime())}`}</span>}</p>
      </div>

      {!anyData && <div className="card p-6 text-center"><Gauge size={28} className="mx-auto text-primary" /><p className="font-bold text-[16px] mt-2">Is selection mein koi meter reading nahi hai</p><p className="text-[13.5px] text-fg3 mt-1 max-w-[560px] mx-auto">Logsheet mein Boilers (steam / gas / diesel totals), Plant Meters (grid kWh, main gas), RO Plant (product water) aur Chillers (energy) ke meter totals likhein. Consumption = naya total − pichla total, apne aap nikal aati hai. Filters bhi check karein.</p><button className="btn btn-primary mt-4" onClick={() => openLog({ area: 'boiler' })}>Open Boilers logsheet</button></div>}

      <div className="pillbar no-print">{tabs.map(([v, l]) => <button key={v} onClick={() => setTab(v)} className={cx('pill', tab === v && 'pill-on')}>{l}</button>)}</div>

      {/* ───────── dashboard ───────── */}
      {tab === 'dash' && <>
        {heroRows.length ? <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(250px,1fr))' }}>
          {heroRows.map(r => <Hero key={r.row.id} r={r} p={P?.rows.find(x => x.row.id === r.row.id)} shift={shift} sel={cur?.row.id === r.row.id} onClick={() => { if (r.row.kind === 'total') setMetric(r.row.id) }} />)}
        </div> : <div className="card p-6 text-center text-fg3">No meters match these filters.</div>}

        {tiles.length > 0 && <div className="card p-5"><h3 className="text-[15px] font-semibold mb-3">Efficiency</h3><div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(210px,1fr))' }}>{tiles.map(t => <Tile key={t.l} label={t.l} value={t.v} unit={t.u} />)}</div></div>}

        {cur && <div className="grid gap-5" style={{ gridTemplateColumns: split.length ? 'minmax(0,1fr) 330px' : 'minmax(0,1fr)' }}>
          <div className="card p-5 min-w-0">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><h3 className="text-[15px] font-semibold">{cur.row.label} — {bucketUnit} by {bucketUnit}</h3><p className="text-[12.5px] text-fg3">{cur.row.unit} used in each {bucketUnit}{shift !== 'all' ? ` (Shift ${shift})` : ''}</p></div>
              <select className="input !w-[240px] !h-[38px] !font-sans no-print" value={cur.row.id} onChange={e => setMetric(e.target.value)}>{trendRows.map(r => <option key={r.row.id} value={r.row.id}>{r.row.label}</option>)}</select>
            </div>
            <div className="flex flex-wrap gap-x-7 gap-y-1 mt-3 mb-2 text-[13px]">
              <span className="text-fg3">Total <b className="num text-fg text-[15px]">{cur.used != null ? fmt(cur.used, cur.row.d) : '—'}</b> {cur.row.unit}</span>
              {real.length > 1 && <span className="text-fg3">Average <b className="num text-fg text-[15px]">{fmt(real.reduce((a, b) => a + b, 0) / real.length, cur.row.d)}</b></span>}
              {hiI >= 0 && real.length > 1 && <span className="text-fg3">Highest <b className="num text-fg text-[15px]">{fmt(cur.buckets[hiI], cur.row.d)}</b> ({bShort(C.buckets[hiI])})</span>}
              {loI >= 0 && real.length > 1 && <span className="text-fg3">Lowest <b className="num text-fg text-[15px]">{fmt(cur.buckets[loI], cur.row.d)}</b> ({bShort(C.buckets[loI])})</span>}
              {curP && <span className="text-fg3">Before <b className="num text-fg text-[15px]">{curP.used != null ? fmt(curP.used, cur.row.d) : '—'}</b> <Delta cur={cur.used} prev={curP.used} /></span>}
            </div>
            {<div className="flex gap-4 text-[12px] text-fg3 mb-1"><span className="inline-flex items-center gap-1.5"><span className="inline-block w-3 h-3 rounded-[3px]" style={{ background: 'var(--primary)' }} />This period</span>{real.length > 1 && <span className="inline-flex items-center gap-1.5"><span className="inline-block w-4 border-t border-dashed" style={{ borderColor: 'var(--text-2)' }} />Average</span>}{curP && <span className="inline-flex items-center gap-1.5"><span className="inline-block w-4 h-[2px] rounded" style={{ background: 'var(--text)', opacity: .7 }} />Same {bucketUnit} in the period before</span>}</div>}
            <Bars labels={C.buckets.map(bShort)} longs={C.buckets.map(bLong)} vals={cur.buckets} prev={curP && curP.buckets.length === cur.buckets.length ? curP.buckets : undefined} unit={cur.row.unit} d={cur.row.d} />
          </div>
          {split.length > 0 && <div className="card p-5">
            <h3 className="text-[15px] font-semibold">Who used it</h3><p className="text-[12.5px] text-fg3 mb-4">{cur.row.label}, by meter</p>
            <div className="space-y-4">{split.map(p => { const sh = splitTot ? (p.used ?? 0) / splitTot : 0
              return <div key={p.part.asset}><div className="flex items-baseline justify-between gap-2"><span className="text-[13.5px] font-medium">{p.part.name}</span><span className="num text-[13.5px]"><b>{fmt(p.used, cur.row.d)}</b> <span className="text-fg3 text-[12px]">{cur.row.unit}</span></span></div>
                <div className="h-2.5 rounded-full mt-1.5" style={{ background: 'var(--surface-3)' }}><div className="h-full rounded-full" style={{ width: `${Math.max(2, sh * 100)}%`, background: 'var(--primary)' }} /></div>
                <p className="text-[11.5px] text-fg3 mt-0.5 num">{(sh * 100).toFixed(0)}% of total</p></div> })}</div>
          </div>}
        </div>}
      </>}

      {/* ───────── all meters ───────── */}
      {tab === 'meters' && <div className="card overflow-hidden">
        <div className="px-5 py-4"><h3 className="text-[15px] font-semibold">Meters — previous total, latest total, consumption</h3><p className="text-[12.5px] text-fg3">Consumption = latest total − the last total before {from === to ? 'today' : 'this period'}.{shift !== 'all' && <> Shift {shift} only: total of that shift's consumption on each day (previous → latest above still show the full period).</>}</p></div>
        <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>Meter</th><th>Previous total</th><th>Latest total</th><th>Consumption</th>{P && <th>Period before</th>}{days > 1 && <th>Per day</th>}<th>Notes</th></tr></thead><tbody>
          {rowsF.length === 0 && <tr><td colSpan={7} className="text-center text-fg3 py-8">No meters match these filters.</td></tr>}
          {GROUPS.map(g => { const rs = rowsF.filter(r => r.row.group === g); if (!rs.length) return null; return [
            <tr key={g}><td colSpan={7} className="!py-2 text-[11.5px] uppercase tracking-wider font-bold text-primary" style={{ background: 'var(--surface-2)' }}>{g}</td></tr>,
            ...rs.flatMap(r => { const pr = P?.rows.find(x => x.row.id === r.row.id); return [
              <tr key={r.row.id}>
                <td className="font-semibold">{r.row.label} <span className="text-fg3 font-normal">({r.row.unit})</span></td>
                <td className="num">{r.prev != null ? fmt(r.prev, r.row.d) : '—'}{r.prevAt != null && <span className="block text-[11px] text-fg3 font-sans">{fmtDT(r.prevAt)}</span>}</td>
                <td className="num">{r.now != null ? fmt(r.now, r.row.d) : '—'}{r.nowAt != null && <span className="block text-[11px] text-fg3 font-sans">{fmtDT(r.nowAt)}</span>}</td>
                <td className="num font-bold text-[15px]">{r.used != null ? fmt(r.used, r.row.d) : '—'}</td>
                {P && <td className="num text-fg2">{pr?.used != null ? fmt(pr.used, r.row.d) : '—'} <Delta cur={r.used} prev={pr?.used ?? null} /></td>}
                {days > 1 && <td className="num text-fg2">{r.used != null ? fmt(r.used / days, r.row.d) : '—'}</td>}
                <td className="text-[12px]">{r.bad.length ? <span style={{ color: 'var(--alarm)' }}><TriangleAlert size={12} className="inline mr-1" />{r.bad[0]}</span> : r.row.kind === 'daily' && shift !== 'all' ? <span className="text-fg3">Daily tank figure — not split by shift</span> : r.now == null ? <span className="text-fg3">{r.prev != null ? 'No new reading in this period yet' : 'Not entered yet'}</span> : r.partial ? <span className="text-fg3">Counted from the first entry in this period</span> : r.missing.length ? <span className="text-fg3">No reading: {r.missing.join(', ')}</span> : null}</td>
              </tr>,
              ...(r.row.parts.length > 1 && r.now != null ? r.parts.map(p => <tr key={r.row.id + p.part.asset} className="text-fg2"><td className="!pl-9 text-[13px]">{p.part.name}</td><td className="num text-[13px]">{p.prev != null ? fmt(p.prev, r.row.d) : '—'}</td><td className="num text-[13px]">{p.now != null ? fmt(p.now, r.row.d) : '—'}</td><td className="num text-[13px] font-semibold">{p.used != null ? fmt(p.used, r.row.d) : '—'}</td>{P && <td />}{days > 1 && <td className="num text-[13px]">{p.used != null ? fmt(p.used / days, r.row.d) : '—'}</td>}<td className="text-[12px] text-fg3">{p.bad ? <span style={{ color: 'var(--alarm)' }}>{p.bad}</span> : p.now == null ? 'No reading' : ''}</td></tr>) : [])] })] })}
        </tbody></table></div>
      </div>}

      {/* ───────── day / shift ───────── */}
      {tab === 'days' && <div className="card overflow-hidden">
        <div className="px-5 py-4"><h3 className="text-[15px] font-semibold">{from === to ? 'Shift by shift' : shift !== 'all' ? `Day by day — Shift ${shift}` : 'Day by day'}</h3><p className="text-[12.5px] text-fg3">How much was used in each {bucketUnit}. Blank = no meter reading to work it out from. {dayCols.length ? '' : 'Nothing to show for these filters.'}</p></div>
        <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>{from === to ? 'Shift' : 'Date'}</th>{dayCols.map(r => <th key={r.row.id}>{r.row.label.replace(' by boilers', '').replace('Boiler ', '')}<span className="block text-[10.5px] text-fg3 font-normal normal-case">{r.row.unit}</span></th>)}{dayCols.some(r => r.row.id === 'steam') && dayCols.some(r => r.row.id === 'gas') && <th>Gas per ton<span className="block text-[10.5px] text-fg3 font-normal normal-case">Sm³/t</span></th>}</tr></thead><tbody>
          {C.buckets.map((b, i) => { const st = C.by('steam').buckets[i], g = C.by('gas').buckets[i]
            return <tr key={bLong(b)}><td className="font-semibold">{bLong(b)}</td>
              {dayCols.map(r => { const v = r.buckets[i], mx = Math.max(1e-9, ...r.buckets.map(x => x ?? 0))
                return <td key={r.row.id} className="num">{v != null ? fmt(v, r.row.d) : <span className="text-fg3">—</span>}{v != null && v > 0 && <span className="block h-1.5 rounded-full mt-1" style={{ width: `${Math.max(4, (v / mx) * 100)}%`, background: 'var(--primary)', opacity: .55 }} />}</td> })}
              {dayCols.some(r => r.row.id === 'steam') && dayCols.some(r => r.row.id === 'gas') && <td className="num">{st && g && st > 0 ? fmt(g / st, 0) : '—'}</td>}</tr> })}
          {dayCols.length > 0 && <tr style={{ background: 'var(--surface-2)' }}><td className="font-bold">Total</td>{dayCols.map(r => <td key={r.row.id} className="num font-bold">{r.used != null ? fmt(r.used, r.row.d) : '—'}</td>)}{dayCols.some(r => r.row.id === 'steam') && dayCols.some(r => r.row.id === 'gas') && <td className="num font-bold">{C.gasPerTon != null ? fmt(C.gasPerTon, 0) : '—'}</td>}</tr>}
        </tbody></table></div>
      </div>}

      {/* ───────── setpoints ───────── */}
      {tab === 'sp' && <div className="card overflow-hidden">
        <div className="px-5 py-4 flex flex-wrap items-center gap-3"><div className="mr-auto"><h3 className="text-[15px] font-semibold">Setpoints vs actual</h3><p className="text-[12.5px] text-fg3">Setpoint typed in the logsheet against the latest actual reading. Green = within 5% · amber = within 10% · red = more.</p></div>
          <div className="pillbar !gap-1.5 no-print">{([['all', `All (${spAll.filter(x => eq === 'all' || x.id === eq).length})`], ['off', `Off setpoint (${spCount('off')})`], ['slight', `Slightly off (${spCount('slight')})`], ['none', `Not entered (${spCount('none')})`]] as const).map(([v, l]) => <button key={v} onClick={() => setSpF(v)} className={cx('pill !h-[34px] !px-3.5 !text-[12.5px]', spF === v && 'pill-on')}>{l}</button>)}</div></div>
        <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>Equipment</th><th>Setpoint</th><th>Actual reading</th><th>Difference</th><th>Status</th></tr></thead><tbody>
          {spRows.length === 0 && <tr><td colSpan={5} className="text-center text-fg3 py-8">Nothing matches this filter.</td></tr>}
          {spRows.map((x, i) => <tr key={x.id + i}>
            <td><p className="font-semibold">{x.name}</p><p className="text-[12px] text-fg3">{x.area}</p></td>
            <td className="num">{x.spv != null ? <>{fmt(x.spv, x.d)} <span className="text-fg3 text-[12px]">{x.unit}</span></> : <span className="text-fg3">not entered</span>}<span className="block text-[11px] text-fg3 font-sans">{x.spL}</span></td>
            <td className="num">{x.av != null ? <>{fmt(x.av, x.d)} <span className="text-fg3 text-[12px]">{x.unit}</span></> : '—'}<span className="block text-[11px] text-fg3 font-sans">{x.actL}</span></td>
            <td className="num">{x.dev != null ? `${x.dev > 0 ? '+' : ''}${fmt(x.dev, x.d)} ${x.unit}` : '—'}</td>
            <td>{x.idle ? <Chip>Standby</Chip> : x.rel == null ? <Chip>No data</Chip> : <Chip tone={x.rel <= 0.05 ? 'ok' : x.rel <= 0.1 ? 'warn' : 'alarm'}>{x.rel <= 0.05 ? 'On setpoint' : x.rel <= 0.1 ? 'Slightly off' : 'Off setpoint'}</Chip>}</td></tr>)}
        </tbody></table></div>
      </div>}
      <p className="text-[12px] text-fg3 no-print">Meter totals ke liye Logsheet kholein: <button className="underline cursor-pointer" onClick={() => go('logsheet')}>Logsheet</button> → Boilers / Plant Meters / RO Plant.</p>
    </div>
  )
}
