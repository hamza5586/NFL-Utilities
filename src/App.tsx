import { useEffect } from 'react'
import { Capacitor } from '@capacitor/core'
import { useData } from './data/store'
import { useNav } from './ui/nav'
import { Sidebar, Topbar, Banners, Toaster, BottomNav } from './ui/Shell'
import Dashboard from './views/Dashboard'
import Logsheet from './views/Logsheet'
import Diagram from './views/Diagram'
import Equipment from './views/Equipment'
import Overview from './views/Overview'
import Consumption from './views/Consumption'
import AssetPage from './views/AssetPage'
import Trends from './views/Trends'
import Alerts from './views/Alerts'
import Maintenance from './views/Maintenance'
import Records from './views/Records'
import SettingsView from './views/Settings'
import MobileApp, { useIsPhone } from './mobile/MobileApp'

const VIEWS = { dashboard: Dashboard, asset: AssetPage, overview: Overview, consumption: Consumption, logsheet: Logsheet, diagram: Diagram, equipment: Equipment, trends: Trends, alerts: Alerts, maintenance: Maintenance, records: Records, settings: SettingsView }

export default function App() {
  const ready = useData(s => s.ready)
  const init = useData(s => s.init)
  const view = useNav(s => s.view)
  const zoom = useData(s => s.settings.zoom)
  const phone = useIsPhone()
  useEffect(() => { init() }, [init])
  useEffect(() => { document.documentElement.style.setProperty('--z', String(zoom || 0.8)) }, [zoom])
  /* Android back button: go to Home first, then leave the app */
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    let off: (() => void) | undefined
    import('@capacitor/app').then(({ App: A }) => A.addListener('backButton', () => { const n = useNav.getState(); if (n.view !== 'dashboard') n.go('dashboard'); else A.exitApp() }).then(h => { off = () => h.remove() }))
    return () => off?.()
  }, [])
  if (!ready) return <div className="h-dvh grid place-items-center text-fg3">Loading your data…</div>
  if (phone) return <MobileApp />
  const V = VIEWS[view]
  return (
    <div className="app-shell flex gap-4 p-4 max-md:p-2 max-md:gap-0 overflow-hidden">
      <Sidebar />
      <div className="flex-1 min-w-0 flex flex-col rounded-[28px] max-md:rounded-[18px] overflow-hidden">
        <Topbar />
        <Banners />
        <main className="app-main flex-1 overflow-y-auto pr-1">
          <div key={view} className="rise max-w-[1700px] mx-auto px-2 pb-6 max-md:pb-28 pt-1 max-md:px-0"><V /></div>
        </main>
      </div>
      <Toaster />
      <BottomNav />
    </div>
  )
}
