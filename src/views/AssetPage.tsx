import { useMemo } from 'react'
import { ArrowLeft, ChevronLeft, ChevronRight, ClipboardPen, Wrench, TriangleAlert } from 'lucide-react'
import { ALL_ASSETS, ASSET, AREA_OF } from '../data/schema'
import { useData } from '../data/store'
import { useList, useSnap } from '../data/hooks'
import { loadFactor, seriesOf, withThr, check, chemDays } from '../data/derive'
import { useNav } from '../ui/nav'
import { Btn, Card, Chip, Spark, StatusChip, cx, fmt } from '../ui/kit'
import { LineChart } from '../ui/Chart'
import { AREA_ICON } from '../ui/icons'
import { ago, fmtDT, fmtTime } from '../lib/time'

/** Full dashboard for ONE equipment: every reading as a tile, trend, history, maintenance. */
export default function AssetPage() {
  const { asset: id, assetField, setAssetField, openAsset, openLog, addMaint, go } = useNav()
  const snap = useSnap(), list = useList()
  const { thresholds, maint, settings, sheets } = useData()
  const s = id ? snap[id] : undefined
  const a = id ? ASSET[id] : undefined
  const fields = a?.fields ?? []
  const numFields = fields.filter(f => (f.type ?? 'num') === 'num')
  const sel = numFields.find(f => f.key === assetField) ?? numFields.find(f => !f.monotonic) ?? numFields[0]
  const selT = sel && id ? withThr(thresholds, id, sel) : undefined
  const since = Date.now() - 7 * 86400_000
  const pts = useMemo(() => (sel && id ? seriesOf(list, id, sel.key).filter(p => p.ts >= since).map(p => ({ ts: p.ts, v: p.v as number | null, sub: `Shift ${p.sheet.shift} · Round ${p.sheet.round} · ${p.sheet.operator}` })) : []), [list, id, sel?.key])
  const tableF = numFields.filter(f => !f.monotonic).slice(0, 6)
  const rows = useMemoRows(list, id ?? '', tableF.map(f => f.key))
  if (!s || !a || !id) { return <div className="text-fg3">Equipment not found. <button className="underline cursor-pointer" onClick={() => go('dashboard')}>Back to dashboard</button></div> }

  const area = AREA_OF[a.area], Icon = AREA_ICON[a.area]
  const idx = ALL_ASSETS.findIndex(x => x.id === id), prev = ALL_ASSETS[(idx - 1 + ALL_ASSETS.length) % ALL_ASSETS.length], next = ALL_ASSETS[(idx + 1) % ALL_ASSETS.length]
  const recs = maint.filter(m => m.asset === id)
  const lf = a.area === 'compressors' && id !== 'HDR' ? loadFactor(list, id) : null
  const cd = a.area === 'chemicals' ? chemDays(snap, settings.tankL).find(c => c.id === id) : null
  const sh = s.sheetKey ? sheets[s.sheetKey] : undefined

  return (
    <div className="space-y-5">
      {/* header */}
      <div className="flex flex-wrap items-center gap-3">
        <Btn onClick={() => go('dashboard')}><ArrowLeft size={16} />All equipment</Btn>
        <div className="flex-1" />
        <div className="flex items-center gap-1.5">
          <button onClick={() => openAsset(prev.id)} title={prev.name} className="btn btn-outline !px-2.5 cursor-pointer"><ChevronLeft size={18} /></button>
          <span className="text-[12.5px] text-fg3 num px-1">{idx + 1} / {ALL_ASSETS.length}</span>
          <button onClick={() => openAsset(next.id)} title={next.name} className="btn btn-outline !px-2.5 cursor-pointer"><ChevronRight size={18} /></button>
        </div>
      </div>

      <Card>
        <div className="flex flex-wrap items-center gap-5">
          <div className="size-[64px] rounded-2xl grid place-items-center" style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }}>{Icon && <Icon size={30} />}</div>
          <div className="flex-1 min-w-[220px]">
            <p className="text-[12.5px] text-fg3">{area.name}</p>
            <h1 className="text-[28px] font-bold tracking-tight leading-tight">{a.name}{a.sub && <span className="text-fg3 font-normal text-[18px]"> · {a.sub}</span>}</h1>
            <div className="flex flex-wrap items-center gap-2.5 mt-2"><StatusChip s={s.status} /><span className="num text-[12.5px] text-fg3">{a.id}</span>
              <span className="text-[12.5px] text-fg3">{s.last ? `Last logged ${fmtDT(s.last)} · ${ago(s.last)}${s.operator ? ` · ${s.operator}` : ''}` : 'Nothing logged yet'}</span></div>
          </div>
          <div className="flex gap-2.5"><Btn tone="primary" size="lg" onClick={() => openLog({ area: a.area })}><ClipboardPen size={17} />Enter readings</Btn><Btn size="lg" onClick={() => addMaint(id)}><Wrench size={17} />Maintenance</Btn></div>
        </div>
        {s.flags.length > 0 && <div className="mt-4 flex flex-wrap gap-2">{s.flags.map(fl => <Chip key={fl.f.key} tone={fl.c === 'range' ? 'alarm' : 'warn'}><TriangleAlert size={12} />{fl.f.label}: {fmt(fl.v as number, fl.f.d ?? 1)} {fl.f.unit}</Chip>)}</div>}
      </Card>

      {s.status === 'nodata' ? (
        <Card><p className="text-center text-fg3 py-10 text-[14px]">No readings entered for this equipment yet. Press <b>Enter readings</b> to add the first values.</p></Card>
      ) : (<>
        {/* every reading as a big tile */}
        <div className="grid gap-3.5" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(210px,1fr))' }}>
          {fields.map(f0 => {
            const f = withThr(thresholds, id, f0), r = s.readings[f.key], na = s.idle && f.op
            const c = r && !na ? check(f, r.v as any, undefined, s.idle) : 'empty'
            const col = c === 'range' ? 'var(--alarm)' : c === 'target' ? 'var(--warn)' : 'var(--text)'
            const isNum = (f.type ?? 'num') === 'num'
            const sp = isNum ? seriesOf(list, id, f.key).filter(p => p.v != null).slice(-14).map(p => p.v as number) : []
            const txt = !r || na ? (na ? 'n/a' : '—') : typeof r.v === 'number' ? fmt(r.v, f.d ?? 1) : typeof r.v === 'boolean' ? (r.v ? 'Yes' : 'No') : String(r.v)
            const on = sel?.key === f.key
            return (
              <button key={f.key} disabled={!isNum} onClick={() => setAssetField(f.key)} className={cx('card text-left px-4 py-3.5 transition-all', isNum && 'cursor-pointer hover:-translate-y-0.5')} style={{ boxShadow: on ? 'inset 0 0 0 2px var(--primary)' : undefined, borderLeft: `4px solid ${c === 'range' ? 'var(--alarm)' : c === 'target' ? 'var(--warn)' : 'var(--ok)'}` }}>
                <p className="text-[12.5px] text-fg3 leading-snug min-h-[18px]">{f.label}</p>
                <p className="num mt-1.5 leading-none"><span className="text-[30px] font-bold" style={{ color: na ? 'var(--text-3)' : col }}>{txt}</span> <span className="text-[13px] text-fg3">{!na && r ? f.unit : ''}</span></p>
                <div className="flex items-end justify-between mt-2.5 gap-2">
                  <p className="text-[11.5px] text-fg3 num">{f.target ? `normal ${f.target[0]}–${f.target[1]}` : f.min != null && f.max != null && !f.monotonic ? `range ${f.min}–${f.max}` : ' '}</p>
                  {sp.length > 1 && <Spark data={sp} w={64} h={24} color={col === 'var(--text)' ? 'var(--primary)' : col} />}
                </div>
              </button>
            )
          })}
        </div>

        {sel && selT && (
          <Card title={`${sel.label}${sel.unit ? ` (${sel.unit})` : ''} — last 7 days`} sub="Click any reading tile above to change this chart">
            <LineChart series={[{ name: a.name, color: 'var(--primary)', pts }]} band={selT.target} limits={[selT.min, selT.max]} unit={sel.unit} d={sel.d ?? 1} height={300} gapMs={(8 / settings.rps) * 2.5 * 3600_000} xMin={since} xMax={Date.now()} />
          </Card>
        )}

        <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
          <Card title="Recent entries" sub="Newest first" pad={false} className="xl:col-span-2">
            <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>Date & time</th>{tableF.map(f => <th key={f.key}>{f.label}{f.unit ? ` (${f.unit})` : ''}</th>)}<th>By</th></tr></thead>
              <tbody>{rows.map(r => <tr key={r.ts}><td className="num whitespace-nowrap">{fmtDT(r.ts)}</td>{tableF.map(f => <td key={f.key} className="num font-semibold">{r.v[f.key] != null ? fmt(r.v[f.key]!, f.d ?? 1) : '—'}</td>)}<td className="text-fg2">{r.by}</td></tr>)}
                {!rows.length && <tr><td colSpan={tableF.length + 2} className="text-center text-fg3 py-8">No entries yet</td></tr>}</tbody></table></div>
          </Card>
          <div className="space-y-5">
            {(lf != null || cd) && (
              <Card title="Worked out from your readings">
                {lf != null && <p className="text-[14px]">Load factor (last ~3 days): <b className="num">{fmt(lf, 0)}%</b><span className="block text-fg3 text-[12.5px]">loaded hours ÷ running hours</span></p>}
                {cd && <p className="text-[14px]">Stock left: <b className="num">{cd.days != null ? `${fmt(cd.days, 1)} days` : 'enter level + daily use'}</b></p>}
              </Card>
            )}
            <Card title="Maintenance history" action={<Btn size="sm" tone="ghost" onClick={() => addMaint(id)}>Add record</Btn>}>
              {recs.length ? <ul className="space-y-3">{recs.slice(0, 5).map(m => <li key={m.id} className="text-[13.5px]"><p className="flex items-center gap-2"><Chip tone={m.type === 'Breakdown' ? 'alarm' : m.type === 'Repair' ? 'warn' : 'primary'}>{m.type}</Chip><span className="num text-fg3 text-[12px]">{m.date}{m.hours != null ? ` · ${fmt(m.hours, 0)} h` : ''}</span></p><p className="text-fg2 mt-1">{m.note}</p></li>)}</ul> : <p className="text-[13.5px] text-fg3">No maintenance recorded yet.</p>}
            </Card>
          </div>
        </div>
        {sh && <p className="text-[12px] text-fg3 text-center">Latest values come from logsheet {sh.date} · Shift {sh.shift} · Round {sh.round} ({sh.status}) · {fmtTime(s.last!)}</p>}
      </>)}
    </div>
  )
}

function useMemoRows(list: ReturnType<typeof useList>, id: string, keys: string[]) {
  return useMemo(() => {
    const map = new Map<number, { ts: number; by: string; v: Record<string, number | null> }>()
    keys.forEach(k => seriesOf(list, id, k).forEach(p => { const e = map.get(p.ts) ?? { ts: p.ts, by: p.sheet.operator, v: {} }; e.v[k] = typeof p.v === 'number' ? p.v : null; map.set(p.ts, e) }))
    return [...map.values()].sort((x, y) => y.ts - x.ts).slice(0, 12)
  }, [list, id, keys.join()])
}
