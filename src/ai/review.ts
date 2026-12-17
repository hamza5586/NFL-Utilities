/* Deterministic safety layer for AI-read logsheets. The AI only transcribes; every number is checked here by plain code
   and nothing reaches the logsheet until a person has decided on every doubtful value. */
import { ASSET, AREA_OF, type Field } from '../data/schema'
import { check, hasVal, prevReading, withThr } from '../data/derive'
import type { Sheet, Thresholds, Val } from '../data/store'
import { currentShift, parseYmd, roundOf, shiftKey, ymd, type Shift } from '../lib/time'
import { sheetT } from '../data/seed'
import type { AiOut } from './extract'

export interface Reason { sev: 'block' | 'warn' | 'info'; text: string; code?: string }
export interface Read { raw: string; unit?: string; conf: 'h' | 'm' | 'l'; alt?: string; value: Val | null; t: string }
export interface RCell {
  id: string; asset: string; key: string; field: Field; areaId: string; sheetKey: string; round: number; t: string
  kind: 'num' | 'state'; paper: string; paperUnit: string; reads: (Read | null)[]; proposed: Val | null; options: { label: string; v: Val }[]
  reasons: Reason[]; existing: Val | null; same: boolean; locked: boolean; file?: number; page?: number
}
export interface Gate { id: string; text: string }
export interface Review { cells: RCell[]; gates: Gate[]; forms: AiOut['forms']; notMapped: { form: string; label: string }[]; passes: number; unknown: string[] }
export interface Ctx { date: string; shift: Shift; sheetDate: string; rps: number; sheets: Record<string, Sheet>; list: Sheet[]; th: Thresholds }

/* ---- time columns -> (date, shift, round) ---- */
export function slotOf(t: string, sheetDate: string, rps: number): { date: string; shift: Shift; round: number } | null {
  const m = t.trim().match(/^(\d{1,2})\s*(?:[:.hH]\s*(\d{2}))?$/); if (!m) return null
  let h = Number(m[1]); const min = Number(m[2] ?? 0); if (h === 24) h = 0; if (h > 23 || min > 59) return null
  const d = parseYmd(sheetDate); if (h < 7) d.setDate(d.getDate() + 1); d.setHours(h, min, 0, 0)
  const ms = d.getTime(), s = currentShift(ms)
  return { date: s.date, shift: s.shift, round: roundOf(ms, rps) }
}

/* ---- numbers & units ---- */
export const parseNum = (raw: string): number | null => { const s = raw.trim().replace(/[·•،,]/g, '.').replace(/\s+/g, ''); return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null }
const canon = (u?: string) => { if (!u) return ''; const s = u.toLowerCase().replace(/[\s.]/g, '').replace('μ', 'µ').replace('³', '3').replace('²', '2').replace('℃', '°c')
  if (/^ps(i|ig)?$/.test(s)) return 'psi'; if (s === 'kpa') return 'kpa'; if (/^barg?$/.test(s)) return 'bar'; if (/^(°c|c|degc)$/.test(s)) return '°c'
  if (/^(µ|u)s(\/cm)?$/.test(s)) return 'µs/cm'; if (/^m3\/h(r)?$/.test(s)) return 'm3/h'; return s }
const FACTOR: Record<string, number> = { 'psi>bar': 0.0689476, 'kpa>bar': 0.01 }
export function convert(v: number, from: string | undefined, f: Field): { v: number; note?: string; bad?: string } {
  const a = canon(from), b = canon(f.unit); const round = (x: number) => +x.toFixed(f.d ?? 2)
  if (!a || a === b) return { v }
  const k = FACTOR[`${a}>${b}`]
  if (k) return { v: round(v * k), note: `paper ${v} ${from} → ${round(v * k)} ${f.unit}` }
  return { v, bad: `Paper unit "${from}" is different from the app unit "${f.unit || '—'}"` }
}
const stateOf = (w: string): 'Standby' | 'Breakdown' | null => /break|b\/d|\bbd\b|fault|trip/i.test(w) ? 'Breakdown' : /stand|s\/?b\b|\boff\b|idle|stop/i.test(w) ? 'Standby' : null

