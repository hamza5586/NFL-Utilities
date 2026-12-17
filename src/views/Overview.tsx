import { useMemo, useState } from 'react'
import { Download, Printer, ClipboardCheck, Layers, TriangleAlert, ShieldAlert, CalendarX2, Wrench, Zap, Users } from 'lucide-react'
import { AREAS, ASSET, primaryField, type LAsset } from '../data/schema'
import { useData } from '../data/store'
import { useList, useSnap } from '../data/hooks'
import { hasVal, check, idleOf, withThr, seriesOf, hasData } from '../data/derive'
import { useNav } from '../ui/nav'
import { cx, fmt, Chip } from '../ui/kit'
import { LineChart } from '../ui/Chart'
import { computeAll } from '../data/consumption'
import { download, downloadXlsx, toCsv } from '../lib/files'
import { addDays, ymd, parseYmd, shiftStartMs, fmtDay, fmtDate, type Shift } from '../lib/time'

type Preset = 'today' | 'yesterday' | 'week' | 'month' | 'last30' | 'custom'
const PRESETS: [Preset, string][] = [['today', 'Today'], ['yesterday', 'Yesterday'], ['week', 'Last 7 days'], ['month', 'This month'], ['last30', 'Last 30 days'], ['custom', 'Pick dates']]
const SHIFTS: Shift[] = ['A', 'B', 'C']

function Stat({ icon: Icon, label, value, sub, tone }: { icon: typeof Zap; label: string; value: string; sub?: string; tone?: string }) {
  return (
    <div className="card p-4">
      <div className="flex items-center gap-2.5"><span className="size-9 rounded-xl grid place-items-center" style={{ background: tone ? `color-mix(in oklab, ${tone} 14%, transparent)` : 'var(--primary-soft)', color: tone ?? 'var(--primary)' }}><Icon size={18} /></span><p className="text-[12.5px] font-semibold text-fg3 leading-tight">{label}</p></div>
      <p className="num text-[32px] font-bold leading-none mt-3.5" style={{ color: tone }}>{value}</p>
      {sub && <p className="text-[12.5px] text-fg3 mt-2">{sub}</p>}
    </div>
  )
}

