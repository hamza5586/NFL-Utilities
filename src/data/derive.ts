/* Everything the dashboard shows is derived here, only from what operators typed in. */
import { AREAS, ALL_ASSETS, ASSET, primaryField, type Field, type LAsset, type AssetX } from './schema'
import type { Sheet, Val, Thresholds } from './store'
import { currentShift, shiftStartMs, prevShift, addDays, parseKey, type Shift } from '../lib/time'

export const hasVal = (v: Val | undefined): v is Exclude<Val, null> => v !== undefined && v !== null && v !== ''
export const withThr = (th: Thresholds, assetId: string, f: Field): Field => ({ ...f, ...(th[`${assetId}.${f.key}`] ?? {}) })

export function idleOf(a: LAsset, vals?: Record<string, Val>): boolean {
  if (!a.run || !vals) return false
  const v = vals[a.run]
  return a.run === 'state' ? typeof v === 'string' && v !== 'Running' : v === false
}
export const isRequired = (f: Field, idle: boolean) => !!f.mandatory && !(idle && f.op)

export type Check = 'empty' | 'ok' | 'target' | 'range' | 'counter'
export function check(f: Field, v: Val | undefined, prev?: Val, idle = false): Check {
  if (!hasVal(v)) return 'empty'
  if (idle && f.op) return 'ok'
  if (typeof v !== 'number') return 'ok'
  if (f.monotonic && typeof prev === 'number' && v < prev) return 'counter'
  if ((f.min != null && v < f.min) || (f.max != null && v > f.max)) return 'range'
  if (f.target && (v < f.target[0] || v > f.target[1])) return 'target'
  return 'ok'
}

export const ordered = (sheets: Record<string, Sheet>) => Object.values(sheets).sort((a, b) => a.t - b.t)
const lowerBound = (list: Sheet[], t: number) => { let lo = 0, hi = list.length; while (lo < hi) { const m = (lo + hi) >> 1; list[m].t < t ? (lo = m + 1) : (hi = m) } return lo }
export const hasData = (sh: Sheet) => Object.values(sh.values).some(o => Object.values(o).some(hasVal))

/** last value recorded before a given moment */
export function prevReading(list: Sheet[], beforeT: number, assetId: string, field: string): { v: Val; sheet: Sheet } | null {
  for (let i = lowerBound(list, beforeT) - 1; i >= 0; i--) {
    const v = list[i].values[assetId]?.[field]
    if (hasVal(v)) return { v, sheet: list[i] }
  }
  return null
}

/** numeric history of one reading (one point per sheet that has the equipment logged) */
export function seriesOf(list: Sheet[], assetId: string, field: string) {
  const out: { ts: number; v: number | null; sheet: Sheet }[] = []
  for (const sh of list) {
    const o = sh.values[assetId]; if (!o || !Object.values(o).some(hasVal)) continue
    const v = o[field]
    out.push({ ts: sh.t, v: typeof v === 'number' ? v : null, sheet: sh })
  }
  return out
}

