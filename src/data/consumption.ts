/* Consumption = meter total now − meter total before. Everything here is plain arithmetic on the numbers operators typed. */
import { ASSET } from './schema'
import { addDays, parseYmd } from '../lib/time'
import type { Sheet } from './store'

export interface Part { asset: string; key: string; name: string }
export interface MeterRow { id: string; group: string; label: string; unit: string; d: number; kind: 'total' | 'daily'; parts: Part[]; main?: boolean }

const P = (ids: string[], key: string): Part[] => ids.map(a => ({ asset: a, key, name: ASSET[a]?.name ?? a }))
const BO = ['B-01', 'B-02'], CH = ['CH-01', 'CH-02', 'CH-03'], CT = ['CT-01', 'CT-02', 'CT-03'], RO = ['RO1', 'RO2', 'RO3'], GEN = ['GEN-01', 'GEN-02']
const GA = ['GA90', 'GA55-VSD', 'GA45', 'GA37-VSD', 'GA-15P', 'GA15VSD']
const CHEM = ['NAOCL-RAW', 'NAOCL-RO1', 'SMBS-RO1', 'AS-RO1', 'CAUS-RO23']

export const METERS: MeterRow[] = [
  { id: 'steam', group: 'Steam & fuel', label: 'Steam produced', unit: 'ton', d: 1, kind: 'total', parts: P(BO, 'steamTot'), main: true },
  { id: 'gas', group: 'Steam & fuel', label: 'Gas used by boilers', unit: 'Sm³', d: 0, kind: 'total', parts: P(BO, 'gasTot'), main: true },
  { id: 'diesel', group: 'Steam & fuel', label: 'Diesel used by boilers', unit: 'L', d: 0, kind: 'total', parts: P(BO, 'dslTot'), main: true },
  { id: 'fw', group: 'Steam & fuel', label: 'Boiler feed water', unit: 'm³', d: 1, kind: 'total', parts: P(BO, 'fwTot') },
  { id: 'gasMain', group: 'Steam & fuel', label: 'Main gas meter (whole plant)', unit: 'Sm³', d: 0, kind: 'total', parts: [{ asset: 'MAIN', key: 'gasMain', name: 'Main gas meter' }] },
  { id: 'chkwh', group: 'Electricity', label: 'Chiller energy', unit: 'kWh', d: 0, kind: 'total', parts: P(CH, 'kwh'), main: true },
  { id: 'grid', group: 'Electricity', label: 'Grid electricity (whole plant)', unit: 'kWh', d: 0, kind: 'total', parts: [{ asset: 'MAIN', key: 'gridKwh', name: 'Grid meter' }], main: true },
  { id: 'genkwh', group: 'Electricity', label: 'Generator energy', unit: 'kWh', d: 0, kind: 'total', parts: P(GEN, 'kwhTot') },
  { id: 'raw', group: 'Water', label: 'Raw water taken', unit: 'm³', d: 1, kind: 'total', parts: [{ asset: 'RAW', key: 'rawTot', name: 'Raw water meter' }], main: true },
  { id: 'ro', group: 'Water', label: 'RO product water', unit: 'm³', d: 1, kind: 'total', parts: P(RO, 'prodTot'), main: true },
  { id: 'mk', group: 'Water', label: 'Cooling tower make-up', unit: 'm³', d: 1, kind: 'total', parts: P(CT, 'mkTot') },
  { id: 'n2', group: 'Air & gases', label: 'Nitrogen produced', unit: 'Nm³', d: 0, kind: 'total', parts: [{ asset: 'NPG50', key: 'flowTot', name: 'NPG 50+' }] },
  { id: 'chem', group: 'Chemicals', label: 'Chemicals used (all tanks)', unit: 'L', d: 1, kind: 'daily', parts: P(CHEM, 'cons') },
  { id: 'hrsCh', group: 'Running hours', label: 'Chillers', unit: 'h', d: 0, kind: 'total', parts: P(CH, 'runHrs') },
  { id: 'hrsAir', group: 'Running hours', label: 'Air compressors', unit: 'h', d: 0, kind: 'total', parts: P(GA, 'runHrs') },
  { id: 'hrsGen', group: 'Running hours', label: 'Generators', unit: 'h', d: 0, kind: 'total', parts: P(GEN, 'runHrs') },
]
export const GROUPS = ['Steam & fuel', 'Electricity', 'Water', 'Air & gases', 'Chemicals', 'Running hours']

