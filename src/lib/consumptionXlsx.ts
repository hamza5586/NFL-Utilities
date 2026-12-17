/* Consumption report as a real Excel workbook: Summary · Meters · Day by day · Charts · Setpoints. Totals and ratios are live formulas. */
import { GROUPS, type Cons, type RowRes } from '../data/consumption'
import { Workbook, qs, ref, type Style } from './xlsx'

export interface SpRow { name: string; area: string; spL: string; actL: string; unit: string; d: number; spv: number | null; av: number | null; kind: string }
export interface ReportIn {
  C: Cons; P: Cons | null; rows: RowRes[]; hero: RowRes[]; dayCols: RowRes[]; bucketLabels: string[]; bucketWord: string
  sp: SpRow[]; days: number; shift: string; scope: string; label: string; cmpLabel: string | null; generated: string
}

const TEAL = '0F7F73', SOFT = 'E6F4F1', GREY = '6B7280', LINE = 'F3F4F6'
const nf = (d: number) => (d > 0 ? '#,##0.' + '0'.repeat(d) : '#,##0')
const H: Style = { b: true, color: 'FFFFFF', bg: TEAL, h: 'center', wrap: true, border: 'all' }
const T: Style = { b: true, sz: 16, color: TEAL }
const SUB: Style = { color: GREY }

