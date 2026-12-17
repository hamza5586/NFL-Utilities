import { useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { AREAS, AREA_OF, primaryField } from '../data/schema'
import { useSnap } from '../data/hooks'
import { type Snap, type Status } from '../data/derive'
import { useNav } from '../ui/nav'
import { Card, PageHead, StatusChip, cx, fmt } from '../ui/kit'
import { ago, fmtDT } from '../lib/time'

const FILTERS: { v: Status | 'all'; label: string }[] = [{ v: 'all', label: 'All' }, { v: 'ok', label: 'Normal' }, { v: 'warn', label: 'Warning' }, { v: 'alarm', label: 'Out of range' }, { v: 'standby', label: 'Standby' }, { v: 'breakdown', label: 'Breakdown' }, { v: 'nodata', label: 'No data' }]

function keyReading(s: Snap) {
  const p = primaryField(s.id); if (!p || s.status === 'nodata') return '—'
  if (s.idle && p.f.op) return s.status === 'breakdown' ? 'Breakdown' : 'Standby'
  const r = s.readings[p.f.key]; if (!r) return '—'
  return typeof r.v === 'number' ? `${fmt(r.v, p.f.d ?? 1)} ${p.f.unit ?? ''}` : typeof r.v === 'boolean' ? (r.v ? 'Yes' : 'No') : String(r.v)
}

export default function Equipment() {
  const snap = useSnap()
  const openAsset = useNav(s => s.openAsset)
  const [q, setQ] = useState(''), [f, setF] = useState<Status | 'all'>('all'), [area, setArea] = useState('all')
  const rows = useMemo(() => Object.values(snap).filter(s => (f === 'all' || s.status === f) && (area === 'all' || s.area === area) && (!q || (s.asset.name + s.id + (s.asset.sub ?? '')).toLowerCase().includes(q.toLowerCase()))), [snap, q, f, area])
  const counts = useMemo(() => { const c: Record<string, number> = { all: Object.keys(snap).length }; Object.values(snap).forEach(s => { c[s.status] = (c[s.status] ?? 0) + 1 }); return c }, [snap])
  return (
    <div>
      <PageHead title="Equipment" sub="Every machine with its latest readings from the logsheet" />
      <Card pad={false}>
        <div className="flex flex-wrap items-center gap-3 p-4 border-b hairline">
          <div className="relative flex-1 min-w-[220px] max-w-[340px]"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-fg3" /><input className="input input-sm !pl-9 !font-sans" placeholder="Search equipment…" value={q} onChange={e => setQ(e.target.value)} /></div>
          <select className="input input-sm !w-auto" value={area} onChange={e => setArea(e.target.value)}><option value="all">All areas</option>{AREAS.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
          <div className="flex flex-wrap gap-1.5">{FILTERS.map(x => <button key={x.v} onClick={() => setF(x.v)} className={cx('chip cursor-pointer !h-[32px] !px-3', f === x.v ? 'text-white' : 'text-fg2')} style={f === x.v ? { background: 'var(--primary)' } : { background: 'var(--surface-2)' }}>{x.label} <span className="num opacity-70">{counts[x.v] ?? 0}</span></button>)}</div>
        </div>
        <div className="overflow-x-auto">
          <table className="tbl"><thead><tr><th>Status</th><th>Equipment</th><th>Area</th><th>Key reading</th><th>Running hours</th><th>Last logged</th><th>By</th></tr></thead>
            <tbody>
              {rows.map(s => (
                <tr key={s.id} onClick={() => openAsset(s.id)} className="cursor-pointer">
                  <td><StatusChip s={s.status} /></td>
                  <td><p className="font-semibold">{s.asset.name}</p><p className="text-[12px] text-fg3 num">{s.id}{s.asset.sub ? ` · ${s.asset.sub}` : ''}</p></td>
                  <td className="text-fg2">{AREA_OF[s.area].name}</td>
                  <td className="num font-semibold">{keyReading(s)}</td>
                  <td className="num text-fg2">{s.readings.runHrs ? fmt(s.readings.runHrs.v as number, 0) + ' h' : '—'}</td>
                  <td className="text-fg2">{s.last ? <>{fmtDT(s.last)} <span className="text-fg3 text-[12px]">· {ago(s.last)}</span></> : <span className="text-fg3">Never</span>}</td>
                  <td className="text-fg2">{s.operator ?? '—'}</td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={7} className="text-center text-fg3 py-10">No equipment matches</td></tr>}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}
