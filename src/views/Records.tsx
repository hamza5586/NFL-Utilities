import { useMemo, useState } from 'react'
import { Download, Printer, FolderOpen } from 'lucide-react'
import { AREAS, ASSET } from '../data/schema'
import { useData } from '../data/store'
import { useList } from '../data/hooks'
import { check, hasVal, idleOf, sheetProgress, withThr } from '../data/derive'
import { useNav } from '../ui/nav'
import { Btn, Card, Chip, Empty, PageHead, Segmented, fmt } from '../ui/kit'
import { downloadXlsx, logsheetRows } from '../lib/files'
import { addDays, currentShift, shiftKey, ymd, fmtDT, fmtTime, fmtDay, SHIFT_LABEL, type Shift } from '../lib/time'

type Tab = 'sheets' | 'report' | 'audit'
const stTone = { draft: 'idle', submitted: 'info', approved: 'ok' } as const

export default function Records() {
  const [tab, setTab] = useState<Tab>(() => (sessionStorage.getItem('nfl-report') ? 'report' : 'sheets'))
  return (
    <div>
      <PageHead title="Records & Reports" sub="Every logsheet ever entered, printable shift reports and the change history" action={<Segmented value={tab} onChange={setTab} options={[{ v: 'sheets', label: 'All logsheets' }, { v: 'report', label: 'Shift report (print)' }, { v: 'audit', label: 'Change history' }]} />} />
      {tab === 'sheets' && <Sheets />}
      {tab === 'report' && <Report />}
      {tab === 'audit' && <Audit />}
    </div>
  )
}

function Sheets() {
  const list = useList(), thresholds = useData(s => s.thresholds), toast = useData(s => s.toast)
  const openLog = useNav(s => s.openLog)
  const [from, setFrom] = useState(addDays(ymd(Date.now()), -30)), [to, setTo] = useState(ymd(Date.now())), [status, setStatus] = useState('all'), [page, setPage] = useState(0)
  const rows = useMemo(() => [...list].reverse().filter(s => s.date >= from && s.date <= to && (status === 'all' || s.status === status)), [list, from, to, status])
  const PS = 40, vis = rows.slice(page * PS, page * PS + PS)
  return (
    <Card pad={false}>
      <div className="flex flex-wrap items-end gap-3 p-4 border-b hairline">
        <div><label className="label">From</label><input type="date" className="input input-sm mt-1" value={from} onChange={e => { setFrom(e.target.value); setPage(0) }} /></div>
        <div><label className="label">To</label><input type="date" className="input input-sm mt-1" value={to} onChange={e => { setTo(e.target.value); setPage(0) }} /></div>
        <div><label className="label">Status</label><select className="input input-sm mt-1 !font-sans" value={status} onChange={e => { setStatus(e.target.value); setPage(0) }}><option value="all">All</option><option value="draft">Draft</option><option value="submitted">Submitted</option><option value="approved">Approved</option></select></div>
        <div className="flex-1" />
        <p className="text-[13px] text-fg3 pb-2">{rows.length} logsheets</p>
        <Btn onClick={() => { downloadXlsx(`logsheet_${from}_to_${to}.xlsx`, logsheetRows(list, from, to)); toast({ title: 'Excel file downloaded', body: 'One row per reading. Open it in Excel and use Pivot Table.', tone: 'ok' }) }}><Download size={15} />Download for Excel</Btn>
      </div>
      {rows.length === 0 ? <Empty icon={<FolderOpen size={22} />} title="No logsheets in this period" body="Change the dates, or enter the first round from the Logsheet page." /> : (
        <>
          <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>Date</th><th>Shift</th><th>Round</th><th>Status</th><th>Completed</th><th>Operator</th><th>Submitted</th><th></th></tr></thead>
            <tbody>{vis.map(s => { const p = sheetProgress(s, thresholds); return (
              <tr key={s.key} className="cursor-pointer" onClick={() => openLog({ date: s.date, shift: s.shift, round: s.round })}>
                <td className="num font-medium">{s.date}{s.sample && <span className="ml-2 text-[10.5px] text-warn font-sans font-semibold">SAMPLE</span>}</td><td>{s.shift}</td><td>{s.round}</td>
                <td><Chip tone={stTone[s.status]}>{s.status[0].toUpperCase() + s.status.slice(1)}</Chip></td>
                <td><div className="flex items-center gap-2"><div className="w-[80px] h-2 rounded-full overflow-hidden" style={{ background: 'var(--surface-3)' }}><div className="h-full rounded-full" style={{ width: `${p.pct * 100}%`, background: p.pct > 0.97 ? 'var(--ok)' : 'var(--warn)' }} /></div><span className="num text-[12.5px] text-fg2">{Math.round(p.pct * 100)}%</span></div></td>
                <td className="text-fg2">{s.operator}</td><td className="num text-fg2">{s.submittedAt ? fmtDT(s.submittedAt) : '—'}</td><td className="text-primary font-semibold text-[13px]">Open</td></tr>) })}</tbody></table></div>
          {rows.length > PS && <div className="flex items-center justify-between p-3 border-t hairline text-[13px]"><Btn size="sm" disabled={page === 0} onClick={() => setPage(page - 1)}>← Newer</Btn><span className="text-fg3">Page {page + 1} of {Math.ceil(rows.length / PS)}</span><Btn size="sm" disabled={(page + 1) * PS >= rows.length} onClick={() => setPage(page + 1)}>Older →</Btn></div>}
        </>
      )}
    </Card>
  )
}

