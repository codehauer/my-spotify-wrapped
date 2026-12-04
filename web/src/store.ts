import { useSyncExternalStore } from 'react'
import { engine, type AnalyzeOptions, type Progress } from './engine/client'
import { deleteSavedReport, loadSavedReport, readPreference, saveReport, writePreference } from './storage'
import type { Report } from './types'

export type Source = 'export' | 'demo'

export type Job =
  | { status: 'idle' }
  | { status: 'running'; source: Source; progress: Progress }
  | { status: 'error'; message: string }

export interface State {
  job: Job
  report: Report | null
  source: Source | null
  /** A message about the last analysis, e.g. that the genre lookup was incomplete. */
  notice: string | null
  /** Whether the report is kept in this browser (IndexedDB). */
  keep: boolean
  /** True once a saved report has been looked for. */
  restored: boolean
}

const isBool = (v: unknown): v is boolean => typeof v === 'boolean'

let state: State = {
  job: { status: 'idle' },
  report: null,
  source: null,
  notice: null,
  keep: readPreference('keep', false, isBool),
  restored: false,
}
const listeners = new Set<() => void>()

function set(patch: Partial<State>) {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}

export const store = {
  get: () => state,
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },

  /** Restores the report kept on this device (once per page load). */
  async restore(): Promise<Report | null> {
    if (!state.restored) {
      const saved = state.keep && !state.report ? await loadSavedReport() : null
      set({ restored: true, ...(saved && !state.report ? { report: JSON.parse(saved.json) as Report, source: saved.source } : {}) })
    }
    return state.report
  },

  async analyze(input: File[] | 'demo', options: AnalyzeOptions): Promise<boolean> {
    const source: Source = input === 'demo' ? 'demo' : 'export'
    set({ job: { status: 'running', source, progress: { stage: 'boot', message: 'Getting ready…' } }, notice: null })
    const onProgress = (progress: Progress) => set({ job: { status: 'running', source, progress } })
    try {
      const result = input === 'demo' ? await engine.demo(options, onProgress) : await engine.analyze(input, options, onProgress)
      const report = JSON.parse(result.report) as Report
      set({ job: { status: 'idle' }, report, source, notice: result.notice ?? null })
      if (state.keep) await saveReport({ json: result.report, savedAt: new Date().toISOString(), source }).catch(() => {})
      return true
    } catch (error) {
      set({ job: { status: 'error', message: error instanceof Error ? error.message : String(error) } })
      return false
    }
  },

  skipGenres() {
    engine.skipGenres()
  },

  async setKeep(keep: boolean) {
    writePreference('keep', keep)
    set({ keep })
    if (!keep) await deleteSavedReport()
    else if (state.report) {
      await saveReport({ json: JSON.stringify(state.report), savedAt: new Date().toISOString(), source: state.source ?? 'export' }).catch(() => {})
    }
  },

  /** Drops the report from memory (and from this device). */
  async forget() {
    set({ report: null, source: null, notice: null, job: { status: 'idle' } })
    await deleteSavedReport()
  },

  dismissError() {
    if (state.job.status === 'error') set({ job: { status: 'idle' } })
  },
}

export function useStore<T>(select: (s: State) => T): T {
  return useSyncExternalStore(store.subscribe, () => select(state))
}