export function buildConsumptionXlsx(x: ReportIn) {
  const wb = new Workbook(), { C, P, rows } = x
  const prevOf = (id: string) => P?.rows.find(r => r.row.id === id)
  const head = (ws: ReturnType<Workbook['add']>, title: string, ncols: number) => {
    ws.put(1, 1, title, T); ws.heights.set(1, 28); ws.merge(1, 1, 1, ncols)
    ws.put(2, 1, `National Foods Ltd · ${x.scope}`, SUB); ws.merge(2, 1, 2, ncols)
    ws.put(3, 1, `Period: ${x.label} (${x.days} day${x.days > 1 ? 's' : ''})${x.cmpLabel ? ` · compared with ${x.cmpLabel}` : ''}`, SUB); ws.merge(3, 1, 3, ncols)
  }

  /* ───────── Meters (built first: other sheets point at it) ───────── */
  const mt = wb.add('Meters'); mt.tab = TEAL
  const withCmp = !!P, MC = 9
  head(mt, 'Meters — previous total, latest total, consumption', MC)
  const hdr = ['Meter', 'Unit', 'Previous total', 'Latest total', 'Consumption', 'Period before', 'Change', 'Per day', 'Notes']
  hdr.forEach((h, i) => mt.put(5, i + 1, h, H)); mt.heights.set(5, 32)
  mt.widths = [34, 9, 16, 16, 16, 16, 10, 14, 46]; mt.freeze = [5, 1]
  const rowOf: Record<string, number> = {}
  let r = 6
  const note = (q: RowRes) => q.bad.length ? q.bad[0] : q.row.kind === 'daily' && x.shift !== 'all' ? 'Daily tank figure — not split by shift' : q.now == null ? (q.prev != null ? 'No new reading in this period yet' : 'Not entered yet') : q.partial ? 'Counted from the first entry in this period' : q.missing.length ? `No reading: ${q.missing.join(', ')}` : ''
  const exact = (prev: number | null, now: number | null, used: number | null, bad: boolean) => x.shift === 'all' && !bad && prev != null && now != null && used != null && Math.abs(now - prev - used) < 1e-6
  for (const g of GROUPS) {
    const rs = rows.filter(q => q.row.group === g); if (!rs.length) continue
    for (let c = 1; c <= MC; c++) mt.put(r, c, c === 1 ? g.toUpperCase() : null, { b: true, color: TEAL, bg: SOFT, sz: 10 })
    r++
    for (const q of rs) {
      const d = q.row.d, fm = nf(d), num: Style = { fmt: fm, border: 'all', h: 'right' }, pr = prevOf(q.row.id)
      const myRow = r; rowOf[q.row.id] = myRow
      const kids = q.row.parts.length > 1 && q.now != null ? q.parts : []
      mt.put(r, 1, q.row.label, { b: true, border: 'all' }); mt.put(r, 2, q.row.unit, { border: 'all', h: 'center', color: GREY })
      mt.put(r, 3, q.prev, num); mt.put(r, 4, q.now, num)
      const pe = kids.length && kids.every(k => k.used != null) ? { f: `SUM(${ref(r + 1, 5)}:${ref(r + kids.length, 5)})` } : exact(q.prev, q.now, q.used, q.bad.length > 0) ? { f: `${ref(r, 4)}-${ref(r, 3)}` } : {}
      mt.set(r, 5, { v: q.used, f: (pe as { f?: string }).f, s: { ...num, b: true, bg: LINE } })
      mt.put(r, 6, pr?.used ?? null, num)
      if (withCmp && pr?.used != null && pr.used > 0 && q.used != null) mt.set(r, 7, { v: (q.used - pr.used) / pr.used, f: `IF(${ref(r, 6)}>0,(${ref(r, 5)}-${ref(r, 6)})/${ref(r, 6)},"")`, s: { fmt: '+0.0%;-0.0%;0.0%', border: 'all', h: 'right' } }); else mt.put(r, 7, null, num)
      if (x.days > 1 && q.used != null) mt.set(r, 8, { v: q.used / x.days, f: `${ref(r, 5)}/${x.days}`, s: num }); else mt.put(r, 8, null, num)
      mt.put(r, 9, note(q), { border: 'all', color: q.bad.length ? 'B91C1C' : GREY, wrap: true })
      r++
      for (const p of kids) {
        const pn: Style = { ...num, color: '374151' }
        mt.put(r, 1, p.part.name, { border: 'all', indent: 2, color: '374151' }); mt.put(r, 2, q.row.unit, { border: 'all', h: 'center', color: GREY })
        mt.put(r, 3, p.prev, pn); mt.put(r, 4, p.now, pn)
        mt.set(r, 5, { v: p.used, f: exact(p.prev, p.now, p.used, !!p.bad) ? `${ref(r, 4)}-${ref(r, 3)}` : undefined, s: { ...pn, bg: LINE } })
        mt.put(r, 6, null, pn); mt.put(r, 7, null, pn)
        if (x.days > 1 && p.used != null) mt.set(r, 8, { v: p.used / x.days, f: `${ref(r, 5)}/${x.days}`, s: pn }); else mt.put(r, 8, null, pn)
        mt.put(r, 9, p.bad ? p.bad : p.now == null ? 'No reading' : '', { border: 'all', color: p.bad ? 'B91C1C' : GREY })
        r++
      }
    }
  }
  r++
  mt.put(r, 1, 'Consumption = latest meter total − the last total before the period. All figures come from the meter totals typed in the Logsheet.', { i: true, color: GREY }); mt.merge(r, 1, r, MC)
  if (x.shift !== 'all') { r++; mt.put(r, 1, `Shift ${x.shift} only: consumption is the sum of that shift on each day; previous / latest totals cover the whole period.`, { i: true, color: GREY }); mt.merge(r, 1, r, MC) }

  /* ───────── Summary ───────── */
  const sm = wb.add('Summary'); sm.tab = TEAL
  wb.sheets.unshift(wb.sheets.pop()!) /* Summary first */
  sm.widths = [34, 9, 18, 18, 12, 18, 18]
  head(sm, 'NFL Utilities — Consumption report', 7)
  sm.put(4, 1, `Generated ${x.generated}`, SUB); sm.merge(4, 1, 4, 7)
  ;['Meter', 'Unit', 'Consumption', 'Period before', 'Change', 'Previous total', 'Latest total'].forEach((h, i) => sm.put(6, i + 1, h, H)); sm.heights.set(6, 30)
  let sr = 7
  for (const q of x.hero) {
    const d = q.row.d, fm = nf(d), num: Style = { fmt: fm, border: 'all', h: 'right' }, mr = rowOf[q.row.id]
    sm.put(sr, 1, q.row.label, { b: true, border: 'all' }); sm.put(sr, 2, q.row.unit, { border: 'all', h: 'center', color: GREY })
    const link = (c: number, v: number | null, s: Style) => (mr ? sm.set(sr, c === 3 ? 3 : c === 4 ? 4 : c, { v, f: `IF(ISNUMBER(Meters!${ref(mr, c === 3 ? 5 : c === 4 ? 6 : c === 6 ? 3 : 4)}),Meters!${ref(mr, c === 3 ? 5 : c === 4 ? 6 : c === 6 ? 3 : 4)},"")`, s }) : sm.put(sr, c, v, s))
    link(3, q.used, { ...num, b: true, sz: 12, bg: LINE }); link(4, prevOf(q.row.id)?.used ?? null, num)
    const pu = prevOf(q.row.id)?.used ?? null
    if (withCmp && mr && pu != null && pu > 0 && q.used != null) sm.set(sr, 5, { v: (q.used - pu) / pu, f: `IF(ISNUMBER(Meters!${ref(mr, 7)}),Meters!${ref(mr, 7)},"")`, s: { fmt: '+0.0%;-0.0%;0.0%', border: 'all', h: 'right' } }); else sm.put(sr, 5, null, num)
    link(6, q.prev, num); link(7, q.now, num)
    sr++
  }
  if (!x.hero.length) { sm.put(sr, 1, 'No meters match the filters used.', { i: true, color: GREY }); sr++ }
  sr += 1
  sm.put(sr, 1, 'Efficiency', { b: true, sz: 13, color: TEAL }); sr++
  ;['Measure', 'Unit', 'Value', 'How it is worked out'].forEach((h, i) => sm.put(sr, i + 1, h, H)); sm.merge(sr, 4, sr, 7); for (let c = 5; c <= 7; c++) sm.put(sr, c, null, H); sr++
  const eff: [string, string, string, string, number | null, number, string?][] = [
    ['Gas per ton of steam', 'Sm³/t', 'Gas used ÷ steam produced', '', C.gasPerTon, 0], ['Diesel per ton of steam', 'L/t', 'Diesel used ÷ steam produced', '', C.dslPerTon, 1],
    ['Feed water per ton of steam', 'm³/t', 'Feed water ÷ steam produced', '', C.fwPerTon, 2], ['RO product ÷ raw water', '%', 'RO product water ÷ raw water taken', '', C.roRecovery == null ? null : C.roRecovery * 100, 0],
    ['Average steam rate', 't/h', 'Steam produced ÷ hours between first and last reading', '', C.steamRate, 1],
  ]
  const ratio: Record<string, [string, string, number]> = { 'Gas per ton of steam': ['gas', 'steam', 1], 'Diesel per ton of steam': ['diesel', 'steam', 1], 'Feed water per ton of steam': ['fw', 'steam', 1], 'RO product ÷ raw water': ['ro', 'raw', 100] }
  for (const [lab, unit, how, , val, d] of eff) {
    if (val == null) continue
    sm.put(sr, 1, lab, { b: true, border: 'all' }); sm.put(sr, 2, unit, { border: 'all', h: 'center', color: GREY })
    const rt = ratio[lab], a = rt && rowOf[rt[0]], b = rt && rowOf[rt[1]]
    if (rt && a && b) sm.set(sr, 3, { v: val, f: `IFERROR(Meters!${ref(a, 5)}/Meters!${ref(b, 5)}*${rt[2]},"")`, s: { fmt: nf(d), border: 'all', h: 'right', b: true } }); else sm.put(sr, 3, val, { fmt: nf(d), border: 'all', h: 'right', b: true })
    sm.put(sr, 4, how, { border: 'all', color: GREY }); sm.merge(sr, 4, sr, 7); for (let c = 5; c <= 7; c++) sm.put(sr, c, null, { border: 'all' })
    sr++
  }
  const bad = rows.flatMap(q => q.bad)
  if (bad.length) { sr += 1; sm.put(sr, 1, 'Please check', { b: true, color: 'B91C1C' }); sr++; bad.forEach(b => { sm.put(sr, 1, '• ' + b, { color: 'B91C1C' }); sm.merge(sr, 1, sr, 7); sr++ }) }
  sm.freeze = [6, 0]

  /* ───────── Day by day ───────── */
  const dd = wb.add('Day by day'); dd.tab = '2F6FB0'
  const cols = x.dayCols, hasRatio = cols.some(q => q.row.id === 'steam') && cols.some(q => q.row.id === 'gas'), NC = 1 + cols.length + (hasRatio ? 1 : 0)
  head(dd, `${x.bucketWord === 'shift' ? 'Shift by shift' : 'Day by day'} consumption`, Math.max(NC, 4))
  dd.put(5, 1, x.bucketWord === 'shift' ? 'Shift' : 'Date', H); cols.forEach((q, i) => dd.put(5, 2 + i, `${q.row.label} (${q.row.unit})`, H))
  if (hasRatio) dd.put(5, NC, 'Gas per ton of steam (Sm³/t)', H)
  dd.heights.set(5, 46); dd.widths = [26, ...cols.map(() => 17), 17]; dd.freeze = [5, 1]
  const n = x.bucketLabels.length, first = 6, last = first + n - 1
  const stC = cols.findIndex(q => q.row.id === 'steam') + 2, gsC = cols.findIndex(q => q.row.id === 'gas') + 2
  x.bucketLabels.forEach((lab, i) => {
    const rr = first + i; dd.put(rr, 1, lab, { b: true, border: 'all' })
    cols.forEach((q, ci) => dd.put(rr, 2 + ci, q.buckets[i], { fmt: nf(q.row.d), border: 'all', h: 'right' }))
    if (hasRatio) { const s = cols[stC - 2].buckets[i], g = cols[gsC - 2].buckets[i]; dd.set(rr, NC, { v: s && g != null && s > 0 ? g / s : null, f: `IFERROR(${ref(rr, gsC)}/${ref(rr, stC)},"")`, s: { fmt: '#,##0', border: 'all', h: 'right' } }) }
  })
  const tr = last + 1, ar = last + 2, tot: Style = { b: true, bg: LINE, border: 'topbottom', h: 'right' }
  dd.put(tr, 1, 'Total', { b: true, bg: LINE, border: 'topbottom' }); dd.put(ar, 1, 'Average', { b: true, bg: LINE, border: 'topbottom' })
  cols.forEach((q, ci) => {
    const c = 2 + ci, vals = q.buckets.filter((v): v is number => v != null), sum = vals.reduce((a, b) => a + b, 0)
    dd.set(tr, c, { v: vals.length ? sum : null, f: `SUM(${ref(first, c)}:${ref(last, c)})`, s: { ...tot, fmt: nf(q.row.d) } })
    dd.set(ar, c, { v: vals.length ? sum / vals.length : null, f: `IFERROR(AVERAGE(${ref(first, c)}:${ref(last, c)}),"")`, s: { ...tot, fmt: nf(q.row.d) } })
  })
  if (hasRatio) { dd.set(tr, NC, { v: C.gasPerTon, f: `IFERROR(${ref(tr, gsC)}/${ref(tr, stC)},"")`, s: { ...tot, fmt: '#,##0' } }); dd.put(ar, NC, null, tot) }
  dd.put(ar + 2, 1, 'Blank = no meter reading to work this out from.', { i: true, color: GREY }); dd.merge(ar + 2, 1, ar + 2, Math.max(NC, 4))

  /* ───────── Charts ───────── */
  const picks = ['steam', 'gas', 'diesel', 'chkwh'].map(id => cols.findIndex(q => q.row.id === id)).filter(i => i >= 0)
  const chartIdx = (picks.length ? picks : cols.map((_, i) => i).slice(0, 4)).slice(0, 4)
  if (chartIdx.length && n > 0) {
    const ch = wb.add('Charts'); ch.tab = 'D98E04'; head(ch, 'Charts', 14)
    const colors = ['0F7F73', '2F6FB0', 'D98E04', 'C2410C']
    chartIdx.forEach((ci, k) => {
      const q = cols[ci], c = 2 + ci, left = 1 + (k % 2) * 8, top = 5 + Math.floor(k / 2) * 20
      ch.charts.push({ title: `${q.row.label} (${q.row.unit})`, nameRef: `${qs('Day by day')}!${ref(5, c, true)}`, catRef: `${qs('Day by day')}!${ref(first, 1, true)}:${ref(last, 1, true)}`, valRef: `${qs('Day by day')}!${ref(first, c, true)}:${ref(last, c, true)}`, from: [left, top], to: [left + 8, top + 19], color: colors[k % 4], fmt: nf(q.row.d) })
    })
    ch.widths = Array(16).fill(11)
  }

  /* ───────── Setpoints ───────── */
  const sp = wb.add('Setpoints'); sp.tab = '7C3AED'
  head(sp, 'Setpoints vs actual', 10)
  ;['Equipment', 'Area', 'Setpoint of', 'Setpoint', 'Actual reading of', 'Actual', 'Unit', 'Difference', 'Off by', 'Status'].forEach((h, i) => sp.put(5, i + 1, h, H)); sp.heights.set(5, 30)
  sp.widths = [26, 18, 26, 12, 26, 12, 8, 12, 10, 16]; sp.freeze = [5, 1]
  const ST: Record<string, [string, string, string]> = { ok: ['On setpoint', 'DDF3E4', '1B6B33'], slight: ['Slightly off', 'FFF1CC', '8A5A00'], off: ['Off setpoint', 'FBDADA', '9B1C1C'], none: ['No data', 'ECEEF1', '4B5563'], idle: ['Standby', 'ECEEF1', '4B5563'] }
  x.sp.forEach((q, i) => {
    const rr = 6 + i, fm = nf(q.d), st = ST[q.kind] ?? ST.none, both = q.spv != null && q.av != null
    sp.put(rr, 1, q.name, { b: true, border: 'all' }); sp.put(rr, 2, q.area, { border: 'all', color: GREY }); sp.put(rr, 3, q.spL, { border: 'all' })
    sp.put(rr, 4, q.spv, { fmt: fm, border: 'all', h: 'right' }); sp.put(rr, 5, q.actL, { border: 'all' }); sp.put(rr, 6, q.av, { fmt: fm, border: 'all', h: 'right' }); sp.put(rr, 7, q.unit, { border: 'all', h: 'center', color: GREY })
    sp.set(rr, 8, { v: both ? q.av! - q.spv! : null, f: `IF(AND(ISNUMBER(${ref(rr, 4)}),ISNUMBER(${ref(rr, 6)})),${ref(rr, 6)}-${ref(rr, 4)},"")`, s: { fmt: '+' + fm + ';-' + fm + ';0', border: 'all', h: 'right' } })
    sp.set(rr, 9, { v: both && q.spv !== 0 ? Math.abs(q.av! - q.spv!) / Math.abs(q.spv!) : null, f: `IF(AND(ISNUMBER(${ref(rr, 4)}),ISNUMBER(${ref(rr, 6)}),${ref(rr, 4)}<>0),ABS(${ref(rr, 6)}-${ref(rr, 4)})/ABS(${ref(rr, 4)}),"")`, s: { fmt: '0.0%', border: 'all', h: 'right' } })
    sp.put(rr, 10, st[0], { b: true, color: st[2], bg: st[1], border: 'all', h: 'center' })
  })
  if (!x.sp.length) sp.put(6, 1, 'No setpoints match the filters used.', { i: true, color: GREY })
  sp.put(7 + x.sp.length, 1, 'Green = within 5% of setpoint · amber = within 10% · red = more.', { i: true, color: GREY }); sp.merge(7 + x.sp.length, 1, 7 + x.sp.length, 10)
  return wb.blob()
}
