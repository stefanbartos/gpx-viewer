import type { Track } from './types'

// One IndexedDB store: each track under its id, plus the list order under ORDER.
const STORE = 'tracks'
const ORDER = '__order'

const promisify = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })

let connection: Promise<IDBDatabase> | undefined
function open() {
  return (connection ??= (() => {
    const request = indexedDB.open('gpx-viewer', 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    return promisify(request)
  })())
}

export async function loadTracks(): Promise<Track[]> {
  const store = (await open()).transaction(STORE).objectStore(STORE)
  const [order, keys, values] = await Promise.all([
    promisify(store.get(ORDER)) as Promise<string[] | undefined>,
    promisify(store.getAllKeys()),
    promisify(store.getAll()),
  ])
  const byId = new Map(keys.map((key, i) => [key, values[i] as Track]))
  return (order ?? []).flatMap((id) => byId.get(id) ?? [])
}

/** Writes only what differs from `previous`; tracks are immutable, so identity tells. */
export async function saveTracks(previous: Track[], next: Track[]): Promise<void> {
  const tx = (await open()).transaction(STORE, 'readwrite')
  const store = tx.objectStore(STORE)
  const old = new Map(previous.map((t) => [t.id, t]))
  for (const t of next) {
    if (old.get(t.id) !== t) store.put(t, t.id)
    old.delete(t.id)
  }
  for (const id of old.keys()) store.delete(id)
  store.put(next.map((t) => t.id), ORDER)
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = tx.onabort = () => reject(tx.error)
  })
}
