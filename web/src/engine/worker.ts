/// <reference lib="webworker" />
/**
 * Runs the shared Python core (../../core) in the browser with Pyodide.
 *
 * Everything happens inside this worker, so the page stays responsive: the
 * export files are written into Pyodide's in-memory file system, parsed and
 * analysed by exactly the same code the terminal UI uses. Nothing is uploaded.
 * The only optional network access is the MusicBrainz genre lookup, which sends
 * artist names (and nothing else) when the user turns it on.
 */
import type { PyodideAPI } from 'pyodide'
import type { PyProxy } from 'pyodide/ffi'
import type { AnalyzeOptions, ExportFile, Progress, Request, Response as Reply, Summary } from './protocol'

declare const self: DedicatedWorkerGlobalScope

const BASE = new URL(import.meta.env.BASE_URL, self.location.origin)
const PYODIDE_URL = new URL(__PYODIDE_DIR__, BASE).href
const EXPORT_DIR = '/export'
const MUSICBRAINZ_DELAY_MS = 1100
const MUSICBRAINZ_CACHE = 'musicbrainz-v1'

interface Core {
  session: PyProxy & {
    load_path(path: string, timezone: string): string
    load_demo(timezone: string): string
    top_artists(limit: number): string
    report(topN: number, tagsJson: string | null): string
  }
  musicbrainz_url(artist: string): string
  parse_musicbrainz(artist: string, resultJson: string): string
}

let core: Promise<{ pyodide: PyodideAPI; api: Core }> | null = null
let skipGenres = false

function post(message: Reply) {
  self.postMessage(message)
}

function boot(report: (p: Progress) => void) {
  core ??= (async () => {
    report({ stage: 'boot', message: 'Starting Python in your browser…' })
    const { loadPyodide } = (await import(/* @vite-ignore */ `${PYODIDE_URL}pyodide.mjs`)) as typeof import('pyodide')
    const pyodide = await loadPyodide({ indexURL: PYODIDE_URL })
    report({ stage: 'boot', message: 'Loading pandas and the statistics engine…' })
    await pyodide.loadPackage([...__PY_PACKAGES__, new URL(__CORE_WHEEL__, BASE).href], { messageCallback: () => {} })
    const module = pyodide.pyimport('spotify_wrapped_core.browser') as PyProxy & {
      Session: () => Core['session']
      musicbrainz_url: Core['musicbrainz_url']
      parse_musicbrainz: Core['parse_musicbrainz']
    }
    const api: Core = {
      session: module.Session(),
      musicbrainz_url: module.musicbrainz_url,
      parse_musicbrainz: module.parse_musicbrainz,
    }
    return { pyodide, api }
  })()
  core.catch(() => {
    core = null // allow a retry, e.g. after the connection came back
  })
  return core
}

/** The last line of a Python traceback, without the exception's module path. */
function cleanError(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error)
  const last = text.trim().split('\n').filter(Boolean).at(-1) ?? text
  return last.replace(/^[\w.]+(Error|Exception): /, '')
}

function writeExport(pyodide: PyodideAPI, files: ExportFile[]) {
  const fs = pyodide.FS
  try {
    for (const name of fs.readdir(EXPORT_DIR) as string[]) if (name !== '.' && name !== '..') fs.unlink(`${EXPORT_DIR}/${name}`)
  } catch {
    fs.mkdir(EXPORT_DIR)
  }
  files.forEach((file, index) => {
    // Flatten folder uploads; the index keeps equally named files apart.
    const safe = file.name.split('/').at(-1)!.replace(/[^\w.\- ]/g, '_')
    fs.writeFile(`${EXPORT_DIR}/${index}-${safe}`, new Uint8Array(file.buffer))
  })
}