/* ───── latest state of every equipment ───── */
export type Status = 'ok' | 'warn' | 'alarm' | 'standby' | 'breakdown' | 'nodata'
export interface Reading { v: Val; at: number; key: string; carried: boolean }
export interface Flag { f: Field; v: number; c: 'range' | 'target' }
export interface Snap {
  id: string; area: string; asset: AssetX; status: Status; idle: boolean
  last: number | null; operator?: string; sheetKey?: string; sheetStatus?: Sheet['status']
  readings: Record<string, Reading>; flags: Flag[]
}
export function snapshot(list: Sheet[], th: Thresholds): Record<string, Snap> {
  const out: Record<string, Snap> = {}
  for (const a of ALL_ASSETS) {
    let li = -1
    for (let i = list.length - 1; i >= 0; i--) { const o = list[i].values[a.id]; if (o && Object.values(o).some(hasVal)) { li = i; break } }
    if (li < 0) { out[a.id] = { id: a.id, area: a.area, asset: a, status: 'nodata', idle: false, last: null, readings: {}, flags: [] }; continue }
    const ls = list[li], vals = ls.values[a.id], idle = idleOf(a, vals)
    const readings: Record<string, Reading> = {}
    const flags: Flag[] = []
    for (const f0 of a.fields) {
      const f = withThr(th, a.id, f0)
      const v = vals[f.key]
      if (hasVal(v)) {
        readings[f.key] = { v, at: ls.at[a.id] ?? ls.t, key: ls.key, carried: false }
        if (typeof v === 'number' && !(idle && f.op)) { const c = check(f, v, undefined, idle); if (c === 'range' || c === 'target') flags.push({ f, v, c }) }
      } else if (!(idle && f.op)) {
        for (let i = li - 1, n = 0; i >= 0 && n < 400; i--, n++) { const o = list[i].values[a.id]?.[f.key]; if (hasVal(o)) { readings[f.key] = { v: o, at: list[i].at[a.id] ?? list[i].t, key: list[i].key, carried: true }; break } }
      }
    }
    const broke = vals.state === 'Breakdown'
    const status: Status = broke ? 'breakdown' : idle ? 'standby' : flags.some(x => x.c === 'range') ? 'alarm' : flags.length ? 'warn' : 'ok'
    out[a.id] = { id: a.id, area: a.area, asset: a, status, idle, last: ls.at[a.id] ?? ls.t, operator: ls.operator, sheetKey: ls.key, sheetStatus: ls.status, readings, flags }
  }
  return out
}
export const num = (s: Snap | undefined, k: string) => { const v = s?.readings[k]?.v; return typeof v === 'number' ? v : null }

/* ───── alerts ───── */
export interface Alert { id: string; kind: 'range' | 'target'; asset: string; area: string; f: Field; v: number; at: number; sheetKey: string; streak: number }
export function alertsOf(list: Sheet[], snap: Record<string, Snap>, th: Thresholds): Alert[] {
  const res: Alert[] = []
  const idx = new Map(list.map((s, i) => [s.key, i]))
  for (const s of Object.values(snap)) for (const fl of s.flags) {
    let streak = 0
    for (let i = (idx.get(s.sheetKey!) ?? list.length - 1); i >= 0 && streak < 24; i--) {
      const o = list[i].values[s.id]; if (!o || !Object.values(o).some(hasVal)) continue
      const c = check(withThr(th, s.id, fl.f), o[fl.f.key], undefined, idleOf(s.asset, o))
      if (c === fl.c || (fl.c === 'target' && c === 'range')) streak++; else break
    }
    res.push({ id: `${s.id}.${fl.f.key}@${s.sheetKey}`, kind: fl.c, asset: s.id, area: s.area, f: fl.f, v: fl.v, at: s.last!, sheetKey: s.sheetKey!, streak })
  }
  return res.sort((a, b) => (a.kind === b.kind ? b.at - a.at : a.kind === 'range' ? -1 : 1))
}

/* ───── completeness / missing logs ───── */
export function sheetProgress(sh: Sheet | undefined, th: Thresholds, areaId?: string) {
  let filled = 0, total = 0, missing = 0
  const missingList: { asset: LAsset; f: Field; area: string }[] = []
  for (const ar of AREAS) { if (areaId && ar.id !== areaId) continue
    for (const a of ar.assets) { const vals = sh?.values[a.id]; const idle = idleOf(a, vals)
      for (const f0 of a.fields) { const f = withThr(th, a.id, f0); const has = hasVal(vals?.[f.key])
        if (idle && f.op && !has) continue
        total++; if (has) filled++; else if (isRequired(f, idle)) { missing++; missingList.push({ asset: a, f, area: ar.id }) } } } }
  return { filled, total, missing, missingList, pct: total ? filled / total : 0 }
}
/** equipment with no entry at all in any round of a shift */
export function missingForShift(list: Sheet[], date: string, shift: Shift) {
  const sheets = list.filter(x => x.date === date && x.shift === shift)
  return ALL_ASSETS.filter(a => !sheets.some(sh => sh.values[a.id] && Object.values(sh.values[a.id]).some(hasVal)))
}