export default function Overview() {
  const list = useList(), snap = useSnap()
  const { thresholds, maint, settings } = useData()
  const openAsset = useNav(s => s.openAsset), go = useNav(s => s.go)
  const now = Date.now(), today = ymd(now)
  const [preset, setPreset] = useState<Preset>('today')
  const [cFrom, setCFrom] = useState(addDays(today, -6)), [cTo, setCTo] = useState(today)
  const [shift, setShift] = useState<'all' | Shift>('all')
  const [area, setArea] = useState('all'), [eq, setEq] = useState('all'), [fld, setFld] = useState('')

  const [from, to] = useMemo(() => {
    switch (preset) {
      case 'today': return [today, today]
      case 'yesterday': return [addDays(today, -1), addDays(today, -1)]
      case 'week': return [addDays(today, -6), today]
      case 'month': return [today.slice(0, 8) + '01', today]
      case 'last30': return [addDays(today, -29), today]
      default: return cFrom <= cTo ? [cFrom, cTo] : [cTo, cFrom]
    }
  }, [preset, cFrom, cTo, today])

  const areaObj = AREAS.find(a => a.id === area)
  const assets: LAsset[] = useMemo(() => (eq !== 'all' ? [ASSET[eq]].filter(Boolean) : areaObj ? areaObj.assets : AREAS.flatMap(a => a.assets)), [eq, area])
  const ids = useMemo(() => new Set(assets.map(a => a.id)), [assets])

  const R = useMemo(() => {
    const sheets = list.filter(s => s.date >= from && s.date <= to && (shift === 'all' || s.shift === shift) && assets.some(a => s.values[a.id] && Object.values(s.values[a.id]).some(hasVal)))
    const firstEver = list.filter(hasData).reduce((m, s) => Math.min(m, shiftStartMs(s.date, s.shift) + (s.round - 1) * (8 / settings.rps) * 3600_000), Infinity)
    const days: string[] = []; for (let d = from; d <= to; d = addDays(d, 1)) days.push(d)
    const logged = new Set(sheets.map(s => `${s.date}|${s.shift}|R${s.round}`))
    const buckets = days.map(d => {
      let exp = 0, got = 0
      for (const sh of SHIFTS) { if (shift !== 'all' && sh !== shift) continue
        for (let r = 1; r <= settings.rps; r++) { const st = shiftStartMs(d, sh) + (r - 1) * (8 / settings.rps) * 3600_000
          if (st > now || st < firstEver) continue; exp++; if (logged.has(`${d}|${sh}|R${r}`)) got++ } }
      return { d, exp, got }
    })
    const exp = buckets.reduce((a, b) => a + b.exp, 0), got = sheets.length
    let readings = 0, oor = 0, warn = 0, tot = 0, fil = 0
    const per: Record<string, { entries: number; oor: number; warn: number; vals: number[]; hrs: number[]; kwh: number[] }> = {}
    assets.forEach(a => { per[a.id] = { entries: 0, oor: 0, warn: 0, vals: [], hrs: [], kwh: [] } })
    const fieldStat: Record<string, { v: number[]; oor: number; warn: number; n: number }> = {}
    for (const sh of sheets) for (const a of assets) {
      const vals = sh.values[a.id]; if (!vals || !Object.values(vals).some(hasVal)) continue
      const p = per[a.id]; p.entries++
      const idle = idleOf(a, vals), pf = primaryField(a.id)
      for (const f0 of a.fields) { const f = withThr(thresholds, a.id, f0), v = vals[f.key]
        if (!(idle && f.op && !hasVal(v))) { tot++; if (hasVal(v)) fil++ }
        if (!hasVal(v)) continue
        readings++
        const fs = (fieldStat[f.key] ??= { v: [], oor: 0, warn: 0, n: 0 }); fs.n++
        if (typeof v === 'number') fs.v.push(v)
        const c = check(f, v as any, undefined, idle)
        if (c === 'range') { oor++; p.oor++; fs.oor++ } else if (c === 'target') { warn++; p.warn++; fs.warn++ }
        if (typeof v === 'number') { if (pf && f.key === pf.f.key && !(idle && f.op)) p.vals.push(v); if (f.key === 'runHrs') p.hrs.push(v); if (f.key === 'kwh') p.kwh.push(v) } }
    }
    const kwh = ['CH-01', 'CH-02', 'CH-03'].filter(i => ids.has(i)).reduce((t, i) => { const k = per[i].kwh; return k.length > 1 ? t + (Math.max(...k) - Math.min(...k)) : t }, 0)
    const hasChill = ['CH-01', 'CH-02', 'CH-03'].some(i => ids.has(i))
    const mrec = maint.filter(m => m.date >= from && m.date <= to && ids.has(m.asset))
    const ops = [...new Set(sheets.map(s => s.operator).filter(Boolean))]
    const dataPct = tot ? fil / tot : 0
    return { sheets, buckets, exp, got, readings, oor, warn, per, fieldStat, kwh, hasChill, mrec, ops, dataPct }
  }, [list, from, to, shift, assets, thresholds, maint, settings.rps])

  const single = eq !== 'all' ? ASSET[eq] : undefined
  const numF = single?.fields.filter(f => (f.type ?? 'num') === 'num') ?? []
  const selF = numF.find(f => f.key === fld) ?? numF.find(f => !f.monotonic) ?? numF[0]
  const pts = single && selF ? seriesOf(list, single.id, selF.key).filter(p => p.sheet.date >= from && p.sheet.date <= to && (shift === 'all' || p.sheet.shift === shift)).map(p => ({ ts: p.ts, v: p.v, sub: `Shift ${p.sheet.shift} · Round ${p.sheet.round} · ${p.sheet.operator}` })) : []
  const selT = single && selF ? withThr(thresholds, single.id, selF) : undefined

  const pct = R.exp ? R.got / R.exp : R.got ? 1 : 0
  const label = from === to ? fmtDay(from) : `${fmtDay(from)} → ${fmtDay(to)}`
  const scope = `${eq !== 'all' ? ASSET[eq].name : areaObj ? areaObj.name : 'All equipment'}${shift !== 'all' ? ` · Shift ${shift}` : ''}`

  const csv = () => {
    if (single) downloadXlsx(`overview_${single.id}_${from}_${to}.xlsx`, [['Reading', 'Unit', 'Entries', 'Min', 'Average', 'Max', 'Out of range', 'Warnings'], ...single.fields.map(f => { const s = R.fieldStat[f.key]; const v = s?.v ?? []; return [f.label, f.unit ?? '', s?.n ?? 0, v.length ? Math.min(...v) : '', v.length ? +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(3) : '', v.length ? Math.max(...v) : '', s?.oor ?? 0, s?.warn ?? 0] })])
    else downloadXlsx(`overview_${from}_${to}.xlsx`, [['Equipment', 'Area', 'Entries', 'Out of range', 'Warnings', 'Hours run', 'Key reading average'], ...assets.map(a => { const p = R.per[a.id]; return [a.name, AREAS.find(x => x.assets.some(y => y.id === a.id))?.name ?? '', p.entries, p.oor, p.warn, p.hrs.length > 1 ? Math.max(...p.hrs) - Math.min(...p.hrs) : '', p.vals.length ? +(p.vals.reduce((x, y) => x + y, 0) / p.vals.length).toFixed(3) : ''] })])
  }

  const CON = useMemo(() => computeAll(list, from, to), [list, from, to])
  const maxBar = Math.max(1, ...R.buckets.map(b => b.exp))
  return (
    <div className="space-y-5 print-area">
      <div className="card p-4 space-y-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="pillbar">{PRESETS.map(([v, l]) => <button key={v} onClick={() => setPreset(v)} className={cx('pill !h-[38px] !text-[13px]', preset === v && 'pill-on')}>{l}</button>)}</div>
          {preset === 'custom' && <div className="flex items-center gap-2"><input type="date" className="input !w-[160px]" value={cFrom} max={today} onChange={e => setCFrom(e.target.value)} /><span className="text-fg3">to</span><input type="date" className="input !w-[160px]" value={cTo} max={today} onChange={e => setCTo(e.target.value)} /></div>}
          <div className="ml-auto flex gap-2 no-print"><button onClick={csv} className="btn btn-outline"><Download size={15} />Excel (.xlsx)</button><button onClick={() => window.print()} className="btn btn-outline"><Printer size={15} />Print</button></div>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div><p className="label mb-1">Shift</p><div className="pillbar !gap-1.5">{(['all', 'A', 'B', 'C'] as const).map(s => <button key={s} onClick={() => setShift(s)} className={cx('pill !h-[38px] !px-4 !text-[13px]', shift === s && 'pill-on')}>{s === 'all' ? 'All shifts' : `Shift ${s}`}</button>)}</div></div>
          <div className="min-w-[190px]"><p className="label mb-1">Area</p><select className="input !font-sans" value={area} onChange={e => { setArea(e.target.value); setEq('all'); setFld('') }}><option value="all">All areas</option>{AREAS.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
          <div className="min-w-[190px]"><p className="label mb-1">Equipment</p><select className="input !font-sans" value={eq} onChange={e => { setEq(e.target.value); setFld('') }}><option value="all">All {areaObj ? areaObj.name.toLowerCase() : 'equipment'}</option>{(areaObj ? areaObj.assets : AREAS.flatMap(a => a.assets)).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
        </div>
        <p className="text-[13px] text-fg3"><b className="text-fg2">{scope}</b> · {label}</p>
      </div>

      <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(230px,1fr))' }}>
        <Stat icon={ClipboardCheck} label="Rounds logged" value={`${R.got}${R.exp ? ` / ${R.exp}` : ''}`} sub={R.exp ? `${Math.round(pct * 100)}% of scheduled rounds` : 'No rounds scheduled in this period'} tone={R.exp && pct < 0.8 ? 'var(--warn)' : 'var(--ok)'} />
        <Stat icon={Layers} label="Readings entered" value={R.readings.toLocaleString()} sub={R.got ? `Sheets ${Math.round(R.dataPct * 100)}% complete on average` : undefined} />
        <Stat icon={ShieldAlert} label="Out of range" value={String(R.oor)} sub="Readings outside the allowed limits" tone={R.oor ? 'var(--alarm)' : undefined} />
        <Stat icon={TriangleAlert} label="Warnings" value={String(R.warn)} sub="Readings outside the normal band" tone={R.warn ? 'var(--warn)' : undefined} />
        <Stat icon={CalendarX2} label="Rounds missed" value={String(Math.max(0, R.exp - R.got))} sub="Scheduled but nothing logged" tone={R.exp - R.got > 0 ? 'var(--alarm)' : undefined} />
        <Stat icon={Wrench} label="Maintenance records" value={String(R.mrec.length)} sub={R.mrec.length ? `${R.mrec.filter(m => m.type === 'Breakdown').length} breakdown` : 'None in this period'} />
        {R.hasChill && <Stat icon={Zap} label="Chiller energy used" value={R.kwh ? `${Math.round(R.kwh).toLocaleString()}` : '—'} sub="kWh, from the energy meter readings" />}
        <Stat icon={Users} label="Operators" value={String(R.ops.length)} sub={R.ops.slice(0, 3).join(', ') || 'No entries'} />
      </div>

      <div className="card p-5">
        <div className="flex items-center justify-between mb-3"><div><h3 className="text-[15px] font-semibold">Consumption — {label}</h3><p className="text-[12.5px] text-fg3">Previous meter total → latest total = what was used</p></div><button onClick={() => go('consumption')} className="btn btn-outline btn-sm no-print">Full consumption page</button></div>
        <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(205px,1fr))' }}>
          {(['steam', 'gas', 'diesel', 'chkwh', 'ro', 'raw'] as const).map(id => { const r = CON.by(id)
            return <div key={id} className="rounded-2xl px-4 py-3" style={{ background: 'var(--surface-2)' }}>
              <p className="text-[12px] font-semibold text-fg3">{r.row.label}</p>
              <p className="num text-[24px] font-bold leading-tight mt-1">{r.used != null ? fmt(r.used, r.row.d) : '—'} <span className="text-[12.5px] text-fg3 font-semibold">{r.row.unit}</span></p>
              <p className="num text-[11.5px] text-fg3 mt-0.5">{r.now != null ? `${r.prev != null ? fmt(r.prev, r.row.d) + ' → ' : ''}${fmt(r.now, r.row.d)}` : r.prev != null ? `last total ${fmt(r.prev, r.row.d)} · no new reading yet` : 'no meter reading yet'}</p>
            </div> })}
        </div>
        {CON.gasPerTon != null && <p className="text-[12.5px] text-fg3 mt-3">Gas per ton of steam: <b className="text-fg2 num">{fmt(CON.gasPerTon, 0)} Sm³</b>{CON.steamRate != null && <> · average steam rate <b className="text-fg2 num">{fmt(CON.steamRate, 1)} ton/h</b></>}</p>}
      </div>

      <div className="card p-5">
        <div className="mb-3"><h3 className="text-[15px] font-semibold">{from === to ? 'Progress through the day' : 'Daily logging progress'}</h3><p className="text-[12.5px] text-fg3">Green = all scheduled rounds logged · amber = some missed · red = most missed</p></div>
        {R.buckets.every(b => !b.exp) ? <p className="text-fg3 text-[13.5px] py-6 text-center">No scheduled rounds in this period.</p> : (
          <div className="flex items-end gap-1.5 overflow-x-auto pb-1" style={{ height: 150 }}>
            {R.buckets.map(b => { const p = b.exp ? b.got / b.exp : 0, col = p >= 0.95 ? 'var(--ok)' : p >= 0.6 ? 'var(--warn)' : 'var(--alarm)'
              return <div key={b.d} title={`${fmtDay(b.d)}: ${b.got} of ${b.exp} rounds logged`} className="flex-1 min-w-[22px] max-w-[64px] flex flex-col items-center justify-end h-full gap-1">
                <span className="num text-[10.5px] text-fg3">{b.exp ? `${b.got}/${b.exp}` : ''}</span>
                <div className="w-full rounded-t-[8px]" style={{ height: `${Math.max(4, (b.exp / maxBar) * p * 100 * 0.78)}%`, background: b.exp ? col : 'var(--surface-3)' }} />
                <span className="text-[10.5px] text-fg3 whitespace-nowrap">{fmtDate(parseYmd(b.d).getTime())}</span>
              </div> })}
          </div>)}
      </div>

      {single ? (<>
        <div className="card overflow-hidden">
          <div className="px-5 py-4 flex items-center justify-between"><div><h3 className="text-[15px] font-semibold">{single.name} — every reading in this period</h3><p className="text-[12.5px] text-fg3">Click a row to chart it below</p></div><button onClick={() => openAsset(single.id)} className="btn btn-outline btn-sm no-print">Open equipment dashboard</button></div>
          <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>Reading</th><th>Entries</th><th>Lowest</th><th>Average</th><th>Highest</th><th>Out of range</th><th>Warnings</th></tr></thead><tbody>
            {single.fields.map(f => { const s = R.fieldStat[f.key], v = s?.v ?? [], isN = (f.type ?? 'num') === 'num', d = f.d ?? 1
              return <tr key={f.key} onClick={() => isN && setFld(f.key)} className={cx(isN && 'cursor-pointer')} style={selF?.key === f.key ? { background: 'var(--primary-soft)' } : undefined}>
                <td className="font-medium">{f.label}{f.unit ? <span className="text-fg3 font-normal"> ({f.unit})</span> : ''}</td><td className="num">{s?.n ?? 0}</td>
                <td className="num">{v.length ? fmt(Math.min(...v), d) : '—'}</td><td className="num font-semibold">{v.length ? fmt(v.reduce((a, b) => a + b, 0) / v.length, d) : '—'}</td><td className="num">{v.length ? fmt(Math.max(...v), d) : '—'}</td>
                <td className="num" style={{ color: s?.oor ? 'var(--alarm)' : undefined }}>{s?.oor ?? 0}</td><td className="num" style={{ color: s?.warn ? 'var(--warn)' : undefined }}>{s?.warn ?? 0}</td></tr> })}
          </tbody></table></div>
        </div>
        {selF && selT && <div className="card p-5"><h3 className="text-[15px] font-semibold mb-2">{selF.label}{selF.unit ? ` (${selF.unit})` : ''}</h3>
          <LineChart series={[{ name: single.name, color: 'var(--primary)', pts }]} band={selT.target} limits={[selT.min, selT.max]} unit={selF.unit} d={selF.d ?? 1} height={300} gapMs={(8 / settings.rps) * 2.5 * 3600_000} xMin={shiftStartMs(from, 'A')} xMax={Math.min(now, shiftStartMs(addDays(to, 1), 'A'))} /></div>}
      </>) : (
        <div className="card overflow-hidden">
          <div className="px-5 py-4"><h3 className="text-[15px] font-semibold">Equipment summary</h3><p className="text-[12.5px] text-fg3">Click any row to see all of that equipment's readings for this period</p></div>
          <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>Equipment</th><th>Entries</th><th>Out of range</th><th>Warnings</th><th>Hours run</th><th>Key reading (avg)</th><th>Now</th></tr></thead><tbody>
            {assets.map(a => { const p = R.per[a.id], pf = primaryField(a.id), avg = p.vals.length ? p.vals.reduce((x, y) => x + y, 0) / p.vals.length : null, st = snap[a.id]
              return <tr key={a.id} onClick={() => { setEq(a.id); setFld('') }} className="cursor-pointer">
                <td><p className="font-semibold">{a.name}</p><p className="text-[12px] text-fg3">{a.sub ?? ''}</p></td><td className="num">{p.entries}</td>
                <td className="num" style={{ color: p.oor ? 'var(--alarm)' : undefined }}>{p.oor}</td><td className="num" style={{ color: p.warn ? 'var(--warn)' : undefined }}>{p.warn}</td>
                <td className="num">{p.hrs.length > 1 ? `${fmt(Math.max(...p.hrs) - Math.min(...p.hrs), 0)} h` : '—'}</td>
                <td className="num">{avg != null && pf ? `${fmt(avg, pf.f.d ?? 1)} ${pf.f.unit ?? ''}` : '—'}{pf && <span className="text-fg3 text-[11.5px] font-sans"> {pf.label}</span>}</td>
                <td>{st && <Chip tone={st.status === 'nodata' ? undefined : st.status === 'alarm' || st.status === 'breakdown' ? 'alarm' : st.status === 'warn' ? 'warn' : st.idle ? undefined : 'ok'}>{st.status === 'nodata' ? 'No data' : st.status === 'breakdown' ? 'Breakdown' : st.idle ? 'Standby' : st.status === 'alarm' ? 'Out of range' : st.status === 'warn' ? 'Warning' : 'Running'}</Chip>}</td></tr> })}
          </tbody></table></div>
        </div>
      )}
    </div>
  )
}
