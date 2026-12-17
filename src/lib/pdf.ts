/* Small dependency-free PDF table writer: A4 landscape, coloured header, striped rows, repeated header, page numbers. */
const W = 842, H = 595, M = 30
const TEAL: [number, number, number] = [0.059, 0.498, 0.451], SOFT: [number, number, number] = [0.93, 0.965, 0.96]
const MAP: Record<string, number> = { '°': 0xb0, '³': 0x33, '²': 0x32, 'µ': 0xb5, '·': 0xb7, '–': 0x96, '—': 0x97, '•': 0x95, '…': 0x85, '≈': 0x7e, '₂': 0x32, '−': 0x2d, '±': 0xb1, '×': 0xd7, '’': 0x27, '‘': 0x27, '“': 0x22, '”': 0x22 }
const enc = (s: string) => { let o = ''; for (const ch of s) { const c = MAP[ch] ?? (ch.charCodeAt(0) < 256 ? ch.charCodeAt(0) : 63); o += c === 40 || c === 41 || c === 92 ? '\\' + String.fromCharCode(c) : c < 32 ? ' ' : c > 126 ? '\\' + c.toString(8).padStart(3, '0') : String.fromCharCode(c) } return o }
const cw = (ch: string) => 'ijl.,:;\'!|'.includes(ch) ? 0.25 : 'ft I()[]/-'.includes(ch) ? 0.3 : 'mwMW'.includes(ch) ? 0.83 : /[A-Z]/.test(ch) ? 0.68 : /\d/.test(ch) ? 0.556 : 0.52
const tw = (s: string, sz: number, bold = false) => { let w = 0; for (const ch of s) w += cw(ch); return w * sz * (bold ? 1.06 : 1) }
const fit = (s: string, w: number, sz: number, bold = false) => { if (tw(s, sz, bold) <= w) return s; let t = s; while (t.length > 1 && tw(t + '…', sz, bold) > w) t = t.slice(0, -1); return t + '…' }
const rg = (c: [number, number, number]) => c.map(x => x.toFixed(3)).join(' ')

const wrap = (h: string, w: number): string[] => { if (tw(h, 8, true) <= w) return [h]; const words = h.split(' '); let a = ''; let i = 0; for (; i < words.length; i++) { const t = a ? a + ' ' + words[i] : words[i]; if (tw(t, 8, true) > w && a) break; a = t } return [a, words.slice(i).join(' ')].filter(Boolean) }
export function tablePdf(title: string, subtitle: string, header: string[], rows: (string | number | null)[][], footer = 'NFL Utilities'): Blob {
  const SZ = 8, RH = 15, HH = 30
  const body = rows.map(r => r.map(v => (v == null ? '' : typeof v === 'number' ? String(Math.round(v * 1000) / 1000) : String(v))))
  const nat = header.map((h, i) => Math.max(Math.min(tw(h, SZ, true), 95), ...body.slice(0, 400).map(r => tw(r[i] ?? '', SZ))) + 10)
  const avail = W - 2 * M, sum = nat.reduce((a, b) => a + b, 0), k = sum > avail ? avail / sum : 1, widths = nat.map(x => x * k)
  const x0 = (i: number) => M + widths.slice(0, i).reduce((a, b) => a + b, 0)
  const pages: string[] = []
  let cur = '', y = 0
  const newPage = (first: boolean) => {
    if (cur) pages.push(cur)
    cur = ''; y = H - M
    if (first) {
      cur += `BT /F2 17 Tf ${rg(TEAL)} rg ${M} ${y - 12} Td (${enc(title)}) Tj ET\n`; y -= 22
      cur += `BT /F1 9 Tf 0.42 0.45 0.5 rg ${M} ${y - 6} Td (${enc(subtitle)}) Tj ET\n`; y -= 22
    }
    cur += `${rg(TEAL)} rg ${M} ${y - HH} ${avail} ${HH} re f\n`
    header.forEach((h, i) => { const ls = wrap(h, widths[i] - 8); ls.forEach((l, j) => { cur += `BT /F2 ${SZ} Tf 1 1 1 rg ${x0(i) + 5} ${y - 12 - j * 10} Td (${enc(fit(l, widths[i] - 8, SZ, true))}) Tj ET\n` }) })
    y -= HH
  }
  newPage(true)
  body.forEach((r, ri) => {
    if (y - RH < M + 18) newPage(false)
    if (ri % 2 === 1) cur += `${rg(SOFT)} rg ${M} ${y - RH} ${avail} ${RH} re f\n`
    r.forEach((v, i) => { if (v) { const num = /^-?[\d,.]+$/.test(v); const t = fit(v, widths[i] - 8, SZ), x = num ? x0(i) + widths[i] - 5 - tw(t, SZ) : x0(i) + 5; cur += `BT /F1 ${SZ} Tf 0.1 0.12 0.15 rg ${x.toFixed(1)} ${y - 11} Td (${enc(t)}) Tj ET\n` } })
    y -= RH
  })
  if (!body.length) { cur += `BT /F1 10 Tf 0.42 0.45 0.5 rg ${M + 5} ${y - 16} Td (No data for this period.) Tj ET\n` }
  pages.push(cur)
  const N = pages.length
  const objs: string[] = []
  const add = (s: string) => { objs.push(s); return objs.length }
  add('<< /Type /Catalog /Pages 2 0 R >>'); add('') // 1,2
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'); add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>') // 3,4
  const kids: number[] = []
  pages.forEach((p, i) => {
    const content = p + `BT /F1 8 Tf 0.42 0.45 0.5 rg ${M} 16 Td (${enc(footer)}) Tj ET\nBT /F1 8 Tf 0.42 0.45 0.5 rg ${W - M - 60} 16 Td (Page ${i + 1} of ${N}) Tj ET\n`
    const c = add(`<< /Length ${content.length} >>\nstream\n${content}endstream`)
    kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${c} 0 R >>`))
  })
  objs[1] = `<< /Type /Pages /Count ${N} /Kids [${kids.map(k => k + ' 0 R').join(' ')}] >>`
  let out = '%PDF-1.4\n'; const offs: number[] = []
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n` })
  const xr = out.length
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xr}\n%%EOF`
  const bytes = new Uint8Array(out.length); for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 255
  return new Blob([bytes], { type: 'application/pdf' })
}
