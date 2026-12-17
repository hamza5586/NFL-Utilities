/* Permanent browser-side storage (IndexedDB): holds years of logsheets, far beyond localStorage limits. */
import type { Sheet } from './store'

const DB = 'nfl-utilities', VER = 1
let dbp: Promise<IDBDatabase> | null = null
const open = () => dbp ??= new Promise((res, rej) => {
  const rq = indexedDB.open(DB, VER)
  rq.onupgradeneeded = () => { const d = rq.result; d.createObjectStore('sheets', { keyPath: 'key' }); d.createObjectStore('meta') }
  rq.onsuccess = () => res(rq.result)
  rq.onerror = () => rej(rq.error)
})
const wrap = <T,>(rq: IDBRequest<T>) => new Promise<T>((res, rej) => { rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error) })
const tx = async (store: string, mode: IDBTransactionMode) => (await open()).transaction(store, mode).objectStore(store)

export async function loadAll(): Promise<{ sheets: Sheet[]; meta: any | null }> {
  const d = await open(); const t = d.transaction(['sheets', 'meta'], 'readonly')
  const [sheets, meta] = await Promise.all([wrap(t.objectStore('sheets').getAll()), wrap(t.objectStore('meta').get('main'))])
  return { sheets: sheets as Sheet[], meta: meta ?? null }
}
export const putSheet = async (s: Sheet) => { await wrap((await tx('sheets', 'readwrite')).put(JSON.parse(JSON.stringify(s)))) }
export const putSheets = async (list: Sheet[]) => {
  const d = await open(); const t = d.transaction('sheets', 'readwrite'); const st = t.objectStore('sheets')
  list.forEach(s => st.put(JSON.parse(JSON.stringify(s))))
  await new Promise<void>((res, rej) => { t.oncomplete = () => res(); t.onerror = () => rej(t.error) })
}
export const deleteSheets = async (keys: string[]) => {
  const d = await open(); const t = d.transaction('sheets', 'readwrite'); const st = t.objectStore('sheets')
  keys.forEach(k => st.delete(k))
  await new Promise<void>((res, rej) => { t.oncomplete = () => res(); t.onerror = () => rej(t.error) })
}
export const putMeta = async (m: unknown) => { await wrap((await tx('meta', 'readwrite')).put(JSON.parse(JSON.stringify(m)), 'main')) }
export const wipe = async () => { await wrap((await tx('sheets', 'readwrite')).clear()); await wrap((await tx('meta', 'readwrite')).clear()) }
