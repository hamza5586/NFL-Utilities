/* Tiny dependency-free .xlsx writer: styled cells, live formulas, merged cells, frozen headers, column charts. Output is a real Excel (OOXML) workbook. */

export interface Style { b?: boolean; i?: boolean; color?: string; bg?: string; sz?: number; fmt?: string; h?: 'left' | 'center' | 'right'; v?: 'center' | 'top'; wrap?: boolean; indent?: number; border?: 'all' | 'bottom' | 'top' | 'topbottom' }
export interface Cell { v?: string | number | null; f?: string; s?: Style }
export interface ChartSpec { title: string; nameRef: string; catRef: string; valRef: string; from: [number, number]; to: [number, number]; color?: string; fmt?: string; yTitle?: string }

const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
export const colName = (c: number) => { let s = ''; for (; c > 0; c = Math.floor((c - 1) / 26)) s = String.fromCharCode(65 + ((c - 1) % 26)) + s; return s }
export const ref = (r: number, c: number, abs = false) => (abs ? `$${colName(c)}$${r}` : `${colName(c)}${r}`)
export const qs = (name: string) => `'${name.replace(/'/g, "''")}'`

export class Sheet {
  cells = new Map<number, Map<number, Cell>>()
  widths: number[] = []; merges: string[] = []; heights = new Map<number, number>()
  freeze?: [number, number]; charts: ChartSpec[] = []; tab?: string; landscape = true
  constructor(public name: string) {}
  set(r: number, c: number, cell: Cell) { let row = this.cells.get(r); if (!row) this.cells.set(r, (row = new Map())); row.set(c, cell) }
  put(r: number, c: number, v: Cell['v'], s?: Style, f?: string) { this.set(r, c, { v, s, f }) }
  rowOf(r: number, c0: number, items: Cell[]) { items.forEach((x, i) => this.set(r, c0 + i, x)) }
  merge(r1: number, c1: number, r2: number, c2: number) { this.merges.push(`${ref(r1, c1)}:${ref(r2, c2)}`) }
}

export class Workbook {
  sheets: Sheet[] = []
  add(name: string) { const s = new Sheet(name.slice(0, 31)); this.sheets.push(s); return s }

  /* ---- styles ---- */
  private fonts: string[] = []; private fills: string[] = []; private borders: string[] = []; private fmts: string[] = []; private xfs: string[] = []; private xfKey = new Map<string, number>()
  private idx(list: string[], x: string) { let i = list.indexOf(x); if (i < 0) { list.push(x); i = list.length - 1 } return i }
  private style(s?: Style): number {
    const key = JSON.stringify(s ?? {}); const hit = this.xfKey.get(key); if (hit != null) return hit
    const x = s ?? {}
    const font = this.idx(this.fonts, `<font>${x.b ? '<b/>' : ''}${x.i ? '<i/>' : ''}<sz val="${x.sz ?? 11}"/><color rgb="FF${x.color ?? '1F2937'}"/><name val="Calibri"/><family val="2"/></font>`)
    const fill = x.bg ? 2 + this.idx(this.fills, `<fill><patternFill patternType="solid"><fgColor rgb="FF${x.bg}"/><bgColor indexed="64"/></patternFill></fill>`) : 0
    const side = (n: string, on: boolean) => (on ? `<${n} style="thin"><color rgb="FFD5DBE1"/></${n}>` : `<${n}/>`)
    const bd = x.border ? 1 + this.idx(this.borders, `<border>${side('left', x.border === 'all')}${side('right', x.border === 'all')}${side('top', x.border === 'all' || x.border === 'top' || x.border === 'topbottom')}${side('bottom', x.border === 'all' || x.border === 'bottom' || x.border === 'topbottom')}<diagonal/></border>`) : 0
    const nf = x.fmt ? 164 + this.idx(this.fmts, x.fmt) : 0
    const al = x.h || x.v || x.wrap || x.indent ? `<alignment${x.h ? ` horizontal="${x.h}"` : ''} vertical="${x.v ?? 'center'}"${x.wrap ? ' wrapText="1"' : ''}${x.indent ? ` indent="${x.indent}"` : ''}/>` : ''
    const xf = `<xf numFmtId="${nf}" fontId="${font}" fillId="${fill}" borderId="${bd}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"${al ? ' applyAlignment="1">' + al + '</xf>' : '/>'}`
    this.xfs.push(xf); this.xfKey.set(key, this.xfs.length - 1); return this.xfs.length - 1
  }

