import { useEffect, useMemo, useRef, useState } from 'react'
import { Activity, Beaker, Camera, Download, FileText, FileSpreadsheet, Check, ClipboardPen, Gauge, Image as ImgIcon, KeyRound, Moon, ScanLine, Settings2, Sparkles, Sun, X, FlaskConical } from 'lucide-react'
import { useData, type Val } from '../data/store'
import { useList, useSnap } from '../data/hooks'
import { useNav } from '../ui/nav'
import { Toaster } from '../ui/Shell'
import Logsheet from '../views/Logsheet'
import { ASSET, AREAS } from '../data/schema'
import { computeAll } from '../data/consumption'
import { fmt } from '../ui/kit'
import { chemState } from '../data/chem'
import { download, downloadXlsx, logsheetRows } from '../lib/files'
import { tablePdf } from '../lib/pdf'
import { ago, SHIFT_LABEL, SHIFT_START, addDays, fmtDay, ymd, type Shift } from '../lib/time'
import { STYLE_COL, STYLE_ROW, prepFile, readSheet, type AiFile, type AiOut } from '../ai/extract'
import { blocked, rangeOnly, buildReview, checkValue, fmtVal, parseNum, type Ctx, type RCell, type Review } from '../ai/review'

type Tab = 'scan' | 'read' | 'run' | 'chem' | 'used'
interface Res { s: 'ok' | 'skip' | 'pending'; v?: Val; human?: boolean }
const roundTime = (shift: Shift, r: number, rps: number) => { const h = SHIFT_START[shift] + (r - 1) * (8 / rps); return `${String(Math.floor(h) % 24).padStart(2, '0')}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}` }
const big = 'w-full rounded-[20px] py-5 px-4 text-[18px] font-extrabold flex items-center justify-center gap-3 active:scale-[.98] transition-transform'

export function useIsPhone() {
  const q = '(max-width: 767px)'
  const [m, setM] = useState(() => window.matchMedia(q).matches)
  useEffect(() => { const mq = window.matchMedia(q), f = () => setM(mq.matches); mq.addEventListener('change', f); return () => mq.removeEventListener('change', f) }, [])
  return m
}

