import type { Sheet } from './store'
import { AREAS } from './schema'
import { computeRow, type MeterRow } from './consumption'
import { ymd } from '../lib/time'

export interface Move { id: string; at: number; kind: 'in' | 'out' | 'count'; qty: number; note?: string; by?: string }
export interface Chem { id: string; name: string; unit: string; link?: string; moves: Move[] }

/** the dosing tanks of the logsheet start as chemicals (their usage comes from the logsheet) */
export const seedChems = (): Chem[] => (AREAS.find(a => a.id === 'chemicals')?.assets ?? []).map(a => ({ id: a.id, name: a.name, unit: 'L', link: a.id, moves: [] }))

const usedRow = (asset: string): MeterRow => ({ id: 'c-' + asset, group: 'Chemicals', label: asset, unit: 'L', d: 1, kind: 'daily', parts: [{ asset, key: 'cons', name: asset }] })

export interface ChemRes { stock: number | null; since: number | null; received: number; usedTotal: number; usedToday: number; daysLeft: number | null; auto: boolean }
export function chemState(c: Chem, list: Sheet[], now = Date.now()): ChemRes {
  const mv = [...c.moves].sort((a, b) => a.at - b.at)
  if (!mv.length) return { stock: null, since: null, received: 0, usedTotal: 0, usedToday: 0, daysLeft: null, auto: !!c.link }
  let bi = 0; mv.forEach((m, i) => { if (m.kind === 'count') bi = i })
  const base = mv[bi], from = ymd(base.at), today = ymd(now)
  let stock = base.kind === 'count' ? base.qty : 0, received = base.kind === 'in' ? base.qty : 0, manualOut = base.kind === 'out' ? base.qty : 0, manualToday = 0
  if (base.kind === 'in') stock += base.qty; if (base.kind === 'out') stock -= base.qty
  for (const m of mv.slice(bi + 1)) { if (m.kind === 'in') { stock += m.qty; received += m.qty } else if (m.kind === 'out') { stock -= m.qty; manualOut += m.qty; if (ymd(m.at) === today) manualToday += m.qty } }
  if (base.kind === 'out' && ymd(base.at) === today) manualToday += base.qty
  let auto = 0, autoToday = 0
  if (c.link && from <= today) {
    auto = computeRow(list, usedRow(c.link), from, today).used ?? 0
    autoToday = computeRow(list, usedRow(c.link), today, today).used ?? 0
  }
  const usedTotal = manualOut + auto, usedToday = manualToday + autoToday, left = stock - auto
  const days = Math.max(1, (new Date(today).getTime() - new Date(from).getTime()) / 86400000 + 1)
  const rate = usedTotal / days
  return { stock: left, since: base.at, received, usedTotal, usedToday, daysLeft: rate > 0 && left > 0 && days >= 2 ? left / rate : null, auto: !!c.link }
}
