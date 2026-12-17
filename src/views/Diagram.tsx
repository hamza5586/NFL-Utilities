import { useState, type ReactNode } from 'react'
import { useSnap } from '../data/hooks'
import { num, type Snap } from '../data/derive'
import { useNav } from '../ui/nav'
import { Card, Chip, PageHead, Segmented, fmt } from '../ui/kit'
import { ago, fmtTime } from '../lib/time'

type M = Record<string, Snap>
type Tab = 'chw' | 'air' | 'steam' | 'water'

/* ───── helpers ───── */
const isOn = (s?: Snap) => !!s && s.status !== 'nodata' && !s.idle && s.status !== 'breakdown'
const edge = (s?: Snap) => (!s || s.status === 'nodata' ? 'var(--idle)' : s.status === 'alarm' || s.status === 'breakdown' ? 'var(--alarm)' : s.status === 'warn' ? 'var(--warn)' : s.status === 'standby' ? 'var(--idle)' : 'var(--ok)')
function rd(s: Snap | undefined, key: string): { t: string; c?: string } {
  const f = s?.asset.fields.find(x => x.key === key), r = s?.readings[key]
  if (!s || !f || !r || (s.idle && f.op)) return { t: '—' }
  const v = r.v
  const t = typeof v === 'number' ? `${fmt(v, f.d ?? 1)}${f.unit ? ' ' + f.unit : ''}` : typeof v === 'boolean' ? (v ? 'On' : 'Off') : String(v)
  const fl = s.flags.find(x => x.f.key === key)
  return { t, c: fl ? (fl.c === 'range' ? 'var(--alarm)' : 'var(--warn)') : undefined }
}
const avg = (m: M, ids: string[], k: string) => { const v = ids.map(i => m[i]).filter(isOn).map(s => num(s, k)).filter((x): x is number => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null }

function Pipe({ d, c, on = true, w = 3, dash }: { d: string; c: string; on?: boolean; w?: number; dash?: boolean }) {
  return (
    <g>
      <path d={d} fill="none" stroke="var(--line-strong)" strokeWidth={w + 3} strokeLinejoin="round" />
      <path d={d} fill="none" stroke={c} strokeOpacity={on ? 0.4 : 0.15} strokeWidth={w} strokeLinejoin="round" strokeDasharray={dash ? '5 5' : undefined} />
      {on && !dash && <path d={d} fill="none" stroke={c} strokeWidth={w} strokeLinecap="round" className="flow" />}
    </g>
  )
}
function Tag({ x, y, text, c }: { x: number; y: number; text: string; c?: string }) {
  const w = text.length * 6.9 + 16
  return <g><rect x={x} y={y - 13} width={w} height={22} rx={11} fill="var(--surface-1)" stroke={c ?? 'var(--line-strong)'} /><text x={x + w / 2} y={y + 2} textAnchor="middle" fontSize={11.5} fontFamily="var(--font-mono)" fontWeight={600} fill={c ?? 'var(--text)'}>{text}</text></g>
}
const PILL: Record<string, string> = { ok: 'RUNNING', warn: 'RUNNING', alarm: 'RUNNING', standby: 'STANDBY', breakdown: 'BREAKDOWN', nodata: 'NO DATA' }

function Node({ s, x, y, w, h, title, sub, pill = true, children, idleText }: { s?: Snap; x: number; y: number; w: number; h: number; title: string; sub?: string; pill?: boolean; children?: ReactNode; idleText?: string }) {
  const open = useNav(n => n.openAsset)
  if (!s) return null
  const c = edge(s), muted = s.status === 'nodata' || s.status === 'standby'
  return (
    <g className="equip" transform={`translate(${x},${y})`} tabIndex={0} role="button" aria-label={`${s.asset.name}, ${PILL[s.status]}`} onClick={() => open(s.id)} onKeyDown={e => e.key === 'Enter' && open(s.id)}>
      <title>{s.last ? `${s.asset.name} — last logged ${fmtTime(s.last)} (${ago(s.last)})${s.operator ? ' by ' + s.operator : ''}` : `${s.asset.name} — no readings yet`}</title>
      <rect width={w} height={h} rx={14} fill="var(--surface-1)" stroke={c} strokeWidth={s.status === 'ok' ? 1.6 : 2.2} strokeDasharray={s.status === 'nodata' ? '6 4' : undefined} />
      <circle cx={17} cy={21} r={5} fill={s.status === 'nodata' ? 'none' : c} stroke={c} strokeWidth={1.5} />
      <text x={29} y={25} fontSize={14} fontWeight={700} fill="var(--text)">{title}</text>
      {sub && <text x={29} y={40} fontSize={11} fill="var(--text-3)">{sub}</text>}
      {pill && w >= 190 && <text x={w - 12} y={24} textAnchor="end" fontSize={9.5} fontWeight={700} letterSpacing=".08em" fill={s.status === 'ok' ? 'var(--ok)' : c}>{PILL[s.status]}</text>}
      {muted || s.status === 'breakdown' ? <text x={w / 2} y={h / 2 + 20} textAnchor="middle" fontSize={13} fill={s.status === 'breakdown' ? 'var(--alarm)' : 'var(--text-3)'} fontWeight={s.status === 'breakdown' ? 700 : 400}>{s.status === 'nodata' ? 'No readings yet' : (idleText ?? (s.status === 'breakdown' ? 'Breakdown' : 'Standby'))}</text> : children}
    </g>
  )
}
function Rows({ s, items, y, w }: { s?: Snap; items: [string, string][]; y: number; w: number }) {
  return <g>{items.map(([k, l], i) => { const r = rd(s, k); return <g key={k} transform={`translate(0,${y + i * 18})`}><text x={14} fontSize={11.5} fill="var(--text-3)">{l}</text><text x={w - 14} textAnchor="end" fontSize={12.5} fontFamily="var(--font-mono)" fontWeight={600} fill={r.c ?? 'var(--text)'}>{r.t}</text></g> })}</g>
}
const Impeller = ({ on, cx, cy, r = 14 }: { on: boolean; cx: number; cy: number; r?: number }) => (
  <g transform={`translate(${cx},${cy})`}><circle r={r} fill="var(--surface-2)" stroke="var(--text-3)" /><g className={on ? 'spin' : ''} style={{ ['--spin-speed' as any]: '1.1s' }}><path d={`M0,${-r + 3} L${r - 5},${r - 6} L${-r + 5},${r - 6} Z`} fill={on ? 'var(--primary)' : 'var(--text-3)'} /></g></g>
)
function PumpNode({ s, x, y, w = 150 }: { s?: Snap; x: number; y: number; w?: number }) {
  const open = useNav(n => n.openAsset)
  if (!s) return null
  const on = isOn(s), c = edge(s)
  const a = rd(s, 'disP'), b = rd(s, 'amp')
  return (
    <g className="equip" transform={`translate(${x},${y})`} tabIndex={0} role="button" aria-label={s.asset.name} onClick={() => open(s.id)} onKeyDown={e => e.key === 'Enter' && open(s.id)}>
      <title>{s.last ? `${s.asset.name} — last logged ${fmtTime(s.last)}` : `${s.asset.name} — no readings yet`}</title>
      <rect width={w} height={58} rx={12} fill="var(--surface-1)" stroke={c} strokeWidth={s.status === 'ok' ? 1.5 : 2.2} strokeDasharray={s.status === 'nodata' ? '6 4' : undefined} />
      <Impeller on={on} cx={28} cy={29} r={15} />
      <text x={52} y={24} fontSize={12.5} fontWeight={700} fill="var(--text)">{s.asset.name}</text>
      <text x={52} y={43} fontSize={11.5} fontFamily="var(--font-mono)" fill={on ? (a.c ?? 'var(--text-2)') : 'var(--text-3)'}>{on ? `${a.t} · ${b.t}` : s.status === 'nodata' ? 'no data' : 'Standby'}</text>
    </g>
  )
}
function Static({ x, y, w, h, title, lines }: { x: number; y: number; w: number; h: number; title: string; lines: [string, string?][] }) {
  return (
    <g transform={`translate(${x},${y})`}>
      <rect width={w} height={h} rx={14} fill="var(--surface-2)" stroke="var(--line-strong)" strokeDasharray="2 0" />
      <text x={w / 2} y={26} textAnchor="middle" fontSize={11} fontWeight={700} letterSpacing=".1em" fill="var(--text-3)">{title.toUpperCase()}</text>
      {lines.map(([t, c], i) => <text key={i} x={w / 2} y={52 + i * 22} textAnchor="middle" fontSize={i === 0 ? 17 : 12.5} fontFamily="var(--font-mono)" fontWeight={i === 0 ? 700 : 500} fill={c ?? (i === 0 ? 'var(--text)' : 'var(--text-2)')}>{t}</text>)}
    </g>
  )
}

/* ───── 1. Chilled water & cooling tower loop ───── */
function Chw({ m }: { m: M }) {
  const CH = ['CH-01', 'CH-02', 'CH-03'].map(i => m[i]), CT = ['CT-01', 'CT-02', 'CT-03'].map(i => m[i]), CWP = ['CWP-01', 'CWP-02', 'CWP-03'].map(i => m[i]), CHWP = ['CHWP-01', 'CHWP-02', 'CHWP-03'].map(i => m[i])
  const CX = [330, 560, 790], CY = 250, CHH = 210, TX = [350, 580, 810], TY = 34, PY = [240, 330, 420], CPY = [330, 410, 490]
  const cwpOn = CWP.some(isOn), chwpOn = CHWP.some(isOn)
  const ahus = ['AHU-01', 'AHU-02', 'AHU-03', 'AHU-04', 'AHU-05', 'AHU-06'].map(i => m[i]), ahuRun = ahus.filter(isOn).length
  const chws = avg(m, ['CH-01', 'CH-02', 'CH-03'], 'cwOut'), chwr = avg(m, ['CH-01', 'CH-02', 'CH-03'], 'cwIn'), cds = avg(m, ['CH-01', 'CH-02', 'CH-03'], 'cdIn'), cdr = avg(m, ['CH-01', 'CH-02', 'CH-03'], 'cdOut')
  const t = (v: number | null, l: string) => (v == null ? `${l} —` : `${l} ${fmt(v, 1)} °C`)
  return (
    <svg viewBox="0 0 1320 720" className="w-full h-auto min-w-[980px] block" role="img" aria-label="Chilled water and cooling tower diagram">
      {/* cooling water: basin → pumps → chillers → towers */}
      {CT.map((c, i) => <Pipe key={'b' + i} d={`M${TX[i] + 75},${TY + 104} V172`} c="var(--p-cw)" on={isOn(c) || cwpOn} />)}
      <Pipe d={`M${TX[2] + 75},172 H70 V${PY[2] + 29}`} c="var(--p-cw)" on={cwpOn} />
      {CWP.map((p, i) => <Pipe key={'ps' + i} d={`M70,${PY[i] + 29} H110`} c="var(--p-cw)" on={isOn(p)} />)}
      {CWP.map((p, i) => <Pipe key={'po' + i} d={`M280,${PY[i] + 29} H285`} c="var(--p-cw)" on={isOn(p)} />)}
      <Pipe d={`M285,${PY[2] + 29} V210 H${CX[2] + 95}`} c="var(--p-cw)" on={cwpOn} />
      {CH.map((c, i) => <Pipe key={'cs' + i} d={`M${CX[i] + 95},210 V${CY}`} c="var(--p-cw)" on={isOn(c)} />)}
      {CH.map((c, i) => <Pipe key={'cr' + i} d={`M${CX[i] + 190},${CY + 36} H${CX[i] + 210} V16 H${TX[i] + 75} V${TY}`} c="var(--p-hw)" on={isOn(c)} />)}
      {/* chilled water: evaporators → supply header → pumps → load → return */}
      {CH.map((c, i) => <Pipe key={'es' + i} d={`M${CX[i] + 55},${CY + CHH} V500`} c="var(--p-chw)" on={isOn(c)} />)}
      <Pipe d={`M${CX[0] + 55},500 H1070 V${CPY[0] + 29} V${CPY[2] + 29}`} c="var(--p-chw)" on={chwpOn} />
      {CHWP.map((p, i) => <g key={'cp' + i}><Pipe d={`M1070,${CPY[i] + 29} H1090`} c="var(--p-chw)" on={isOn(p)} /><Pipe d={`M1260,${CPY[i] + 29} H1290`} c="var(--p-chw)" on={isOn(p)} /></g>)}
      <Pipe d={`M1290,${CPY[0] + 29} V640 H1260`} c="var(--p-chw)" on={chwpOn} />
      <Pipe d={`M1090,640 H1050 V570 H${CX[0] + 135}`} c="var(--p-cw)" on={chwpOn} />
      {CH.map((c, i) => <Pipe key={'er' + i} d={`M${CX[i] + 135},570 V${CY + CHH}`} c="var(--p-cw)" on={isOn(c)} />)}

      {CT.map((c, i) => (
        <Node key={c.id} s={c} x={TX[i]} y={TY} w={150} h={104} title={c.asset.name} sub={c.status === 'ok' || c.status === 'warn' || c.status === 'alarm' ? 'Fan running' : undefined}>
          <Rows s={c} y={66} w={150} items={[['inT', 'Water in'], ['outT', 'Water out']]} />
        </Node>
      ))}
      {CWP.map((p, i) => <PumpNode key={p.id} s={p} x={105} y={PY[i]} w={175} />)}
      {CH.map((c, i) => (
        <Node key={c.id} s={c} x={CX[i]} y={CY} w={190} h={CHH} title={c.asset.name} sub={c.asset.sub}>
          <text x={14} y={64} fontSize={9.5} fontWeight={700} letterSpacing=".1em" fill="var(--text-3)">CONDENSER</text>
          <Rows s={c} y={80} w={190} items={[['cdIn', 'Water in'], ['cdOut', 'Water out'], ['condP', 'Pressure']]} />
          <line x1={14} x2={176} y1={128} y2={128} stroke="var(--line-strong)" />
          <text x={14} y={144} fontSize={9.5} fontWeight={700} letterSpacing=".1em" fill="var(--text-3)">EVAPORATOR</text>
          <Rows s={c} y={160} w={190} items={[['cwOut', 'Supply out'], ['cwIn', 'Return in'], ['evapP', 'Pressure']]} />
        </Node>
      ))}
      {CHWP.map((p, i) => <PumpNode key={p.id} s={p} x={1090} y={CPY[i]} w={170} />)}
      <Static x={1090} y={580} w={170} h={110} title="Process load" lines={[[`AHU ${ahuRun}/6 running`], [ahuRun ? `Supply air ${fmt(avg(m, ahus.map(a => a.id), 'sat'), 1)} °C` : 'No AHU running']]} />

      <Tag x={296} y={198} text={t(cds, 'CW to chillers')} c="var(--p-cw)" />
      <Tag x={1010} y={200} text={t(cdr, 'CW return')} c="var(--p-hw)" />
      <Tag x={560} y={520} text={t(chws, 'CHW supply')} c="var(--p-chw)" />
      <Tag x={560} y={556} text={t(chwr, 'CHW return')} c="var(--p-cw)" />
      <text x={20} y={150} fontSize={11} fontWeight={700} letterSpacing=".1em" fill="var(--text-3)">CONDENSER WATER LOOP</text>
      <text x={20} y={620} fontSize={11} fontWeight={700} letterSpacing=".1em" fill="var(--text-3)">CHILLED WATER LOOP</text>
    </svg>
  )
}

/* ───── 2. Compressed air & nitrogen ───── */
function Air({ m }: { m: M }) {
  const GA = ['GA90', 'GA55-VSD', 'GA45', 'GA37-VSD', 'GA-15P', 'GA15VSD'].map(i => m[i]), DR = ['FX-17', 'FD-260', 'FX-14', 'FD-180VSD', 'FD95', 'FX-70'].map(i => m[i])
  const hdr = m.HDR, n2 = m.NPG50
  const Y = (i: number) => 24 + i * 106, yc = (i: number) => Y(i) + 46
  const anyGA = GA.some(isOn), anyDR = DR.some(isOn)
  const p = rd(hdr, 'hdrP')
  return (
    <svg viewBox="0 0 1320 700" className="w-full h-auto min-w-[980px] block" role="img" aria-label="Compressed air and nitrogen diagram">
      {GA.map((g, i) => <Pipe key={'g' + i} d={`M280,${yc(i)} H330`} c="var(--p-air)" on={isOn(g)} />)}
      <Pipe d={`M330,${yc(0)} V${yc(5)}`} c="var(--p-air)" on={anyGA} />
      {DR.map((d, i) => <g key={'d' + i}><Pipe d={`M330,${yc(i)} H420`} c="var(--p-air)" on={isOn(d)} /><Pipe d={`M620,${yc(i)} H660`} c="var(--p-air)" on={isOn(d)} /></g>)}
      <Pipe d={`M660,${yc(0)} V${yc(5)}`} c="var(--p-air)" on={anyDR} />
      <Pipe d={`M660,${(yc(2) + yc(3)) / 2} H720`} c="var(--p-air)" on={anyDR} />
      <Pipe d={`M970,300 H1040`} c="var(--p-air)" on={!!hdr && hdr.status !== 'nodata'} />
      <Pipe d={`M845,360 V470`} c="var(--p-air)" on={isOn(n2)} />
      <Pipe d={`M970,545 H1040`} c="var(--p-n2)" on={isOn(n2)} />

      {GA.map((g, i) => (
        <Node key={g.id} s={g} x={30} y={Y(i)} w={250} h={92} title={g.asset.name} sub={g.asset.sub}>
          <Rows s={g} y={62} w={250} items={[['loadP', 'Load pressure'], ['elemT', 'Element temp']]} />
        </Node>
      ))}
      {DR.map((d, i) => (
        <Node key={d.id} s={d} x={420} y={Y(i) + 11} w={200} h={70} title={d.asset.name} sub="Air dryer">
          <Rows s={d} y={62} w={200} items={[['pdp', 'Dew point']]} />
        </Node>
      ))}
      <Node s={hdr} x={720} y={240} w={250} h={120} title="Plant air header" sub="To production" pill={false}>
        <text x={125} y={92} textAnchor="middle" fontSize={30} fontFamily="var(--font-mono)" fontWeight={700} fill={p.c ?? 'var(--text)'}>{p.t.replace(' bar', '')}</text>
        <text x={125} y={110} textAnchor="middle" fontSize={11.5} fill="var(--text-3)">bar</text>
      </Node>
      <Static x={1040} y={262} w={200} h={76} title="Production air" lines={[['Plant users']]} />
      <Node s={n2} x={720} y={470} w={250} h={150} title="NPG 50+" sub="Nitrogen generator">
        <Rows s={n2} y={62} w={250} items={[['pur', 'Purity'], ['o2', 'Oxygen'], ['dew', 'Dew point'], ['press', 'Pressure'], ['flow', 'Flow']]} />
      </Node>
      <Static x={1040} y={507} w={200} h={76} title="Nitrogen users" lines={[['Packing / process']]} />
      <text x={30} y={680} fontSize={11} fontWeight={700} letterSpacing=".1em" fill="var(--text-3)">COMPRESSORS → DRYERS (PARALLEL) → HEADER</text>
    </svg>
  )
}

/* ───── 3. Boilers, steam & hot water ───── */
function Steam({ m }: { m: M }) {
  const B = [m['B-01'], m['B-02']], hw = m['HW-01']
  const on = B.some(isOn), hwOn = !!hw && hw.status !== 'nodata'
  const sp = Math.max(0, ...B.map(b => num(b, 'steamP') ?? 0))
  return (
    <svg viewBox="0 0 1320 600" className="w-full h-auto min-w-[980px] block" role="img" aria-label="Boiler, steam and hot water diagram">
      {B.map((b, i) => <Pipe key={i} d={`M310,${135 + i * 230} H380`} c="var(--p-steam)" on={isOn(b)} />)}
      <Pipe d={`M380,135 V470`} c="var(--p-steam)" on={on} />
      <Pipe d={`M380,255 H470`} c="var(--p-steam)" on={on && hwOn} />
      <Pipe d={`M380,470 H900`} c="var(--p-steam)" on={on} />
      <Pipe d={`M800,230 H900`} c="var(--p-hw)" on={hwOn && hw?.readings.p1?.v === true} />
      {B.map((b, i) => (
        <Node key={b.id} s={b} x={40} y={40 + i * 230} w={270} h={190} title={b.asset.name} sub={`${b.asset.sub} boiler`}>
          <Rows s={b} y={64} w={270} items={[['steamP', 'Steam pressure'], ['setP', 'Setpoint'], ['gasP', 'Gas pressure'], ['gasTot', 'Gas total (Sm³)'], ['dslP', 'Diesel pressure'], ['steamTot', 'Steam total (t)']]} />
        </Node>
      ))}
      <Node s={hw} x={470} y={130} w={330} h={240} title="Hot water system" sub="Steam → hot water" pill={false}>
        <Rows s={hw} y={66} w={330} items={[['steamP', 'Steam pressure'], ['inT', 'Inlet temperature'], ['outT', 'Outlet temperature'], ['vlv', 'Valve position'], ['mode', 'Mode'], ['p1', 'Pump 1 (5.5 kW)'], ['p2', 'Pump 2 (5.5 kW)']]} />
      </Node>
      <Static x={900} y={180} w={250} h={100} title="Hot water to process" lines={[[rd(hw, 'outT').t, rd(hw, 'outT').c]]} />
      <Static x={900} y={420} w={250} h={100} title="Steam to plant" lines={[[sp ? `${fmt(sp, 2)} bar` : '—']]} />
      <text x={40} y={575} fontSize={11} fontWeight={700} letterSpacing=".1em" fill="var(--text-3)">FUEL: GAS (DIESEL STANDBY)</text>
    </svg>
  )
}

/* ───── 4. Raw water, RO & chemical dosing ───── */
function Water({ m }: { m: M }) {
  const RO = [m.RO1, m.RO2, m.RO3], raw = m.RAW
  const C = (id: string) => m[id]
  const RY = [20, 240, 460], yc = (i: number) => RY[i] + 95
  const lvl = num(raw, 'tank')
  const anyRO = RO.some(isOn)
  const chemRow = (s: Snap, y: number, label: string) => (
    <Node key={s.id} s={s} x={1010} y={y} w={290} h={60} title={label} pill={false}>
      <text x={276} y={25} textAnchor="end" fontSize={12.5} fontFamily="var(--font-mono)" fontWeight={700} fill={rd(s, 'lvl').c ?? 'var(--text)'}>{rd(s, 'lvl').t}</text>
      <text x={29} y={52} fontSize={11.5} fill="var(--text-3)">Dosing {rd(s, 'dose').t} · used {rd(s, 'cons').t}</text>
    </Node>
  )
  return (
    <svg viewBox="0 0 1320 700" className="w-full h-auto min-w-[980px] block" role="img" aria-label="Raw water, RO and chemical dosing diagram">
      <Pipe d={`M290,350 H340`} c="var(--p-water)" on={!!raw && raw.status !== 'nodata'} />
      <Pipe d={`M340,${yc(0)} V${yc(2)}`} c="var(--p-water)" on={anyRO} />
      {RO.map((r, i) => <g key={i}><Pipe d={`M340,${yc(i)} H420`} c="var(--p-water)" on={isOn(r)} /><Pipe d={`M690,${yc(i) - 28} H720`} c="var(--p-chw)" on={isOn(r)} /></g>)}
      <Pipe d={`M720,${yc(0) - 28} V${yc(2) - 28}`} c="var(--p-chw)" on={anyRO} />
      <Pipe d={`M720,${yc(1) - 28} H770`} c="var(--p-chw)" on={anyRO} />
      {/* chemical dosing (dashed) */}
      <Pipe d={`M165,500 V450`} c="var(--p-n2)" dash />
      {[40, 106, 172].map((y, i) => <Pipe key={i} d={`M1010,${y + 30} H690`} c="var(--p-n2)" dash />)}
      <Pipe d={`M1010,${352 + 30} H985 V${yc(2) + 28} M985,${yc(1) + 28} H690 M985,${yc(2) + 28} H690`} c="var(--p-n2)" dash />

      <Node s={raw} x={30} y={250} w={260} h={200} title="Raw water" sub="Tank 5,000 m³" pill={false}>
        <rect x={14} y={54} width={24} height={128} rx={6} fill="var(--surface-3)" /><rect x={14} y={54 + 128 * (1 - Math.min(100, lvl ?? 0) / 100)} width={24} height={128 * Math.min(100, lvl ?? 0) / 100} rx={6} fill="var(--p-water)" opacity={0.85} />
        <g transform="translate(34,0)"><Rows s={raw} y={78} w={226} items={[['tank', 'Tank level'], ['cl', 'Chlorine'], ['sdi', 'SDI value'], ['sdiDate', 'SDI date']]} /></g>
      </Node>
      {C('NAOCL-RAW') && <Node s={C('NAOCL-RAW')} x={30} y={500} w={260} h={96} title="NaOCl · raw water" pill={false}><Rows s={C('NAOCL-RAW')} y={62} w={260} items={[['lvl', 'Tank level'], ['dose', 'Dosing']]} /></Node>}
      {RO.map((r, i) => (
        <Node key={r.id} s={r} x={420} y={RY[i]} w={270} h={190} title={r.asset.name} sub={`${r.asset.sub} RO unit`}>
          <Rows s={r} y={72} w={270} items={[['ph', 'pH'], ['ec', 'Conductivity'], ['cl', 'Chlorine'], ['hard', 'Hardness']]} />
          {anyRO && <text x={14} y={170} fontSize={10.5} fill="var(--text-3)">Dosing lines on the right →</text>}
        </Node>
      ))}
      <Static x={770} y={yc(1) - 28 - 38} w={200} h={76} title="Treated water" lines={[['To plant']]} />
      {chemRow(C('NAOCL-RO1'), 40 - 0, 'NaOCl · RO1')}
      {chemRow(C('SMBS-RO1'), 106, 'SMBS · RO1')}
      {chemRow(C('AS-RO1'), 172, 'Antiscalant · RO1')}
      {chemRow(C('CAUS-RO23'), 352, 'Caustic + AS · RO2 & RO3')}
      <text x={1010} y={26} fontSize={11} fontWeight={700} letterSpacing=".1em" fill="var(--text-3)">CHEMICAL DOSING</text>
    </svg>
  )
}

export default function Diagram() {
  const m = useSnap()
  const [tab, setTab] = useState<Tab>('chw')
  const last = Math.max(0, ...Object.values(m).map(s => s.last ?? 0))
  const chips: Record<Tab, ReactNode> = {
    chw: <><Chip tone="primary">CHW supply {fmt(avg(m, ['CH-01', 'CH-02', 'CH-03'], 'cwOut'), 1)} °C</Chip><Chip tone="primary">Return {fmt(avg(m, ['CH-01', 'CH-02', 'CH-03'], 'cwIn'), 1)} °C</Chip><Chip>Chillers running {['CH-01', 'CH-02', 'CH-03'].filter(i => isOn(m[i])).length}/3</Chip></>,
    air: <><Chip tone="primary">Header {fmt(num(m.HDR, 'hdrP'), 2)} bar</Chip><Chip>Compressors running {['GA90', 'GA55-VSD', 'GA45', 'GA37-VSD', 'GA-15P', 'GA15VSD'].filter(i => isOn(m[i])).length}/6</Chip><Chip>N₂ purity {fmt(num(m.NPG50, 'pur'), 2)} %</Chip></>,
    steam: <><Chip tone="primary">Steam {fmt(Math.max(0, ...['B-01', 'B-02'].map(i => num(m[i], 'steamP') ?? 0)), 2)} bar</Chip><Chip>Boilers running {['B-01', 'B-02'].filter(i => isOn(m[i])).length}/2</Chip><Chip>Hot water out {fmt(num(m['HW-01'], 'outT'), 1)} °C</Chip></>,
    water: <><Chip tone="primary">RO1 EC {fmt(num(m.RO1, 'ec'), 1)} µS/cm</Chip><Chip>RO running {['RO1', 'RO2', 'RO3'].filter(i => isOn(m[i])).length}/3</Chip><Chip>Raw tank {fmt(num(m.RAW, 'tank'), 0)} %</Chip></>,
  }
  return (
    <div>
      <PageHead title="Plant Diagram" sub={`Shows the last logsheet values for each equipment${last ? ` · most recent entry ${fmtTime(last)} (${ago(last)})` : ''}. Click any equipment for details.`} action={<Segmented value={tab} onChange={setTab} options={[{ v: 'chw', label: 'Chilled water' }, { v: 'air', label: 'Air & N₂' }, { v: 'steam', label: 'Steam & hot water' }, { v: 'water', label: 'Water & RO' }]} />} />
      <Card pad={false}>
        <div className="flex flex-wrap items-center gap-2 px-5 py-3 border-b hairline">{chips[tab]}<span className="flex-1" />
          <span className="flex items-center gap-4 text-[12px] text-fg3">
            {[['var(--ok)', 'Normal'], ['var(--warn)', 'Warning'], ['var(--alarm)', 'Out of range / breakdown'], ['var(--idle)', 'Standby / no data']].map(([c, l]) => <span key={l} className="flex items-center gap-1.5"><span className="size-2.5 rounded-full" style={{ background: c }} />{l}</span>)}
          </span>
        </div>
        <div className="overflow-x-auto p-3" style={{ background: 'var(--surface-0)' }}>
          {tab === 'chw' && <Chw m={m} />}{tab === 'air' && <Air m={m} />}{tab === 'steam' && <Steam m={m} />}{tab === 'water' && <Water m={m} />}
        </div>
      </Card>
    </div>
  )
}