/* ───────────── Scan: photo of the paper sheet → readings ───────────── */
function Scan({ onDone }: { onDone: () => void }) {
  const { settings, setSettings, sheets, thresholds, importBatch, toast } = useData()
  const list = useList(), nav = useNav(), log = nav.log
  const [date, setDate] = useState(log.date), [shift, setShift] = useState<Shift>(log.shift), [chg, setChg] = useState(false)
  const [keyDraft, setKeyDraft] = useState('')
  const [files, setFiles] = useState<AiFile[]>([]), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const [step, setStep] = useState<'pick' | 'reading' | 'review'>('pick')
  const [review, setReview] = useState<Review | null>(null), [res, setRes] = useState<Record<string, Res>>({})
  const [gates, setGates] = useState<Record<string, boolean>>({}), [checked, setChecked] = useState(false), [typed, setTyped] = useState(''), [zoom, setZoom] = useState(false)
  const abort = useRef<AbortController | null>(null)
  const ctx: Ctx = useMemo(() => ({ date, shift, sheetDate: date, rps: settings.rps, sheets, list, th: thresholds }), [date, shift, settings.rps, sheets, list, thresholds])
  const hasKey = !!settings.aiKey

  const add = async (fl: FileList | null) => {
    if (!fl?.length) return
    setBusy(true); setErr('')
    try { const out: AiFile[] = []; for (const f of Array.from(fl)) out.push(await prepFile(f)); setFiles(x => [...x, ...out]) } catch (e: any) { setErr(e.message) }
    setBusy(false)
  }
  const start = async () => {
    setErr(''); setStep('reading')
    const ac = new AbortController(); abort.current = ac
    const mk = (style: string) => readSheet({ key: settings.aiKey, model: settings.aiModel, files, date, shift, style, signal: ac.signal, onProgress: () => {} })
    try {
      const passes: AiOut[] = await Promise.all([mk(STYLE_ROW), mk(STYLE_COL)])
      const rv = buildReview(passes, ctx); setReview(rv)
      const r: Record<string, Res> = {}; rv.cells.forEach(c => { r[c.id] = blocked(c) ? { s: 'pending' } : { s: 'ok', v: c.proposed } })
      setRes(r); setGates({}); setChecked(false); setTyped(''); setStep('review')
    } catch (e: any) { if (e?.name === 'AbortError') return; setErr(e.message || 'Something went wrong. Try again.'); setStep('pick') }
  }
  const cells = review?.cells ?? [], live = cells.filter(c => !c.locked && !c.same)
  const pending = live.filter(c => res[c.id]?.s === 'pending'), toApply = live.filter(c => res[c.id]?.s === 'ok' && res[c.id]?.v != null)
  const gatesOk = (review?.gates ?? []).every(g => gates[g.id])
  const can = !!review && pending.length === 0 && gatesOk && checked && toApply.length > 0
  const apply = () => {
    const items = toApply.map(c => ({ key: c.sheetKey, asset: c.asset, field: c.key, v: res[c.id].v as Val, confirmed: !!res[c.id].human || blocked(c) }))
    const edited = toApply.filter(c => res[c.id].human).length
    importBatch(items, `Phone scan of paper logsheet (${files.map(f => f.name).join(', ')}): ${items.length} values, ${edited} decided by the operator`)
    toast({ title: `${items.length} readings put in`, body: 'Check them in Readings, then Submit.', tone: 'ok' }); setFiles([]); setReview(null); setStep('pick'); onDone()
  }
  const set = (id: string, r: Res) => { setRes(x => ({ ...x, [id]: r })); setTyped('') }
  const cur = pending[0]

  if (step === 'reading') return (
    <div className="grid place-items-center text-center px-6 pt-24">
      <div className="size-20 rounded-[26px] grid place-items-center text-white animate-pulse" style={{ background: 'linear-gradient(135deg,#1aa981,#0b7c64)' }}><ScanLine size={38} /></div>
      <p className="text-[22px] font-extrabold mt-6">Reading the sheet…</p>
      <p className="text-[15px] text-fg3 mt-2">This takes 1–2 minutes. Keep the app open.</p>
      <button className="btn btn-outline mt-8" onClick={() => { abort.current?.abort(); setStep('pick') }}>Cancel</button>
    </div>)

  if (step === 'review' && review) return (
    <div className="space-y-4">
      <div className="card p-5 text-center">
        <p className="text-[44px] font-extrabold leading-none num" style={{ color: 'var(--primary)' }}>{toApply.length}</p>
        <p className="text-[16px] font-semibold mt-1">readings ready</p>
        {pending.length > 0 ? <p className="text-[15px] font-bold mt-2" style={{ color: 'var(--alarm)' }}>{pending.length} need your help</p> : cells.length === 0 ? <p className="text-[15px] mt-2">Nothing found. Check the date, shift and photo.</p> : <p className="text-[15px] mt-2" style={{ color: 'var(--ok)' }}>All clear ✓</p>}
      </div>

      {pending.filter(rangeOnly).length > 1 && <button className="btn btn-outline w-full !h-[52px] !text-[15px]" onClick={() => setRes(x => { const y = { ...x }; pending.filter(rangeOnly).forEach(c => { y[c.id] = { s: 'ok', v: c.proposed, human: true } }); return y })}>Both reads agree — accept {pending.filter(rangeOnly).length} values</button>}

      {cur && (() => { const f = files[Math.min(Math.max((cur.file ?? 1) - 1, 0), files.length - 1)]; return (
        <div className="card p-4 space-y-3" key={cur.id} style={{ borderColor: 'var(--alarm)' }}>
          <div><p className="text-[12px] font-bold uppercase tracking-wider" style={{ color: 'var(--alarm)' }}>Please check · {pending.length} left</p>
            <p className="text-[19px] font-extrabold leading-tight mt-1">{ASSET[cur.asset].name} · {cur.kind === 'state' ? 'Status' : cur.field.label}</p>
            <p className="text-[14px] text-fg3">Round {cur.round} · {roundTime(shift, cur.round, settings.rps)} · paper shows “{cur.paper || '—'}”</p></div>
          {cur.reasons.map((x, i) => <p key={i} className="text-[14px] rounded-xl px-3 py-2" style={{ background: 'var(--alarm-soft)', color: 'var(--alarm)' }}>{x.text}</p>)}
          {f && !f.isPdf && <div className="rounded-xl overflow-auto border hairline" style={{ height: zoom ? 340 : 190 }} onClick={() => setZoom(z => !z)}><img src={f.url} alt="Paper sheet" style={{ width: zoom ? '260%' : '100%', maxWidth: 'none' }} /><p className="sr-only">Tap to zoom</p></div>}
          {f && !f.isPdf && <p className="text-[12px] text-fg3 -mt-1">Tap the photo to zoom in or out</p>}
          <div className="space-y-2">
            {cur.options.map((o, i) => <button key={i} className={`${big} !py-4 text-white`} style={{ background: 'var(--primary)' }} onClick={() => set(cur.id, { s: 'ok', v: o.v, human: true })}>Use {o.label}</button>)}
            {cur.proposed != null && cur.options.length === 0 && <button className={`${big} !py-4 text-white`} style={{ background: 'var(--primary)' }} onClick={() => set(cur.id, { s: 'ok', v: cur.proposed, human: true })}><Check size={20} />{fmtVal(cur.proposed)} is correct</button>}
            <div className="flex gap-2">
              {cur.kind === 'state'
                ? <select className="input !h-[52px] !text-[17px]" value={typed} onChange={e => setTyped(e.target.value)}><option value="">Choose status…</option>{cur.field.options!.map(o => <option key={o}>{o}</option>)}</select>
                : <input className="input !h-[52px] !text-[18px] num" inputMode="decimal" placeholder="Type value from paper" value={typed} onChange={e => setTyped(e.target.value)} />}
              <button className="btn btn-primary !h-[52px] !px-5" disabled={!typed || (cur.kind !== 'state' && parseNum(typed) == null)} onClick={() => set(cur.id, { s: 'ok', v: cur.kind === 'state' ? typed : (parseNum(typed) as Val), human: true })}>Use</button>
            </div>
            {typed && cur.kind !== 'state' && parseNum(typed) != null && checkValue(cur, parseNum(typed) as number, ctx).map((x, i) => <p key={i} className="text-[13px]" style={{ color: x.sev === 'block' ? 'var(--alarm)' : 'var(--warn)' }}>{x.text}</p>)}
            <button className="btn btn-outline w-full !h-[48px]" onClick={() => set(cur.id, { s: 'skip', human: true })}>Skip — leave empty</button>
          </div>
        </div>) })()}

      {!cur && cells.length > 0 && (
        <div className="space-y-3">
          {review.gates.map(g => <label key={g.id} className="flex items-start gap-3 rounded-2xl px-4 py-3.5 text-[15px]" style={{ background: 'var(--warn-soft)', color: 'var(--warn)' }}><input type="checkbox" className="mt-1 size-5" checked={!!gates[g.id]} onChange={e => setGates(x => ({ ...x, [g.id]: e.target.checked }))} /><span>{g.text}</span></label>)}
          <label className="flex items-start gap-3 rounded-2xl px-4 py-3.5 text-[15px] card"><input type="checkbox" className="mt-1 size-5" checked={checked} onChange={e => setChecked(e.target.checked)} /><span>I compared the readings with the paper</span></label>
          <button className={`${big} text-white ${can ? '' : 'opacity-40'}`} style={{ background: 'linear-gradient(135deg,#1aa981,#0b7c64)' }} disabled={!can} onClick={apply}><Check size={24} />Put in logsheet</button>
        </div>)}
      <button className="btn btn-outline w-full" onClick={() => { setStep('pick'); setReview(null) }}>Start again</button>
    </div>)

  return (
    <div className="space-y-4">
      {err && <div className="rounded-2xl px-4 py-3 text-[14px]" style={{ background: 'var(--alarm-soft)', color: 'var(--alarm)' }}>{err}</div>}
      {!hasKey ? (
        <div className="card p-4 space-y-3">
          <p className="font-bold text-[16px] flex items-center gap-2"><KeyRound size={18} />One-time setup</p>
          <p className="text-[14px] text-fg3">Paste your AI key once. Free key: console.groq.com → API Keys (starts with gsk_). An Anthropic key (sk-ant-…) also works. It stays on this phone only.</p>
          <input type="password" className="input !h-[52px] !font-mono" placeholder="gsk_… or sk-ant-…" value={keyDraft} onChange={e => setKeyDraft(e.target.value)} />
          <button className="btn btn-primary w-full !h-[52px]" disabled={!/^(sk-|gsk_)/.test(keyDraft.trim())} onClick={() => { setSettings({ aiKey: keyDraft.trim() }); setKeyDraft('') }}>Save key</button>
        </div>
      ) : (<>
        <div className="card p-4">
          <p className="text-[13px] text-fg3">Paper sheet for</p>
          <p className="text-[18px] font-extrabold">{fmtDay(date)} · Shift {shift} <span className="text-fg3 text-[14px] font-semibold">({SHIFT_LABEL[shift]})</span></p>
          <button className="text-[14px] font-semibold underline mt-1" style={{ color: 'var(--primary)' }} onClick={() => setChg(c => !c)}>{chg ? 'Done' : 'Change'}</button>
          {chg && <div className="mt-3 space-y-2">
            <input type="date" className="input !h-[50px]" value={date} onChange={e => e.target.value && setDate(e.target.value)} />
            <div className="grid grid-cols-3 gap-2">{(['A', 'B', 'C'] as Shift[]).map(s => <button key={s} onClick={() => setShift(s)} className={`pill !h-[48px] justify-center ${shift === s ? 'pill-on' : ''}`}>Shift {s}</button>)}</div>
            <button className="text-[13px] underline text-fg3" onClick={() => { setDate(ymd(Date.now())); setShift(log.shift) }}>Back to now</button>
          </div>}
        </div>

        <label className={`${big} text-white cursor-pointer`} style={{ background: 'linear-gradient(135deg,#1aa981,#0b7c64)' }}>
          <input type="file" accept="image/*" capture="environment" className="hidden" onChange={e => { add(e.target.files); e.target.value = '' }} />
          <Camera size={28} />{files.length ? 'Take another photo' : 'Take photo of sheet'}
        </label>
        <label className="btn btn-outline w-full !h-[52px] cursor-pointer justify-center gap-2">
          <input type="file" multiple accept="image/*,application/pdf" className="hidden" onChange={e => { add(e.target.files); e.target.value = '' }} />
          <ImgIcon size={18} />Choose from gallery
        </label>
        {busy && <p className="text-center text-[14px] text-fg3">Preparing photo…</p>}
        {files.length > 0 && <>
          <div className="grid grid-cols-3 gap-2">{files.map((f, i) => <div key={i} className="relative rounded-xl overflow-hidden border hairline aspect-[3/4]" style={{ background: 'var(--surface-2)' }}>{f.isPdf ? <p className="p-2 text-[12px]">{f.name}</p> : <img src={f.url} alt="" className="w-full h-full object-cover" />}<button onClick={() => setFiles(x => x.filter((_, j) => j !== i))} className="absolute top-1 right-1 size-8 rounded-full grid place-items-center text-white" style={{ background: 'rgba(0,0,0,.6)' }} aria-label="Remove"><X size={16} /></button></div>)}</div>
          <p className="text-[13px] text-fg3 text-center">{files.length} page{files.length > 1 ? 's' : ''} added — add all pages of the shift, then read.</p>
          <button className={`${big} text-white`} style={{ background: 'var(--primary)' }} disabled={busy} onClick={start}><Sparkles size={24} />Read & fill</button>
        </>}
        {!files.length && <p className="text-[13.5px] text-fg3 text-center px-4">Take a clear photo of the whole paper. Every reading is checked twice, and nothing is saved until you press “Put in logsheet”.</p>}
      </>)}
    </div>)
}

