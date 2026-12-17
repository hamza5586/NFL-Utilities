import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { Check, CircleAlert, Lock, Pencil, Send, ShieldCheck, Printer, Clock, CloudCheck, ArrowRight, ArrowLeft, Undo2, Sparkles } from 'lucide-react'
import { AREAS, type Field, type LAsset } from '../data/schema'
import { useData, type Sheet, type Val } from '../data/store'
import { useList } from '../data/hooks'
import { check, hasVal, idleOf, isRequired, prevReading, sheetProgress, withThr } from '../data/derive'
import { sheetT } from '../data/seed'
import { useNav } from '../ui/nav'
import { Btn, Chip, Modal, Ring, cx, fmt } from '../ui/kit'
import { AREA_ICON } from '../ui/icons'
import { currentShift, roundOf, shiftKey, ymd, SHIFT_LABEL, fmtTime, type Shift } from '../lib/time'

const AiImport = lazy(() => import('./AiImport'))
const StatusBadge = ({ s }: { s: Sheet['status'] }) => {
  const m = { draft: ['Draft', 'idle'], submitted: ['Submitted', 'info'], approved: ['Approved', 'ok'] }[s] as [string, 'idle' | 'info' | 'ok']
  return <Chip tone={m[1]}>{s === 'approved' && <Lock size={11} />}{m[0]}</Chip>
}
const SC: Record<string, string> = { Running: 'var(--ok)', Standby: 'var(--idle)', Breakdown: 'var(--alarm)' }

