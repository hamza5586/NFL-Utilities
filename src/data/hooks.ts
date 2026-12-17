import { useMemo } from 'react'
import { useData, type Sheet, type Thresholds } from './store'
import { ordered, snapshot, alertsOf, kpisOf, slots, type Snap } from './derive'

/* tiny single-entry caches so every screen shares one computation per data change */
let cS: any, cL: Sheet[] = []
const listOf = (s: Record<string, Sheet>) => (s === cS ? cL : ((cS = s), (cL = ordered(s))))
let cL2: any, cT2: any, cSn: Record<string, Snap> = {}
const snapOf = (l: Sheet[], t: Thresholds) => (l === cL2 && t === cT2 ? cSn : ((cL2 = l), (cT2 = t), (cSn = snapshot(l, t))))

export const useList = () => { const s = useData(x => x.sheets); return useMemo(() => listOf(s), [s]) }
export const useSnap = () => { const l = useList(), t = useData(x => x.thresholds); return useMemo(() => snapOf(l, t), [l, t]) }
export const useAlerts = () => { const l = useList(), sn = useSnap(), t = useData(x => x.thresholds), acks = useData(x => x.acks); return useMemo(() => alertsOf(l, sn, t).map(a => ({ ...a, ack: acks[a.id] })), [l, sn, t, acks]) }
export const useKpis = () => { const l = useList(), sn = useSnap(), t = useData(x => x.thresholds); return useMemo(() => kpisOf(l, sn, t), [l, sn, t]) }
export const useSlots = (n = 12) => { const s = useData(x => x.sheets), t = useData(x => x.thresholds), rps = useData(x => x.settings.rps); return useMemo(() => slots(s, t, rps, n), [s, t, rps, n, Math.floor(Date.now() / 60000)]) }

import { missingForShift, chemDays } from './derive'
import { currentShift, prevShift, shiftStartMs, type Shift } from '../lib/time'
import type { AssetX } from './schema'

export interface Issues {
  missedRounds: ReturnType<typeof slots>
  missingByShift: { date: string; shift: Shift; assets: AssetX[]; whole: boolean }[]
  chemLow: ReturnType<typeof chemDays>
}
export function useIssues(): Issues {
  const list = useList(), sheets = useData(x => x.sheets), th = useData(x => x.thresholds), rps = useData(x => x.settings.rps), tankL = useData(x => x.settings.tankL)
  const snap = useSnap()
  return useMemo(() => {
    const missedRounds = slots(sheets, th, rps, 12).filter(s => s.state === 'missing')
    const missingByShift: Issues['missingByShift'] = []
    let p = prevShift(...(Object.values(currentShift()) as [string, Shift]))
    for (let i = 0; i < 3; i++) {
      const anyData = list.some(s => s.date === p.date && s.shift === p.shift)
      const assets = missingForShift(list, p.date, p.shift)
      // only report shifts that fall after the first logged shift (do not flag history before logging started)
      if (list.length && shiftStartMs(p.date, p.shift) + 8 * 3600_000 > list[0].t) {
        if (assets.length) missingByShift.push({ date: p.date, shift: p.shift, assets, whole: !anyData })
      }
      p = prevShift(p.date, p.shift)
    }
    const chemLow = chemDays(snap, tankL).filter(c => (c.days != null && c.days < 5) || (c.lvl != null && c.lvl < 30))
    return { missedRounds, missingByShift, chemLow }
  }, [list, sheets, th, rps, tankL, snap, Math.floor(Date.now() / 60000)])
}