/* ───────────── Running: what is on / standby / broken now ───────────── */
type RK = 'run' | 'standby' | 'down' | 'old'
const RINFO: Record<RK, { t: string; c: string; bg: string }> = {
  run: { t: 'Running', c: 'var(--ok)', bg: 'var(--ok-soft)' }, standby: { t: 'Standby', c: 'var(--text-2)', bg: 'var(--idle-soft)' },
  down: { t: 'Breakdown', c: 'var(--alarm)', bg: 'var(--alarm-soft)' }, old: { t: 'No recent reading', c: 'var(--text-3)', bg: 'var(--surface-3)' },
}
function Running() {
  const snap = useSnap(), [f, setF] = useState<RK | 'all'>('all'), now = Date.now()
  const kindOf = (x: (typeof snap)[string]): RK => (x.last == null || now - x.last > 10 * 3600_000 ? 'old' : x.status === 'breakdown' ? 'down' : x.idle ? 'standby' : 'run')
  const items = Object.values(snap).filter(x => x.asset.run).map(x => ({ x, k: kindOf(x) }))
  const cnt = (k: RK) => items.filter(i => i.k === k).length
  const tiles: RK[] = ['run', 'standby', 'down', 'old']
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2.5">{tiles.map(k => { const on = f === k; return (
        <button key={k} onClick={() => setF(on ? 'all' : k)} className="rounded-[20px] p-4 text-left" style={{ background: RINFO[k].bg, boxShadow: on ? `0 0 0 3px ${RINFO[k].c}` : undefined }}>
          <p className="text-[36px] leading-none font-extrabold num" style={{ color: RINFO[k].c }}>{cnt(k)}</p>
          <p className="text-[14px] font-bold mt-1.5" style={{ color: RINFO[k].c }}>{RINFO[k].t}</p>
        </button>) })}</div>
      {f !== 'all' && <button className="text-[14px] font-semibold underline" style={{ color: 'var(--primary)' }} onClick={() => setF('all')}>Show everything</button>}
      {AREAS.map(a => { const rows = items.filter(i => i.x.area === a.id && (f === 'all' || i.k === f)); if (!rows.length) return null
        return <section key={a.id}>
          <p className="text-[14px] font-extrabold uppercase tracking-wider text-fg3 mb-2 px-1">{a.name}</p>
          <div className="card divide-y divide-[var(--line)] overflow-hidden">{rows.map(({ x, k }) => <div key={x.id} className="flex items-center gap-3 px-4 py-3.5">
            <span className="size-3.5 rounded-full shrink-0" style={{ background: RINFO[k].c, opacity: k === 'old' ? 0.35 : 1 }} />
            <div className="flex-1 min-w-0"><p className="text-[16.5px] font-bold leading-tight truncate">{x.asset.name}</p><p className="text-[12.5px] text-fg3 truncate">{x.asset.sub ? `${x.asset.sub} · ` : ''}{x.last ? `seen ${ago(x.last)}` : 'never logged'}</p></div>
            <span className="rounded-full px-3 h-[30px] inline-flex items-center text-[13px] font-bold shrink-0" style={{ background: RINFO[k].bg, color: RINFO[k].c }}>{RINFO[k].t === 'No recent reading' ? 'No reading' : RINFO[k].t}</span>
          </div>)}</div>
        </section> })}
      <p className="text-[12.5px] text-fg3 text-center px-4">Status comes from the latest logsheet reading of each machine.</p>
    </div>)
}