export default function Logsheet() {
  const { log, openLog, logNow } = useNav()
  const { date, shift, round, area: areaId } = log
  const { sheets, thresholds, settings, savedAt, toast, submit, approve, reopen, confirm } = useData()
  const list = useList()
  const key = shiftKey(date, shift, round)
  const sheet: Sheet | undefined = sheets[key]
  const area = AREAS.find(a => a.id === areaId) ?? AREAS[0]
  const locked = sheet?.status === 'approved'
  const isSup = settings.role === 'Supervisor'
  const prog = useMemo(() => sheetProgress(sheet, thresholds), [sheet, thresholds])
  const nominal = sheetT(date, shift, round)
  const isToday = date === ymd(Date.now())
  const [aiOpen, setAi] = useState(false)

  const flags = useMemo(() => {
    const out: { area: string; asset: LAsset; f: Field; v: number; c: string }[] = []
    if (!sheet) return out
    for (const ar of AREAS) for (const a of ar.assets) { const vals = sheet.values[a.id]; if (!vals) continue; const idle = idleOf(a, vals)
      for (const f0 of a.fields) { const f = withThr(thresholds, a.id, f0); const v = vals[f.key]; if (typeof v !== 'number') continue
        const c = check(f, v, prevReading(list, nominal, a.id, f.key)?.v, idle); if (c === 'range' || c === 'target' || c === 'counter') out.push({ area: ar.id, asset: a, f, v, c }) } }
    return out
  }, [sheet, thresholds, list, key])
  const areaFlags = flags.filter(x => x.area === area.id)

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); toast({ title: 'Saved', body: 'Every value is saved automatically as you type.', tone: 'ok' }) } }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [])

  const jump = (aId: string, assetId: string, field: string) => {
    openLog({ area: aId })
    setTimeout(() => { const el = document.getElementById(`f-${assetId}-${field}`) as HTMLElement | null; el?.focus(); el?.scrollIntoView({ block: 'center', behavior: 'smooth' }) }, 80)
  }
  const doSubmit = () => {
    if (!prog.filled) { toast({ title: 'Nothing entered yet', tone: 'warn' }); return }
    if (prog.missing) { const m = prog.missingList[0]; toast({ title: `${prog.missing} required reading${prog.missing > 1 ? 's' : ''} missing`, body: `First: ${m.asset.name} · ${m.f.label}`, tone: 'warn' }); jump(m.area, m.asset.id, m.f.key); return }
    submit(key); toast({ title: 'Round submitted', body: `Shift ${shift} · Round ${round}${flags.length ? ` · ${flags.length} reading(s) flagged` : ''}`, tone: 'ok' })
  }
  const ai = AREAS.indexOf(area), nextA = AREAS[(ai + 1) % AREAS.length], prevA = AREAS[(ai - 1 + AREAS.length) % AREAS.length]
  const goArea = (id: string) => { openLog({ area: id }); document.querySelector('main')?.scrollTo({ top: 0, behavior: 'smooth' }); setTimeout(() => (document.querySelector('input[id^="f-"]:not([readonly])') as HTMLElement | null)?.focus({ preventScroll: true }), 160) }
  const canSubmit = !sheet || sheet.status === 'draft'

  // columns = every reading used by any machine in this area (state is its own column)
  const cols = useMemo(() => {
    const m = new Map<string, Field>()
    area.assets.forEach(a => a.fields.forEach(f => { if (f.key !== 'state' && !m.has(f.key)) m.set(f.key, f) }))
    return [...m.values()]
  }, [area])
  const hasState = area.assets.some(a => a.fields.some(f => f.key === 'state'))

  return (
    <div className="space-y-4 pb-24">
      {/* when + progress + submit */}
      <div className="card p-4">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <input type="date" className="input !w-[160px] !h-[42px]" value={date} max={ymd(Date.now())} onChange={e => e.target.value && openLog({ date: e.target.value })} />
          <div className="pillbar !gap-1.5">{(['A', 'B', 'C'] as Shift[]).map(v => <button key={v} onClick={() => openLog({ shift: v })} className={cx('pill !h-[42px] !px-4 !text-[13px]', shift === v && 'pill-on')} title={SHIFT_LABEL[v]}>Shift {v}<span className="opacity-70 text-[11px] font-medium hidden 2xl:inline">{SHIFT_LABEL[v]}</span></button>)}</div>
          <div className="pillbar !gap-1.5">{Array.from({ length: Math.max(settings.rps, round) }, (_, i) => i + 1).map(r => <button key={r} onClick={() => openLog({ round: r })} className={cx('pill !h-[42px] !px-4 !text-[13px]', round === r && 'pill-on')}>Round {r}</button>)}</div>
          {!(isToday && date === currentShift().date && shift === currentShift().shift && round === roundOf(Date.now(), settings.rps)) && <button onClick={() => logNow()} className="pill pill-mint !h-[42px] !text-[13px]"><Clock size={14} />Go to current round</button>}
          <button onClick={() => setAi(true)} className="pill max-md:!hidden !h-[42px] !text-[13px] !font-bold text-white" style={{ background: 'linear-gradient(135deg,#1aa981,#0b7c64)', color: '#fff' }} title="Upload the paper sheet — AI reads it, you check it"><Sparkles size={15} />Put reading with AI</button>
          <div className="ml-auto flex items-center gap-3">
            <div className="text-right hidden md:block"><p className="num text-[13px] font-semibold">{prog.filled}/{prog.total} entered</p><p className="text-[11.5px] text-fg3 flex items-center justify-end gap-1" style={{ color: savedAt ? 'var(--ok)' : undefined }}><CloudCheck size={13} />{savedAt ? `Saved ${fmtTime(savedAt)}` : 'Saves automatically'}</p></div>
            <div className="relative"><Ring pct={prog.pct} size={50} stroke={5} color={prog.pct >= 0.97 ? 'var(--ok)' : 'var(--primary)'} /><span className="absolute inset-0 grid place-items-center num text-[12px] font-bold">{Math.round(prog.pct * 100)}%</span></div>
            <StatusBadge s={sheet?.status ?? 'draft'} />
            {canSubmit && <Btn tone="primary" size="lg" className="!rounded-[14px]" onClick={doSubmit}><Send size={16} />Submit round</Btn>}
            {sheet?.status === 'submitted' && isSup && <Btn tone="primary" size="lg" className="!rounded-[14px]" onClick={() => { approve(key); toast({ title: 'Approved and locked', tone: 'ok' }) }}><ShieldCheck size={16} />Approve &amp; lock</Btn>}
            {sheet?.status === 'submitted' && !isSup && <span className="text-[12.5px] text-fg3 max-w-[170px]">Waiting for supervisor approval</span>}
            {sheet?.status === 'submitted' && <Btn size="sm" onClick={() => { reopen(key); toast({ title: 'Reopened for editing', tone: 'ok' }) }}><Undo2 size={14} />Reopen</Btn>}
            <button onClick={() => { useNav.getState().go('records'); sessionStorage.setItem('nfl-report', JSON.stringify({ date, shift })) }} className="btn btn-outline btn-sm" title="View / print report"><Printer size={14} /></button>
          </div>
        </div>
        {locked && <div className="mt-3 flex items-center gap-3 rounded-xl px-4 py-2.5 text-[13px]" style={{ background: 'var(--ok-soft)' }}><Lock size={16} style={{ color: 'var(--ok)' }} /><span><b>Approved</b> by {sheet?.approvedBy}. Locked — click a value to file a correction.</span></div>}
      </div>

      {aiOpen && <Suspense fallback={null}><AiImport date={date} shift={shift} onClose={() => setAi(false)} onDone={() => setAi(false)} /></Suspense>}

      {/* areas */}
      <div className="pillbar max-md:!flex-nowrap max-md:overflow-x-auto max-md:w-full max-md:pb-1">{AREAS.map(ar => { const p = sheetProgress(sheet, thresholds, ar.id), on = ar.id === area.id, done = p.total > 0 && p.missing === 0 && p.filled > 0, Icon = AREA_ICON[ar.id]
        return <button key={ar.id} onClick={() => openLog({ area: ar.id })} className={cx('pill !h-[40px] !text-[13px] shrink-0', on && 'pill-on')}>{done ? <Check size={15} strokeWidth={3} style={{ color: on ? '#fff' : 'var(--ok)' }} /> : Icon ? <Icon size={15} /> : null}{ar.name}<span className="pill-count">{p.filled}/{p.total}</span></button> })}</div>

      {/* the sheet */}
      <div className="card overflow-hidden">
        <div className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-2 border-b hairline">
          <h2 className="text-[19px] font-extrabold tracking-tight">{area.name}</h2>
          <p className="text-[12.5px] text-fg3">Type a value and press <b className="text-fg2">Enter</b> — the cursor moves to the next box. The grey number in a box is last round's reading.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="logtbl w-full border-separate" style={{ borderSpacing: 0 }}>
            <thead>
              <tr>
                <th className="sticky left-0 z-10 text-left px-4 py-3 text-[11px] uppercase tracking-wider text-fg3 font-bold" style={{ background: 'var(--surface-2)', minWidth: 160 }}>Equipment</th>
                {hasState && <th className="px-2 py-3 text-[11px] uppercase tracking-wider text-fg3 font-bold text-left" style={{ background: 'var(--surface-2)', minWidth: 130 }}>Status</th>}
                {cols.map(f => <th key={f.key} className="px-2 py-2.5 text-left align-bottom" style={{ background: 'var(--surface-2)', minWidth: f.type === 'date' ? 150 : 108 }}><span className="block text-[12px] font-semibold leading-tight text-fg2">{f.label}</span><span className="block text-[11px] text-fg3 num mt-0.5">{f.unit ?? ' '}</span></th>)}
              </tr>
            </thead>
            <tbody>
              {area.assets.map(a => <Row key={a.id} a={a} cols={cols} hasState={hasState} sheetKey={key} sheet={sheet} locked={locked} list={list} t={nominal} />)}
            </tbody>
          </table>
        </div>
      </div>

      {/* problems in this area */}
      {areaFlags.length > 0 && !locked && (
        <div className="card p-4 space-y-2">
          <p className="text-[14px] font-bold">Please check these readings</p>
          {areaFlags.map(x => { const path = `${x.asset.id}.${x.f.key}`, ok = sheet?.confirmed[path], bad = x.c === 'range' || x.c === 'counter'
            return <div key={path} className="flex flex-wrap items-center gap-3 rounded-xl px-3.5 py-2.5 text-[13px]" style={{ background: bad ? 'var(--alarm-soft)' : 'var(--warn-soft)', color: bad ? 'var(--alarm)' : 'var(--warn)' }}>
              <CircleAlert size={16} /><span className="flex-1 min-w-[220px]"><b>{x.asset.name} · {x.f.label}: {fmt(x.v, x.f.d)} {x.f.unit}</b> — {x.c === 'counter' ? 'meter is lower than last time.' : x.c === 'range' ? `outside the possible range ${x.f.min}–${x.f.max}. Look at the gauge again.` : `outside the normal band ${x.f.target?.[0]}–${x.f.target?.[1]}.`}</span>
              {ok ? <span className="flex items-center gap-1 font-semibold"><Check size={13} />Confirmed</span> : <button onClick={() => confirm(key, path)} className="font-bold underline underline-offset-2 cursor-pointer">Value is correct</button>}
            </div> })}
        </div>
      )}

      <div className="flex items-center gap-3">
        <button onClick={() => goArea(prevA.id)} className="btn btn-outline btn-lg !rounded-[14px]"><ArrowLeft size={16} />{prevA.name}</button>
        <span className="flex-1" />
        <button id="next-eq" onClick={() => goArea(nextA.id)} className="btn btn-primary btn-lg !rounded-[14px]">Next: {nextA.name}<ArrowRight size={16} /></button>
      </div>
    </div>
  )
}

