import { create } from 'zustand'
import type { Field } from './schema'
import { ASSET } from './schema'
import { parseKey, type Shift } from '../lib/time'
import * as idb from './idb'
import { makeSample, sheetT } from './seed'
import { hasVal } from './derive'
import { seedChems, type Chem, type Move } from './chem'

export type Val = number | boolean | string | null
export type Values = Record<string, Record<string, Val>>
export interface Sheet {
  key: string; date: string; shift: Shift; round: number; t: number
  status: 'draft' | 'submitted' | 'approved'
  values: Values
  at: Record<string, number> // equipment id → time it was entered
  confirmed: Record<string, boolean> // "asset.field" → out-of-range value confirmed by operator
  operator: string
  submittedAt?: number; approvedBy?: string; approvedAt?: number
  sample?: boolean
}
export type Thresholds = Record<string, Partial<Field>>
export interface Audit { id: string; at: number; operator: string; sheet: string; kind: 'change' | 'submit' | 'reopen' | 'approve' | 'correction' | 'threshold' | 'maintenance' | 'data'; path?: string; old?: Val; new?: Val; reason?: string }
export type MaintType = 'Routine service' | 'Inspection' | 'Repair' | 'Breakdown' | 'Other'
export interface Maint { id: string; asset: string; type: MaintType; date: string; hours: number | null; note: string; parts?: string; by: string; at: number }
export interface Settings { operator: string; role: 'Operator' | 'Supervisor'; rps: number; tankL: number; zoom: number; aiKey: string; aiModel: string; theme: 'light' | 'dark'; intervals: Record<string, number> }
export interface Ack { at: number; by: string; note?: string }
interface Toast { id: number; title: string; body?: string; tone: 'ok' | 'warn' | 'alarm' | 'info' }

const DEFAULTS: Settings = { operator: 'Operator', role: 'Operator', rps: 4, tankL: 1000, zoom: 0.8, aiKey: '', aiModel: 'claude-sonnet-5-5', theme: 'light', intervals: { chillers: 2000, compressors: 4000, dryers: 4000, generators: 250 } }
const uid = () => Math.random().toString(36).slice(2, 10)

interface State {
  ready: boolean; persistError: boolean; savedAt: number | null
  sheets: Record<string, Sheet>
  audit: Audit[]; thresholds: Thresholds; maint: Maint[]; chems: Chem[]; settings: Settings; acks: Record<string, Ack>
  lastBackup: number | null
  toasts: Toast[]
  init: () => Promise<void>
  setValue: (key: string, asset: string, field: string, v: Val) => void
  importBatch: (items: { key: string; asset: string; field: string; v: Val; confirmed?: boolean }[], reason: string) => number
  confirm: (key: string, path: string) => void
  submit: (key: string) => void
  reopen: (key: string) => void
  approve: (key: string) => void
  correct: (key: string, asset: string, field: string, v: Val, reason: string) => void
  setThreshold: (path: string, p: Partial<Field> | null) => void
  addMaint: (m: Omit<Maint, 'id' | 'at' | 'by'>) => void
  delMaint: (id: string) => void
  addChem: (name: string, unit: string, opening?: number) => string
  moveChem: (id: string, kind: Move['kind'], qty: number, note?: string) => void
  delChem: (id: string) => void
  setSettings: (p: Partial<Settings>) => void
  ack: (id: string, note?: string) => void
  toast: (t: Omit<Toast, 'id'>) => void
  dismiss: (id: number) => void
  backupData: () => unknown
  restore: (data: any, mode: 'merge' | 'replace') => number
  hasSample: () => boolean
  clearSample: () => number
  loadSample: () => number
  wipeAll: () => Promise<void>
}

let tid = 0
let mt: ReturnType<typeof setTimeout> | undefined