/* ───────────── Chemicals: stock, used, add by name ───────────── */
const KIND = { in: { t: 'Stock aaya', sign: '+', c: 'var(--ok)', ph: 'How much came?' }, out: { t: 'Use hua', sign: '−', c: 'var(--warn)', ph: 'How much was used?' }, count: { t: 'Count stock', sign: '=', c: 'var(--info)', ph: 'How much is in stock now?' } } as const
function Chemicals() {
  const { chems, addChem, moveChem, delChem, toast } = useData(), list = useList(), now = Date.now()
  const [sheet, setSheet] = useState<{ id: string; kind: keyof typeof KIND } | null>(null), [qty, setQty] = useState(''), [note, setNote] = useState('')
  const [adding, setAdding] = useState(false), [nm, setNm] = useState(''), [un, setUn] = useState('L'), [op, setOp] = useState('')
  const [open, setOpen] = useState<string | null>(null), [del, setDel] = useState<string | null>(null)
  const cur = sheet ? chems.find(c => c.id === sheet.id) : null
  const q = parseNum(qty)
  const save = () => { if (!sheet || q == null || q < 0) return; moveChem(sheet.id, sheet.kind, q, note); toast({ title: `${KIND[sheet.kind].t}: ${q} ${cur?.unit ?? ''}`, body: cur?.name, tone: 'ok' }); setSheet(null); setQty(''); setNote('') }
  const create = () => { if (!nm.trim()) return; const o = op ? parseNum(op) : null; addChem(nm, un, o ?? undefined); toast({ title: 'Chemical added', body: nm.trim(), tone: 'ok' }); setAdding(false); setNm(''); setOp(''); setUn('L') }
  return (
    <div className="space-y-4">
      <button className={`${big} text-white`} style={{ background: 'var(--primary)' }} onClick={() => setAdding(a => !a)}><Beaker size={24} />{adding ? 'Cancel' : 'Add new chemical'}</button>
      {adding && <div className="card p-4 space-y-3">
        <input className="input !h-[54px] !text-[17px]" placeholder="Chemical name" value={nm} onChange={e => setNm(e.target.value)} />
        <div className="grid grid-cols-4 gap-2">{['L', 'kg', 'drum', 'bag'].map(u => <button key={u} onClick={() => setUn(u)} className={`pill !h-[46px] justify-center ${un === u ? 'pill-on' : ''}`}>{u}</button>)}</div>
        <input className="input !h-[54px] !text-[17px] num" inputMode="decimal" placeholder={`Stock in hand now (${un}) — optional`} value={op} onChange={e => setOp(e.target.value)} />
        <button className="btn btn-primary w-full !h-[54px]" disabled={!nm.trim()} onClick={create}>Save chemical</button>
      </div>}
      {chems.map(c => { const r = chemState(c, list, now), low = r.stock != null && r.stock <= 0
        return <div key={c.id} className="card p-4">
          <div className="flex items-start gap-2"><p className="flex-1 text-[17px] font-extrabold leading-tight">{c.name}</p>{c.link ? <span className="text-[11px] font-bold rounded-full px-2.5 py-1" style={{ background: 'var(--info-soft)', color: 'var(--info)' }}>auto from logsheet</span> : null}</div>
          <p className="mt-2 flex items-baseline gap-2"><span className="text-[38px] leading-none font-extrabold num" style={{ color: low ? 'var(--alarm)' : 'var(--primary)' }}>{r.stock != null ? fmt(r.stock, 1) : '—'}</span><span className="text-[16px] font-semibold text-fg3">{r.stock != null ? `${c.unit} in stock` : 'Count your stock first'}</span></p>
          {r.since != null && <div className="grid grid-cols-3 gap-2 mt-3 text-center">
            {[['Used today', r.usedToday], ['Used total', r.usedTotal], ['Received', r.received]].map(([l, v]) => <div key={l as string} className="rounded-xl py-2" style={{ background: 'var(--surface-2)' }}><p className="num text-[17px] font-bold">{fmt(v as number, 1)}</p><p className="text-[11.5px] text-fg3">{l}</p></div>)}
          </div>}
          {r.daysLeft != null && <p className="text-[13.5px] font-semibold mt-2" style={{ color: r.daysLeft < 7 ? 'var(--alarm)' : 'var(--text-2)' }}>≈ {Math.floor(r.daysLeft)} days of stock left</p>}
          {r.since != null && <p className="text-[12px] text-fg3 mt-1">Counted from {fmtDay(ymd(r.since))}</p>}
          <div className="grid grid-cols-3 gap-2 mt-3">{(['in', 'out', 'count'] as const).map(k => <button key={k} onClick={() => { setSheet({ id: c.id, kind: k }); setQty(''); setNote('') }} className="rounded-2xl py-3 text-[14px] font-bold" style={{ background: 'var(--surface-2)', color: KIND[k].c }}>{KIND[k].sign} {KIND[k].t}</button>)}</div>
          {c.link && <p className="text-[12px] text-fg3 mt-2">Daily use is taken from the logsheet. Use “Use hua” only for extra use outside the tank.</p>}
          <div className="flex justify-between mt-2">
            <button className="text-[13px] underline text-fg3" onClick={() => setOpen(open === c.id ? null : c.id)}>{open === c.id ? 'Hide history' : 'History'}</button>
            {!c.link && <button className="text-[13px] underline" style={{ color: 'var(--alarm)' }} onClick={() => (del === c.id ? (delChem(c.id), setDel(null)) : setDel(c.id))}>{del === c.id ? 'Tap again to delete' : 'Delete'}</button>}
          </div>
          {open === c.id && <ul className="mt-2 divide-y divide-[var(--line)] text-[13.5px]">{[...c.moves].reverse().slice(0, 10).map(m => <li key={m.id} className="py-2 flex justify-between gap-2"><span><b style={{ color: KIND[m.kind].c }}>{KIND[m.kind].sign} {fmt(m.qty, 1)} {c.unit}</b> <span className="text-fg3">{KIND[m.kind].t}{m.note ? ` · ${m.note}` : ''}</span></span><span className="text-fg3 shrink-0">{fmtDay(ymd(m.at))}</span></li>)}{!c.moves.length && <li className="py-2 text-fg3">Nothing recorded yet</li>}</ul>}
        </div> })}
      {sheet && cur && <div className="fixed inset-0 z-[120]" style={{ background: 'rgba(15,23,42,.5)' }} onClick={() => setSheet(null)}>
        <div className="absolute inset-x-0 bottom-0 rounded-t-[28px] p-4 pb-[calc(env(safe-area-inset-bottom)+16px)] space-y-3" style={{ background: 'var(--surface-1)' }} onClick={e => e.stopPropagation()}>
          <p className="text-[18px] font-extrabold">{KIND[sheet.kind].t} · {cur.name}</p>
          <input autoFocus className="input !h-[60px] !text-[24px] num" inputMode="decimal" placeholder={`${KIND[sheet.kind].ph} (${cur.unit})`} value={qty} onChange={e => setQty(e.target.value)} />
          <input className="input !h-[50px]" placeholder="Note (optional)" value={note} onChange={e => setNote(e.target.value)} />
          <button className={`${big} !py-4 text-white ${q == null ? 'opacity-40' : ''}`} style={{ background: 'var(--primary)' }} disabled={q == null || q < 0} onClick={save}><Check size={22} />Save</button>
        </div></div>}
    </div>)
}