function Row({ a, cols, hasState, sheetKey, sheet, locked, list, t }: { a: LAsset; cols: Field[]; hasState: boolean; sheetKey: string; sheet?: Sheet; locked: boolean; list: Sheet[]; t: number }) {
  const { thresholds, setValue } = useData()
  const vals = sheet?.values[a.id]
  const idle = idleOf(a, vals)
  const stateF = a.fields.find(f => f.key === 'state')
  const fields = a.fields.filter(f => f.key !== 'state').map(f => withThr(thresholds, a.id, f))
  const missing = fields.filter(f => isRequired(f, idle) && !hasVal(vals?.[f.key])).length + (stateF && !hasVal(vals?.state) ? 1 : 0)
  const filled = fields.filter(f => hasVal(vals?.[f.key])).length
  const complete = filled > 0 && missing === 0
  const sv = (vals?.state as string) ?? ''
  return (
    <tr>
      <td className="eqname sticky left-0 z-10 px-4 py-2.5 border-t hairline" style={{ background: 'var(--surface-1)' }}>
        <div className="flex items-center gap-2.5">
          <span className="size-5 rounded-full grid place-items-center shrink-0" style={{ background: complete ? 'var(--ok)' : 'var(--surface-3)', color: complete ? '#fff' : 'var(--text-3)' }}>{complete ? <Check size={12} strokeWidth={3.5} /> : <span className="text-[9.5px] font-bold">{filled || ''}</span>}</span>
          <div className="min-w-0"><p className="text-[14.5px] font-bold leading-tight whitespace-nowrap">{a.name}</p><p className="text-[11.5px] text-fg3 whitespace-nowrap">{a.sub ?? ' '}</p></div>
        </div>
      </td>
      {hasState && <td data-label="Status" className={`px-2 py-2 border-t hairline${stateF ? '' : ' na'}`}>
        {stateF ? <select value={sv} disabled={locked} onChange={e => setValue(sheetKey, a.id, 'state', e.target.value)} className="input !h-[42px] !px-2.5 !text-[13.5px] !font-semibold !font-sans cursor-pointer" style={{ color: SC[sv] ?? 'var(--text-3)', borderColor: sv ? SC[sv] : undefined }}>
          <option value="">Select…</option>{stateF.options!.map(o => <option key={o} value={o}>{o}</option>)}</select> : <span className="text-fg3 text-[12px] px-2">—</span>}
      </td>}
      {cols.map(c => { const f = fields.find(x => x.key === c.key)
        return <td key={c.key} data-label={c.label + (c.unit ? ` (${c.unit})` : '')} className={`px-2 py-2 border-t hairline${f ? '' : ' na'}`}>{f ? <Cell asset={a} f={f} sheetKey={sheetKey} sheet={sheet} locked={locked} idle={idle} list={list} t={t} /> : <div className="h-[42px] rounded-[10px] grid place-items-center text-fg3 text-[12px]" style={{ background: 'var(--surface-2)' }}>—</div>}</td> })}
    </tr>
  )
}