function Report() {
  const sheets = useData(s => s.sheets), thresholds = useData(s => s.thresholds), rps = useData(s => s.settings.rps)
  const list = useList()
  const pre = (() => { try { const r = JSON.parse(sessionStorage.getItem('nfl-report') ?? 'null'); sessionStorage.removeItem('nfl-report'); return r } catch { return null } })()
  const [date, setDate] = useState<string>(pre?.date ?? currentShift().date), [shift, setShift] = useState<Shift>(pre?.shift ?? currentShift().shift), [areaId, setAreaId] = useState('all')
  const rounds = Array.from({ length: Math.max(rps, 4) }, (_, i) => i + 1).filter(r => r <= rps || sheets[shiftKey(date, shift, r)])
  const sh = rounds.map(r => sheets[shiftKey(date, shift, r)])
  const areas = AREAS.filter(a => areaId === 'all' || a.id === areaId)
  const ops = [...new Set(sh.filter(Boolean).map(s => s!.operator))].join(', ') || '—'
  const fv = (v: unknown, d?: number) => (typeof v === 'number' ? fmt(v, d ?? 1) : typeof v === 'boolean' ? (v ? 'Yes' : 'No') : String(v))
  return (
    <div className="space-y-4">
      <Card className="no-print">
        <div className="flex flex-wrap items-end gap-3">
          <div><label className="label">Date</label><input type="date" className="input input-sm mt-1" value={date} onChange={e => setDate(e.target.value)} /></div>
          <div><label className="label">Shift</label><div className="mt-1"><Segmented value={shift} onChange={v => setShift(v as Shift)} options={(['A', 'B', 'C'] as Shift[]).map(v => ({ v, label: `${v}  ${SHIFT_LABEL[v]}` }))} size="sm" /></div></div>
          <div><label className="label">Area</label><select className="input input-sm mt-1 !font-sans" value={areaId} onChange={e => setAreaId(e.target.value)}><option value="all">All areas</option>{AREAS.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
          <div className="flex-1" />
          <Btn tone="primary" size="lg" onClick={() => window.print()}><Printer size={16} />Print / Save as PDF</Btn>
        </div>
        <p className="text-[12.5px] text-fg3 mt-3">In the print window choose “Save as PDF” as the printer to get a PDF file. Layout is set to A4 landscape.</p>
      </Card>

      <div className="card print-area p-6">
        <div className="flex items-start justify-between border-b hairline pb-4 mb-4">
          <div><p className="text-[12px] text-fg3 uppercase tracking-widest font-semibold">National Foods Ltd · Central Utilities</p><h2 className="text-[22px] font-bold mt-1">Utility Logsheet</h2><p className="text-[13.5px] text-fg2 mt-1">{fmtDay(date)} · Shift {shift} ({SHIFT_LABEL[shift]})</p></div>
          <div className="text-right text-[12.5px] text-fg2"><p>Operators: <b>{ops}</b></p>{rounds.map((r, i) => <p key={r}>Round {r}: {sh[i] ? `${sh[i]!.status}${sh[i]!.approvedBy ? ` by ${sh[i]!.approvedBy}` : ''}` : 'not logged'}</p>)}</div>
        </div>
        {areas.map(ar => (
          <section key={ar.id} className="mb-6 break-inside-avoid">
            <h3 className="text-[14px] font-bold mb-1.5">{ar.name}</h3>
            <table className="tbl" style={{ fontSize: 12 }}>
              <thead><tr><th style={{ width: '24%' }}>Equipment</th><th style={{ width: '24%' }}>Reading</th><th>Unit</th>{rounds.map(r => <th key={r} style={{ textAlign: 'right' }}>R{r}{sh[r - 1] ? ` · ${fmtTime(sh[r - 1]!.t)}` : ''}</th>)}</tr></thead>
              <tbody>
                {ar.assets.flatMap(a => a.fields.map((f0, i) => {
                  const f = withThr(thresholds, a.id, f0)
                  if (!sh.some(s => hasVal(s?.values[a.id]?.[f.key]))) return null
                  return (
                    <tr key={a.id + f.key}>
                      <td className="font-semibold">{i === 0 ? ASSET[a.id].name : ''}</td><td>{f.label}</td><td className="text-fg3">{f.unit}</td>
                      {rounds.map((r, ri) => { const s = sh[ri]; const v = s?.values[a.id]?.[f.key]; const c = hasVal(v) && typeof v === 'number' ? check(f, v, undefined, idleOf(a, s?.values[a.id])) : 'ok'
                        return <td key={r} className="num" style={{ textAlign: 'right', color: c === 'range' ? 'var(--alarm)' : c === 'target' ? 'var(--warn)' : undefined, fontWeight: c === 'ok' ? 400 : 700 }}>{hasVal(v) ? <>{fv(v, f.d)}{c === 'range' ? ' ▲' : c === 'target' ? ' ▴' : ''}</> : <span className="text-fg3">·</span>}</td> })}
                    </tr>
                  )
                }))}
              </tbody>
            </table>
          </section>
        ))}
        {!sh.some(Boolean) && <Empty icon={<FolderOpen size={22} />} title="No readings for this shift" body="Pick another date or shift." />}
        <p className="text-[11px] text-fg3 mt-4">▲ outside possible range · ▴ outside normal band · “·” not entered or not applicable</p>
        <div className="grid grid-cols-3 gap-8 mt-10 text-[12px] text-fg3"><div className="border-t pt-1.5">Operator signature</div><div className="border-t pt-1.5">Shift in-charge</div><div className="border-t pt-1.5">Approved by</div></div>
      </div>
    </div>
  )
}

function Audit() {
  const audit = useData(s => s.audit)
  const [q, setQ] = useState('')
  const rows = audit.filter(a => !q || JSON.stringify(a).toLowerCase().includes(q.toLowerCase())).slice(0, 400)
  const kind = { change: 'Value changed', submit: 'Submitted', reopen: 'Sent back', approve: 'Approved', correction: 'Correction', threshold: 'Limit changed', maintenance: 'Maintenance', data: 'Data' } as const
  return (
    <Card pad={false}>
      <div className="flex flex-wrap items-center gap-3 p-4 border-b hairline">
        <input className="input input-sm !w-[280px] !font-sans" placeholder="Search history…" value={q} onChange={e => setQ(e.target.value)} />
        <p className="text-[12.5px] text-fg3 flex-1">First-time entries are stored in the logsheet itself. This list records edits, corrections, approvals and settings changes.</p>
        <Btn onClick={() => downloadXlsx('change_history.xlsx', [['Time', 'Who', 'Event', 'Logsheet', 'Item', 'Old', 'New', 'Reason'], ...audit.map(a => [fmtDT(a.at), a.operator, kind[a.kind], a.sheet, a.path ?? '', a.old ?? '', a.new ?? '', a.reason ?? ''])])}><Download size={15} />Download</Btn>
      </div>
      {rows.length === 0 ? <Empty icon={<FolderOpen size={22} />} title="No changes recorded yet" /> : (
        <div className="overflow-x-auto max-h-[620px]"><table className="tbl"><thead><tr><th>Time</th><th>Who</th><th>Event</th><th>Logsheet</th><th>Item</th><th>Change</th></tr></thead>
          <tbody>{rows.map(a => <tr key={a.id}><td className="num text-fg2 whitespace-nowrap">{fmtDT(a.at)}</td><td>{a.operator}</td><td><Chip tone={a.kind === 'correction' ? 'warn' : a.kind === 'approve' ? 'ok' : 'idle'}>{kind[a.kind]}</Chip></td><td className="num text-fg3 text-[12px]">{a.sheet}</td><td className="num text-[12.5px]">{a.path ?? ''}</td><td className="text-[13px]">{a.old !== undefined || a.new !== undefined ? <span className="num">{String(a.old ?? '∅')} → <b>{String(a.new ?? '∅')}</b></span> : ''}{a.reason && <span className="text-fg3"> {a.reason}</span>}</td></tr>)}</tbody></table></div>
      )}
    </Card>
  )
}
