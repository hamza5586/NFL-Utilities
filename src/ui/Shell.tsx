import { useState } from 'react'
import { Ellipsis, X } from 'lucide-react'
import { LayoutDashboard, ClipboardPen, Workflow, Cpu, TrendingUp, BellRing, Wrench, Archive, Settings, Sun, Moon, CheckCircle2, TriangleAlert, Info, ShieldAlert, DatabaseBackup, FlaskConical, ChartNoAxesCombined, Gauge } from 'lucide-react'
import { useData } from '../data/store'
import { useAlerts } from '../data/hooks'
import { useNav, useNow, type View } from './nav'
import { cx, Btn } from './kit'
import { currentShift, roundOf, SHIFT_LABEL, fmtTime, fmtDay } from '../lib/time'

const NAV: { group: string; items: { v: View; label: string; icon: typeof Cpu }[] }[] = [
  { group: 'Daily work', items: [{ v: 'dashboard', label: 'Dashboard', icon: LayoutDashboard }, { v: 'overview', label: 'Overview', icon: ChartNoAxesCombined }, { v: 'consumption', label: 'Consumption', icon: Gauge }, { v: 'logsheet', label: 'Logsheet (Enter Data)', icon: ClipboardPen }, { v: 'diagram', label: 'Plant Diagram', icon: Workflow }, { v: 'equipment', label: 'Equipment', icon: Cpu }] },
  { group: 'Review', items: [{ v: 'trends', label: 'Trends', icon: TrendingUp }, { v: 'alerts', label: 'Alerts', icon: BellRing }, { v: 'maintenance', label: 'Maintenance', icon: Wrench }] },
  { group: 'Data', items: [{ v: 'records', label: 'Records & Reports', icon: Archive }, { v: 'settings', label: 'Settings & Backup', icon: Settings }] },
]
export const TITLES: Record<View, string> = { dashboard: 'Dashboard', overview: 'Overview', consumption: 'Consumption', asset: 'Equipment dashboard', logsheet: 'Logsheet', diagram: 'Plant Diagram', equipment: 'Equipment', trends: 'Trends', alerts: 'Alerts', maintenance: 'Maintenance', records: 'Records & Reports', settings: 'Settings & Backup' }