/* ───────────── Used: very simple consumption ───────────── */
const RANGES = [['Today', 0, 0], ['Yesterday', -1, -1], ['7 days', -6, 0]] as const
function Used() {
  const list = useList(), [ri, setRi] = useState(0)
  const today = ymd(Date.now()), [, a, b] = RANGES[ri], from = addDays(today, a), to = addDays(today, b)
  const C = useMemo(() => computeAll(list, from, to), [list, from, to])
  const ids = ['steam', 'gas', 'diesel', 'chkwh', 'ro', 'raw'].filter(id => C.has(id))
  const rows = ids.map(id => C.by(id))
  const per: [string, number | null, number, string][] = [['Gas per ton of steam', C.gasPerTon, 0, 'Sm³/t'], ['Feed water per ton of steam', C.fwPerTon, 2, 'm³/t']]
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2">{RANGES.map((r, i) => <button key={r[0]} onClick={() => setRi(i)} className={`pill !h-[48px] justify-center !text-[15px] ${ri === i ? 'pill-on' : ''}`}>{r[0]}</button>)}</div>
      {rows.length === 0 && <div className="card p-6 text-center text-[15px] text-fg3">No readings yet for this period. Enter or scan a logsheet first.</div>}
      {rows.map(r => <div key={r.row.id} className="card p-5">
        <p className="text-[15px] font-semibold text-fg3">{r.row.label}</p>
        <p className="mt-1 flex items-baseline gap-2"><span className="text-[40px] leading-none font-extrabold num" style={{ color: 'var(--primary)' }}>{r.used != null ? fmt(r.used, r.row.d) : '—'}</span><span className="text-[16px] font-semibold text-fg3">{r.used != null ? r.row.unit : 'not enough readings'}</span></p>
      </div>)}
      {per.some(p => p[1] != null) && <div className="card p-4 space-y-2">{per.filter(p => p[1] != null).map(p => <div key={p[0]} className="flex justify-between text-[15px]"><span className="text-fg3">{p[0]}</span><b className="num">{fmt(p[1]!, p[2])} {p[3]}</b></div>)}</div>}
      <p className="text-[12.5px] text-fg3 text-center px-4">Worked out from the readings in the logsheet. For graphs and Excel reports use the computer version.</p>
    </div>)
}