/* ---- checks that apply to any proposed numeric value (also used live when the operator types a value) ---- */
export function checkValue(c: RCell, v: Val, ctx: Ctx, idle = false): Reason[] {
  const out: Reason[] = []; if (typeof v !== 'number') return out
  const f = withThr(ctx.th, c.asset, c.field)
  const p = prevReading(ctx.list, sheetT(ctx.date, ctx.shift, c.round), c.asset, c.key)
  const r = check(f, v, p?.v, idle)
  if (r === 'range') out.push({ sev: 'block', code: 'range', text: `${v} ${f.unit ?? ''} is outside the app's allowed range ${f.min}–${f.max}. Either a digit is mis-read, or the limit in Settings is wrong for this plant.` })
  if (r === 'counter') out.push({ sev: 'block', text: `Meter value is lower than the last reading (${p?.v}).` })
  if (r === 'target') out.push({ sev: 'warn', text: `Outside the normal band ${f.target?.[0]}–${f.target?.[1]} ${f.unit ?? ''}.` })
  if (!f.monotonic && typeof p?.v === 'number' && p.v !== 0 && Math.abs((v - p.v) / p.v) > 0.3) out.push({ sev: 'warn', text: `More than 30% away from the last logged value (${p.v}).` })
  return out
}

/* ---- main ---- */
export function buildReview(passes: AiOut[], ctx: Ctx): Review {
  const P = passes.length, map = new Map<string, RCell>(), unknown: string[] = [], gates: Gate[] = []
  const mk = (asset: string, key: string, round: number, t: string, kind: 'num' | 'state', paper: string, file?: number, page?: number): RCell | null => {
    const a = ASSET[asset], f = a?.fields.find(x => x.key === key); if (!a || !f) { unknown.push(`${asset}.${key}`); return null }
    const id = `${asset}.${key}|${round}`; let c = map.get(id)
    if (!c) { const sk = shiftKey(ctx.date, ctx.shift, round); const sh = ctx.sheets[sk]; const ex = sh?.values[asset]?.[key]
      c = { id, asset, key, field: f, areaId: AREA_OF[a.id as any]?.id ?? '', sheetKey: sk, round, t, kind, paper, paperUnit: '', reads: Array(P).fill(null), proposed: null, options: [], reasons: [], existing: hasVal(ex) ? ex : null, same: false, locked: sh?.status === 'approved', file, page }
      c.areaId = Object.values(AREA_OF).find(ar => ar.assets.some(x => x.id === asset))?.id ?? ''
      map.set(id, c) }
    return c
  }
  passes.forEach((p, pi) => {
    p.rows.forEach(r => r.cells.forEach(cell => {
      const s = slotOf(cell.t, ctx.sheetDate, ctx.rps); if (!s || s.date !== ctx.date || s.shift !== ctx.shift) return
      const c = mk(r.asset, r.key, s.round, cell.t, 'num', r.label, r.file ?? p.forms[0]?.file, r.page); if (!c) return
      if (c.reads[pi]) { c.reasons.push({ sev: 'block', text: `Two columns of the paper fall in the same round (${c.reads[pi]!.t} and ${cell.t}).` }); return }
      const n = parseNum(cell.raw); let value: Val | null = null
      if (n != null) { const cv = convert(n, r.unit, c.field); value = cv.v; if (cv.bad) c.reasons.push({ sev: 'block', text: cv.bad }) }
      c.reads[pi] = { raw: cell.raw, unit: r.unit, conf: cell.c, alt: cell.alt, value, t: cell.t }; c.paperUnit = r.unit ?? c.paperUnit
    }))
    p.states.forEach(st => {
      const s = slotOf(st.t, ctx.sheetDate, ctx.rps); if (!s || s.date !== ctx.date || s.shift !== ctx.shift) return
      const c = mk(st.asset, 'state', s.round, st.t, 'state', `${ASSET[st.asset]?.name ?? st.asset} status`, st.file, st.page); if (!c) return
      c.reads[pi] = { raw: st.word, conf: st.c ?? 'm', value: stateOf(st.word), t: st.t }
    })
  })
  const cells = [...map.values()]
  /* per-cell verdicts */
  for (const c of cells) {
    const got = c.reads.filter(Boolean) as Read[]
    const vals = got.map(g => g.value)
    if (P > 1 && got.length < P) c.reasons.push({ sev: 'block', text: `Only one of the two AI reads found a value here (${got[0].raw}). It may be blank on paper.` })
    if (got.some(g => g.value == null)) c.reasons.push({ sev: 'block', text: c.kind === 'state' ? `Could not understand "${got.find(g => g.value == null)!.raw}".` : `Could not read "${got.find(g => g.value == null)!.raw}" as a number.` })
    const known = vals.filter(v => v != null) as Val[]
    if (known.length > 1 && known.some(v => v !== known[0] && !(typeof v === 'number' && typeof known[0] === 'number' && Math.abs(v - known[0]) < 1e-9))) {
      c.reasons.push({ sev: 'block', text: `The two AI reads disagree: ${c.reads.map((r, i) => r ? `Read ${i + 1} = ${r.raw}` : `Read ${i + 1} = nothing`).join(' · ')}.` })
      c.options = c.reads.map((r, i) => r && r.value != null ? { label: `Read ${i + 1}: ${r.raw}`, v: r.value } : null).filter(Boolean) as { label: string; v: Val }[]
    } else if (known.length) c.proposed = known[0]
    if (got.some(g => g.conf === 'l')) c.reasons.push({ sev: 'block', text: `The AI is not sure about a digit${got.find(g => g.alt)?.alt ? ` (could also be ${got.find(g => g.alt)!.alt})` : ''}.` })
    else if (got.some(g => g.conf === 'm')) c.reasons.push({ sev: 'warn', text: 'The AI is only fairly sure about this reading.' })
    const dec = got.find(g => /^-?0\d+$/.test(g.raw.trim()))
    if (c.kind === 'num' && dec) {
      const raw = dec.raw.trim(), neg = raw.startsWith('-') ? '-' : '', digits = raw.replace(/^-?0/, ''), a = Number(`${neg}0.${digits}`), b = Number(raw)
      c.reasons.push({ sev: 'block', text: `Written "${raw}" with no decimal point. It could be ${a} or ${b} — check the paper.` })
      c.proposed = null; c.options = [{ label: `${a} (decimal point missing)`, v: a }, { label: `${b} (as written)`, v: b }]
    }
    if (P === 1) c.reasons.push({ sev: 'warn', text: 'Read only once (double-check was off).' })
    if (typeof c.proposed === 'number') { const idle = false; c.reasons.push(...checkValue(c, c.proposed, ctx, idle)) }
    if (c.kind === 'state' && c.proposed != null && c.field.options && !c.field.options.includes(String(c.proposed))) c.reasons.push({ sev: 'block', text: 'Not a valid unit status.' })
    if (c.existing != null && c.proposed != null && c.existing !== c.proposed) c.reasons.push({ sev: 'block', text: `The logsheet already has ${c.existing} here. Replace it?` })
    c.same = c.existing != null && c.proposed != null && c.existing === c.proposed
  }
  /* neighbouring rounds of the same row: a lone odd value is probably a mis-read */
  const rows = new Map<string, RCell[]>(); cells.filter(c => c.kind === 'num').forEach(c => { const k = `${c.asset}.${c.key}`; rows.set(k, [...(rows.get(k) ?? []), c]) })
  rows.forEach(list => { const by = new Map(list.map(c => [c.round, c])); list.forEach(c => {
    const v = c.proposed, pa = by.get(c.round - 1)?.proposed, nx = by.get(c.round + 1)?.proposed
    if (typeof v !== 'number' || typeof pa !== 'number' || typeof nx !== 'number') return
    const avg = (pa + nx) / 2, f = c.field, floor = ((f.max ?? 0) - (f.min ?? 0)) * 0.05
    if (Math.abs(pa - nx) <= 0.1 * Math.max(Math.abs(pa), Math.abs(nx), 0.01) && Math.abs(v - avg) > 0.3 * Math.max(Math.abs(avg), 0.01) && Math.abs(v - avg) > floor)
      c.reasons.push({ sev: 'block', text: `Very different from the rounds before (${pa}) and after (${nx}). Check the digits.` })
  }) })
  /* stand-by vs readings, and "Running" when readings exist */
  const byAssetRound = new Map<string, RCell[]>(); cells.forEach(c => { const k = `${c.asset}|${c.round}`; byAssetRound.set(k, [...(byAssetRound.get(k) ?? []), c]) })
  byAssetRound.forEach((list, k) => {
    const st = list.find(c => c.kind === 'state'), nums = list.filter(c => c.kind === 'num' && c.proposed != null)
    if (st && st.proposed !== 'Running' && nums.length) {
      const msg = `Marked "${st.proposed ?? st.reads[0]?.raw}" but readings are also written for this round. Which is right?`
      st.reasons.push({ sev: 'block', text: msg }); nums.forEach(n => n.reasons.push({ sev: 'block', text: msg }))
    }
    if (!st && nums.length) {
      const [asset, r] = k.split('|'); const a = ASSET[asset]; const f = a?.fields.find(x => x.key === 'state'); if (!f) return
      const sk = shiftKey(ctx.date, ctx.shift, Number(r)); const ex = ctx.sheets[sk]?.values[asset]?.state
      const c: RCell = { id: `${asset}.state|${r}`, asset, key: 'state', field: f, areaId: nums[0].areaId, sheetKey: sk, round: Number(r), t: nums[0].t, kind: 'state', paper: `${a.name} status`, paperUnit: '', reads: Array(P).fill(null), proposed: 'Running', options: [], reasons: [{ sev: 'info', text: 'Set to Running because readings are written for this round.' }], existing: hasVal(ex) ? ex : null, same: ex === 'Running', locked: ctx.sheets[sk]?.status === 'approved' }
      if (c.existing != null && c.existing !== 'Running') c.reasons.push({ sev: 'block', text: `The logsheet says ${c.existing}. Replace with Running?` })
      cells.push(c)
    }
  })
  /* sheet-level gates: the date written on the paper must be the date being imported */
  const fmt = (d: string) => parseYmd(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
  const seen = new Set<string>()
  passes.forEach(p => p.forms.forEach(fm => {
    const w = fm.dateWritten?.trim(); const key = `${fm.name}|${w}`; if (seen.has(key)) return; seen.add(key)
    const m = w?.match(/(\d{1,2})\D+(\d{1,2})\D+(\d{2,4})/); let iso = ''
    if (m) { const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]); iso = ymd(new Date(y, Number(m[2]) - 1, Number(m[1])).getTime()) }
    if (!w) gates.push({ id: key, text: `"${fm.name}" has no readable date at the top. I confirm this paper is the sheet of ${fmt(ctx.sheetDate)}.` })
    else if (iso !== ctx.sheetDate) gates.push({ id: key, text: `"${fm.name}": the paper says ${w}, but you are importing the sheet of ${fmt(ctx.sheetDate)}. I confirm this is the right paper.` })
  }))
  const nm = new Map<string, { form: string; label: string }>(); passes.forEach(p => p.notMapped.forEach(x => nm.set(`${x.form}|${x.label}`, x)))
  cells.sort((a, b) => a.areaId.localeCompare(b.areaId) || a.asset.localeCompare(b.asset) || a.key.localeCompare(b.key) || a.round - b.round)
  return { cells, gates, forms: passes[0]?.forms ?? [], notMapped: [...nm.values()], passes: P, unknown }
}

/** only "outside the app's range" and nothing else wrong: both reads agree, so it is probably a real reading and the app limit is the problem */
export const rangeOnly = (c: RCell) => c.options.length === 0 && c.proposed != null && c.reasons.filter(r => r.sev === 'block').every(r => r.code === 'range') && c.reasons.some(r => r.code === 'range')
export const blocked = (c: RCell) => c.reasons.some(r => r.sev === 'block')
export const fmtVal = (v: Val | null | undefined) => v == null ? '—' : String(v)