export const useData = create<State>((set, get) => {
  const fail = () => set({ persistError: true })
  const metaOf = () => { const s = get(); return { audit: s.audit, thresholds: s.thresholds, maint: s.maint, chems: s.chems, settings: s.settings, acks: s.acks, lastBackup: s.lastBackup } }
  const saveMeta = () => { clearTimeout(mt); mt = setTimeout(() => idb.putMeta(metaOf()).catch(fail), 250) }
  const saveSheet = (sh: Sheet) => { idb.putSheet(sh).catch(fail); set({ savedAt: Date.now() }) }
  const log = (a: Omit<Audit, 'id' | 'at' | 'operator'>, by?: string) => set({ audit: [{ id: uid(), at: Date.now(), operator: by ?? get().settings.operator, ...a }, ...get().audit].slice(0, 5000) })
  const put = (sh: Sheet) => { set({ sheets: { ...get().sheets, [sh.key]: sh } }); saveSheet(sh) }
  const applyTheme = (t: 'light' | 'dark') => document.documentElement.classList.toggle('dark', t === 'dark')

  return {
    ready: false, persistError: false, savedAt: null,
    sheets: {}, audit: [], thresholds: {}, maint: [], chems: [], settings: DEFAULTS, acks: {}, lastBackup: null, toasts: [],

    init: async () => {
      let sheets: Sheet[] = [], meta: any = null
      try { ({ sheets, meta } = await idb.loadAll()) } catch { set({ persistError: true }) }
      if (!meta && sheets.length === 0) { sheets = makeSample(); idb.putSheets(sheets).catch(fail) }
      else if (sheets.some(x => x.sample) && !sheets.some(x => x.sample && x.values.MAIN)) {
        /* older demo data (before the meter totals existed): swap it for the new 30-day demo; the person's own sheets stay */
        const real = sheets.filter(x => !x.sample), taken = new Set(real.map(x => x.key)), fresh = makeSample().filter(x => !taken.has(x.key))
        idb.deleteSheets(sheets.filter(x => x.sample).map(x => x.key)).then(() => idb.putSheets(fresh)).catch(fail); sheets = [...real, ...fresh]
      }
      const settings = { ...DEFAULTS, ...(meta?.settings ?? {}) }
      applyTheme(settings.theme)
      set({ sheets: Object.fromEntries(sheets.map(s => [s.key, s])), audit: meta?.audit ?? [], thresholds: meta?.thresholds ?? {}, maint: meta?.maint ?? [], chems: meta?.chems ?? seedChems(), settings, acks: meta?.acks ?? {}, lastBackup: meta?.lastBackup ?? null, ready: true })
      if (!meta) saveMeta()
    },

    setValue: (key, asset, field, v) => {
      const st = get(); const cur = st.sheets[key]
      if (cur?.status === 'approved') return
      const old = cur?.values[asset]?.[field] ?? null
      if (old === v || (old === null && v === null)) return
      const { date, shift, round } = parseKey(key)
      const base: Sheet = cur ?? { key, date, shift, round, t: sheetT(date, shift, round), status: 'draft', values: {}, at: {}, confirmed: {}, operator: st.settings.operator }
      const next: Sheet = { ...base, values: { ...base.values, [asset]: { ...(base.values[asset] ?? {}), [field]: v } }, at: { ...base.at, [asset]: Date.now() }, confirmed: { ...base.confirmed, [`${asset}.${field}`]: false }, operator: base.operator || st.settings.operator }
      put(next)
      if (old !== null) { log({ sheet: key, kind: 'change', path: `${asset}.${field}`, old, new: v }); saveMeta() }
    },
    importBatch: (items, reason) => {
      let n = 0
      for (const it of items) {
        const before = get().sheets[it.key]
        get().setValue(it.key, it.asset, it.field, it.v)
        const after = get().sheets[it.key]
        if (after && after !== before) n++
        if (it.confirmed) get().confirm(it.key, `${it.asset}.${it.field}`)
      }
      log({ sheet: '—', kind: 'data', reason }); saveMeta()
      return n
    },
    confirm: (key, path) => { const sh = get().sheets[key]; if (sh) put({ ...sh, confirmed: { ...sh.confirmed, [path]: true } }) },
    submit: key => { const sh = get().sheets[key]; if (!sh) return; put({ ...sh, status: 'submitted', submittedAt: Date.now(), operator: get().settings.operator }); log({ sheet: key, kind: 'submit' }); saveMeta() },
    reopen: key => { const sh = get().sheets[key]; if (!sh) return; const { approvedBy, approvedAt, ...rest } = sh; put({ ...rest, status: 'draft' }); log({ sheet: key, kind: 'reopen' }); saveMeta() },
    approve: key => { const sh = get().sheets[key]; if (!sh || get().settings.role !== 'Supervisor') return; put({ ...sh, status: 'approved', approvedBy: get().settings.operator, approvedAt: Date.now() }); log({ sheet: key, kind: 'approve' }); saveMeta() },
    correct: (key, asset, field, v, reason) => {
      const sh = get().sheets[key]; if (!sh) return
      const old = sh.values[asset]?.[field] ?? null
      put({ ...sh, values: { ...sh.values, [asset]: { ...(sh.values[asset] ?? {}), [field]: v } } })
      log({ sheet: key, kind: 'correction', path: `${asset}.${field}`, old, new: v, reason }); saveMeta()
    },
    setThreshold: (path, p) => {
      const th = { ...get().thresholds }
      if (p === null) delete th[path]; else th[path] = { ...th[path], ...p }
      set({ thresholds: th }); log({ sheet: '—', kind: 'threshold', path, reason: p === null ? 'reset to default' : JSON.stringify(p) }); saveMeta()
    },
    addMaint: m => { set({ maint: [{ ...m, id: uid(), at: Date.now(), by: get().settings.operator }, ...get().maint] }); log({ sheet: '—', kind: 'maintenance', path: m.asset, reason: `${m.type}: ${m.note}`.slice(0, 120) }); saveMeta() },
    addChem: (name, unit, opening) => { const id = 'M-' + uid(); const c: Chem = { id, name: name.trim(), unit, moves: opening != null ? [{ id: uid(), at: Date.now(), kind: 'count', qty: opening, by: get().settings.operator }] : [] }; set({ chems: [...get().chems, c] }); saveMeta(); return id },
    moveChem: (id, kind, qty, note) => { set({ chems: get().chems.map(c => (c.id === id ? { ...c, moves: [...c.moves, { id: uid(), at: Date.now(), kind, qty, note: note?.trim() || undefined, by: get().settings.operator }] } : c)) }); saveMeta() },
    delChem: id => { set({ chems: get().chems.filter(c => c.id !== id) }); saveMeta() },
    delMaint: id => { set({ maint: get().maint.filter(x => x.id !== id) }); saveMeta() },
    setSettings: p => { const settings = { ...get().settings, ...p }; set({ settings }); if (p.theme) applyTheme(p.theme); saveMeta() },
    ack: (id, note) => { set({ acks: { ...get().acks, [id]: { at: Date.now(), by: get().settings.operator, note } } }); saveMeta() },
    toast: t => { const id = ++tid; set({ toasts: [...get().toasts, { ...t, id }].slice(-4) }); setTimeout(() => get().dismiss(id), 4500) },
    dismiss: id => set({ toasts: get().toasts.filter(x => x.id !== id) }),

    backupData: () => { set({ lastBackup: Date.now() }); saveMeta(); return { app: 'NFL Utilities', version: 1, exportedAt: new Date().toISOString(), sheets: Object.values(get().sheets).filter(s => !s.sample), meta: { ...metaOf(), settings: { ...get().settings, aiKey: '' } } } },
    restore: (data, mode) => {
      if (!data || data.app !== 'NFL Utilities' || !Array.isArray(data.sheets)) throw new Error('This is not an NFL Utilities backup file')
      const incoming: Sheet[] = data.sheets.filter((s: Sheet) => s?.key && s.values)
      const base = mode === 'replace' ? {} : { ...get().sheets }
      incoming.forEach(s => { base[s.key] = s })
      const m = data.meta ?? {}
      if (mode === 'replace' && Array.isArray(m.chems)) set({ chems: m.chems })
      set({ sheets: base, audit: mode === 'replace' ? m.audit ?? [] : get().audit, thresholds: mode === 'replace' ? m.thresholds ?? {} : { ...m.thresholds, ...get().thresholds }, maint: mode === 'replace' ? m.maint ?? [] : [...get().maint, ...(m.maint ?? []).filter((x: Maint) => !get().maint.some(y => y.id === x.id))], acks: { ...(m.acks ?? {}), ...get().acks } })
      if (mode === 'replace') idb.wipe().then(() => idb.putSheets(Object.values(base))).catch(fail); else idb.putSheets(incoming).catch(fail)
      log({ sheet: '—', kind: 'data', reason: `Restored ${incoming.length} logsheets (${mode})` }); saveMeta()
      return incoming.length
    },
    hasSample: () => Object.values(get().sheets).some(s => s.sample),
    clearSample: () => {
      const keys = Object.values(get().sheets).filter(s => s.sample).map(s => s.key)
      const sheets = { ...get().sheets }; keys.forEach(k => delete sheets[k])
      set({ sheets }); idb.deleteSheets(keys).catch(fail); log({ sheet: '—', kind: 'data', reason: `Cleared ${keys.length} sample logsheets` }); saveMeta()
      return keys.length
    },
    loadSample: () => {
      const old = Object.values(get().sheets).filter(x => x.sample).map(x => x.key), sheets = { ...get().sheets }; old.forEach(k => delete sheets[k])
      const s = makeSample().filter(x => !sheets[x.key]); s.forEach(x => { sheets[x.key] = x })
      set({ sheets }); idb.deleteSheets(old).then(() => idb.putSheets(s)).catch(fail); return s.length
    },
    wipeAll: async () => { await idb.wipe().catch(fail); set({ sheets: {}, audit: [], thresholds: {}, maint: [], chems: seedChems(), acks: {}, lastBackup: null }); saveMeta() },
  }
})

export { ASSET, hasVal }
