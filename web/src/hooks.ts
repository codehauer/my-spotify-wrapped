import { useSyncExternalStore } from 'react'

/** Tracks a CSS media query. */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query)
      list.addEventListener('change', onChange)
      return () => list.removeEventListener('change', onChange)
    },
    () => window.matchMedia(query).matches,
    () => false,
  )
}

/** Phones (portrait): charts switch to compact, vertical layouts. Keep in sync with styles.css. */
export const useIsNarrow = () => useMediaQuery('(max-width: 639px)')

/** Laptops and landscape tablets: navigation sits in the top bar instead of the bottom tab bar. */
export const useIsWide = () => useMediaQuery('(min-width: 900px)')

/** Minimum width of a chart card in a grid: two columns on laptops, one on phones. */
export const useCardMinWidth = () => (useIsNarrow() ? 260 : 420)
