import { useEffect, useMemo, useState } from 'react'
import { Download, Save, Trash2, Wrench, TriangleAlert } from 'lucide-react'
import { ALL_ASSETS, ASSET, AREA_OF } from '../data/schema'
import { useData, type MaintType } from '../data/store'
import { useSnap } from '../data/hooks'
import { num } from '../data/derive'
import { useNav } from '../ui/nav'
import { Btn, Card, Chip, PageHead, fmt } from '../ui/kit'
import { download, downloadXlsx, toCsv } from '../lib/files'
import { ymd } from '../lib/time'

const TYPES: MaintType[] = ['Routine service', 'Inspection', 'Repair', 'Breakdown', 'Other']
const toneOf = (t: MaintType) => (t === 'Breakdown' ? 'alarm' : t === 'Repair' ? 'warn' : t === 'Routine service' ? 'ok' : 'info') as 'alarm' | 'warn' | 'ok' | 'info'

export default function Maintenance() {
  const snap = useSnap()
  const { maint, settings, addMaint, delMaint, toast, setSettings } = useData()
  const { maintAsset } = useNav()
  const [asset, setAsset] = useState(maintAsset ?? ALL_ASSETS[0].id)
  const [type, setType] = useState<MaintType>('Routine service')
  const [date, setDate] = useState(ymd(Date.now()))
  const [hours, setHours] = useState('')
  const [note, setNote] = useState(''), [parts, setParts] = useState('')
  const [fa, setFa] = useState('all'), [del, setDel] = useState<string | null>(null)

  useEffect(() => { if (maintAsset) setAsset(maintAsset) }, [maintAsset])
  useEffect(() => { const h = num(snap[asset], 'runHrs'); setHours(h != null ? String(h) : '') }, [asset])

  const due = useMemo(() => ALL_ASSETS.filter(a => a.fields.some(f => f.key === 'runHrs') && settings.intervals[a.area]).map(a => {
    const interval = settings.intervals[a.area], cur = num(snap[a.id], 'runHrs')
    const last = maint.filter(m => m.asset === a.id && m.type === 'Routine service' && m.hours != null).sort((x, y) => (y.hours! - x.hours!))[0]
    const nextAt = last ? last.hours! + interval : null
    const left = nextAt != null && cur != null ? nextAt - cur : null
    const st: 'over' | 'soon' | 'ok' | 'unknown' | 'nohrs' = cur == null ? 'nohrs' : left == null ? 'unknown' : left < 0 ? 'over' : left < Math.max(100, interval * 0.08) ? 'soon' : 'ok'
    return { a, interval, cur, last, nextAt, left, st }
  }).sort((x, y) => { const r = { over: 0, soon: 1, unknown: 2, nohrs: 3, ok: 4 }; return r[x.st] - r[y.st] || (x.left ?? 1e9) - (y.left ?? 1e9) }), [snap, maint, settings.intervals])

  const down = Object.values(snap).filter(s => s.status === 'breakdown')
  const rows = maint.filter(m => fa === 'all' || m.asset === fa)
  const save = () => {
    if (note.trim().length < 3) { toast({ title: 'Describe the work done', tone: 'warn' }); return }
    const h = hours.trim() === '' ? null : Number(hours.replace(',', '.'))
    addMaint({ asset, type, date, hours: h != null && !Number.isNaN(h) ? h : null, note: note.trim(), parts: parts.trim() || undefined })
    setNote(''); setParts(''); toast({ title: 'Maintenance record saved', body: `${ASSET[asset].name} · ${type}`, tone: 'ok' })
  }
  const csv = () => downloadXlsx('maintenance_records.xlsx', [['Date', 'Equipment ID', 'Equipment', 'Type', 'Running hours', 'Work done', 'Parts', 'Recorded by'], ...maint.map(m => [m.date, m.asset, ASSET[m.asset]?.name, m.type, m.hours ?? '', m.note, m.parts ?? '', m.by])])

  return (
    <div className="space-y-5">
      <PageHead title="Maintenance" sub="Service due is counted from the running hours your operators log" action={<Btn onClick={csv}><Download size={15} />Download records</Btn>} />

      {down.length > 0 && (
        <div className="card flex flex-wrap items-center gap-3 px-5 py-3.5" style={{ background: 'var(--alarm-soft)' }}>
          <TriangleAlert size={19} style={{ color: 'var(--alarm)' }} />
          <p className="flex-1 text-[14px]"><b>In breakdown now (from the logsheet):</b> {down.map(s => s.asset.name).join(', ')}</p>
          <Btn size="sm" onClick={() => { setAsset(down[0].id); setType('Breakdown'); document.getElementById('maint-form')?.scrollIntoView({ behavior: 'smooth' }) }}>Record it</Btn>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-5 gap-5">
        <Card title="Service due" sub="Equipment with running-hour counters" className="xl:col-span-3" pad={false}>
          <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>Equipment</th><th>Hours now</th><th>Last service</th><th>Next due</th><th>Status</th></tr></thead>
            <tbody>{due.map(r => (
              <tr key={r.a.id} className="cursor-pointer" onClick={() => { setAsset(r.a.id); setType('Routine service'); document.getElementById('maint-form')?.scrollIntoView({ behavior: 'smooth' }) }}>
                <td><p className="font-semibold">{r.a.name}</p><p className="text-[12px] text-fg3">every {fmt(r.interval)} h</p></td>
                <td className="num">{r.cur != null ? fmt(r.cur) + ' h' : '—'}</td>
                <td className="num text-fg2">{r.last ? `${fmt(r.last.hours!)} h · ${r.last.date}` : <span className="text-fg3">not recorded</span>}</td>
                <td className="num text-fg2">{r.nextAt != null ? fmt(r.nextAt) + ' h' : '—'}{r.left != null && <p className="text-[12px] text-fg3">{r.left < 0 ? `${fmt(-r.left)} h overdue` : `${fmt(r.left)} h left`}</p>}</td>
                <td>{r.st === 'over' ? <Chip tone="alarm">Overdue</Chip> : r.st === 'soon' ? <Chip tone="warn">Due soon</Chip> : r.st === 'ok' ? <Chip tone="ok">OK</Chip> : r.st === 'unknown' ? <Chip tone="info">Record last service</Chip> : <Chip>No hours logged</Chip>}</td>
              </tr>))}</tbody></table></div>
        </Card>

        <div className="xl:col-span-2 space-y-5">
          <Card title="Log maintenance" sub="Service, repair, inspection or breakdown">
            <div id="maint-form" className="space-y-3.5">
              <div><label className="text-[13px] font-medium">Equipment</label><select className="input mt-1 !font-sans" value={asset} onChange={e => setAsset(e.target.value)}>{ALL_ASSETS.map(a => <option key={a.id} value={a.id}>{AREA_OF[a.area].name} — {a.name}{a.sub ? ` (${a.sub})` : ''}</option>)}</select></div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="text-[13px] font-medium">Type</label><select className="input mt-1 !font-sans" value={type} onChange={e => setType(e.target.value as MaintType)}>{TYPES.map(t => <option key={t}>{t}</option>)}</select></div>
                <div><label className="text-[13px] font-medium">Date</label><input type="date" className="input mt-1" value={date} max={ymd(Date.now())} onChange={e => setDate(e.target.value)} /></div>
              </div>
              <div><label className="text-[13px] font-medium">Running hours at this time</label><input className="input mt-1" inputMode="decimal" value={hours} onChange={e => setHours(e.target.value)} placeholder="from the hour meter" /></div>
              <div><label className="text-[13px] font-medium">Work done</label><textarea className="input mt-1" rows={3} value={note} onChange={e => setNote(e.target.value)} placeholder="What was done / what failed" /></div>
              <div><label className="text-[13px] font-medium">Parts used (optional)</label><input className="input mt-1 !font-sans" value={parts} onChange={e => setParts(e.target.value)} placeholder="e.g. oil filter, 2 belts" /></div>
              <Btn tone="primary" size="lg" className="w-full" onClick={save}><Save size={16} />Save record</Btn>
            </div>
          </Card>
          <Card title="Service intervals" sub="Hours between routine services">
            <div className="grid grid-cols-2 gap-3">
              {Object.keys(settings.intervals).map(k => (
                <div key={k}><label className="text-[12.5px] text-fg2">{AREA_OF[k].name}</label><input className="input input-sm mt-1" inputMode="numeric" defaultValue={settings.intervals[k]} onBlur={e => { const n = Number(e.target.value); if (n > 0) setSettings({ intervals: { ...settings.intervals, [k]: n } }) }} /></div>
              ))}
            </div>
          </Card>
        </div>
      </div>

      <Card title={`History (${rows.length})`} pad={false} action={<select className="input input-sm !w-auto !font-sans" value={fa} onChange={e => setFa(e.target.value)}><option value="all">All equipment</option>{ALL_ASSETS.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select>}>
        {rows.length === 0 ? <div className="px-5 pb-8 pt-2 text-center text-fg3 text-[13.5px]"><Wrench size={22} className="mx-auto mb-2 opacity-60" />No maintenance records yet. Use the form above to add the first one.</div> : (
          <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>Date</th><th>Equipment</th><th>Type</th><th>Hours</th><th>Work done</th><th>By</th><th></th></tr></thead>
            <tbody>{rows.map(m => (
              <tr key={m.id}><td className="num">{m.date}</td><td className="font-medium">{ASSET[m.asset]?.name ?? m.asset}</td><td><Chip tone={toneOf(m.type)}>{m.type}</Chip></td><td className="num text-fg2">{m.hours != null ? fmt(m.hours) : '—'}</td><td className="max-w-[360px]">{m.note}{m.parts && <p className="text-[12px] text-fg3">Parts: {m.parts}</p>}</td><td className="text-fg2">{m.by}</td>
                <td className="text-right">{del === m.id ? <span className="text-[12.5px]">Delete? <button className="font-bold text-alarm cursor-pointer" onClick={() => { delMaint(m.id); setDel(null) }}>Yes</button> · <button className="cursor-pointer" onClick={() => setDel(null)}>No</button></span> : <button onClick={() => setDel(m.id)} className="text-fg3 hover:text-alarm cursor-pointer p-1" aria-label="Delete record"><Trash2 size={15} /></button>}</td></tr>))}</tbody></table></div>
        )}
      </Card>
    </div>
  )
}