export function Sidebar() {
  const { view, go, logNow } = useNav()
  const alerts = useAlerts().filter(a => !a.ack).length
  const { operator, role, rps } = useData(s => s.settings)
  const now = useNow(), cs = currentShift(now), rd = roundOf(now, rps)
  return (
    <aside className="side-card no-print max-md:hidden w-[84px] xl:w-[264px] shrink-0 flex flex-col text-[14px] p-3 xl:p-4" style={{ background: 'var(--side)', color: 'var(--side-text)' }}>
      <div className="flex items-center gap-3 px-1 pt-1 pb-3">
        <div className="size-[46px] rounded-[15px] grid place-items-center shrink-0 font-extrabold text-white text-[14px] tracking-tight" style={{ background: 'var(--brand)', boxShadow: '0 8px 18px -6px rgba(18,160,127,.6)' }}>NFL</div>
        <div className="hidden xl:block min-w-0"><p className="text-[18px] font-extrabold leading-tight" style={{ color: 'var(--text)' }}>NFL Utilities</p><p className="text-[10.5px] tracking-[.22em] uppercase" style={{ color: 'var(--side-dim)' }}>National Foods</p></div>
      </div>
      <div className="hidden xl:flex flex-col gap-2 mb-3">
        <button onClick={() => go('settings')} title="Change in Settings" className="pill pill-lav !h-[36px] !px-3.5 !text-[13px] justify-start truncate"><span className="truncate">{operator}</span><span className="opacity-60 text-[11.5px] font-medium">· {role}</span></button>
        <div className="pill pill-mint !h-[36px] !px-3.5 !text-[13px] justify-start cursor-default hover:!translate-y-0">Shift {cs.shift} · Round {rd}</div>
      </div>
      <nav className="flex-1 overflow-y-auto -mx-1 px-1 space-y-4">
        {NAV.map(g => (
          <div key={g.group}>
            <p className="hidden xl:block px-3 pb-1.5 text-[10.5px] font-bold uppercase tracking-[.14em]" style={{ color: 'var(--side-dim)' }}>{g.group}</p>
            <ul className="space-y-1">
              {g.items.map(it => {
                const on = view === it.v || (it.v === 'dashboard' && view === 'asset'), Icon = it.icon
                return (
                  <li key={it.v}>
                    <button onClick={() => go(it.v)} title={it.label} aria-current={on ? 'page' : undefined} className={cx('nav-btn w-full flex items-center gap-3 h-[46px] px-3.5 rounded-[14px] cursor-pointer text-left justify-center xl:justify-start', on ? 'nav-on font-semibold' : 'font-medium')}>
                      <Icon size={19} strokeWidth={1.9} className="shrink-0" />
                      <span className="hidden xl:block flex-1 truncate">{it.label}</span>
                      {it.v === 'alerts' && alerts > 0 && <span className="hidden xl:grid place-items-center min-w-[22px] h-[20px] px-1.5 rounded-full text-[11px] font-bold text-white" style={{ background: 'var(--alarm)' }}>{alerts}</span>}
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="pt-3 space-y-2">
        <button onClick={() => logNow()} className="btn btn-primary btn-lg w-full !rounded-[16px]"><ClipboardPen size={17} /><span className="hidden xl:inline">Enter readings</span></button>
        <button onClick={() => go('settings')} className="btn btn-outline w-full !rounded-[16px] !h-[44px] hidden xl:inline-flex"><Settings size={15} />Settings &amp; backup</button>
        <p className="hidden xl:block text-center text-[11.5px]" style={{ color: 'var(--side-dim)' }}>v2.0</p>
      </div>
    </aside>
  )
}

export function Topbar() {
  const now = useNow()
  const { view } = useNav()
  const { theme, rps } = useData(s => s.settings)
  const setSettings = useData(s => s.setSettings)
  const alerts = useAlerts().filter(a => !a.ack).length
  const go = useNav(s => s.go)
  const sampleOn = useData(s => Object.values(s.sheets).some(x => x.sample))
  const { loadSample, clearSample, toast } = useData()
  const demo = () => { if (sampleOn) { const n = clearSample(); toast({ title: 'Demo data cleared', body: `${n} demo logsheets removed`, tone: 'ok' }) } else { const n = loadSample(); toast({ title: 'Demo data added', body: `${n} demo logsheets (fake values) added so you can see how it looks`, tone: 'ok' }) } }
  const cs = currentShift(now), rd = roundOf(now, rps)
  return (
    <header className="no-print shrink-0 flex flex-wrap items-center gap-3 px-2 pt-1 pb-4 max-md:gap-2 max-md:pb-2 max-md:flex-nowrap">
      <div className="min-w-0 mr-auto max-md:flex-1">
        <h1 className="text-[28px] max-md:text-[21px] font-extrabold tracking-tight leading-tight truncate" style={{ color: 'var(--text)' }}>{TITLES[view]}</h1>
        <p className="text-[13px] text-fg3 truncate max-md:text-[12px]">{fmtDay(cs.date)}<span className="max-md:hidden"> · {SHIFT_LABEL[cs.shift]}</span></p>
      </div>
      <button onClick={demo} className="pill pill-mint !h-[46px] !px-5 max-md:!hidden" title="Fake sample values to see how the software looks"><FlaskConical size={17} />{sampleOn ? 'Clear demo data' : 'Add demo data'}</button>
      <div className="pill pill-sun cursor-default hover:!translate-y-0 !h-[46px] !px-5 max-md:!h-[34px] max-md:!px-3 max-md:!text-[12px] shrink-0"><span className="num font-bold text-[15px] max-md:!hidden">{fmtTime(now)}</span><span className="w-px h-4 bg-current opacity-30 max-md:!hidden" />Shift {cs.shift} · R{rd}</div>
      <button onClick={() => go('alerts')} className="pill pill-lav !h-[46px] !px-4 max-md:!hidden" aria-label={`${alerts} open alerts`} title="Alerts"><BellRing size={18} />{alerts > 0 ? alerts : ''}</button>
      <button onClick={() => setSettings({ theme: theme === 'dark' ? 'light' : 'dark' })} className="pill pill-lav !h-[46px] !px-4 max-md:!h-[34px] max-md:!px-3 shrink-0" aria-label="Toggle light / dark" title="Light / dark">{theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button>
    </header>
  )
}

export function Banners() {
  const sampleOn = useData(s => Object.values(s.sheets).some(x => x.sample))
  const real = useData(s => Object.values(s.sheets).some(x => !x.sample))
  const { persistError, lastBackup, clearSample, toast } = useData()
  const go = useNav(s => s.go)
  const stale = real && !sampleOn && (!lastBackup || Date.now() - lastBackup > 7 * 86400_000)
  return (
    <div className="no-print space-y-2 mb-3 px-2 max-md:mb-2">
      {sampleOn && (
        <div className="flex flex-wrap items-center gap-3 px-5 py-2.5 max-md:px-3.5 max-md:py-2 text-[13px] rounded-2xl" style={{ background: 'var(--warn-soft)', color: 'var(--text)' }}>
          <Info size={16} style={{ color: 'var(--warn)' }} />
          <span className="flex-1 min-w-[200px]"><b>Sample data is loaded</b><span className="max-md:hidden"> so you can see how everything looks. These values are not real.</span></span>
          <Btn tone="primary" size="sm" onClick={() => { const n = clearSample(); toast({ title: 'Sample data cleared', body: `${n} sample logsheets removed. Start entering real readings.`, tone: 'ok' }); useNav.getState().logNow() }}>Clear sample &amp; start my data</Btn>
        </div>
      )}
      {persistError && (
        <div className="flex items-center gap-3 px-5 py-2.5 text-[13px] rounded-2xl" style={{ background: 'var(--alarm-soft)' }}><ShieldAlert size={16} style={{ color: 'var(--alarm)' }} /><span><b>Saving is not working in this browser.</b> Data will be lost when the window closes. Open the app with the provided launcher, and download a backup often.</span></div>
      )}
      {stale && (
        <div className="flex items-center gap-3 px-5 py-2.5 text-[13px] rounded-2xl" style={{ background: 'var(--info-soft)' }}><DatabaseBackup size={16} style={{ color: 'var(--info)' }} /><span className="flex-1">{lastBackup ? 'Last backup was more than 7 days ago.' : 'You have not taken a backup yet.'} Download one so your records are safe.</span><Btn size="sm" onClick={() => go('settings')}>Go to backup</Btn></div>
      )}
    </div>
  )
}

const TONE = { ok: CheckCircle2, warn: TriangleAlert, alarm: ShieldAlert, info: Info }
export function Toaster() {
  const { toasts, dismiss } = useData()
  return (
    <div className="no-print fixed bottom-5 right-5 max-md:bottom-[88px] max-md:right-3 z-[120] flex flex-col gap-2 w-[360px] max-w-[92vw]">
      {toasts.map(t => { const I = TONE[t.tone]; return (
        <div key={t.id} className="pop card flex gap-3 px-4 py-3 cursor-pointer" style={{ boxShadow: 'var(--shadow-pop)' }} onClick={() => dismiss(t.id)}>
          <I size={19} className="shrink-0 mt-0.5" style={{ color: `var(--${t.tone})` }} />
          <div className="min-w-0"><p className="text-[14px] font-semibold">{t.title}</p>{t.body && <p className="text-[12.5px] text-fg2 mt-0.5">{t.body}</p>}</div>
        </div>
      ) })}
    </div>
  )
}


/* ── phone: bottom bar + "More" sheet (the side menu is hidden on small screens) ── */
const BAR: { v: View; label: string; icon: typeof Cpu }[] = [{ v: 'dashboard', label: 'Home', icon: LayoutDashboard }, { v: 'logsheet', label: 'Logsheet', icon: ClipboardPen }, { v: 'consumption', label: 'Consumption', icon: Gauge }, { v: 'alerts', label: 'Alerts', icon: BellRing }]
export function BottomNav() {
  const { view, go } = useNav()
  const [more, setMore] = useState(false)
  const alerts = useAlerts().filter(a => !a.ack).length
  const { theme } = useData(s => s.settings), setSettings = useData(s => s.setSettings)
  const sampleOn = useData(s => Object.values(s.sheets).some(x => x.sample))
  const { loadSample, clearSample, toast } = useData()
  const inBar = BAR.some(b => b.v === view || (b.v === 'dashboard' && view === 'asset'))
  const demo = () => { if (sampleOn) { const n = clearSample(); toast({ title: 'Demo data cleared', body: `${n} demo logsheets removed`, tone: 'ok' }) } else { const n = loadSample(); toast({ title: 'Demo data added', body: `${n} demo logsheets added`, tone: 'ok' }) } setMore(false) }
  const rest = NAV.flatMap(g => g.items).filter(i => !BAR.some(b => b.v === i.v))
  return (
    <div className="md:hidden no-print">
      {more && <div className="fixed inset-0 z-[110]" style={{ background: 'rgba(15,23,42,.45)' }} onClick={() => setMore(false)}>
        <div className="absolute inset-x-0 bottom-0 rounded-t-[28px] p-4 pb-[calc(env(safe-area-inset-bottom)+16px)] max-h-[82dvh] overflow-y-auto" style={{ background: 'var(--surface-1)' }} onClick={e => e.stopPropagation()}>
          <div className="flex items-center justify-between mb-3"><p className="text-[17px] font-extrabold">More</p><button onClick={() => setMore(false)} className="size-10 grid place-items-center rounded-full" style={{ background: 'var(--surface-2)' }} aria-label="Close"><X size={18} /></button></div>
          <div className="grid grid-cols-3 gap-2.5">
            {rest.map(it => { const I = it.icon, on = view === it.v; return (
              <button key={it.v} onClick={() => { go(it.v); setMore(false) }} className={cx('rounded-2xl py-3.5 px-1 flex flex-col items-center gap-1.5 text-[12px] font-semibold text-center', on ? 'nav-on' : '')} style={on ? undefined : { background: 'var(--surface-2)', color: 'var(--text-2)' }}><I size={22} strokeWidth={1.9} /><span className="leading-tight">{it.label.replace(' (Enter Data)', '').replace(' & Backup', '')}</span></button>) })}
          </div>
          <div className="grid grid-cols-2 gap-2.5 mt-3">
            <button onClick={() => setSettings({ theme: theme === 'dark' ? 'light' : 'dark' })} className="btn btn-outline">{theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}{theme === 'dark' ? 'Light mode' : 'Dark mode'}</button>
            <button onClick={demo} className="btn btn-outline"><FlaskConical size={16} />{sampleOn ? 'Clear demo data' : 'Add demo data'}</button>
          </div>
        </div>
      </div>}
      <nav className="fixed inset-x-0 bottom-0 z-[100] flex items-stretch px-2 pt-1.5 pb-[calc(env(safe-area-inset-bottom)+6px)]" style={{ background: 'var(--surface-1)', boxShadow: '0 -6px 24px -10px rgba(60,50,120,.35)' }}>
        {[...BAR, { v: 'more' as const, label: 'More', icon: Ellipsis }].map(b => { const I = b.icon, on = b.v === 'more' ? (!inBar || more) : (view === b.v || (b.v === 'dashboard' && view === 'asset')) && !more
          return (
            <button key={b.v} onClick={() => (b.v === 'more' ? setMore(m => !m) : (setMore(false), go(b.v)))} aria-current={on ? 'page' : undefined} className="flex-1 flex flex-col items-center gap-0.5 py-1.5 relative" style={{ color: on ? 'var(--primary)' : 'var(--text-3)' }}>
              <span className="h-[30px] w-[54px] rounded-full grid place-items-center" style={on ? { background: 'var(--primary-soft)' } : undefined}><I size={21} strokeWidth={on ? 2.2 : 1.9} /></span>
              <span className="text-[11px] font-semibold">{b.label}</span>
              {b.v === 'alerts' && alerts > 0 && <span className="absolute top-0.5 right-[22%] min-w-[18px] h-[18px] px-1 rounded-full grid place-items-center text-[10.5px] font-bold text-white" style={{ background: 'var(--alarm)' }}>{alerts}</span>}
            </button>) })}
      </nav>
    </div>
  )
}