export interface Slot { date: string; shift: Shift; round: number; start: number; end: number; key: string; state: 'done' | 'partial' | 'missing' | 'current' | 'upcoming' | 'before'; pct: number }
/** the last `n` scheduled rounds up to now, oldest first */
export function slots(sheets: Record<string, Sheet>, th: Thresholds, rps: number, n = 12, now = Date.now()): Slot[] {
  const cur = currentShift(now)
  const out: Slot[] = []
  let { date, shift } = cur
  const len = 8 / rps
  let firstStart = Infinity
  for (const k in sheets) if (hasData(sheets[k])) { const q = parseKey(k); firstStart = Math.min(firstStart, shiftStartMs(q.date, q.shift) + (q.round - 1) * len * 3600_000) }
  while (out.length < n && date > addDays(cur.date, -10)) {
    const st = shiftStartMs(date, shift)
    for (let r = rps; r >= 1; r--) {
      const start = st + (r - 1) * len * 3600_000, end = start + len * 3600_000
      if (start > now) continue
      const key = `${date}|${shift}|R${r}`, sh = sheets[key]
      const has = sh && hasData(sh)
      const pct = has ? sheetProgress(sh, th).pct : 0
      const state: Slot['state'] = now < end ? 'current' : !has ? (start < firstStart ? 'before' : 'missing') : pct >= 0.97 ? 'done' : 'partial'
      out.unshift({ date, shift, round: r, start, end, key, state, pct })
      if (out.length >= n) break
    }
    ;({ date, shift } = prevShift(date, shift))
  }
  return out
}

/* ───── KPIs (all from typed readings, each with its own "as of") ───── */
export interface Kpi { v: number | null; at: number | null; spark: number[]; level: 'ok' | 'warn' | 'alarm' | 'none' }
const lvl = (f: Field, v: number | null): Kpi['level'] => { if (v == null) return 'none'; const c = check(f, v); return c === 'range' ? 'alarm' : c === 'target' ? 'warn' : 'ok' }
const lastN = <T,>(a: T[], n: number) => a.slice(-n)

