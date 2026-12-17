/* "Put reading with AI": sends photos / PDF of the paper logsheet to Claude, gets back what is WRITTEN (raw text only),
   then everything is checked by plain code in review.ts. The AI never decides what goes into the logsheet. */
import { AREAS } from '../data/schema'

export interface AiCell { t: string; raw: string; c: 'h' | 'm' | 'l'; alt?: string }
export interface AiRow { asset: string; key: string; label: string; unit?: string; file?: number; page?: number; cells: AiCell[] }
export interface AiState { asset: string; t: string; word: string; c: 'h' | 'm' | 'l'; file?: number; page?: number }
export interface AiOut {
  forms: { file?: number; page?: number; name: string; dateWritten: string | null }[]
  rows: AiRow[]; states: AiState[]
  notMapped: { form: string; label: string; note?: string }[]
}
export interface AiFile { name: string; mime: string; b64: string; url: string; isPdf: boolean }

export const MODELS = [
  { v: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5 (fast, recommended)' },
  { v: 'claude-opus-5-5', label: 'Claude Opus 5.5 (more careful, slower)' },
  { v: 'claude-fable-5-2', label: 'Claude Fable 5.2 (most careful, slowest)' },
]

/** catalogue of every app field the AI is allowed to map to */
export function catalogue(): string {
  return AREAS.map(ar => `## ${ar.name}\n` + ar.assets.map(a => `- ${a.id} = ${a.name}${a.sub ? ` (${a.sub})` : ''}: ` + a.fields.filter(f => (f.type ?? 'num') === 'num' || f.key === 'state').map(f => f.key === 'state' ? 'state=Unit status' : `${f.key}=${f.label}${f.unit ? ` [${f.unit}]` : ''}`).join('; ')).join('\n')).join('\n')
}

const HINTS = `
KNOWN PAPER FORMS (National Foods engineering logsheets) and how they map. Map ONLY what is listed here or what is obviously the identical quantity at the identical equipment; everything else goes to notMapped.

1) Chiller Log Sheet (FSB/ENG/4/014), landscape, three blocks CHILLER 1 / CHILLER 2 / CHILLER 3 (= CH-01, CH-02, CH-03), 12 time columns each:
   Evaporator "Inlet temp." -> cwIn ; Evaporator "Outlet temp." -> cwOut ; Evaporator "Pressure" (unit kPa, NOT the PSI inlet/outlet rows) -> evapP ;
   Condenser "Inlet temp." -> cdIn ; Condenser "Outlet temp." -> cdOut ; Condenser "Pressure" (kPa) -> condP ; Compressor "Total Run Hour" -> runHrs.
   A diagonal line through a chiller block or the words "Stand By" means that chiller was in stand-by for the columns the line covers -> add a state entry (word "Stand By") for EVERY in-range time column under the line.
   The water analysis / chemical dosing tables at the bottom have no time column -> notMapped.
2) Compressor Log Sheet (FSB/ENG/4/007), landscape, columns per machine: GA-90 = GA90, GA-55VSD = GA55-VSD, GA-45 = GA45, GA-37VSD = GA37-VSD, GA-15 = GA-15P, GA15VSD = GA15VSD, one row per time (8:00, 10:00 ...).
   "Element Outlet Temp." -> elemT of that machine. "Vessel Pressure" (Bar) -> HDR hdrP. Words like "OFF", "Stand By", "Stand Run" written in a machine's cells -> state entry with the word as written.
   NITROGEN GENERATOR block: "Nitrogen Purity" (%) -> NPG50 pur ; "Nitrogen Pressure" (Bar) -> NPG50 press ; "Flow Rate" (m3/h) -> NPG50 flow.
   Dew Point, Load %, Ambient Temperature, Absorber pressures, Comp. air in pressure, Total Running H, Loading H, consumption totals -> notMapped.
3) Water Treatment Log sheet (FSB/ENG/4/022): several blocks, time columns 8:00 ... 6:00 (second table uses 8:30, 10:30 ...).
   Block that contains "MMF / ACF / RO 1 Cartridge / RO 1 First Stage / 2nd stage" is RO 1: "Product water pH" -> RO1 ph ; Conductivity "Product Water" (µS) -> RO1 ec.
   Block headed "R2 Jumbo Filter Pressure / R2 1st Stage ..." is RO 2: "Product water pH" -> RO2 ph ; Conductivity "Product Water" (µS) -> RO2 ec.
   Any other block (e.g. "Tri Stages Total", ACF/Cartridge pressures, flow rates, recovery) -> notMapped. Daily test table (Chlorine, SDI, TDS, Hardness, water generation readings, signatures) -> notMapped.
`

const RULES = (date: string, shiftName: string, from: string, to: string, style: string) => `
TASK: Transcribe the handwritten readings for ${shiftName} of ${date}. Read ONLY printed time columns from ${from} (inclusive) to ${to} (exclusive); ignore every other column.
${style}

RULES (accuracy is far more important than completeness):
1. Return one row per (app asset id, app field key). Create a row only when the paper parameter is the SAME physical quantity at the SAME equipment as that app field. If unsure, do not create a row: add the paper label to notMapped (once per label, not per cell). Never copy one paper value to several assets.
2. For each printed time column in range where the paper has handwriting for that parameter, add a cell: t = the time label exactly as printed on that table (e.g. "8:00", "10:30"); raw = the exact characters written, e.g. "0.2", "02", "113", "6.2" - NEVER correct, round, normalise, add a decimal point, or complete a digit you cannot see; c = "h" if every digit is clearly legible, "m" if probably right, "l" if any digit is doubtful (then put the other plausible reading in alt).
3. Blank cells, a dash, a cell struck through, or a cell inside a ruled-out/diagonal-line area: NO cell. Do not invent values. Do not carry a value across from a neighbouring column; operators often repeat numbers but sometimes change the last digit, so read every cell on its own.
4. unit = the text in the printed Unit column of that row (e.g. "PSI", "kPa", "°C", "Bar", "m3/h", "µS", "h", "%"). Empty string if there is none.
5. states: when a machine is stand-by/off/breakdown for a time column (words written in the cell, or a stand-by line), add {asset, t, word} - word exactly as written. Never add a state just because a cell is empty.
6. file / page: the 1-based number of the attached file and the page inside it where you read the row.
7. forms: one entry per form page you used: name (title and form number if printed), dateWritten = the date handwritten at the top of the page exactly as written, or null if absent/illegible.
8. Do not do arithmetic, do not check ranges, do not comment. Just transcribe.`

const SCHEMA = {
  type: 'object',
  properties: {
    forms: { type: 'array', items: { type: 'object', properties: { file: { type: 'integer' }, page: { type: 'integer' }, name: { type: 'string' }, dateWritten: { type: ['string', 'null'] } }, required: ['name', 'dateWritten'] } },
    rows: { type: 'array', items: { type: 'object', properties: {
      asset: { type: 'string' }, key: { type: 'string' }, label: { type: 'string', description: 'paper parameter name incl. block, e.g. "GA-90 Element Outlet Temp."' }, unit: { type: 'string' }, file: { type: 'integer' }, page: { type: 'integer' },
      cells: { type: 'array', items: { type: 'object', properties: { t: { type: 'string' }, raw: { type: 'string' }, c: { type: 'string', enum: ['h', 'm', 'l'] }, alt: { type: 'string' } }, required: ['t', 'raw', 'c'] } },
    }, required: ['asset', 'key', 'label', 'cells'] } },
    states: { type: 'array', items: { type: 'object', properties: { asset: { type: 'string' }, t: { type: 'string' }, word: { type: 'string' }, c: { type: 'string', enum: ['h', 'm', 'l'] }, file: { type: 'integer' }, page: { type: 'integer' } }, required: ['asset', 't', 'word'] } },
    notMapped: { type: 'array', items: { type: 'object', properties: { form: { type: 'string' }, label: { type: 'string' }, note: { type: 'string' } }, required: ['form', 'label'] } },
  },
  required: ['forms', 'rows', 'states', 'notMapped'],
}

export const STYLE_ROW = 'METHOD: work row by row - finish one parameter across all time columns, then go to the next parameter.'
export const STYLE_COL = 'METHOD: work column by column - for one time column read every parameter from top to bottom, then go to the next time column.'

export function shiftWindow(shift: 'A' | 'B' | 'C'): { name: string; from: string; to: string } {
  return { A: { name: 'Shift A', from: '06:00', to: '14:00' }, B: { name: 'Shift B', from: '14:00', to: '22:00' }, C: { name: 'Shift C', from: '22:00', to: '06:00 (next morning)' } }[shift]
}

export interface RunOpts { key: string; model: string; files: AiFile[]; date: string; shift: 'A' | 'B' | 'C'; style: string; signal?: AbortSignal; onProgress?: (chars: number) => void }

export const GROQ_MODEL = 'qwen/qwen3.8-27b'
export const isGroq = (key: string) => key.trim().startsWith('gsk_')
const JSON_SHAPE = `Answer with ONE JSON object only (no text before or after it, no markdown), exactly this shape:
{"forms":[{"file":1,"page":1,"name":"form title","dateWritten":"date as written or null"}],
 "rows":[{"asset":"CH-01","key":"cwIn","label":"paper parameter name","unit":"°C","file":1,"page":1,"cells":[{"t":"14:00","raw":"9.8","c":"h","alt":"only if a second reading is possible"}]}],
 "states":[{"asset":"GA37-VSD","t":"18:00","word":"Stand By","c":"h","file":1,"page":1}],
 "notMapped":[{"form":"form name","label":"paper parameter that has no place in the app"}]}
c = your confidence for that cell: "h" sure, "m" fairly sure, "l" doubtful (then put the other possible reading in alt). Use empty arrays when there is nothing.`

/** Groq (free): same task, OpenAI-style request, JSON mode. Groq takes at most 3 images per request, so pages are sent in groups of 3. */
async function readGroq(o: RunOpts): Promise<AiOut> {
  const w = shiftWindow(o.shift)
  if (o.files.some(f => f.isPdf)) throw new Error('Groq reads photos only (not PDF). Take photos of the pages, or use an Anthropic key for PDF.')
  const out: AiOut = { forms: [], rows: [], states: [], notMapped: [] }
  for (let off = 0; off < o.files.length; off += 3) {
    const grp = o.files.slice(off, off + 3), content: any[] = []
    grp.forEach((f, i) => { content.push({ type: 'text', text: `File ${i + 1}: ${f.name}` }); content.push({ type: 'image_url', image_url: { url: `data:${f.mime};base64,${f.b64}` } }) })
    content.push({ type: 'text', text: `APP FIELDS YOU MAY MAP TO (asset id = name: field key = label [unit]):\n${catalogue()}\n${HINTS}\n${RULES(o.date, w.name, w.from, w.to, o.style)}\n\n${JSON_SHAPE}` })
    let res: Response
    try {
      res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST', signal: o.signal, headers: { 'content-type': 'application/json', authorization: `Bearer ${o.key.trim()}` },
        body: JSON.stringify({ model: GROQ_MODEL, temperature: 0, max_completion_tokens: 8192, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: 'You are a meticulous data-entry clerk transcribing handwritten industrial logsheets. You copy what is written, exactly. You never guess and never fill gaps. You answer in JSON.' }, { role: 'user', content }] }),
      })
    } catch (e: any) { if (e?.name === 'AbortError') throw e; throw new Error('Could not reach the AI service. Check the internet connection.') }
    if (!res.ok) {
      let msg = ''; try { msg = (await res.json())?.error?.message ?? '' } catch { /* ignore */ }
      if (res.status === 401) throw new Error('The Groq key is not accepted. Check the key (it starts with gsk_).')
      if (res.status === 429) throw new Error('Groq free limit reached for now. Wait a minute and try again.')
      if (res.status === 413) throw new Error('The photos are too big for Groq. Send fewer pages at a time.')
      throw new Error(`Groq refused the request (${res.status}). ${msg}`.trim())
    }
    const j = await res.json(), ch = j?.choices?.[0]
    if (ch?.finish_reason === 'length') throw new Error('The sheet was too big for one read. Send fewer pages at a time.')
    let txt: string = String(ch?.message?.content ?? '').replace(/<think>[\s\S]*?<\/think>/g, '')
    const a = txt.indexOf('{'), b = txt.lastIndexOf('}')
    let d: any; try { d = JSON.parse(txt.slice(a, b + 1)) } catch { throw new Error('The AI answer was not readable. Please try again.') }
    const sh = (x: any) => (typeof x?.file === 'number' ? { ...x, file: x.file + off } : { ...x, file: off + 1 })
    out.forms.push(...(d.forms ?? []).map(sh)); out.rows.push(...(d.rows ?? []).map(sh)); out.states.push(...(d.states ?? []).map(sh)); out.notMapped.push(...(d.notMapped ?? []))
    o.onProgress?.(txt.length)
  }
  return out
}