/* position of a sheet in time: day number *3 + shift (A=0,B=1,C=2) */
const DAY0 = parseYmd('2000-01-01').getTime()
export const dayNo = (d: string) => Math.round((parseYmd(d).getTime() - DAY0) / 86400000)
const ord = (sh: Sheet) => dayNo(sh.date) * 3 + 'ABC'.indexOf(sh.shift)
interface Pt { o: number; v: number; t: number; sheet: Sheet }
const ptsOf = (list: Sheet[], part: Part): Pt[] => { const out: Pt[] = []; for (const sh of list) { const v = sh.values[part.asset]?.[part.key]; if (typeof v === 'number') out.push({ o: ord(sh), v, t: sh.t, sheet: sh }) } return out }
const lastAtOrBefore = (pts: Pt[], o: number) => { let r: Pt | undefined; for (const p of pts) { if (p.o <= o) r = p; else break } return r }
const firstAfter = (pts: Pt[], o: number) => pts.find(p => p.o > o)

export type ShiftSel = 'all' | 'A' | 'B' | 'C'
export interface Bucket { label: string; from: number; to: number; iso?: string; sh?: string } // ord range (exclusive from, inclusive to)
export interface PartRes { part: Part; prev: number | null; prevAt: number | null; now: number | null; nowAt: number | null; used: number | null; first: boolean; bad: string; vals: (number | null)[]; n: number }
export interface RowRes { row: MeterRow; parts: PartRes[]; prev: number | null; now: number | null; prevAt: number | null; nowAt: number | null; used: number | null; buckets: (number | null)[]; missing: string[]; bad: string[]; partial: boolean; hours: number | null }

/** buckets: one per day (several days) or one per shift (single day); with a shift picked, one bucket per day for that shift */
export function bucketsFor(from: string, to: string, shift: ShiftSel = 'all'): Bucket[] {
  const a = dayNo(from), b = dayNo(to)
  if (shift !== 'all') { const i = 'ABC'.indexOf(shift); const out: Bucket[] = []; for (let d = a; d <= b; d++) { const iso = addDays(from, d - a); out.push({ label: iso, iso, sh: shift, from: d * 3 + i - 1, to: d * 3 + i }) } return out }
  if (a === b) return ['A', 'B', 'C'].map((s, i) => ({ label: `Shift ${s}`, sh: s, iso: from, from: a * 3 + i - 1, to: a * 3 + i }))
  const out: Bucket[] = []; for (let d = a; d <= b; d++) { const iso = addDays(from, d - a); out.push({ label: iso, iso, from: d * 3 - 1, to: d * 3 + 2 }) }
  return out
}

