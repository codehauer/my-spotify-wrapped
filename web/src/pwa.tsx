/**
 * Progressive web app helpers: installing, updating and receiving files from the
 * operating system (file handlers on desktop, the share sheet on Android).
 */
import { useEffect, useState, useSyncExternalStore } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { Button } from '@astryxdesign/core/Button'
import { useToast } from '@astryxdesign/core/Toast'

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let deferredPrompt: BeforeInstallPromptEvent | null = null
const installListeners = new Set<() => void>()
const notify = () => installListeners.forEach((l) => l())

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault() // show our own button instead of the mini info bar
    deferredPrompt = event as BeforeInstallPromptEvent
    notify()
  })
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null
    notify()
  })
}

export function isStandalone(): boolean {
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
}

/** iOS has no install prompt; people add the app via Share → Add to Home Screen. */
export function needsIosInstallHint(): boolean {
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  return ios && !isStandalone()
}

/** `install` is set while the browser offers installing the app. */
export function useInstall(): { install: (() => Promise<void>) | null } {
  const available = useSyncExternalStore(
    (l) => {
      installListeners.add(l)
      return () => installListeners.delete(l)
    },
    () => deferredPrompt !== null,
  )
  return {
    install: available
      ? async () => {
          const prompt = deferredPrompt
          if (!prompt) return
          await prompt.prompt()
          await prompt.userChoice
          deferredPrompt = null
          notify()
        }
      : null,
  }
}

/** Registers the service worker and offers a reload when a new version is ready. */
export function UpdatePrompt() {
  const showToast = useToast()
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({ immediate: true })
  useEffect(() => {
    if (!needRefresh) return
    return showToast({
      body: 'A new version of My Spotify Wrapped is available.',
      isAutoHide: false,
      uniqueID: 'pwa-update',
      endContent: <Button label="Reload" size="sm" variant="primary" onClick={() => void updateServiceWorker(true)} />,
    })
  }, [needRefresh, showToast, updateServiceWorker])
  return null
}

interface LaunchParams {
  files: FileSystemFileHandle[]
}

/**
 * Files handed to the installed app by the operating system: "Open with" on the
 * desktop (manifest file_handlers) or the Android share sheet (share_target,
 * stashed by the service worker in a cache).
 */
export function useIncomingFiles(shared: boolean): File[] | null {
  const [files, setFiles] = useState<File[] | null>(null)
  useEffect(() => {
    const queue = (window as { launchQueue?: { setConsumer(consumer: (params: LaunchParams) => void): void } }).launchQueue
    queue?.setConsumer(async (params) => {
      if (params.files.length) setFiles(await Promise.all(params.files.map((h) => h.getFile())))
    })
  }, [])
  useEffect(() => {
    if (!shared || !('caches' in window)) return
    void (async () => {
      const cache = await caches.open(SHARE_CACHE)
      const requests = await cache.keys()
      const received: File[] = []
      for (const request of requests) {
        const response = await cache.match(request)
        if (response) {
          const name = decodeURIComponent(new URL(request.url).pathname.split('/').at(-1) ?? 'shared.zip')
          received.push(new File([await response.blob()], name))
        }
        await cache.delete(request)
      }
      if (received.length) setFiles(received)
    })()
  }, [shared])
  return files
}

export const SHARE_CACHE = 'share-target'