/* ───────────── History: download everything as Excel or PDF ───────────── */
function History({ onClose }: { onClose: () => void }) {
  const list = useList(), snap = useSnap(), { chems, toast } = useData(), today = ymd(Date.now())
  const first = list.length ? list[0].date : today
  const [rng, setRng] = useState<'today' | 'yest' | 'w' | 'm' | 'all' | 'pick'>('w'), [pf, setPf] = useState(addDays(today, -6)), [pt, setPt] = useState(today), [busy, setBusy] = useState('')
  const [from, to] = rng === 'today' ? [today, today] : rng === 'yest' ? [addDays(today, -1), addDays(today, -1)] : rng === 'w' ? [addDays(today, -6), today] : rng === 'm' ? [addDays(today, -29), today] : rng === 'all' ? [first, today] : [pf, pt]
  const stamp = `${from}_to_${to}`, sub = `Period: ${fmtDay(from)} to ${fmtDay(to)}  ·  Generated ${new Date().toLocaleString('en-GB')}`
  type T = { name: string; title: string; header: string[]; rows: (string | number | null)[][]; pdfMax?: number }
  const build = (id: string): T => {
    if (id === 'read') { const r = logsheetRows(list, from, to); return { name: `NFL_Readings_${stamp}`, title: 'All readings', header: r[0] as string[], rows: r.slice(1) as any, pdfMax: 4000 } }
    if (id === 'cons') {
      const C = computeAll(list, from, to), ids = ['steam', 'gas', 'diesel', 'chkwh', 'ro', 'raw', 'grid', 'fw'].filter(i => C.has(i)), rs = ids.map(i => C.by(i))
      const rows: (string | number | null)[][] = C.buckets.map((b, i) => [b.label, ...rs.map(r => r.buckets[i] == null ? null : Math.round((r.buckets[i] as number) * 10) / 10)])
      rows.push(['TOTAL', ...rs.map(r => r.used == null ? null : Math.round(r.used * 10) / 10)])
      return { name: `NFL_Consumption_${stamp}`, title: 'Consumption', header: ['Period', ...rs.map(r => `${r.row.label} (${r.row.unit})`)], rows }
    }
    if (id === 'cstock') return { name: `NFL_Chemical_stock_${today}`, title: 'Chemical stock', header: ['Chemical', 'Unit', 'In stock now', 'Used today', 'Used total', 'Received', 'Counted from'], rows: chems.map(c => { const r = chemState(c, list); return [c.name, c.unit, r.stock == null ? null : Math.round(r.stock * 10) / 10, Math.round(r.usedToday * 10) / 10, Math.round(r.usedTotal * 10) / 10, Math.round(r.received * 10) / 10, r.since ? ymd(r.since) : null] }) }
    if (id === 'clog') return { name: `NFL_Chemical_log_${stamp}`, title: 'Chemical stock log', header: ['Date', 'Chemical', 'What', 'Quantity', 'Unit', 'Note', 'By'], rows: chems.flatMap(c => c.moves.filter(m => ymd(m.at) >= from && ymd(m.at) <= to).map(m => ({ at: m.at, r: [ymd(m.at), c.name, m.kind === 'in' ? 'Stock came' : m.kind === 'out' ? 'Used' : 'Counted', m.qty, c.unit, m.note ?? '', m.by ?? ''] as (string | number | null)[] }))).sort((a, b) => a.at - b.at).map(x => x.r) }
    const now = Date.now(), lbl = (x: (typeof snap)[string]) => (x.last == null || now - x.last > 10 * 3600_000 ? 'No recent reading' : x.status === 'breakdown' ? 'Breakdown' : x.idle ? 'Standby' : 'Running')
    return { name: `NFL_Machine_status_${today}`, title: 'Machine status', header: ['Area', 'Equipment', 'Status', 'Last reading', 'Operator'], rows: Object.values(snap).filter(x => x.asset.run).map(x => [AREAS.find(a => a.id === x.area)?.name ?? x.area, x.asset.name, lbl(x), x.last ? new Date(x.last).toLocaleString('en-GB') : '—', x.operator ?? '']) }
  }
  const go = async (id: string, fmtId: 'xlsx' | 'pdf') => {
    const t = build(id)
    if (!t.rows.length) { toast({ title: 'No data in this period', tone: 'warn' }); return }
    setBusy(id + fmtId)
    try {
      if (fmtId === 'xlsx') await downloadXlsx(t.name + '.xlsx', [t.header, ...t.rows])
      else { if (t.pdfMax && t.rows.length > t.pdfMax) { toast({ title: `${t.rows.length} rows is too many for a PDF`, body: 'Choose a shorter period, or use Excel.', tone: 'warn' }); setBusy(''); return }
        await download(t.name + '.pdf', tablePdf('NFL Utilities — ' + t.title, sub, t.header, t.rows), 'application/pdf') }
    } catch (e: any) { toast({ title: 'Could not create the file', body: e?.message, tone: 'alarm' }) }
    setBusy('')
  }
  const cards: [string, string, string, boolean][] = [['read', 'All readings', 'Every value from the logsheets', true], ['cons', 'Consumption', 'Steam, gas, diesel, power, water — day by day', true], ['cstock', 'Chemical stock', 'Stock now, used and received', false], ['clog', 'Chemical log', 'Every stock in / use / count', true], ['mach', 'Machine status', 'Running, standby, breakdown now', false]]
  return (
    <div className="fixed inset-0 z-[130] flex flex-col" style={{ background: 'var(--bg)', paddingTop: 'max(8px, env(safe-area-inset-top))' }}>
      <header className="flex items-center gap-2 px-4 py-2 shrink-0"><h1 className="text-[24px] font-extrabold tracking-tight flex-1">History & reports</h1><button onClick={onClose} className="size-10 rounded-full grid place-items-center" style={{ background: 'var(--surface-2)' }} aria-label="Close"><X size={20} /></button></header>
      <div className="flex-1 overflow-y-auto px-3 pb-10 space-y-3">
        <div className="card p-3 space-y-2.5">
          <p className="text-[13px] font-semibold text-fg3 px-1">Which period?</p>
          <div className="flex gap-2 flex-wrap">{([['today', 'Today'], ['yest', 'Yesterday'], ['w', '7 days'], ['m', '30 days'], ['all', 'Everything'], ['pick', 'Pick dates']] as const).map(([k, l]) => <button key={k} onClick={() => setRng(k)} className={`pill !h-[44px] ${rng === k ? 'pill-on' : ''}`}>{l}</button>)}</div>
          {rng === 'pick' && <div className="grid grid-cols-2 gap-2"><input type="date" className="input !h-[48px]" value={pf} onChange={e => e.target.value && setPf(e.target.value)} /><input type="date" className="input !h-[48px]" value={pt} onChange={e => e.target.value && setPt(e.target.value)} /></div>}
          <p className="text-[13px] text-fg3 px-1">{fmtDay(from)} → {fmtDay(to)}</p>
        </div>
        {cards.map(([id, t, d, ranged]) => <div key={id} className="card p-4">
          <p className="text-[17px] font-extrabold">{t}</p><p className="text-[13px] text-fg3">{d}{!ranged ? ' (as of now)' : ''}</p>
          <div className="grid grid-cols-2 gap-2 mt-3">
            <button className="btn btn-outline !h-[50px] gap-2" disabled={!!busy} onClick={() => go(id, 'xlsx')}><FileSpreadsheet size={19} style={{ color: '#1d7a46' }} />{busy === id + 'xlsx' ? '…' : 'Excel'}</button>
            <button className="btn btn-outline !h-[50px] gap-2" disabled={!!busy} onClick={() => go(id, 'pdf')}><FileText size={19} style={{ color: '#c0392b' }} />{busy === id + 'pdf' ? '…' : 'PDF'}</button>
          </div></div>)}
        <p className="text-[12.5px] text-fg3 text-center px-4">On the phone the file opens the share sheet — save it to Files, or send it by WhatsApp / e-mail.</p>
      </div>
    </div>)
}

