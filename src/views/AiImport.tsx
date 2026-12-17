import { useMemo, useRef, useState } from 'react'
import { AlertTriangle, ArrowLeft, Check, FileUp, KeyRound, Lock, ScanText, Sparkles, X, Ban, ShieldCheck } from 'lucide-react'
import { ASSET, AREAS } from '../data/schema'
import { useData, type Val } from '../data/store'
import { useList } from '../data/hooks'
import { Btn, Chip, Toggle, cx } from '../ui/kit'
import { SHIFT_LABEL, SHIFT_START, fmtDay, type Shift } from '../lib/time'
import { MODELS, STYLE_COL, STYLE_ROW, prepFile, readSheet, type AiFile, type AiOut } from '../ai/extract'
import { blocked, rangeOnly, buildReview, checkValue, fmtVal, parseNum, type Ctx, type RCell, type Review } from '../ai/review'

interface Res { s: 'ok' | 'skip' | 'pending'; v?: Val; human?: boolean }
const roundTime = (shift: Shift, r: number, rps: number) => { const h = SHIFT_START[shift] + (r - 1) * (8 / rps); const hh = Math.floor(h) % 24, mm = Math.round((h % 1) * 60); return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}` }

export default function AiImport({ date, shift, onClose, onDone }: { date: string; shift: Shift; onClose: () => void; onDone: () => void }) {
  const { settings, setSettings, sheets, thresholds, importBatch, toast } = useData()
  const list = useList()
  const [step, setStep] = useState<'setup' | 'reading' | 'review'>('setup')
  const [keyDraft, setKeyDraft] = useState(''); const [editKey, setEditKey] = useState(false)
  const [sheetDate, setSheetDate] = useState(date)
  const [files, setFiles] = useState<AiFile[]>([]); const [busy, setBusy] = useState(false)
  const [double, setDouble] = useState(true)
  const [prog, setProg] = useState<number[]>([0, 0]); const [err, setErr] = useState('')
  const [review, setReview] = useState<Review | null>(null); const [res, setRes] = useState<Record<string, Res>>({})
  const [sel, setSel] = useState<string | null>(null); const [gates, setGates] = useState<Record<string, boolean>>({}); const [checked, setChecked] = useState(false)
  const abort = useRef<AbortController | null>(null)
  const ctx: Ctx = useMemo(() => ({ date, shift, sheetDate, rps: settings.rps, sheets, list, th: thresholds }), [date, shift, sheetDate, settings.rps, sheets, list, thresholds])
  const hasKey = !!settings.aiKey

  const addFiles = async (fl: FileList | File[]) => {
    setBusy(true); setErr('')
    try { const out: AiFile[] = []; for (const f of Array.from(fl)) out.push(await prepFile(f)); setFiles(x => [...x, ...out]) } catch (e: any) { setErr(e.message) }
    setBusy(false)
  }

  const start = async () => {
    setErr(''); setStep('reading'); setProg([0, 0])
    const ac = new AbortController(); abort.current = ac
    const mk = (style: string, i: number) => readSheet({ key: settings.aiKey, model: settings.aiModel, files, date, shift, style, signal: ac.signal, onProgress: n => setProg(p => p.map((x, j) => (j === i ? n : x))) })
    try {
      const jobs: Promise<AiOut>[] = [mk(STYLE_ROW, 0)]; if (double) jobs.push(mk(STYLE_COL, 1))
      const passes = await Promise.all(jobs)
      const rv = buildReview(passes, ctx); setReview(rv)
      const r: Record<string, Res> = {}; rv.cells.forEach(c => { r[c.id] = blocked(c) ? { s: 'pending' } : { s: 'ok', v: c.proposed } })
      setRes(r); setGates({}); setChecked(false); setSel(rv.cells.find(blocked)?.id ?? null); setStep('review')
    } catch (e: any) { if (e?.name === 'AbortError') return; ac.abort(); setErr(e.message || 'Something went wrong.'); setStep('setup') }
  }

  const cells = review?.cells ?? []
  const live = cells.filter(c => !c.locked && !c.same)
  const pending = live.filter(c => res[c.id]?.s === 'pending')
  const toApply = live.filter(c => res[c.id]?.s === 'ok' && res[c.id]?.v != null)
  const gatesOk = (review?.gates ?? []).every(g => gates[g.id])
  const canApply = !!review && pending.length === 0 && gatesOk && checked && toApply.length > 0

  const apply = () => {
    const items = toApply.map(c => ({ key: c.sheetKey, asset: c.asset, field: c.key, v: res[c.id].v as Val, confirmed: !!res[c.id].human || blocked(c) }))
    const edited = toApply.filter(c => res[c.id].human).length
    const n = importBatch(items, `AI import of paper logsheet (${files.map(f => f.name).join(', ')}): ${items.length} values, ${edited} decided by the operator`)
    toast({ title: `${items.length} readings put in the logsheet`, body: `${edited} were decided by you. Check the sheet, then Submit.`, tone: 'ok' }); void n; onDone()
  }
  const set = (id: string, r: Res) => setRes(x => ({ ...x, [id]: r }))
  const selC = cells.find(c => c.id === sel) ?? null

  return (
    <div className="fixed inset-0 z-[80] grid place-items-center p-4 no-print" style={{ background: 'rgba(4,20,18,.55)' }}>
      <div role="dialog" aria-label="Put reading with AI" className="pop card w-full max-w-[1500px] flex flex-col overflow-hidden" style={{ height: 'min(94vh, 900px)', boxShadow: 'var(--shadow-pop)' }}>
        <header className="flex items-center gap-3 px-5 py-3.5 border-b hairline shrink-0">
          <span className="size-9 rounded-xl grid place-items-center text-white" style={{ background: 'linear-gradient(135deg,#1aa981,#0b7c64)' }}><Sparkles size={18} /></span>
          <div className="flex-1"><h3 className="text-[17px] font-extrabold tracking-tight">Put reading with AI</h3><p className="text-[12.5px] text-fg3">Shift {shift} · {SHIFT_LABEL[shift]} · {fmtDay(date)} — nothing is saved in the logsheet until you review and press Apply</p></div>
          <button onClick={() => { abort.current?.abort(); onClose() }} className="text-fg3 hover:text-fg cursor-pointer p-1" aria-label="Close"><X size={20} /></button>
        </header>

        {step === 'setup' && (
          <div className="flex-1 overflow-y-auto p-6">
            <div className="max-w-[760px] mx-auto space-y-5">
              {err && <div className="rounded-xl px-4 py-3 text-[13.5px] flex gap-2" style={{ background: 'var(--alarm-soft)', color: 'var(--alarm)' }}><AlertTriangle size={17} className="shrink-0 mt-0.5" />{err}</div>}
              <section className="card-2 p-5">
                <p className="font-bold text-[15px] flex items-center gap-2"><KeyRound size={16} />1. AI key {hasKey && !editKey && <Chip tone="ok"><Check size={11} />Saved on this computer</Chip>}</p>
                {(!hasKey || editKey) ? (
                  <div className="mt-3 space-y-2">
                    <p className="text-[12.5px] text-fg3">Ek dafa Anthropic API key daalni hoti hai (console.anthropic.com → API keys). Key sirf is computer par save hoti hai, backup file mein nahi jati.</p>
                    <div className="flex gap-2"><input type="password" className="input !font-mono" placeholder="sk-ant-…" value={keyDraft} onChange={e => setKeyDraft(e.target.value)} /><Btn tone="primary" disabled={!/^(sk-|gsk_)/.test(keyDraft.trim())} onClick={() => { setSettings({ aiKey: keyDraft.trim() }); setKeyDraft(''); setEditKey(false) }}>Save key</Btn></div>
                  </div>
                ) : (
                  <div className="mt-2 flex items-center gap-3 flex-wrap">
                    <select className="input !w-auto !font-sans" value={settings.aiModel} onChange={e => setSettings({ aiModel: e.target.value })}>{MODELS.map(m => <option key={m.v} value={m.v}>{m.label}</option>)}</select>
                    <button className="text-[12.5px] underline text-fg3 cursor-pointer" onClick={() => setEditKey(true)}>Change key</button>
                  </div>
                )}
              </section>
              <section className="card-2 p-5">
                <p className="font-bold text-[15px]">2. Which paper sheet?</p>
                <div className="mt-3 flex items-center gap-3 flex-wrap"><label className="text-[13px] font-medium">Date written at the top of the paper</label><input type="date" className="input !w-[170px]" value={sheetDate} onChange={e => e.target.value && setSheetDate(e.target.value)} /></div>
                <p className="text-[12.5px] text-fg3 mt-1.5">Paper sheet 8:00 se agle din 6:00 tak chalti hai. Shift {shift} ke sirf wohi time-columns padhe jayenge jo {SHIFT_LABEL[shift]} mein aate hain.</p>
                <label onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); addFiles(e.dataTransfer.files) }} className="mt-4 rounded-2xl border-2 border-dashed grid place-items-center py-8 cursor-pointer hover:bg-[var(--surface-2)]" style={{ borderColor: 'var(--border)' }}>
                  <input type="file" multiple accept="image/*,application/pdf" className="hidden" onChange={e => e.target.files && addFiles(e.target.files)} />
                  <FileUp size={26} className="text-primary" /><p className="font-semibold mt-2">Photo ya PDF yahan chhorein, ya click karein</p><p className="text-[12px] text-fg3">Chiller, Compressor, Water Treatment — jitne pages hain sab ek saath</p>
                </label>
                {busy && <p className="text-[12.5px] text-fg3 mt-2">Preparing files…</p>}
                {files.length > 0 && <ul className="mt-3 space-y-1.5">{files.map((f, i) => <li key={i} className="flex items-center gap-2 text-[13px] rounded-lg px-3 py-2" style={{ background: 'var(--surface-1)' }}><ScanText size={15} className="text-primary" /><span className="flex-1 truncate">{f.name}</span><button className="text-fg3 hover:text-fg cursor-pointer" onClick={() => setFiles(x => x.filter((_, j) => j !== i))}><X size={15} /></button></li>)}</ul>}
              </section>
              <section className="card-2 p-5 flex items-center justify-between gap-4">
                <div><p className="font-bold text-[15px]">3. Double-check read <Chip tone="ok" className="ml-1">recommended</Chip></p><p className="text-[12.5px] text-fg3 mt-1">AI sheet ko do alag tareeqon se padhta hai (row-wise aur column-wise). Jahan dono ka jawab alag ho wahan aap ko faisla karna hoga.</p></div>
                <Toggle checked={double} onChange={setDouble} label="Double-check read" />
              </section>
              <div className="flex items-center justify-between gap-4">
                <p className="text-[12px] text-fg3 max-w-[480px]">Sheet ki photos internet par Anthropic AI service ko bheji jati hain. Computer internet se connected hona chahiye.</p>
                <Btn tone="primary" size="lg" className="!rounded-[14px]" disabled={!hasKey || !files.length || busy} onClick={start}><Sparkles size={16} />Read the sheet</Btn>
              </div>
            </div>
          </div>
        )}

        {step === 'reading' && (
          <div className="flex-1 grid place-items-center p-8">
            <div className="w-full max-w-[520px] text-center">
              <div className="size-14 rounded-2xl mx-auto grid place-items-center text-white animate-pulse" style={{ background: 'linear-gradient(135deg,#1aa981,#0b7c64)' }}><ScanText size={26} /></div>
              <p className="text-[18px] font-extrabold mt-4">Sheet padh raha hun…</p>
              <p className="text-[13px] text-fg3 mt-1">Isme 1–3 minute lag sakte hain. Window band na karein.</p>
              <div className="mt-6 space-y-3 text-left">{(double ? [0, 1] : [0]).map(i => <div key={i}><div className="flex justify-between text-[12.5px] mb-1"><span className="font-semibold">Read {i + 1} · {i === 0 ? 'row by row' : 'column by column'}</span><span className="num text-fg3">{Math.round(prog[i] / 4)} tokens</span></div><div className="h-2 rounded-full overflow-hidden" style={{ background: 'var(--surface-3)' }}><div className="h-full rounded-full transition-all" style={{ width: `${Math.min(96, 6 + prog[i] / 80)}%`, background: 'var(--primary)' }} /></div></div>)}</div>
              <Btn className="mt-6" onClick={() => { abort.current?.abort(); setStep('setup') }}>Cancel</Btn>
            </div>
          </div>
        )}

        {step === 'review' && review && (
          <>
            <div className="flex-1 min-h-0 grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 440px' }}>
              <div className="overflow-y-auto p-5 space-y-5 border-r hairline">
                <div className="flex flex-wrap items-center gap-2">
                  <Chip tone="info">{cells.length} values read</Chip>
                  <Chip tone={pending.length ? 'alarm' : 'ok'}>{pending.length ? `${pending.length} need your decision` : 'All decided'}</Chip>
                  <Chip tone="ok">{cells.filter(c => !blocked(c)).length} checked by code</Chip>
                  {review.passes > 1 ? <Chip tone="ok"><ShieldCheck size={11} />Two reads compared</Chip> : <Chip tone="warn">Single read</Chip>}
                  {live.length < cells.length && <Chip tone="idle">{cells.length - live.length} unchanged / locked</Chip>}
                </div>
                {review.forms.length > 0 && <p className="text-[12.5px] text-fg3">Recognised: {review.forms.map(f => `${f.name}${f.dateWritten ? ` (${f.dateWritten})` : ''}`).join(' · ')}</p>}
                {review.gates.map(g => <label key={g.id} className="flex items-start gap-2.5 rounded-xl px-4 py-3 text-[13.5px] cursor-pointer" style={{ background: 'var(--warn-soft)', color: 'var(--warn)' }}><input type="checkbox" className="mt-1" checked={!!gates[g.id]} onChange={e => setGates(x => ({ ...x, [g.id]: e.target.checked }))} /><span><b>Please confirm: </b>{g.text}</span></label>)}
                {cells.length === 0 && <div className="card-2 p-6 text-center text-[14px]">Is shift ke liye is paper se koi reading nahi mili. Date, shift aur photo check karein.</div>}

                {pending.length > 0 && <section>
                  <div className="flex items-center gap-3 mb-2 flex-wrap"><h4 className="font-bold text-[14.5px]">Needs your decision ({pending.length})</h4>
                    {pending.filter(rangeOnly).length > 1 && <Btn size="sm" onClick={() => setRes(x => { const y = { ...x }; pending.filter(rangeOnly).forEach(c => { y[c.id] = { s: 'ok', v: c.proposed, human: true } }); return y })} title="Both reads agree. Only the app limit says it is out of range.">Both reads agree — accept the {pending.filter(rangeOnly).length} “outside app limit” values</Btn>}</div>
                  <div className="space-y-1.5">{pending.map(c => <button key={c.id} onClick={() => setSel(c.id)} className={cx('w-full text-left rounded-xl px-3.5 py-2.5 flex items-center gap-3 cursor-pointer border', sel === c.id ? 'border-[var(--primary)]' : 'border-transparent')} style={{ background: 'var(--alarm-soft)' }}>
                    <AlertTriangle size={16} style={{ color: 'var(--alarm)' }} /><span className="flex-1 min-w-0"><b className="text-[13.5px]">{ASSET[c.asset].name} · {c.field.label}</b> <span className="text-fg3 text-[12.5px]">· {roundTime(shift, c.round, settings.rps)}</span><span className="block text-[12.5px]" style={{ color: 'var(--alarm)' }}>{c.reasons.find(r => r.sev === 'block')?.text}</span></span></button>)}</div>
                </section>}

                {AREAS.filter(a => cells.some(c => c.areaId === a.id)).map(a => {
                  const rowsK = [...new Set(cells.filter(c => c.areaId === a.id).map(c => `${c.asset}.${c.key}`))]
                  return <section key={a.id}>
                    <h4 className="font-bold text-[14.5px] mb-2">{a.name}</h4>
                    <div className="overflow-x-auto rounded-xl border hairline"><table className="w-full text-[13px]"><thead><tr style={{ background: 'var(--surface-2)' }}><th className="text-left px-3 py-2 text-[11px] uppercase tracking-wider text-fg3">Equipment · reading</th>{Array.from({ length: settings.rps }, (_, i) => <th key={i} className="px-2 py-2 text-[11px] uppercase tracking-wider text-fg3 w-[84px]">R{i + 1} · {roundTime(shift, i + 1, settings.rps)}</th>)}</tr></thead><tbody>
                      {rowsK.map(k => { const first = cells.find(c => `${c.asset}.${c.key}` === k)!
                        return <tr key={k} className="border-t hairline"><td className="px-3 py-1.5"><b>{ASSET[first.asset].name}</b> <span className="text-fg3">· {first.kind === 'state' ? 'Unit status' : first.field.label}{first.field.unit ? ` (${first.field.unit})` : ''}</span></td>
                          {Array.from({ length: settings.rps }, (_, i) => { const c = cells.find(x => `${x.asset}.${x.key}` === k && x.round === i + 1); return <td key={i} className="px-1.5 py-1.5 text-center">{c ? <CellChip c={c} r={res[c.id]} on={sel === c.id} onClick={() => setSel(c.id)} /> : <span className="text-fg3">·</span>}</td> })}</tr> })}
                    </tbody></table></div>
                  </section>
                })}

                {review.notMapped.length > 0 && <details className="card-2 p-4"><summary className="cursor-pointer text-[13.5px] font-semibold flex items-center gap-2"><Ban size={14} />{review.notMapped.length} paper readings have no place in this app yet (not imported)</summary><ul className="mt-2 text-[12.5px] text-fg2 columns-2 gap-6 list-disc pl-5">{review.notMapped.map((x, i) => <li key={i}>{x.label}</li>)}</ul></details>}
              </div>

              <aside className="flex flex-col min-h-0">
                <div className="p-4 border-b hairline shrink-0 max-h-[52%] overflow-y-auto">{selC ? <Detail c={selC} r={res[selC.id]} ctx={ctx} shift={shift} rps={settings.rps} set={r => set(selC.id, r)} /> : <p className="text-[13px] text-fg3">Koi bhi value par click karein — paper ki tasveer ke saath yahan aap ko dikhegi.</p>}</div>
                <div className="flex-1 min-h-0 bg-[var(--surface-2)]"><Viewer files={files} c={selC} /></div>
              </aside>
            </div>
            <footer className="px-5 py-3 border-t hairline flex items-center gap-4 shrink-0">
              <Btn onClick={() => setStep('setup')}><ArrowLeft size={15} />Back</Btn>
              <label className="flex items-center gap-2 text-[13px] cursor-pointer flex-1"><input type="checkbox" checked={checked} onChange={e => setChecked(e.target.checked)} /><span>Maine green values bhi paper se milaye hain (I checked the values against the paper)</span></label>
              <span className="text-[12.5px] text-fg3">{pending.length ? `${pending.length} decisions left` : `${toApply.length} values ready`}</span>
              <Btn tone="primary" size="lg" className="!rounded-[14px]" disabled={!canApply} onClick={apply}><Check size={16} />Apply to logsheet</Btn>
            </footer>
          </>
        )}
      </div>
    </div>
  )
}

function CellChip({ c, r, on, onClick }: { c: RCell; r?: Res; on: boolean; onClick: () => void }) {
  const warn = c.reasons.some(x => x.sev === 'warn'), pend = r?.s === 'pending', skip = r?.s === 'skip'
  const bg = c.locked ? 'var(--surface-3)' : pend ? 'var(--alarm-soft)' : skip ? 'var(--surface-3)' : c.same ? 'var(--surface-2)' : warn ? 'var(--warn-soft)' : 'var(--ok-soft)'
  const fg = c.locked || skip || c.same ? 'var(--text-3)' : pend ? 'var(--alarm)' : warn ? 'var(--warn)' : 'var(--ok)'
  const v = pend ? '?' : skip ? 'skip' : fmtVal(r?.v ?? c.proposed)
  return <button onClick={onClick} title={c.reasons.map(x => x.text).join('\n')} className={cx('num font-bold rounded-lg px-2 py-1 min-w-[64px] cursor-pointer', on && 'ring-2 ring-[var(--primary)]')} style={{ background: bg, color: fg, textDecoration: skip ? 'line-through' : undefined }}>{c.locked && <Lock size={10} className="inline mr-1" />}{v}</button>
}

function Detail({ c, r, ctx, shift, rps, set }: { c: RCell; r?: Res; ctx: Ctx; shift: Shift; rps: number; set: (r: Res) => void }) {
  const [typed, setTyped] = useState('')
  const parsed = typed === '' ? null : c.kind === 'state' ? typed : parseNum(typed)
  const typedReasons = typeof parsed === 'number' ? checkValue(c, parsed, ctx) : []
  const decided = r?.s === 'ok' ? `Will be written: ${fmtVal(r.v)}${c.paperUnit && c.kind === 'num' ? ` ${c.field.unit ?? ''}` : ''}` : r?.s === 'skip' ? 'Will be left empty' : 'Not decided yet'
  return (
    <div className="space-y-3" key={c.id}>
      <div><p className="text-[15px] font-extrabold leading-tight">{ASSET[c.asset].name} · {c.kind === 'state' ? 'Unit status' : c.field.label}</p><p className="text-[12.5px] text-fg3">Round {c.round} · {roundTime(shift, c.round, rps)} · paper: {c.paper || '—'}{c.paperUnit ? ` (${c.paperUnit})` : ''}</p></div>
      <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${c.reads.length}, 1fr)` }}>{c.reads.map((x, i) => <div key={i} className="rounded-xl px-3 py-2" style={{ background: 'var(--surface-2)' }}><p className="text-[11px] uppercase tracking-wider text-fg3 font-bold">Read {i + 1}</p><p className="num text-[18px] font-extrabold">{x ? x.raw : '—'}</p><p className="text-[11.5px] text-fg3">{x ? `${x.conf === 'h' ? 'clear' : x.conf === 'm' ? 'fairly sure' : 'unsure'}${x.alt ? ` · or ${x.alt}` : ''}` : 'nothing seen'}</p></div>)}</div>
      {c.reasons.length > 0 && <ul className="space-y-1">{c.reasons.map((x, i) => <li key={i} className="text-[12.5px] rounded-lg px-2.5 py-1.5" style={{ background: x.sev === 'block' ? 'var(--alarm-soft)' : x.sev === 'warn' ? 'var(--warn-soft)' : 'var(--surface-2)', color: x.sev === 'block' ? 'var(--alarm)' : x.sev === 'warn' ? 'var(--warn)' : 'var(--text-2)' }}>{x.text}</li>)}</ul>}
      {c.locked ? <p className="text-[12.5px] text-fg3 flex items-center gap-1.5"><Lock size={13} />This logsheet is approved and locked. It cannot be changed here.</p> : c.same ? <p className="text-[12.5px] text-fg3">Same as what is already in the logsheet. Nothing to do.</p> : (
        <div className="space-y-2">
          <p className="text-[12.5px] font-semibold">{decided}</p>
          <div className="flex flex-wrap gap-1.5">
            {c.options.map((o, i) => <Btn key={i} size="sm" onClick={() => set({ s: 'ok', v: o.v, human: true })}>Use {o.label}</Btn>)}
            {c.proposed != null && c.options.length === 0 && <Btn size="sm" tone="primary" onClick={() => set({ s: 'ok', v: c.proposed, human: true })}><Check size={13} />Paper says {fmtVal(c.proposed)} — correct</Btn>}
            <Btn size="sm" onClick={() => set({ s: 'skip', human: true })}>Skip (leave empty)</Btn>
          </div>
          <div className="flex gap-1.5 items-center">
            {c.kind === 'state' ? <select className="input !h-[38px] !font-sans" value={typed} onChange={e => setTyped(e.target.value)}><option value="">Choose status…</option>{c.field.options!.map(o => <option key={o}>{o}</option>)}</select>
              : <input className="input !h-[38px] num" inputMode="decimal" placeholder="Or type the value from paper" value={typed} onChange={e => setTyped(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && parsed != null) { set({ s: 'ok', v: parsed, human: true }); setTyped('') } }} />}
            <Btn size="sm" tone="primary" disabled={parsed == null} onClick={() => { set({ s: 'ok', v: parsed, human: true }); setTyped('') }}>Use</Btn>
          </div>
          {typedReasons.map((x, i) => <p key={i} className="text-[12px]" style={{ color: x.sev === 'block' ? 'var(--alarm)' : 'var(--warn)' }}>{x.text}</p>)}
        </div>
      )}
    </div>
  )
}

function Viewer({ files, c }: { files: AiFile[]; c: RCell | null }) {
  const [zoom, setZoom] = useState(1)
  const f = files[Math.min(Math.max((c?.file ?? 1) - 1, 0), files.length - 1)]
  if (!f) return null
  return (
    <div className="h-full flex flex-col">
      <div className="px-3 py-1.5 flex items-center gap-2 text-[12px] text-fg3 border-b hairline shrink-0"><span className="flex-1 truncate">{f.name}{f.isPdf && c?.page ? ` · page ${c.page}` : ''}</span>{!f.isPdf && [1, 2, 3].map(z => <button key={z} onClick={() => setZoom(z)} className={cx('px-2 rounded cursor-pointer', zoom === z && 'font-bold text-primary')}>{z}×</button>)}</div>
      <div className="flex-1 min-h-0 overflow-auto">{f.isPdf ? <iframe key={`${f.url}${c?.page}`} src={`${f.url}#page=${c?.page ?? 1}&zoom=page-width`} className="w-full h-full border-0" title="Paper sheet" /> : <img src={f.url} alt="Paper sheet" style={{ width: `${zoom * 100}%`, maxWidth: 'none' }} />}</div>
    </div>
  )
}