export function computeRow(list: Sheet[], row: MeterRow, from: string, to: string, buckets = bucketsFor(from, to), shift: ShiftSel = 'all'): RowRes {
  const o0 = dayNo(from) * 3 - 1, o1 = dayNo(to) * 3 + 2
  const parts: PartRes[] = row.parts.map(part => {
    const pts = ptsOf(list, part)
    const res: PartRes = { part, prev: null, prevAt: null, now: null, nowAt: null, used: null, first: false, bad: '', vals: [], n: pts.filter(p => p.o > o0 && p.o <= o1).length }
    if (!pts.length) return res
    const end = lastAtOrBefore(pts, o1)
    if (row.kind === 'daily') {
      /* "today's consumption" tanks: each day's last figure counts for that day */
      let total = 0, any = false
      for (let d = dayNo(from); d <= dayNo(to); d++) { const p = lastAtOrBefore(pts, d * 3 + 2); if (p && p.o >= d * 3) { total += p.v; any = true } }
      res.used = any && shift === 'all' ? total : null; res.now = end && end.o > o0 ? end.v : null; res.nowAt = end?.t ?? null
      res.vals = buckets.map(b => { if (b.to - b.from === 1) return null; const p = lastAtOrBefore(pts, b.to); return p && p.o > b.from ? p.v : null })
      return res
    }
    const base = lastAtOrBefore(pts, o0)
    if (!end || end.o <= o0) { if (base) { res.prev = base.v; res.prevAt = base.t } return res }
    res.now = end.v; res.nowAt = end.t
    let b0 = base
    if (!b0) { b0 = firstAfter(pts, o0); res.first = true }
    if (b0) { res.prev = b0.v; res.prevAt = b0.t }
    if (b0 && end !== b0) { if (end.v < b0.v) res.bad = `Meter went backwards (${b0.v} → ${end.v}). Check the readings or a meter change.`; else res.used = end.v - b0.v }
    else if (b0 && end === b0) res.used = 0
    /* each bucket: last reading inside it minus last reading before it */
    res.vals = buckets.map(b => {
      const e = lastAtOrBefore(pts, b.to); if (!e || e.o <= b.from) return null
      let s = lastAtOrBefore(pts, b.from); if (!s) s = firstAfter(pts, b.from)
      if (!s || s === e) return s === e && s ? 0 : null
      return e.v >= s.v ? e.v - s.v : null
    })
    if (shift !== 'all') { const v = res.vals.filter((x): x is number => x != null); res.used = v.length ? v.reduce((a, b) => a + b, 0) : null; res.bad = res.bad && v.length ? '' : res.bad }
    return res
  })
  const have = parts.filter(p => p.now != null)
  const sum = (f: (p: PartRes) => number | null) => { const v = parts.map(f).filter((x): x is number => x != null); return v.length ? v.reduce((a, b) => a + b, 0) : null }
  const buckVals = buckets.map((_, i) => { const v = parts.map(p => p.vals[i]).filter((x): x is number => x != null); return v.length ? v.reduce((a, b) => a + b, 0) : null })
  const nowAt = have.length ? Math.max(...have.map(p => p.nowAt ?? 0)) : null
  const firstAt = parts.map(p => p.prevAt).filter((x): x is number => x != null)
  const prevAt = firstAt.length ? Math.min(...firstAt) : null
  return {
    row, parts, prev: row.kind === 'daily' ? null : sum(p => p.prev), now: sum(p => p.now), prevAt, nowAt, used: sum(p => p.used), buckets: buckVals,
    missing: parts.filter(p => p.now == null).map(p => p.part.name), bad: parts.filter(p => p.bad).map(p => `${p.part.name}: ${p.bad}`),
    partial: parts.some(p => p.first), hours: nowAt != null && prevAt != null && nowAt > prevAt ? (nowAt - prevAt) / 3600_000 : null,
  }
}

export function computeAll(list: Sheet[], from: string, to: string, o: { shift?: ShiftSel; eq?: string } = {}) {
  const shift = o.shift ?? 'all', eq = o.eq ?? 'all'
  const buckets = bucketsFor(from, to, shift)
  const metersF = METERS.map(m => eq === 'all' ? m : { ...m, parts: m.parts.filter(p => p.asset === eq) }).filter(m => m.parts.length)
  const rows = metersF.map(m => computeRow(list, m, from, to, buckets, shift))
  const by = (id: string) => rows.find(r => r.row.id === id) ?? computeRow(list, { ...METERS.find(m => m.id === id)!, parts: [] }, from, to, buckets, shift)
  const has = (id: string) => rows.some(r => r.row.id === id)
  const steam = by('steam'), gas = by('gas'), diesel = by('diesel'), fw = by('fw'), ro = by('ro'), raw = by('raw')
  const per = (a: RowRes, b: RowRes) => a.used != null && b.used != null && b.used > 0 ? a.used / b.used : null
  return { rows, buckets, by, has, shift, gasPerTon: per(gas, steam), dslPerTon: per(diesel, steam), fwPerTon: per(fw, steam), roRecovery: per(ro, raw), steamRate: shift === 'all' && steam.used != null && steam.hours ? steam.used / steam.hours : null }
}
export type Cons = ReturnType<typeof computeAll>
