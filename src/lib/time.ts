export type Shift = 'A' | 'B' | 'C'
export const SHIFT_START: Record<Shift, number> = { A: 6, B: 14, C: 22 }
export const SHIFT_LABEL: Record<Shift, string> = { A: '06:00 – 14:00', B: '14:00 – 22:00', C: '22:00 – 06:00' }
const pad = (n: number) => String(n).padStart(2, '0')

export const ymd = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }
export const parseYmd = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
export const addDays = (s: string, n: number) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d.getTime()) }
export const hourOf = (ms: number) => { const d = new Date(ms); return d.getHours() + d.getMinutes() / 60 }

export function currentShift(ms = Date.now()): { date: string; shift: Shift } {
  const h = hourOf(ms)
  if (h >= 6 && h < 14) return { date: ymd(ms), shift: 'A' }
  if (h >= 14 && h < 22) return { date: ymd(ms), shift: 'B' }
  return { date: h < 6 ? addDays(ymd(ms), -1) : ymd(ms), shift: 'C' }
}
export const shiftStartMs = (date: string, shift: Shift) => { const d = parseYmd(date); d.setHours(SHIFT_START[shift], 0, 0, 0); return d.getTime() }
export const prevShift = (date: string, shift: Shift) => (shift === 'A' ? { date: addDays(date, -1), shift: 'C' as Shift } : { date, shift: (shift === 'B' ? 'A' : 'B') as Shift })
export const shiftKey = (date: string, shift: Shift, round: number) => `${date}|${shift}|R${round}`
export const parseKey = (k: string) => { const [date, shift, r] = k.split('|'); return { date, shift: shift as Shift, round: Number(r.slice(1)) } }
/** nominal time of a round: start of its slot + 20 min */
export const roundMs = (date: string, shift: Shift, round: number, rps: number) => shiftStartMs(date, shift) + (round - 1) * (8 / rps) * 3600_000 + 20 * 60_000
export const roundOf = (ms: number, rps: number) => {
  const { date, shift } = currentShift(ms)
  const into = (ms - shiftStartMs(date, shift)) / 3600_000
  return Math.max(1, Math.min(rps, Math.floor(into / (8 / rps)) + 1))
}

export const fmtTime = (ms: number) => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
export const fmtDate = (ms: number) => new Date(ms).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })
export const fmtDT = (ms: number) => `${fmtDate(ms)} ${fmtTime(ms)}`
export const fmtDay = (s: string) => parseYmd(s).toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })
export const ago = (ms: number) => {
  const m = Math.max(0, Math.round((Date.now() - ms) / 60000))
  if (m < 1) return 'just now'
  if (m < 60) return `${m} min ago`
  if (m < 1440) return `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} m ` : ''}ago`
  return `${Math.floor(m / 1440)} d ago`
}
