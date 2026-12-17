import { create } from 'zustand'
import { useEffect, useState } from 'react'
import { currentShift, roundOf, type Shift } from '../lib/time'
import { useData } from '../data/store'

export type View = 'dashboard' | 'overview' | 'consumption' | 'asset' | 'logsheet' | 'diagram' | 'equipment' | 'trends' | 'alerts' | 'maintenance' | 'records' | 'settings'
interface Nav {
  view: View
  drawer: string | null
  trend: { area: string; asset: string; field: string; extra: string[]; days: number }
  log: { date: string; shift: Shift; round: number; area: string; focus?: string }
  maintAsset: string | null
  asset: string | null
  assetField: string | null
  setAssetField: (k: string) => void
  go: (v: View) => void
  openAsset: (id: string | null) => void
  showTrend: (asset: string, field: string, area: string) => void
  openLog: (p: Partial<Nav['log']>) => void
  logNow: (focusArea?: string) => void
  setTrend: (p: Partial<Nav['trend']>) => void
  addMaint: (asset: string | null) => void
}
export const useNav = create<Nav>((set, get) => ({
  view: 'dashboard', drawer: null, maintAsset: null, asset: null, assetField: null,
  trend: { area: 'chillers', asset: 'CH-01', field: 'cwOut', extra: [], days: 3 },
  log: { ...currentShift(), round: roundOf(Date.now(), 4), area: 'chillers' },
  go: view => set({ view, drawer: null }),
  setAssetField: assetField => set({ assetField }),
  openAsset: id => set(id ? { view: 'asset', asset: id, assetField: null, drawer: null } : { view: 'dashboard', drawer: null }),
  showTrend: (asset, field, area) => set({ view: 'trends', drawer: null, trend: { ...get().trend, asset, field, area, extra: [] } }),
  openLog: p => set({ view: 'logsheet', drawer: null, log: { ...get().log, ...p } }),
  logNow: focusArea => { const c = currentShift(); set({ view: 'logsheet', drawer: null, log: { ...get().log, ...c, round: roundOf(Date.now(), useData.getState().settings.rps), area: focusArea ?? get().log.area } }) },
  setTrend: p => set({ trend: { ...get().trend, ...p } }),
  addMaint: maintAsset => set({ view: 'maintenance', drawer: null, maintAsset }),
}))

export function useNow(ms = 30000) {
  const [n, setN] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setN(Date.now()), ms); return () => clearInterval(t) }, [ms])
  return n
}
