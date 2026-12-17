import { useState } from 'react'
import { ClipboardPen, Clock3, TrendingUp, ArrowUpRight, ChevronRight } from 'lucide-react'
import { AREAS, ASSET, AREA_OF, primaryField } from '../data/schema'
import { useData } from '../data/store'
import { useAlerts, useSnap } from '../data/hooks'
import { sheetProgress, withThr, check, type Snap } from '../data/derive'
import { useNav, useNow } from '../ui/nav'
import { Ring, cx, fmt } from '../ui/kit'
import { AREA_ICON } from '../ui/icons'
import { currentShift, roundOf, shiftKey, SHIFT_LABEL, fmtTime, ago } from '../lib/time'

type SF = 'all' | 'run' | 'standby' | 'down' | 'nodata'
const kind = (s: Snap): SF => (s.status === 'nodata' ? 'nodata' : s.status === 'breakdown' ? 'down' : s.idle ? 'standby' : 'run')
const BADGE: Record<SF, { t: string; bg: string; c: string }> = {
  all: { t: '', bg: '', c: '' },
  run: { t: 'Running', bg: 'var(--ok-soft)', c: 'var(--ok)' },
  standby: { t: 'Standby', bg: 'var(--idle-soft)', c: 'var(--text-2)' },
  down: { t: 'Breakdown', bg: 'var(--alarm-soft)', c: 'var(--alarm)' },
  nodata: { t: 'No data', bg: 'var(--surface-3)', c: 'var(--text-3)' },
}

function keyText(s: Snap) {
  const p = primaryField(s.id)
  if (s.status === 'nodata' || !p) return { v: '—', u: '', c: 'var(--text-3)', l: p?.label ?? '' }
  if (s.idle && p.f.op) return { v: s.status === 'breakdown' ? 'Breakdown' : 'Standby', u: '', c: 'var(--text-3)', l: p.label, small: true }
  const r = s.readings[p.f.key]; if (!r) return { v: '—', u: '', c: 'var(--text-3)', l: p.label }
  const fl = s.flags.find(x => x.f.key === p.f.key)
  const v = typeof r.v === 'number' ? fmt(r.v, p.f.d ?? 1) : typeof r.v === 'boolean' ? (r.v ? 'Yes' : 'No') : String(r.v)
  return { v, u: p.f.unit ?? '', c: fl ? (fl.c === 'range' ? 'var(--alarm)' : 'var(--warn)') : 'var(--text)', l: p.label }
}

function Card({ s, n }: { s: Snap; n: number }) {
  const { openAsset, openLog, showTrend } = useNav()
  const th = useData(d => d.thresholds)
  const k = keyText(s), b = BADGE[kind(s)], a = s.asset
  const segs = a.fields.filter(f => !f.monotonic && f.type !== 'select').slice(0, 8).map(f0 => {
    const f = withThr(th, a.id, f0), r = s.readings[f.key]
    if (!r || (s.idle && f.op)) return 'var(--surface-3)'
    const c = check(f, r.v as any, undefined, s.idle)
    return c === 'range' ? 'var(--alarm)' : c === 'target' ? 'var(--warn)' : 'var(--ok)'
  })
  const stop = (fn: () => void) => (e: React.MouseEvent) => { e.stopPropagation(); fn() }
  return (
    <div onClick={() => openAsset(s.id)} className="card p-4 cursor-pointer transition-all hover:-translate-y-0.5 hover:shadow-xl flex flex-col" style={s.status === 'alarm' ? { boxShadow: '0 0 0 2px var(--alarm), var(--shadow)' } : undefined}>
      <div className="flex items-center justify-between">
        <span className="text-[13px] font-bold text-fg3">#{n}</span>
        <span className="rounded-full px-3 h-[24px] inline-flex items-center text-[12px] font-bold" style={{ background: b.bg, color: b.c }}>{b.t}</span>
      </div>
      <div className="rounded-[16px] mt-3 px-4 py-3.5 flex items-center gap-3" style={{ background: 'var(--surface-2)' }}>
        <div className="min-w-0 flex-1">
          <p className="num leading-none"><span className={cx('font-bold', k.small ? 'text-[20px]' : 'text-[32px]')} style={{ color: k.c }}>{k.v}</span> <span className="text-[13px] text-fg3">{k.u}</span></p>
          <p className="text-[12px] text-fg3 mt-1.5">{k.l}</p>
        </div>
      </div>
      <p className="text-[16px] font-bold leading-snug mt-3 truncate">{a.name}</p>
      <p className="text-[12.5px] text-fg3 mt-0.5 truncate">{AREA_OF[a.area].name}{a.sub ? ` · ${a.sub}` : ''}</p>
      <p className="text-[12.5px] text-fg3 mt-2">{s.last ? `${s.operator ?? ''} · ${ago(s.last)}` : 'Not logged yet'}</p>
      <div className="flex gap-1.5 mt-2.5">{segs.map((c, i) => <span key={i} className="h-[7px] flex-1 rounded-full" style={{ background: c }} />)}</div>
      <div className="grid grid-cols-3 gap-2 mt-3.5">
        <button onClick={stop(() => openAsset(s.id))} className="btn !h-[34px] !text-[12.5px] !rounded-[10px] text-white" style={{ background: 'linear-gradient(135deg,#26c291,#12a07f)' }}><ArrowUpRight size={14} />Open</button>
        <button onClick={stop(() => openLog({ area: a.area }))} className="btn !h-[34px] !text-[12.5px] !rounded-[10px] pill-lav"><ClipboardPen size={13} />Enter</button>
        <button onClick={stop(() => showTrend(a.id, primaryField(a.id)?.f.key ?? a.fields[0].key, a.area))} className="btn !h-[34px] !text-[12.5px] !rounded-[10px] pill-lav"><TrendingUp size={13} />Trend</button>
      </div>
    </div>
  )
}