/* ───────────── shell ───────────── */
export default function MobileApp() {
  const [tab, setTab] = useState<Tab>('scan'), [menu, setMenu] = useState(false), [hist, setHist] = useState(false)
  const { theme } = useData(s => s.settings), setSettings = useData(s => s.setSettings)
  const sampleOn = useData(s => Object.values(s.sheets).some(x => x.sample)), { loadSample, clearSample, toast } = useData()
  const log = useNav(s => s.log)
  const tabs = [{ v: 'scan' as Tab, label: 'Scan', I: ScanLine }, { v: 'read' as Tab, label: 'Readings', I: ClipboardPen }, { v: 'run' as Tab, label: 'Running', I: Activity }, { v: 'chem' as Tab, label: 'Chemicals', I: Beaker }, { v: 'used' as Tab, label: 'Used', I: Gauge }]
  useEffect(() => { useNav.getState().go('logsheet') }, [])
  const titles: Record<Tab, string> = { scan: 'Scan sheet', read: 'Readings', run: 'Running now', chem: 'Chemicals', used: 'Consumption' }
  return (
    <div className="h-dvh flex flex-col" style={{ background: 'var(--bg)', paddingTop: 'max(8px, env(safe-area-inset-top))' }}>
      <header className="flex items-center gap-2 px-4 py-2 shrink-0">
        <h1 className="text-[26px] font-extrabold tracking-tight flex-1">{titles[tab]}</h1>
        <span className="pill !h-[36px] !px-3 !text-[13px] font-bold" style={{ background: '#fff1c2', color: '#7a5600' }}>Shift {log.shift}</span>
        <button onClick={() => setMenu(true)} className="size-10 rounded-full grid place-items-center" style={{ background: 'var(--surface-2)' }} aria-label="Settings"><Settings2 size={19} /></button>
      </header>
      <main className="app-main flex-1 overflow-y-auto px-3 pb-28 pt-1">
        {tab === 'scan' && <Scan onDone={() => setTab('read')} />}
        {tab === 'read' && <div className="mlog"><Logsheet /></div>}
        {tab === 'run' && <Running />}
        {tab === 'chem' && <Chemicals />}
        {tab === 'used' && <Used />}
      </main>
      {menu && <div className="fixed inset-0 z-[110]" style={{ background: 'rgba(15,23,42,.45)' }} onClick={() => setMenu(false)}>
        <div className="absolute inset-x-0 bottom-0 rounded-t-[28px] p-4 pb-[calc(env(safe-area-inset-bottom)+16px)] space-y-2.5" style={{ background: 'var(--surface-1)' }} onClick={e => e.stopPropagation()}>
          <button onClick={() => { setMenu(false); setHist(true) }} className="btn btn-primary w-full !h-[56px] !text-[16px]"><Download size={19} />History & reports (Excel / PDF)</button>
          <button onClick={() => setSettings({ theme: theme === 'dark' ? 'light' : 'dark' })} className="btn btn-outline w-full !h-[52px]">{theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}{theme === 'dark' ? 'Light mode' : 'Dark mode'}</button>
          <button onClick={() => { if (sampleOn) { const n = clearSample(); toast({ title: 'Demo data cleared', body: `${n} demo logsheets removed`, tone: 'ok' }) } else { const n = loadSample(); toast({ title: 'Demo data added', body: `${n} demo logsheets added`, tone: 'ok' }) } setMenu(false) }} className="btn btn-outline w-full !h-[52px]"><FlaskConical size={18} />{sampleOn ? 'Clear demo data' : 'Add demo data'}</button>
          <button onClick={() => { setSettings({ aiKey: '' }); setMenu(false) }} className="btn btn-outline w-full !h-[52px]"><KeyRound size={18} />Change AI key</button>
          <button onClick={() => setMenu(false)} className="btn w-full !h-[48px]">Close</button>
        </div></div>}
      <nav className="fixed inset-x-0 bottom-0 z-[100] grid grid-cols-5 px-0.5 pt-1.5 pb-[calc(env(safe-area-inset-bottom)+6px)]" style={{ background: 'var(--surface-1)', boxShadow: '0 -6px 24px -10px rgba(60,50,120,.35)' }}>
        {tabs.map(t => { const on = tab === t.v; return <button key={t.v} onClick={() => setTab(t.v)} className="flex flex-col items-center gap-0.5 py-1.5" style={{ color: on ? 'var(--primary)' : 'var(--text-3)' }}>
          <span className="h-[32px] w-[48px] rounded-full grid place-items-center" style={on ? { background: 'var(--primary-soft)' } : undefined}><t.I size={24} strokeWidth={on ? 2.3 : 1.9} /></span>
          <span className="text-[11.5px] font-bold">{t.label}</span></button> })}
      </nav>
      {hist && <History onClose={() => setHist(false)} />}
      <Toaster />
    </div>)
}
