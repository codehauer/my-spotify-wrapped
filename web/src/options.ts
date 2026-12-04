import type { AnalyzeOptions } from './engine/client'
import { readPreference, writePreference } from './storage'

export const TOP_N_CHOICES = [5, 10, 25] as const
export const GENRE_ARTIST_CHOICES = [50, 100, 250] as const

/** The timezone of this device, used for hours and weekdays. */
export function deviceTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

export function allTimezones(): string[] {
  let zones: string[] = []
  try {
    zones = Intl.supportedValuesOf('timeZone')
  } catch {
    // Older browsers: only offer this device's timezone and UTC.
  }
  // The device zone (e.g. "UTC") is not always part of the list.
  return [...new Set([deviceTimezone(), 'UTC', ...zones])]
}

const isOptions = (v: unknown): v is Omit<AnalyzeOptions, 'timezone'> =>
  typeof v === 'object' && v !== null && 'topN' in v && 'genres' in v && 'genreArtists' in v

export function readOptions(): AnalyzeOptions {
  const saved = readPreference('options', { topN: 10, genres: false, genreArtists: 100 }, isOptions)
  return { ...saved, timezone: deviceTimezone() }
}

export function writeOptions(options: AnalyzeOptions) {
  // The timezone is re-detected on every visit (people travel); the rest is remembered.
  writePreference('options', { topN: options.topN, genres: options.genres, genreArtists: options.genreArtists })
}

/** Rough duration of a MusicBrainz lookup (one request per 1.1 seconds; cached artists are free). */
export function lookupMinutes(artists: number): number {
  return Math.max(1, Math.round((artists * 1.1) / 60))
}
