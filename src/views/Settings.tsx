import { useRef, useState } from 'react'
import { Download, Upload, Trash2, DatabaseBackup, ShieldCheck, FlaskConical, FileSpreadsheet } from 'lucide-react'
import { AREAS, type Field } from '../data/schema'
import { useData } from '../data/store'
import { useList } from '../data/hooks'
import { withThr } from '../data/derive'
import { Btn, Card, Chip, Modal, PageHead, Segmented, Toggle, fmt } from '../ui/kit'
import { download, downloadXlsx, logsheetRows } from '../lib/files'
import { addDays, ymd, fmtDT } from '../lib/time'

export default function SettingsView() {
  const { settings, setSettings, lastBackup, backupData, restore, toast, clearSample, loadSample, wipeAll, persistError } = useData()
  const sheets = useData(s => s.sheets)
  const list = useList()
  const fileRef = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<any>(null)
  const [wipeOpen, setWipeOpen] = useState(false), [word, setWord] = useState('')
  const nSample = Object.values(sheets).filter(s => s.sample).length, nReal = Object.keys(sheets).length - nSample
  const bytes = Math.round(JSON.stringify(Object.values(sheets)).length / 1024)

  const doBackup = () => {
    const data = backupData()
    download(`NFL-Utilities-backup_${ymd(Date.now())}.json`, JSON.stringify(data), 'application/json')
    toast({ title: 'Backup downloaded', body: 'Keep this file on a USB drive or email it to yourself.', tone: 'ok' })
  }
  const onFile = async (f?: File) => {
    if (!f) return
    try { const d = JSON.parse(await f.text()); if (d.app !== 'NFL Utilities') throw new Error(); setPending(d) } catch { toast({ title: 'Not a valid backup file', body: 'Choose a file downloaded from NFL Utilities → Backup.', tone: 'alarm' }) }
    if (fileRef.current) fileRef.current.value = ''
  }

  return (
    <div className="space-y-5 max-w-[1100px]">
      <PageHead title="Settings & Backup" sub="Your name, shift setup, limits and data safety" />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card title="Who is using this computer">
          <div className="space-y-4">
            <div><label className="text-[13px] font-medium">Your name (saved on every logsheet you enter)</label><input className="input mt-1 !font-sans" value={settings.operator} onChange={e => setSettings({ operator: e.target.value })} /></div>
            <div><label className="text-[13px] font-medium">Role</label><div className="mt-1"><Segmented value={settings.role} onChange={v => setSettings({ role: v })} options={[{ v: 'Operator', label: 'Operator' }, { v: 'Supervisor', label: 'Supervisor (can approve)' }]} /></div><p className="text-[12.5px] text-fg3 mt-1.5">Only a Supervisor can approve and lock a logsheet. Approved logsheets can only be changed with a written correction.</p></div>
          </div>
        </Card>
        <Card title="Rounds & stock">
          <div className="space-y-4">
            <div><label className="text-[13px] font-medium">Rounds per shift</label><div className="mt-1"><Segmented value={String(settings.rps)} onChange={v => setSettings({ rps: Number(v) })} options={[{ v: '1', label: '1 (every 8 h)' }, { v: '2', label: '2 (every 4 h)' }, { v: '3', label: '3' }, { v: '4', label: '4 (every 2 h)' }]} /></div></div>
            <div><label className="text-[13px] font-medium">Chemical tank size (litres) — used for “days left”</label><input className="input mt-1" inputMode="numeric" defaultValue={settings.tankL} onBlur={e => { const n = Number(e.target.value); if (n > 0) setSettings({ tankL: n }) }} /></div>
            <div><label className="text-[13px] font-medium">Screen size of the software</label><div className="mt-1"><Segmented value={String(settings.zoom ?? 0.8)} onChange={v => setSettings({ zoom: Number(v) })} options={[{ v: '0.65', label: 'Smaller' }, { v: '0.75', label: 'Small' }, { v: '0.8', label: 'Normal' }, { v: '0.9', label: 'Large' }, { v: '1', label: 'Biggest' }]} /></div></div>
            <div className="flex items-center justify-between"><span className="text-[13px] font-medium">Dark mode</span><Toggle checked={settings.theme === 'dark'} onChange={v => setSettings({ theme: v ? 'dark' : 'light' })} label="Dark mode" /></div>
          </div>
        </Card>
      </div>

      <Card title="Backup & restore" sub="All data lives on this computer. Take a backup regularly." action={persistError ? <Chip tone="alarm">Saving problem</Chip> : <Chip tone="ok"><ShieldCheck size={12} />Saved on this computer</Chip>}>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="card-2 p-4"><DatabaseBackup size={22} className="text-primary" /><p className="font-semibold mt-2">Download backup</p><p className="text-[12.5px] text-fg3 mt-1">One file with all logsheets, maintenance records and settings.</p><p className="text-[12px] text-fg3 mt-2">Last backup: <b className="text-fg2">{lastBackup ? fmtDT(lastBackup) : 'never'}</b></p><Btn tone="primary" className="w-full mt-3" onClick={doBackup}><Download size={15} />Download backup</Btn></div>
          <div className="card-2 p-4"><Upload size={22} className="text-primary" /><p className="font-semibold mt-2">Restore from backup</p><p className="text-[12.5px] text-fg3 mt-1">Load a backup file on this or another computer.</p><input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={e => onFile(e.target.files?.[0])} /><Btn className="w-full mt-[34px]" onClick={() => fileRef.current?.click()}><Upload size={15} />Choose backup file…</Btn></div>
          <div className="card-2 p-4"><FileSpreadsheet size={22} className="text-primary" /><p className="font-semibold mt-2">Export to Excel</p><p className="text-[12.5px] text-fg3 mt-1">All readings, one row each, as an Excel (.xlsx) file.</p><Btn className="w-full mt-[34px]" onClick={() => { downloadXlsx(`NFL-Utilities-all-readings_${ymd(Date.now())}.xlsx`, logsheetRows(list, '2000-01-01', ymd(Date.now()))); toast({ title: 'Export downloaded', tone: 'ok' }) }}><Download size={15} />Export all readings</Btn></div>
        </div>
        <p className="text-[12.5px] text-fg3 mt-4">{nReal} real logsheets{nSample ? ` + ${nSample} sample` : ''} · about {fmt(bytes)} KB stored</p>
      </Card>

      <Limits />

      <Card title="Sample data & reset">
        <div className="flex flex-wrap items-center gap-3">
          {nSample > 0 ? <Btn onClick={() => { const n = clearSample(); toast({ title: 'Sample data cleared', body: `${n} sample logsheets removed`, tone: 'ok' }) }}><FlaskConical size={15} />Clear sample data</Btn> : <Btn onClick={() => { const n = loadSample(); toast({ title: 'Sample data loaded', body: `${n} sample logsheets added (for demo only)`, tone: 'info' }) }}><FlaskConical size={15} />Load sample data (demo)</Btn>}
          <Btn tone="danger" onClick={() => { setWord(''); setWipeOpen(true) }}><Trash2 size={15} />Delete everything…</Btn>
        </div>
      </Card>

      <Modal open={!!pending} onClose={() => setPending(null)} title="Restore backup" footer={<><Btn onClick={() => setPending(null)}>Cancel</Btn><Btn onClick={() => { const n = restore(pending, 'merge'); setPending(null); toast({ title: 'Backup merged', body: `${n} logsheets added or updated`, tone: 'ok' }) }}>Merge with current</Btn><Btn tone="danger" onClick={() => { const n = restore(pending, 'replace'); setPending(null); toast({ title: 'Backup restored', body: `${n} logsheets loaded. Previous data replaced.`, tone: 'ok' }) }}>Replace everything</Btn></>}>
        <p className="text-[14px]">Backup from <b>{pending?.exportedAt ? fmtDT(Date.parse(pending.exportedAt)) : '?'}</b> with <b>{pending?.sheets?.length ?? 0}</b> logsheets.</p>
        <p className="text-[13px] text-fg2 mt-3"><b>Merge</b> keeps what is on this computer and adds the backup (backup wins when the same logsheet exists in both).<br /><b>Replace</b> deletes current data first.</p>
      </Modal>
      <Modal open={wipeOpen} onClose={() => setWipeOpen(false)} title="Delete all data" footer={<><Btn onClick={() => setWipeOpen(false)}>Cancel</Btn><Btn tone="danger" disabled={word !== 'DELETE'} onClick={async () => { await wipeAll(); setWipeOpen(false); toast({ title: 'All data deleted', tone: 'warn' }) }}>Delete permanently</Btn></>}>
        <p className="text-[14px]">This removes every logsheet, maintenance record and history from this computer. <b>It cannot be undone.</b> Download a backup first.</p>
        <p className="text-[13px] text-fg2 mt-3 mb-1">Type <b>DELETE</b> to confirm</p><input className="input" value={word} onChange={e => setWord(e.target.value)} />
      </Modal>
    </div>
  )
}

