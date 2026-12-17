import { useState } from 'react'
import { Check, TrendingUp, CalendarX2, FlaskConical, CircleAlert } from 'lucide-react'
import { ASSET } from '../data/schema'
import { useData } from '../data/store'
import { useAlerts, useIssues } from '../data/hooks'
import { useNav } from '../ui/nav'
import { Btn, Card, Chip, Modal, PageHead, fmt } from '../ui/kit'
import { fmtDT, fmtDay, fmtTime, ago } from '../lib/time'

export default function Alerts() {
  const alerts = useAlerts(), issues = useIssues()
  const { ack, toast } = useData()
  const { openLog, showTrend, openAsset } = useNav()
  const [target, setTarget] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [showAck, setShowAck] = useState(false)
  const open = alerts.filter(a => !a.ack), done = alerts.filter(a => a.ack)
  const nothing = !open.length && !issues.missedRounds.length && !issues.missingByShift.length && !issues.chemLow.length

  return (
    <div className="space-y-5">
      <PageHead title="Alerts" sub="Worked out from what operators entered. An alert clears by itself when the next reading is normal." />
      {nothing && <Card><div className="flex items-center gap-3 py-4 justify-center"><span className="size-11 rounded-full grid place-items-center" style={{ background: 'var(--ok-soft)', color: 'var(--ok)' }}><Check size={22} /></span><p className="text-[15px] font-semibold">No open alerts. All latest readings are within limits and rounds are on time.</p></div></Card>}

      <Card title={`Readings outside limits (${open.length})`} sub="Based on the latest reading of every equipment" pad={false} action={done.length > 0 && <Btn size="sm" tone="ghost" onClick={() => setShowAck(!showAck)}>{showAck ? 'Hide' : 'Show'} acknowledged ({done.length})</Btn>}>
        {open.length === 0 && !showAck ? <p className="px-5 pb-5 text-[13.5px] text-fg3">Nothing outside limits right now.</p> : (
          <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>Level</th><th>Equipment</th><th>Reading</th><th>Value</th><th>Normal band</th><th>Logged</th><th></th></tr></thead>
            <tbody>
              {[...open, ...(showAck ? done : [])].map(a => (
                <tr key={a.id} style={a.ack ? { opacity: 0.6 } : undefined}>
                  <td>{a.kind === 'range' ? <Chip tone="alarm">Out of range</Chip> : <Chip tone="warn">Warning</Chip>}</td>
                  <td><button onClick={() => openAsset(a.asset)} className="font-semibold hover:underline text-left cursor-pointer">{ASSET[a.asset].name}</button><p className="text-[12px] text-fg3 num">{a.asset}</p></td>
                  <td>{a.f.label}{a.streak > 1 && <p className="text-[12px] text-fg3">{a.streak} readings in a row</p>}</td>
                  <td className="num font-bold" style={{ color: a.kind === 'range' ? 'var(--alarm)' : 'var(--warn)' }}>{fmt(a.v, a.f.d)} {a.f.unit}</td>
                  <td className="num text-fg2">{a.f.target ? `${a.f.target[0]}–${a.f.target[1]}` : `${a.f.min}–${a.f.max}`}</td>
                  <td className="text-fg2 text-[13px]">{fmtDT(a.at)}<p className="text-[12px] text-fg3">{ago(a.at)}</p></td>
                  <td><div className="flex items-center gap-1.5 justify-end">
                    <Btn size="sm" tone="ghost" onClick={() => showTrend(a.asset, a.f.key, a.area)} title="Trend"><TrendingUp size={14} /></Btn>
                    {a.ack ? <span className="text-[12px] text-fg3">Ack. by {a.ack.by}{a.ack.note ? ` — “${a.ack.note}”` : ''}</span> : <Btn size="sm" onClick={() => { setTarget(a.id); setNote('') }}>Acknowledge</Btn>}
                  </div></td>
                </tr>
              ))}
            </tbody></table></div>
        )}
      </Card>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <Card title={`Rounds not logged (${issues.missedRounds.length})`} sub="Scheduled rounds with no readings (last 12 rounds)">
          {issues.missedRounds.length === 0 ? <p className="text-[13.5px] text-fg3">All recent rounds were logged.</p> : (
            <ul className="divide-y hairline -mt-1">{issues.missedRounds.map(s => (
              <li key={s.key} className="flex items-center gap-3 py-2.5"><CalendarX2 size={18} style={{ color: 'var(--alarm)' }} className="shrink-0" /><div className="flex-1 min-w-0"><p className="text-[14px] font-medium">Shift {s.shift} · Round {s.round}</p><p className="text-[12.5px] text-fg3">{fmtDay(s.date)} · {fmtTime(s.start)}–{fmtTime(s.end)}</p></div><Btn size="sm" tone="primary" onClick={() => openLog({ date: s.date, shift: s.shift, round: s.round })}>Enter now</Btn></li>
            ))}</ul>
          )}
        </Card>
        <Card title={`Equipment missing from shifts (${issues.missingByShift.length})`} sub="No reading at all in any round of that shift">
          {issues.missingByShift.length === 0 ? <p className="text-[13.5px] text-fg3">Every equipment was logged in the last 3 shifts.</p> : (
            <ul className="divide-y hairline -mt-1">{issues.missingByShift.map(m => (
              <li key={m.date + m.shift} className="py-2.5"><div className="flex items-center justify-between"><p className="text-[14px] font-medium">Shift {m.shift} · {fmtDay(m.date)}</p><Btn size="sm" onClick={() => openLog({ date: m.date, shift: m.shift })}>Open</Btn></div>
                <p className="text-[12.5px] text-fg3 mt-1">{m.whole ? 'Nothing was logged in this shift.' : m.assets.map(a => a.name).join(', ')}</p></li>
            ))}</ul>
          )}
        </Card>
      </div>

      {issues.chemLow.length > 0 && (
        <Card title="Low chemical stock">
          <ul className="divide-y hairline -mt-1">{issues.chemLow.map(c => <li key={c.id} className="flex items-center gap-3 py-2.5"><FlaskConical size={18} style={{ color: 'var(--warn)' }} /><span className="flex-1 text-[14px] font-medium">{c.name}</span><span className="num text-[14px]">{fmt(c.lvl, 0)}%</span><span className="text-[12.5px] text-fg3 w-[110px] text-right">{c.days != null ? `≈ ${fmt(c.days, 1)} days left` : ''}</span></li>)}</ul>
        </Card>
      )}

      <Modal open={!!target} onClose={() => setTarget(null)} title="Acknowledge alert" footer={<><Btn onClick={() => setTarget(null)}>Cancel</Btn><Btn tone="primary" onClick={() => { ack(target!, note.trim() || undefined); setTarget(null); toast({ title: 'Alert acknowledged', tone: 'ok' }) }}><CircleAlert size={15} />Acknowledge</Btn></>}>
        <p className="text-[13.5px] text-fg2 mb-3">Add a short note on what you checked or did (optional).</p>
        <textarea className="input" rows={3} value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. cleaned filter, maintenance informed" autoFocus />
      </Modal>
    </div>
  )
}
