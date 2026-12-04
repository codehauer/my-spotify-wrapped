/** Messages between the app and the Python worker (worker.ts). */

export interface AnalyzeOptions {
  /** IANA timezone for hours and weekdays, e.g. "Europe/Berlin". */
  timezone: string
  /** Length of the rankings. */
  topN: number
  /** Look up genres on MusicBrainz (sends artist names, nothing else). */
  genres: boolean
  /** How many of the most played artists to look up. */
  genreArtists: number
}

export interface ExportFile {
  name: string
  buffer: ArrayBuffer
}

export type Stage = 'boot' | 'read' | 'genres' | 'compute'

export interface Progress {
  stage: Stage
  message: string
  done?: number
  total?: number
}

export interface Summary {
  streams: number
  artists: number
  first: string | null
  last: string | null
  has_genres: boolean
}

export type Request =
  | { id: number; type: 'boot' }
  | { id: number; type: 'analyze'; files: ExportFile[]; options: AnalyzeOptions }
  | { id: number; type: 'demo'; options: AnalyzeOptions }
  | { id: number; type: 'skip-genres' }

export type Response =
  | { id: number; type: 'progress'; progress: Progress }
  | { id: number; type: 'result'; report: string; summary: Summary; notice?: string }
  | { id: number; type: 'error'; message: string }