function Cell({ asset, f, sheetKey, sheet, locked, idle, list, t }: { asset: LAsset; f: Field; sheetKey: string; sheet?: Sheet; locked: boolean; idle: boolean; list: Sheet[]; t: number }) {
  const { setValue } = useData()
  const v = sheet?.values[asset.id]?.[f.key] ?? null
  const prev = prevReading(list, t, asset.id, f.key)
  const pv = prev?.v
  const [text, setText] = useState(v == null ? '' : String(v))
  const [corr, setCorr] = useState(false)
  useEffect(() => { setText(v == null ? '' : String(v)) }, [v, sheetKey])
  const id = `f-${asset.id}-${f.key}`
  const na = idle && !!f.op
  const c = !na && hasVal(v) ? check(f, v, prev?.v, idle) : 'empty'
  const dev = !na && typeof v === 'number' && typeof pv === 'number' && pv !== 0 && !f.monotonic && Math.abs((v - pv) / pv) > 0.2
  const bad = c === 'range' || c === 'counter'
  const ring = bad ? 'var(--alarm)' : c === 'target' || dev ? 'var(--warn)' : hasVal(v) && !na ? 'var(--ok)' : undefined
  const tip = [f.label, f.target ? `normal ${f.target[0]}–${f.target[1]}` : f.min != null && f.max != null && !f.monotonic ? `range ${f.min}–${f.max}` : f.monotonic ? 'not below last reading' : '', hasVal(pv) ? `last: ${pv}` : ''].filter(Boolean).join(' · ')
  const commit = () => {
    if (f.type === 'date') { setValue(sheetKey, asset.id, f.key, text || null); return }
    const s = text.trim().replace(',', '.')
    if (s === '') { setValue(sheetKey, asset.id, f.key, null); return }
    const n = Number(s)
    if (Number.isNaN(n)) { setText(v == null ? '' : String(v)); return }
    setValue(sheetKey, asset.id, f.key, +n.toFixed(f.d ?? 2))
  }
  if (na) return <div className="h-[42px] rounded-[10px] grid place-items-center text-fg3 text-[12px]" style={{ background: 'var(--surface-2)' }} title="Not needed while the unit is not running">n/a</div>
  if (f.type === 'bool' || f.type === 'select') {
    const opts = f.type === 'bool' ? ['Yes', 'No'] : f.options!
    const cur = f.type === 'bool' ? (v === true ? 'Yes' : v === false ? 'No' : '') : (v as string) ?? ''
    return <select title={tip} id={id} value={cur} disabled={locked} onChange={e => { const x = e.target.value; if (x === '') return; setValue(sheetKey, asset.id, f.key, f.type === 'bool' ? x === 'Yes' : x) }} className="input !h-[42px] !px-2.5 !text-[13.5px] !font-semibold !font-sans cursor-pointer" style={ring ? { borderColor: ring } : undefined}>
      <option value="">{hasVal(pv) ? `last: ${typeof pv === 'boolean' ? (pv ? 'Yes' : 'No') : pv}` : 'Select…'}</option>{opts.map(o => <option key={o} value={o}>{o}</option>)}</select>
  }
  return (
    <div className="relative">
      <input id={id} title={tip} value={text} readOnly={locked} type={f.type === 'date' ? 'date' : 'text'} inputMode={f.type === 'date' ? undefined : 'decimal'} autoComplete="off"
        placeholder={f.type === 'date' ? '' : hasVal(pv) ? String(pv) : ''}
        onFocus={e => { e.currentTarget.select(); e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' }) }} onChange={e => setText(e.target.value)} onBlur={commit}
        onClick={() => locked && setCorr(true)}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); commit(); const all = Array.from(document.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[id^="f-"]:not([readonly]):not(:disabled)')); const nx = all[all.indexOf(e.currentTarget as any) + 1]; if (nx) nx.focus(); else document.getElementById('next-eq')?.click() } }}
        aria-invalid={bad} className="input !h-[42px] !px-2.5 !text-[15px] !font-bold num" style={{ ...(ring ? { borderColor: ring, background: bad ? 'var(--alarm-soft)' : c === 'target' || dev ? 'var(--warn-soft)' : undefined } : {}), cursor: locked ? 'pointer' : undefined }} />
      {locked && <Pencil size={12} className="absolute right-2 top-1/2 -translate-y-1/2 text-fg3 pointer-events-none" />}
      {corr && <CorrectionModal onClose={() => setCorr(false)} f={f} asset={asset} sheetKey={sheetKey} current={v} />}
    </div>
  )
}

function CorrectionModal({ onClose, f, asset, sheetKey, current }: { onClose: () => void; f: Field; asset: LAsset; sheetKey: string; current: Val }) {
  const [val, setVal] = useState(current == null ? '' : String(current))
  const [reason, setReason] = useState('')
  const { correct, toast } = useData()
  const ok = reason.trim().length >= 5 && val !== ''
  return (
    <Modal open onClose={onClose} title="File a correction" footer={<><Btn onClick={onClose}>Cancel</Btn><Btn tone="primary" disabled={!ok} onClick={() => { const n = Number(val.replace(',', '.')); correct(sheetKey, asset.id, f.key, f.type === 'date' ? val : n, reason.trim()); toast({ title: 'Correction saved', body: 'The old value stays in the change history.', tone: 'ok' }); onClose() }}>Save correction</Btn></>}>
      <p className="text-[13px] text-fg2 mb-4">{asset.name} · {f.label}. The old value <b>{String(current)}</b> stays in the audit trail.</p>
      <label className="text-[13px] font-medium">Correct value {f.unit && `(${f.unit})`}</label>
      <input className="input mt-1 mb-4" value={val} onChange={e => setVal(e.target.value)} inputMode="decimal" autoFocus />
      <label className="text-[13px] font-medium">Reason (required)</label>
      <textarea className="input mt-1" rows={3} value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. wrong digit typed, re-checked on local gauge" />
    </Modal>
  )
}