  private sheetXml(sh: Sheet, hasDrawing: boolean) {
    const rows = [...sh.cells.keys()].sort((a, b) => a - b)
    let maxC = 1; sh.cells.forEach(r => r.forEach((_, c) => { if (c > maxC) maxC = c }))
    const cols = sh.widths.length ? `<cols>${sh.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` : ''
    const data = rows.map(r => {
      const cs = [...sh.cells.get(r)!.entries()].sort((a, b) => a[0] - b[0]).map(([c, cell]) => {
        const s = this.style(cell.s), a = ref(r, c)
        if (cell.f) { const isStr = typeof cell.v === 'string'; return `<c r="${a}" s="${s}"${isStr ? ' t="str"' : ''}><f>${esc(cell.f)}</f>${cell.v == null ? '' : `<v>${isStr ? esc(cell.v as string) : cell.v}</v>`}</c>` }
        if (cell.v == null || cell.v === '') return `<c r="${a}" s="${s}"/>`
        if (typeof cell.v === 'number') return Number.isFinite(cell.v) ? `<c r="${a}" s="${s}"><v>${cell.v}</v></c>` : `<c r="${a}" s="${s}"/>`
        return `<c r="${a}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${esc(cell.v)}</t></is></c>`
      }).join('')
      const h = sh.heights.get(r)
      return `<row r="${r}"${h ? ` ht="${h}" customHeight="1"` : ''}>${cs}</row>`
    }).join('')
    const pane = sh.freeze ? `<pane${sh.freeze[1] ? ` xSplit="${sh.freeze[1]}"` : ''}${sh.freeze[0] ? ` ySplit="${sh.freeze[0]}"` : ''} topLeftCell="${ref(sh.freeze[0] + 1, sh.freeze[1] + 1)}" activePane="${sh.freeze[0] && sh.freeze[1] ? 'bottomRight' : sh.freeze[0] ? 'bottomLeft' : 'topRight'}" state="frozen"/>` : ''
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetPr>${sh.tab ? `<tabColor rgb="FF${sh.tab}"/>` : ''}<pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:${ref(Math.max(1, rows[rows.length - 1] ?? 1), maxC)}"/><sheetViews><sheetView showGridLines="0" workbookViewId="0">${pane}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="18"/>${cols}<sheetData>${data}</sheetData>${sh.merges.length ? `<mergeCells count="${sh.merges.length}">${sh.merges.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : ''}<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="${sh.landscape ? 'landscape' : 'portrait'}" fitToWidth="1" fitToHeight="0"/>${hasDrawing ? '<drawing r:id="rId1"/>' : ''}</worksheet>`
  }

  private chartXml(c: ChartSpec) {
    const col = c.color ?? '0F7F73'
    const txt = (t: string, sz: number, b = false) => `<c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="${sz}" b="${b ? 1 : 0}"/></a:pPr><a:r><a:rPr lang="en-US" sz="${sz}" b="${b ? 1 : 0}"/><a:t>${esc(t)}</a:t></a:r></a:p></c:rich></c:tx>`
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><c:roundedCorners val="0"/><c:chart><c:title>${txt(c.title, 1300, true)}<c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/><c:plotArea><c:layout/><c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:varyColors val="0"/><c:ser><c:idx val="0"/><c:order val="0"/><c:tx><c:strRef><c:f>${esc(c.nameRef)}</c:f></c:strRef></c:tx><c:spPr><a:solidFill><a:srgbClr val="${col}"/></a:solidFill></c:spPr><c:invertIfNegative val="0"/><c:cat><c:strRef><c:f>${esc(c.catRef)}</c:f></c:strRef></c:cat><c:val><c:numRef><c:f>${esc(c.valRef)}</c:f></c:numRef></c:val></c:ser><c:gapWidth val="55"/><c:axId val="50010"/><c:axId val="50020"/></c:barChart><c:catAx><c:axId val="50010"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/><c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:txPr><a:bodyPr rot="-2700000"/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="900"/></a:pPr><a:endParaRPr lang="en-US"/></a:p></c:txPr><c:crossAx val="50020"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx><c:valAx><c:axId val="50020"/><c:scaling><c:orientation val="minMax"/><c:min val="0"/></c:scaling><c:delete val="0"/><c:axPos val="l"/><c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="E1E5EA"/></a:solidFill></a:ln></c:spPr></c:majorGridlines>${c.yTitle ? `<c:title>${txt(c.yTitle, 900)}<c:overlay val="0"/></c:title>` : ''}<c:numFmt formatCode="${esc(c.fmt ?? '#,##0')}" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="50010"/><c:crosses val="autoZero"/><c:crossBetween val="between"/></c:valAx></c:plotArea><c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart></c:chartSpace>`
  }
  private drawingXml(n: number) {
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart">`
  }

