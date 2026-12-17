import { ALL_ASSETS, AREAS, ASSET } from '../data/schema'
import type { Sheet } from '../data/store'
import { hasVal } from '../data/derive'
import { fmtDT } from './time'
import { Capacitor } from '@capacitor/core'

const toB64 = (b: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] ?? ''); r.onerror = () => rej(r.error); r.readAsDataURL(b) })
/** Computer/browser: saves the file. Android app: writes it to the phone and opens the share sheet (Save to Files, WhatsApp, Drive, e-mail…). */
export async function download(name: string, data: string | Blob, type = 'text/plain') {
  const blob = data instanceof Blob ? data : new Blob([data], { type })
  if (Capacitor.isNativePlatform()) {
    const [{ Filesystem, Directory }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')])
    const f = await Filesystem.writeFile({ path: name, data: await toB64(blob), directory: Directory.Cache })
    await Share.share({ title: name, url: f.uri, dialogTitle: 'Save or send ' + name })
    return
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob); a.download = name
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
const q = (v: unknown) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
export const toCsv = (rows: unknown[][]) => '﻿' + rows.map(r => r.map(q).join(',')).join('\r\n')

/** real Excel file from a table (first row = headings): styled header, frozen heading row, sensible column widths */
export async function downloadXlsx(name: string, rows: unknown[][]) {
  const { tableXlsx } = await import('./xlsx')
  const cell = (v: unknown): string | number | null => (v == null || v === '' ? null : typeof v === 'number' ? v : typeof v === 'boolean' ? (v ? 'Yes' : 'No') : String(v))
  const header = (rows[0] ?? []).map(x => String(x ?? '')), body = rows.slice(1).map(r => r.map(cell))
  const widths = header.map((h, i) => Math.max(10, Math.min(48, Math.max(h.length * 0.9 + 3, ...body.slice(0, 300).map(r => String(r[i] ?? '').length + 2)))))
  const title = name.replace(/\.xlsx$/, '').replace(/[_-]+/g, ' ')
  const tab = (title.split(/\s\d/)[0] || 'Data').replace(/^./, c => c.toUpperCase()).slice(0, 31)
  download(name, tableXlsx(tab, 'NFL Utilities — ' + title, header, body, widths))
}

/** one row per reading, as a table */
export function logsheetRows(list: Sheet[], from: string, to: string) {
  const rows: unknown[][] = [['Date', 'Shift', 'Round', 'Entered at', 'Operator', 'Status', 'Area', 'Equipment ID', 'Equipment', 'Parameter', 'Value', 'Unit']]
  for (const sh of list) {
    if (sh.date < from || sh.date > to) continue
    for (const ar of AREAS) for (const a of ar.assets) {
      const o = sh.values[a.id]; if (!o) continue
      for (const f of a.fields) { const v = o[f.key]; if (!hasVal(v)) continue
        rows.push([sh.date, sh.shift, sh.round, sh.at[a.id] ? fmtDT(sh.at[a.id]) : '', sh.operator, sh.status, ar.name, a.id, a.name, f.label, typeof v === 'boolean' ? (v ? 'Yes' : 'No') : v, f.unit ?? ''])
      }
    }
  }
  return rows
}
export const logsheetCsv = (list: Sheet[], from: string, to: string) => toCsv(logsheetRows(list, from, to))
export const assetName = (id: string) => ASSET[id]?.name ?? id
export const allAssetIds = ALL_ASSETS.map(a => a.id)