export async function readSheet(o: RunOpts): Promise<AiOut> {
  if (isGroq(o.key)) return readGroq(o)
  const w = shiftWindow(o.shift)
  const content: any[] = []
  o.files.forEach((f, i) => {
    content.push({ type: 'text', text: `File ${i + 1}: ${f.name}` })
    content.push(f.isPdf ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: f.b64 } } : { type: 'image', source: { type: 'base64', media_type: f.mime, data: f.b64 } })
  })
  content.push({ type: 'text', text: `APP FIELDS YOU MAY MAP TO (asset id = name: field key = label [unit]):\n${catalogue()}\n${HINTS}\n${RULES(o.date, w.name, w.from, w.to, o.style)}` })
  const body = {
    model: o.model, max_tokens: 32000, stream: true,
    system: 'You are a meticulous data-entry clerk transcribing handwritten industrial logsheets for National Foods Ltd, Pakistan. You copy what is written, exactly. You never guess, never smooth, never fill gaps. When in doubt you say so through the confidence field.',
    tools: [{ name: 'record_readings', description: 'Record the transcribed readings', input_schema: SCHEMA }],
    tool_choice: { type: 'tool', name: 'record_readings' },
    messages: [{ role: 'user', content }],
  }
  let res: Response
  try {
    res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', signal: o.signal,
      headers: { 'content-type': 'application/json', 'x-api-key': o.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
      body: JSON.stringify(body),
    })
  } catch (e: any) {
    if (e?.name === 'AbortError') throw e
    throw new Error('Could not reach the AI service. Check the internet connection of this computer.')
  }
  if (!res.ok) {
    let msg = ''
    try { msg = (await res.json())?.error?.message ?? '' } catch { /* ignore */ }
    if (res.status === 401) throw new Error('The AI key is not accepted. Check it in Settings.')
    if (res.status === 429) throw new Error('Too many requests right now. Wait a minute and try again.')
    if (res.status === 529 || res.status >= 500) throw new Error('The AI service is busy. Try again in a minute.')
    throw new Error(`The AI service refused the request (${res.status}). ${msg}`.trim())
  }
  const reader = res.body!.getReader(); const dec = new TextDecoder()
  let buf = '', json = '', stop = '', chars = 0
  for (;;) {
    const { done, value } = await reader.read(); if (done) break
    buf += dec.decode(value, { stream: true })
    let i: number
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const ev = buf.slice(0, i); buf = buf.slice(i + 2)
      const line = ev.split('\n').find(l => l.startsWith('data:')); if (!line) continue
      let d: any; try { d = JSON.parse(line.slice(5)) } catch { continue }
      if (d.type === 'content_block_delta' && d.delta?.type === 'input_json_delta') { json += d.delta.partial_json; chars += d.delta.partial_json.length; o.onProgress?.(chars) }
      else if (d.type === 'message_delta' && d.delta?.stop_reason) stop = d.delta.stop_reason
      else if (d.type === 'error') throw new Error(d.error?.message ?? 'The AI service stopped with an error.')
    }
  }
  if (stop === 'max_tokens') throw new Error('The sheet was too big for one read. Upload fewer pages at a time.')
  let out: any
  try { out = JSON.parse(json) } catch { throw new Error('The AI answer was incomplete. Please try again.') }
  return { forms: out.forms ?? [], rows: out.rows ?? [], states: out.states ?? [], notMapped: out.notMapped ?? [] }
}

