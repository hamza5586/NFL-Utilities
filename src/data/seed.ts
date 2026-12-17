/* Sample data so the screens are not empty on first launch. It is clearly marked and can be cleared in one click. */
import { ALL_ASSETS, type Field } from './schema'
import type { Sheet, Val } from './store'
import { currentShift, shiftStartMs, prevShift, shiftKey, ymd, addDays, roundOf, type Shift } from '../lib/time'

export const sheetT = (date: string, shift: Shift, round: number) => shiftStartMs(date, shift) + (round - 1) * 2 * 3600_000 + 20 * 60_000
const STANDBY = new Set(['CH-03', 'CHWP-03', 'CWP-03', 'CT-03', 'GA37-VSD', 'B-02', 'GA-15P', 'FX-70', 'AHU-06', 'RO3'])
const METER_RATE: Record<string, number> = { steamTot: 6.2, gasTot: 470, dslTot: 9, fwTot: 6.6, prodTot: 5.5, rawTot: 14, mkTot: 2.4, flowTot: 42, kwhTot: 0.4, gridKwh: 1650, gasMain: 760 }
const OPS = ['Ali Raza', 'Usman Tariq', 'Bilal Ahmed']

export function makeSample(): Sheet[] {
  let s = 4242
  const r = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646 }
  const BASE: Record<string, number> = {}, RATE: Record<string, number> = {}
  const base = (f: Field, id: string) => { const [a, b] = f.target ?? [f.min ?? 0, f.max ?? 1]; const h = [...id + f.key].reduce((x, c) => x + c.charCodeAt(0), 0) % 100 / 100; return a + (b - a) * (0.35 + h * 0.3) }
  const now = Date.now()
  const cur = currentShift(now)
  const curRound = roundOf(now, 4)
  const t0 = now - 33 * 86400_000

  function value(f: Field, id: string, ms: number, hrs: number): Val {
    if (f.type === 'bool') return f.key === 'test' ? r() > 0.6 : !STANDBY.has(id)
    if (f.key === 'state') return STANDBY.has(id) ? 'Standby' : 'Running'
    if (f.type === 'select') return f.options![0]
    if (f.type === 'date') return ymd(ms - Math.floor(r() * 12) * 86400_000)
    if (f.monotonic) {
      const k = id + f.key
      BASE[k] ??= f.key === 'kwh' ? 4_800_000 + r() * 900_000 : f.key in METER_RATE ? METER_RATE[f.key] * 2400 + r() * 5000 : 15000 + r() * 30000
      RATE[k] ??= STANDBY.has(id) ? 0.02 : f.key === 'kwh' ? 205 + r() * 30 : f.key === 'loadHrs' ? 0.62 + r() * 0.3 : (METER_RATE[f.key] ?? 1) * (0.9 + r() * 0.2)
      const wob = f.key in METER_RATE && !STANDBY.has(id) ? RATE[k] * (5 * Math.sin(hrs / 11.5 + k.length) + 20 * Math.sin(hrs / 60 + k.length * 2)) : 0 /* day-to-day variation, counter still only goes up */
      return Math.round(BASE[k] + hrs * RATE[k] + wob)
    }
    if (STANDBY.has(id) && f.op) return null
    const h = new Date(ms).getHours()
    const diur = Math.sin(((h - 9) / 24) * 2 * Math.PI)
    const span = ((f.target?.[1] ?? f.max ?? 1) - (f.target?.[0] ?? f.min ?? 0)) || 1
    let v = base(f, id) + diur * span * 0.18 + (r() - 0.5) * span * 0.16
    if (id === 'AHU-04' && f.key === 'filt') v = 235 + hrs * 0.33
    if (id === 'CH-02' && f.key === 'condP') v = 9.7 + hrs * 0.012 + r() * 0.15
    if (f.key === 'cons') v = 20 + r() * 25
    if (f.key === 'lvl') v = Math.max(16, 92 - ((hrs / 24) % 9) * 9 - (id.length % 3) * 6)
    return +v.toFixed(f.d ?? 1)
  }

  const out: Sheet[] = []
  let { date, shift } = currentShift(t0)
  const shifts: { date: string; shift: Shift }[] = []
  for (let i = 0; i < 160; i++) {
    shifts.push({ date, shift })
    if (date === cur.date && shift === 'C') break
    const nx = shift === 'A' ? 'B' : shift === 'B' ? 'C' : 'A'
    if (nx === 'A') date = addDays(date, 1)
    shift = nx as Shift
  }
  const prev = prevShift(cur.date, cur.shift)
  for (const sh of shifts) {
    const isCur = false, isPrev = false /* demo: every shift of every day, today included, is fully filled */
    for (let round = 1; round <= 4; round++) {
      if (isCur && round > curRound) break
      if (sh.date !== cur.date && (round === 2 || round === 4) && r() > 0.3) continue
      if (sh.date !== cur.date && r() < 0.06) continue
      const t = sheetT(sh.date, sh.shift, round)
      const hrs = (t - t0) / 3600_000
      const partial = isCur && round === curRound
      const sheet: Sheet = { key: shiftKey(sh.date, sh.shift, round), date: sh.date, shift: sh.shift, round, t, status: 'approved', values: {}, at: {}, confirmed: {}, operator: OPS[['A', 'B', 'C'].indexOf(sh.shift)], sample: true, submittedAt: t + 40 * 60_000, approvedBy: 'Supervisor', approvedAt: t + 3 * 3600_000 }
      for (const a of ALL_ASSETS) {
        if (partial && !['chillers', 'compressors'].includes(a.area)) continue
        if (isPrev && (a.id === 'GEN-02' || a.id === 'CAUS-RO23')) continue
        if (sh.date !== cur.date && r() < 0.03) continue
        sheet.values[a.id] = Object.fromEntries(a.fields.map(f => [f.key, value(f, a.id, t, hrs)]))
        sheet.at[a.id] = t + Math.floor(r() * 40) * 60_000
      }
      if (isPrev) { sheet.status = 'submitted'; delete sheet.approvedAt; delete sheet.approvedBy }
      if (isCur) { sheet.status = round < curRound ? 'submitted' : 'draft'; delete sheet.approvedAt; delete sheet.approvedBy; if (round === curRound) delete sheet.submittedAt }
      out.push(sheet)
    }
  }
  return out
}
