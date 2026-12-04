/**
 * Everything the app keeps on this device. Nothing here ever leaves the browser.
 *
 * - preferences (color mode, analysis options) in localStorage;
 * - the computed report (never the raw export) in IndexedDB, only when the user
 *   turned on "Keep on this device".
 */

const PREFIX = 'my-spotify-wrapped:'
const DB_NAME = 'my-spotify-wrapped'
const STORE = 'reports'
const REPORT_KEY = 'last'

export function readPreference<T>(key: string, fallback: T, valid: (value: unknown) => value is T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key)
    if (raw !== null) {
      const parsed: unknown = JSON.parse(raw)
      if (valid(parsed)) return parsed
    }
  } catch {
    // Storage can be unavailable (private mode, blocked site data).
  }
  return fallback
}

export function writePreference(key: string, value: unknown) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value))
  } catch {
    // Ignore: the choice just won't be remembered.
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function transact<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb()
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = run(db.transaction(STORE, mode).objectStore(STORE))
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  } finally {
    db.close()
  }
}

export interface SavedReport {
  json: string
  savedAt: string
  source: 'export' | 'demo'
}

export async function saveReport(report: SavedReport): Promise<void> {
  await transact('readwrite', (s) => s.put(report, REPORT_KEY))
}

export async function loadSavedReport(): Promise<SavedReport | null> {
  try {
    return ((await transact('readonly', (s) => s.get(REPORT_KEY))) as SavedReport | undefined) ?? null
  } catch {
    return null
  }
}

export async function deleteSavedReport(): Promise<void> {
  try {
    await transact('readwrite', (s) => s.delete(REPORT_KEY))
  } catch {
    // Nothing stored.
  }
}