/** read a picked file: images are shrunk (long side 2400 px) so phone photos upload quickly */
export async function prepFile(f: File): Promise<AiFile> {
  const isPdf = f.type === 'application/pdf' || /\.pdf$/i.test(f.name)
  if (isPdf) {
    if (f.size > 24 * 1024 * 1024) throw new Error(`${f.name} is larger than 24 MB. Scan at lower quality or split it.`)
    const buf = await f.arrayBuffer()
    return { name: f.name, mime: 'application/pdf', isPdf: true, b64: b64(new Uint8Array(buf)), url: URL.createObjectURL(new Blob([buf], { type: 'application/pdf' })) }
  }
  const url = URL.createObjectURL(f)
  const img = await new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error(`${f.name} is not a picture the browser can open.`)); i.src = url })
  const k = Math.min(1, 2400 / Math.max(img.naturalWidth, img.naturalHeight))
  const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k)
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  const data = c.toDataURL('image/jpeg', 0.92).split(',')[1]
  return { name: f.name, mime: 'image/jpeg', isPdf: false, b64: data, url }
}
function b64(u: Uint8Array) { let s = ''; const n = 0x8000; for (let i = 0; i < u.length; i += n) s += String.fromCharCode(...u.subarray(i, i + n)); return btoa(s) }
