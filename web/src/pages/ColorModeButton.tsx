import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Moon, Sun, SunMoon } from 'lucide-react'
import { useColorMode, type ColorMode } from '../colorMode'

export function ColorModeButton() {
  const { mode, setMode } = useColorMode()
  const next: ColorMode = mode === 'system' ? 'dark' : mode === 'dark' ? 'light' : 'system'
  return (
    <IconButton
      label={`Color mode: ${mode}. Switch to ${next}`}
      tooltip={`Theme: ${mode}`}
      variant="ghost"
      size="sm"
      icon={<Icon icon={mode === 'system' ? SunMoon : mode === 'dark' ? Moon : Sun} />}
      onClick={() => setMode(next)}
    />
  )
}
