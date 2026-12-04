import { createContext, use, useState, type ReactNode } from 'react'
import { readPreference, writePreference } from './storage'

export type ColorMode = 'system' | 'light' | 'dark'

const isMode = (v: unknown): v is ColorMode => v === 'system' || v === 'light' || v === 'dark'

const ColorModeContext = createContext<{ mode: ColorMode; setMode: (mode: ColorMode) => void }>({
  mode: 'system',
  setMode: () => {},
})

export function ColorModeProvider({ children }: { children: (mode: ColorMode) => ReactNode }) {
  const [mode, setModeState] = useState<ColorMode>(() => readPreference('mode', 'system', isMode))
  const setMode = (next: ColorMode) => {
    setModeState(next)
    writePreference('mode', next)
  }
  return <ColorModeContext value={{ mode, setMode }}>{children(mode)}</ColorModeContext>
}

export const useColorMode = () => use(ColorModeContext)