function Limits() {
  const { thresholds, setThreshold } = useData()
  const [areaId, setAreaId] = useState(AREAS[0].id), [assetId, setAssetId] = useState('all')
  const area = AREAS.find(a => a.id === areaId)!
  const first = assetId === 'all' ? area.assets[0] : area.assets.find(a => a.id === assetId)!
  const targets = assetId === 'all' ? area.assets : [first]
  const apply = (f: Field, p: Partial<Field>) => targets.forEach(a => a.fields.some(x => x.key === f.key) && setThreshold(`${a.id}.${f.key}`, p))
  const num = (f: Field, k: 'min' | 'max') => <input key={first.id + f.key + k + String(f[k])} className="input input-sm !w-[84px]" inputMode="decimal" defaultValue={f[k] ?? ''} aria-label={`${f.label} ${k}`} onBlur={e => { const v = e.target.value.trim() === '' ? undefined : Number(e.target.value); if (v === undefined || !Number.isNaN(v)) apply(f, { [k]: v }) }} />
  const tg = (f: Field, i: 0 | 1) => <input key={first.id + f.key + 't' + i + String(f.target?.[i])} className="input input-sm !w-[84px]" inputMode="decimal" defaultValue={f.target?.[i] ?? ''} aria-label={`${f.label} normal ${i ? 'high' : 'low'}`} onBlur={e => { const v = Number(e.target.value); const cur = f.target ?? [NaN, NaN]; if (e.target.value.trim() === '') { apply(f, { target: undefined }); return } if (!Number.isNaN(v)) { const nt: [number, number] = [i ? cur[0] : v, i ? v : cur[1]]; if (!Number.isNaN(nt[0]) && !Number.isNaN(nt[1])) apply(f, { target: nt }) } }} />
  return (
    <Card title="Limits & required readings" sub="Normal band = amber warning outside it. Allowed range = red “out of range” outside it." pad={false}>
      <div className="flex flex-wrap gap-3 px-5 pb-4">
        <select className="input input-sm !w-auto !font-sans" value={areaId} onChange={e => { setAreaId(e.target.value); setAssetId('all') }}>{AREAS.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
        <select className="input input-sm !w-auto !font-sans" value={assetId} onChange={e => setAssetId(e.target.value)}><option value="all">All equipment in this area</option>{area.assets.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
        <Btn size="sm" tone="ghost" onClick={() => targets.forEach(a => a.fields.forEach(f => thresholds[`${a.id}.${f.key}`] && setThreshold(`${a.id}.${f.key}`, null)))}>Reset to defaults</Btn>
      </div>
      <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>Reading</th><th>Unit</th><th>Allowed min</th><th>Allowed max</th><th>Normal from</th><th>Normal to</th><th>Required</th></tr></thead>
        <tbody>{first.fields.filter(f => (f.type ?? 'num') === 'num' && !f.monotonic).map(f0 => { const f = withThr(thresholds, first.id, f0); return (
          <tr key={f.key}><td className="font-medium">{f.label}</td><td className="text-fg3">{f.unit}</td><td>{num(f, 'min')}</td><td>{num(f, 'max')}</td><td>{tg(f, 0)}</td><td>{tg(f, 1)}</td><td><Toggle checked={!!f.mandatory} onChange={v => apply(f, { mandatory: v })} label={`${f.label} required`} /></td></tr>) })}</tbody></table></div>
    </Card>
  )
}