export default function Dashboard() {
  const now = useNow()
  const snap = useSnap(), alerts = useAlerts()
  const { sheets, thresholds, settings } = useData()
  const { logNow, go } = useNav()
  const cs = currentShift(now), rd = roundOf(now, settings.rps)
  const sheet = sheets[shiftKey(cs.date, cs.shift, rd)]
  const prog = sheetProgress(sheet, thresholds)
  const started = !!sheet && prog.filled > 0
  const all = Object.values(snap)
  const cnt: Record<SF, number> = { all: all.length, run: 0, standby: 0, down: 0, nodata: 0 }
  all.forEach(s => cnt[kind(s)]++)
  const open = alerts.filter(a => !a.ack).length
  const lastAt = Math.max(0, ...all.map(s => s.last ?? 0))
  const [sf, setSf] = useState<SF>('all'), [af, setAf] = useState('all')
  const idx: Record<string, number> = {}; all.forEach((s, i) => { idx[s.id] = i + 1 })
  const list = all.filter(s => (sf === 'all' || kind(s) === sf) && (af === 'all' || s.area === af))

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[340px_1fr] gap-5 items-start">
      {/* LEFT: this round, area by area */}
      <div className="card p-5 xl:sticky xl:top-0">
        <div className="flex items-center gap-3">
          <span className="size-10 rounded-full grid place-items-center text-[17px] font-extrabold" style={{ background: '#fbbf24', color: '#fff' }}>{cs.shift}</span>
          <div><p className="text-[15px] font-extrabold tracking-wide uppercase">This round</p><p className="text-[12.5px] text-fg3">Shift {cs.shift} · Round {rd} · {SHIFT_LABEL[cs.shift]}</p></div>
        </div>
        <div className="flex items-center gap-4 mt-4 p-3.5 rounded-[18px]" style={{ background: 'var(--surface-2)' }}>
          <div className="relative"><Ring pct={prog.pct} size={64} stroke={7} color={prog.pct >= 0.97 ? 'var(--ok)' : 'var(--primary)'} /><span className="absolute inset-0 grid place-items-center num text-[14px] font-bold">{Math.round(prog.pct * 100)}%</span></div>
          <div className="min-w-0"><p className="text-[14px] font-bold">{started ? (prog.missing > 0 ? `${prog.missing} readings left` : 'All entered') : 'Not started'}</p><p className="text-[12px] text-fg3">{prog.filled} of {prog.total} entered</p></div>
        </div>
        <button onClick={() => logNow()} className="btn btn-primary btn-lg w-full mt-3 !rounded-[16px]"><ClipboardPen size={17} />{started ? 'Continue entering' : 'Start this round'}</button>

        <p className="label mt-5 mb-2">Areas</p>
        <ul className="space-y-1">
          {AREAS.map(ar => { const p = sheetProgress(sheet, thresholds, ar.id), Icon = AREA_ICON[ar.id], done = p.pct >= 0.97
            return (
              <li key={ar.id}><button onClick={() => logNow(ar.id)} className="w-full flex items-center gap-3 h-[42px] px-2 rounded-[12px] cursor-pointer hover:bg-s2 text-left">
                <span className="size-7 rounded-full grid place-items-center shrink-0 text-white text-[12px] font-bold" style={{ background: done ? 'var(--ok)' : p.filled ? 'var(--primary)' : 'var(--surface-3)', color: done || p.filled ? '#fff' : 'var(--text-3)' }}>{Icon ? <Icon size={14} /> : ''}</span>
                <span className="flex-1 text-[13.5px] font-medium truncate">{ar.name}</span>
                <span className="num text-[12px] text-fg3">{Math.round(p.pct * 100)}%</span><ChevronRight size={14} className="text-fg3" />
              </button></li>
            ) })}
        </ul>
      </div>

      {/* RIGHT: equipment cards */}
      <div className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="pill pill-sun cursor-default hover:!translate-y-0 !h-[46px] !px-5">Running {cnt.run} · Standby {cnt.standby}</div>
          <button onClick={() => go('alerts')} className="pill pill-lav !h-[46px] !px-5">Alerts {open}</button>
          <p className="ml-auto text-[12.5px] text-fg3 flex items-center gap-1.5"><Clock3 size={14} />{lastAt ? `Last entry ${fmtTime(lastAt)} · ${ago(lastAt)}` : 'Nothing entered yet'}</p>
        </div>
        <div className="pillbar">{([['all', 'All'], ['run', 'Running'], ['standby', 'Standby'], ['down', 'Breakdown'], ['nodata', 'No data']] as [SF, string][]).map(([v, l]) => <button key={v} onClick={() => setSf(v)} className={cx('pill', sf === v && 'pill-on')}>{l}<span className="pill-count">{cnt[v]}</span></button>)}</div>
        <div className="pillbar"><button onClick={() => setAf('all')} className={cx('pill !h-[34px] !text-[12.5px]', af === 'all' && 'pill-on')}>All areas</button>{AREAS.map(ar => <button key={ar.id} onClick={() => setAf(ar.id)} className={cx('pill !h-[34px] !text-[12.5px]', af === ar.id && 'pill-on')}>{ar.name}</button>)}</div>
        <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(250px,1fr))' }}>{list.map(s => <Card key={s.id} s={s} n={idx[s.id]} />)}</div>
        {!list.length && <p className="text-center text-fg3 py-12">No equipment matches this filter.</p>}
      </div>
    </div>
  )
}
