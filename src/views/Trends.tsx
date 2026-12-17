import { useMemo } from 'react'
import { Download } from 'lucide-react'
import { AREAS, ASSET, type Field } from '../data/schema'
import { useData } from '../data/store'
import { useList } from '../data/hooks'
import { seriesOf, withThr } from '../data/derive'
import { useNav } from '../ui/nav'
import { Btn, Card, Chip, PageHead, Segmented, fmt } from '../ui/kit'
import { LineChart, type Ser } from '../ui/Chart'
import { download, downloadXlsx, toCsv } from '../lib/files'
import { fmtDT } from '../lib/time'

const COLORS = ['var(--p-chw)', 'var(--p-steam)', 'var(--p-n2)']
const isNum = (f: Field) => (f.type ?? 'num') === 'num'

export default function Trends() {
  const { trend, setTrend } = useNav()
  const list = useList()
  const { thresholds, settings } = useData()
  const area = AREAS.find(a => a.id === trend.area) ?? AREAS[0]
  const assets = area.assets.filter(a => a.fields.some(isNum))
  const asset = assets.find(a => a.id === trend.asset) ?? assets[0]
  const fields = asset.fields.filter(isNum)
  const field0 = fields.find(f => f.key === trend.field) ?? fields[0]
  const f = withThr(thresholds, asset.id, field0)
  const peers = assets.filter(a => a.id !== asset.id && a.fields.some(x => x.key === f.key))
  const ids = [asset.id, ...trend.extra.filter(id => peers.some(p => p.id === id))].slice(0, 3)
  const since = trend.days > 0 ? Date.now() - trend.days * 86400_000 : 0

  const series: Ser[] = useMemo(() => ids.map((id, i) => ({ name: ASSET[id].name, color: COLORS[i], pts: seriesOf(list, id, f.key).filter(p => p.ts >= since).map(p => ({ ts: p.ts, v: p.v, sub: `Shift ${p.sheet.shift} · Round ${p.sheet.round} · ${p.sheet.operator}` })) })), [list, ids.join(), f.key, since])
  const main = series[0].pts.filter(p => p.v != null) as { ts: number; v: number; sub?: string }[]
  const vals = main.map(p => p.v)
  const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null
  const outN = f.target ? vals.filter(v => v < f.target![0] || v > f.target![1]).length : 0
  const gap = (8 / settings.rps) * 2.5 * 3600_000

  const csv = () => {
    const stamps = [...new Set(series.flatMap(s => s.pts.map(p => p.ts)))].sort((a, b) => a - b)
    downloadXlsx(`trend_${ids.join('-')}_${f.key}.xlsx`, [['Time', ...series.map(s => `${s.name} ${f.label} (${f.unit ?? ''})`)], ...stamps.map(t => [fmtDT(t), ...series.map(s => s.pts.find(p => p.ts === t)?.v ?? '')])])
  }

  return (
    <div>
      <PageHead title="Trends" sub="How a reading changed over time. Dashed lines mean a round was not logged." action={<Btn onClick={csv}><Download size={15} />Download Excel</Btn>} />
      <Card className="mb-5">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div><label className="label">Area</label><select className="input mt-1.5 !font-sans" value={area.id} onChange={e => { const ar = AREAS.find(a => a.id === e.target.value)!; const a0 = ar.assets.find(a => a.fields.some(isNum))!; setTrend({ area: ar.id, asset: a0.id, field: a0.fields.filter(isNum)[0].key, extra: [] }) }}>{AREAS.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
          <div><label className="label">Equipment</label><select className="input mt-1.5 !font-sans" value={asset.id} onChange={e => { const a = assets.find(x => x.id === e.target.value)!; setTrend({ asset: a.id, field: a.fields.some(x => x.key === trend.field && isNum(x)) ? trend.field : a.fields.filter(isNum)[0].key, extra: [] }) }}>{assets.map(a => <option key={a.id} value={a.id}>{a.name}{a.sub ? ` · ${a.sub}` : ''}</option>)}</select></div>
          <div><label className="label">Reading</label><select className="input mt-1.5 !font-sans" value={field0.key} onChange={e => setTrend({ field: e.target.value, extra: [] })}>{fields.map(x => <option key={x.key} value={x.key}>{x.label}{x.unit ? ` (${x.unit})` : ''}</option>)}</select></div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-4 mt-4">
          <Segmented value={String(trend.days)} onChange={v => setTrend({ days: Number(v) })} options={[{ v: '1', label: '1 day' }, { v: '3', label: '3 days' }, { v: '7', label: '7 days' }, { v: '30', label: '30 days' }, { v: '0', label: 'All' }]} />
          {peers.length > 0 && <div className="flex flex-wrap items-center gap-2"><span className="text-[12.5px] text-fg3">Compare with:</span>{peers.map(p => { const on = trend.extra.includes(p.id); return <button key={p.id} onClick={() => setTrend({ extra: on ? trend.extra.filter(x => x !== p.id) : [...trend.extra, p.id].slice(0, 2) })} className="chip cursor-pointer !h-[30px]" style={on ? { background: 'var(--primary)', color: '#fff' } : { background: 'var(--surface-2)', color: 'var(--text-2)' }}>{p.name}</button> })}</div>}
        </div>
      </Card>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mb-5">
        {[['Latest', vals.length ? fmt(vals[vals.length - 1], f.d ?? 1) : '—'], ['Lowest', vals.length ? fmt(Math.min(...vals), f.d ?? 1) : '—'], ['Highest', vals.length ? fmt(Math.max(...vals), f.d ?? 1) : '—'], ['Average', fmt(avg, f.d ?? 1)], ['Outside normal', f.target ? `${outN} of ${vals.length}` : 'n/a']].map(([l, v]) => (
          <div key={l} className="card px-4 py-3"><p className="label">{l}</p><p className="num text-[24px] font-bold mt-1">{v} <span className="text-[13px] text-fg3 font-normal">{l !== 'Outside normal' ? f.unit : ''}</span></p></div>
        ))}
      </div>

      <Card title={`${field0.label}${f.unit ? ` (${f.unit})` : ''}`} sub={ids.map(i => ASSET[i].name).join(' · ')} action={<div className="flex gap-3 text-[12px] text-fg3">{series.map(s => <span key={s.name} className="flex items-center gap-1.5"><span className="w-4 h-[3px] rounded" style={{ background: s.color }} />{s.name}</span>)}</div>}>
        <LineChart series={series} band={f.target} limits={[f.min, f.max]} unit={f.unit} d={f.d ?? 1} height={360} gapMs={gap} xMin={since || undefined} xMax={Date.now()} />
      </Card>

      <Card className="mt-5" title="Readings" sub={`${asset.name} · newest first`} pad={false}>
        <div className="max-h-[360px] overflow-y-auto">
          <table className="tbl"><thead><tr><th>Date &amp; time</th><th>Value</th><th>Status</th><th>Shift / round</th><th>Operator</th></tr></thead>
            <tbody>{[...main].reverse().slice(0, 200).map(p => { const out = f.target && (p.v < f.target[0] || p.v > f.target[1]); return (
              <tr key={p.ts}><td className="num">{fmtDT(p.ts)}</td><td className="num font-semibold" style={{ color: out ? 'var(--warn)' : undefined }}>{fmt(p.v, f.d ?? 1)} {f.unit}</td><td>{f.target ? (out ? <Chip tone="warn">Outside normal</Chip> : <Chip tone="ok">Normal</Chip>) : '—'}</td><td className="text-fg2">{p.sub?.split(' · ').slice(0, 2).join(' · ')}</td><td className="text-fg2">{p.sub?.split(' · ')[2]}</td></tr>) })}
              {!main.length && <tr><td colSpan={5} className="text-center text-fg3 py-8">No readings in this period</td></tr>}</tbody></table>
        </div>
      </Card>
    </div>
  )
}