  build(): Uint8Array {
    const files: [string, string][] = []
    const withCharts = this.sheets.map(s => s.charts.length > 0)
    let chartNo = 0, drawNo = 0
    const ct: string[] = []; const sheetRels: [string, string][] = []
    this.sheets.forEach((sh, i) => {
      files.push([`xl/worksheets/sheet${i + 1}.xml`, this.sheetXml(sh, withCharts[i])])
      ct.push(`<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
      if (withCharts[i]) {
        drawNo++
        sheetRels.push([`xl/worksheets/_rels/sheet${i + 1}.xml.rels`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing${drawNo}.xml"/></Relationships>`])
        let d = this.drawingXml(drawNo), rels = ''
        sh.charts.forEach((c, k) => {
          chartNo++
          files.push([`xl/charts/chart${chartNo}.xml`, this.chartXml(c)])
          ct.push(`<Override PartName="/xl/charts/chart${chartNo}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`)
          rels += `<Relationship Id="rId${k + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart${chartNo}.xml"/>`
          d += `<xdr:twoCellAnchor><xdr:from><xdr:col>${c.from[0] - 1}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${c.from[1] - 1}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:to><xdr:col>${c.to[0] - 1}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${c.to[1] - 1}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to><xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${k + 2}" name="Chart ${k + 1}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart r:id="rId${k + 1}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>`
        })
        files.push([`xl/drawings/drawing${drawNo}.xml`, d + '</xdr:wsDr>'])
        files.push([`xl/drawings/_rels/drawing${drawNo}.xml.rels`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels}</Relationships>`])
        ct.push(`<Override PartName="/xl/drawings/drawing${drawNo}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`)
      }
    })
    sheetRels.forEach(x => files.push(x))
    this.style({}) /* make sure xf 0 exists */
    const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${this.fmts.length ? `<numFmts count="${this.fmts.length}">${this.fmts.map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${esc(f)}"/>`).join('')}</numFmts>` : ''}<fonts count="${this.fonts.length}">${this.fonts.join('')}</fonts><fills count="${this.fills.length + 2}"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${this.fills.join('')}</fills><borders count="${this.borders.length + 1}"><border><left/><right/><top/><bottom/><diagonal/></border>${this.borders.join('')}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${this.xfs.length}">${this.xfs.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`
    files.push(['xl/styles.xml', styles])
    files.push(['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView xWindow="0" yWindow="0" windowWidth="28800" windowHeight="16000"/></bookViews><sheets>${this.sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`])
    files.push(['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${this.sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${this.sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`])
    files.push(['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`])
    files.unshift(['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${ct.join('')}</Types>`])
    return zip(files)
  }
  blob() { return new Blob([this.build() as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }) }
}

/* ---- zip (stored, no compression) ---- */
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0 } return t })()
const crc32 = (b: Uint8Array) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
function zip(files: [string, string][]): Uint8Array {
  const enc = new TextEncoder(), parts: Uint8Array[] = [], central: Uint8Array[] = []
  let off = 0
  const u16 = (v: number) => [v & 255, (v >> 8) & 255], u32 = (v: number) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255]
  for (const [name, text] of files) {
    const nm = enc.encode(name), data = enc.encode(text), crc = crc32(data)
    const head = new Uint8Array([...u32(0x04034b50), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(nm.length), ...u16(0)])
    parts.push(head, nm, data)
    central.push(new Uint8Array([...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(nm.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off)]), nm)
    off += head.length + nm.length + data.length
  }
  const cdSize = central.reduce((a, b) => a + b.length, 0)
  const end = new Uint8Array([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(cdSize), ...u32(off), ...u16(0)])
  const all = [...parts, ...central, end], out = new Uint8Array(all.reduce((a, b) => a + b.length, 0))
  let p = 0; for (const x of all) { out.set(x, p); p += x.length }
  return out
}

/** quick one-sheet workbook from a table (header + rows) */
export function tableXlsx(sheetName: string, title: string, header: string[], rows: (string | number | null)[][], widths?: number[]) {
  const wb = new Workbook(), ws = wb.add(sheetName)
  ws.put(1, 1, title, { b: true, sz: 15, color: '0F7F73' }); ws.heights.set(1, 26)
  header.forEach((h, i) => ws.put(3, i + 1, h, { b: true, color: 'FFFFFF', bg: '0F7F73', h: 'center', wrap: true, border: 'all' }))
  ws.heights.set(3, 30)
  rows.forEach((r, ri) => r.forEach((v, ci) => ws.put(4 + ri, ci + 1, v, { border: 'all', h: typeof v === 'number' ? 'right' : 'left', fmt: typeof v === 'number' && !Number.isInteger(v) ? '#,##0.0##' : undefined })))
  ws.widths = widths ?? header.map(h => Math.max(12, Math.min(34, h.length + 4)))
  ws.freeze = [3, 0]
  return wb.blob()
}