function clearExport(pyodide: PyodideAPI) {
  for (const name of pyodide.FS.readdir(EXPORT_DIR) as string[]) {
    if (name !== '.' && name !== '..') pyodide.FS.unlink(`${EXPORT_DIR}/${name}`)
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function openCache(): Promise<Cache | null> {
  try {
    return 'caches' in self ? await caches.open(MUSICBRAINZ_CACHE) : null
  } catch {
    return null
  }
}

/** Fetches the MusicBrainz tags of the top artists (cached, rate limited); returns JSON {artist: tags | null}. */
async function lookUpGenres(api: Core, options: AnalyzeOptions, report: (p: Progress) => void): Promise<{ tags: string; notice?: string }> {
  const artists = JSON.parse(api.session.top_artists(options.genreArtists)) as string[]
  const tags: Record<string, unknown> = {}
  const cache = await openCache()
  let failures = 0
  let lastRequest = 0
  let notice: string | undefined
  skipGenres = false
  for (const [index, artist] of artists.entries()) {
    if (skipGenres) {
      notice = `Genre lookup skipped after ${index} of ${artists.length} artists.`
      break
    }
    report({ stage: 'genres', message: `Looking up genres: ${artist}`, done: index, total: artists.length })
    const url = api.musicbrainz_url(artist)
    let body = cache ? await (await cache.match(url))?.text() : undefined
    if (body === undefined) {
      if (!navigator.onLine) {
        notice = 'You are offline, so genres were only taken from earlier lookups.'
        continue
      }
      await sleep(Math.max(0, lastRequest + MUSICBRAINZ_DELAY_MS - Date.now()))
      lastRequest = Date.now()
      try {
        const response = await fetch(url, { headers: { Accept: 'application/json' }, credentials: 'omit', referrerPolicy: 'no-referrer' })
        if (response.status === 503) {
          // Rate limited: wait a little longer and try this artist once more.
          await sleep(3000)
          lastRequest = Date.now()
          const retry = await fetch(url, { headers: { Accept: 'application/json' }, credentials: 'omit', referrerPolicy: 'no-referrer' })
          if (!retry.ok) throw new Error(`HTTP ${retry.status}`)
          body = await retry.text()
        } else {
          if (!response.ok) throw new Error(`HTTP ${response.status}`)
          body = await response.text()
        }
        failures = 0
        await cache?.put(url, new Response(body, { headers: { 'Content-Type': 'application/json' } }))
      } catch (error) {
        if (++failures >= 3) {
          notice = `MusicBrainz is not reachable (${cleanError(error)}), so some genres are missing.`
          break
        }
        continue
      }
    }
    tags[artist] = JSON.parse(api.parse_musicbrainz(artist, body))
  }
  return { tags: JSON.stringify(tags), notice }
}

async function analyze(id: number, files: ExportFile[] | null, options: AnalyzeOptions) {
  const report = (progress: Progress) => post({ id, type: 'progress', progress })
  const { pyodide, api } = await boot(report)
  let summary: Summary
  if (files) {
    const megabytes = files.reduce((sum, f) => sum + f.buffer.byteLength, 0) / 1e6
    report({ stage: 'read', message: `Reading ${files.length === 1 ? files[0].name : `${files.length} files`} (${megabytes.toFixed(1)} MB)…` })
    writeExport(pyodide, files)
    try {
      summary = JSON.parse(api.session.load_path(EXPORT_DIR, options.timezone)) as Summary
    } finally {
      clearExport(pyodide)
    }
  } else {
    report({ stage: 'read', message: 'Generating a fictional listening history…' })
    summary = JSON.parse(api.session.load_demo(options.timezone)) as Summary
  }
  let tags: string | null = null
  let notice: string | undefined
  if (options.genres && !summary.has_genres) {
    ;({ tags, notice } = await lookUpGenres(api, options, report))
  }
  report({ stage: 'compute', message: `Crunching ${summary.streams.toLocaleString()} streams…` })
  const result = api.session.report(options.topN, tags)
  post({ id, type: 'result', report: result, summary, notice })
}

self.onmessage = (event: MessageEvent<Request>) => {
  const request = event.data
  const fail = (error: unknown) => post({ id: request.id, type: 'error', message: cleanError(error) })
  switch (request.type) {
    case 'boot':
      boot(() => {}).then(() => post({ id: request.id, type: 'progress', progress: { stage: 'boot', message: 'Ready' } }), fail)
      break
    case 'analyze':
      analyze(request.id, request.files, request.options).catch(fail)
      break
    case 'demo':
      analyze(request.id, null, request.options).catch(fail)
      break
    case 'skip-genres':
      skipGenres = true
      break
  }
}