export function kpisOf(list: Sheet[], snap: Record<string, Snap>, th: Thresholds) {
  const run = (ids: string[]) => ids.map(i => snap[i]).filter(s => s && s.status !== 'nodata' && !s.idle)
  const spark = (ids: string[], field: string): number[] => lastN(list.filter(sh => ids.some(i => hasVal(sh.values[i]?.[field]))).map(sh => { const vs = ids.map(i => sh.values[i]?.[field]).filter((v): v is number => typeof v === 'number'); return vs.reduce((a, b) => a + b, 0) / (vs.length || 1) }), 16)
  const avg = (ids: string[], field: string): { v: number | null; at: number | null } => { const r = run(ids).map(s => s.readings[field]).filter(x => x && typeof x.v === 'number' && !x.carried); if (!r.length) return { v: null, at: null }; return { v: r.reduce((a, b) => a + (b.v as number), 0) / r.length, at: Math.max(...r.map(x => x.at)) } }
  const mk = (ids: string[], field: string, assetForLimits = ids[0], mode: 'avg' | 'max' = 'avg'): Kpi => {
    const a = avg(ids, field); let v = a.v
    if (mode === 'max') { const r = run(ids).map(s => num(s, field)).filter((x): x is number => x != null); v = r.length ? Math.max(...r) : null }
    const f = withThr(th, assetForLimits, ASSET[assetForLimits].fields.find(x => x.key === field)!)
    return { v, at: a.at, spark: spark(ids, field), level: lvl(f, v) }
  }
  const CH = ['CH-01', 'CH-02', 'CH-03']
  const chwS = mk(CH, 'cwOut'), chwR = avg(CH, 'cwIn')
  const chwDT = chwS.v != null && chwR.v != null ? chwR.v - chwS.v : null
  // chiller power from the kWh meter: (latest − previous reading) / hours
  let kw = 0, kwAt: number | null = null
  const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0)
  let kwhToday = 0, haveKwh = false
  for (const id of CH) {
    const sr = seriesOf(list, id, 'kwh').filter(p => p.v != null) as { ts: number; v: number; sheet: Sheet }[]
    if (sr.length >= 2) { const a = sr[sr.length - 2], b = sr[sr.length - 1]; const dh = (b.ts - a.ts) / 3600_000; if (dh > 0 && b.v >= a.v && dh <= 12) { kw += (b.v - a.v) / dh; kwAt = Math.max(kwAt ?? 0, b.sheet.at[id] ?? b.ts) } }
    if (sr.length) { const lastP = sr[sr.length - 1]; const before = [...sr].reverse().find(p => p.ts < todayStart.getTime()) ?? sr.find(p => p.ts >= todayStart.getTime()); if (before && lastP.v >= before.v && lastP.ts >= todayStart.getTime()) { kwhToday += lastP.v - before.v; haveKwh = true } }
  }
  const airMk = mk(['HDR'], 'hdrP')
  const steam = mk(['B-01', 'B-02'], 'steamP', 'B-01', 'max')
  return {
    chwS, chwDT, chwAt: chwS.at,
    kw: { v: kwAt ? kw : null, at: kwAt } as { v: number | null; at: number | null },
    kwhToday: haveKwh ? kwhToday : null,
    air: airMk, steam, ro: mk(['RO1'], 'ec'), n2: mk(['NPG50'], 'pur'),
    running: Object.values(snap).filter(s => s.status !== 'nodata' && !s.idle && s.asset.run).length,
  }
}

export function chemDays(snap: Record<string, Snap>, tankL: number) {
  return AREAS.find(a => a.id === 'chemicals')!.assets.map(a => {
    const s = snap[a.id], lv = num(s, 'lvl'), cons = num(s, 'cons')
    return { id: a.id, name: a.name, lvl: lv, days: lv != null && cons != null && cons > 0 ? ((lv / 100) * tankL) / cons : null, at: s?.readings.lvl?.at ?? null }
  })
}

/** compressor loaded-hours ÷ running-hours over the last ~3 days */
export function loadFactor(list: Sheet[], id: string): number | null {
  const rh = seriesOf(list, id, 'runHrs').filter(p => p.v != null) as { ts: number; v: number }[]
  const lh = seriesOf(list, id, 'loadHrs').filter(p => p.v != null) as { ts: number; v: number }[]
  if (rh.length < 2 || lh.length < 2) return null
  const last = rh[rh.length - 1]; const first = rh.find(p => last.ts - p.ts <= 72 * 3600_000 && p !== last); const lf = lh.find(p => p.ts === first?.ts)
  if (!first || !lf) return null
  const dr = last.v - first.v, dl = lh[lh.length - 1].v - lf.v
  return dr >= 2 ? Math.min(100, (dl / dr) * 100) : null
}

export const AREA_STATUS = (snap: Record<string, Snap>, areaId: string) => {
  const items = ALL_ASSETS.filter(a => a.area === areaId).map(a => snap[a.id])
  const c = { alarm: 0, warn: 0, standby: 0, breakdown: 0, nodata: 0, ok: 0 }
  items.forEach(s => { c[s.status]++ })
  const level: Status = c.breakdown || c.alarm ? 'alarm' : c.warn ? 'warn' : c.nodata === items.length ? 'nodata' : 'ok'
  const last = Math.max(0, ...items.map(s => s.last ?? 0))
  return { ...c, level, last: last || null, total: items.length }
}
export { primaryField }
