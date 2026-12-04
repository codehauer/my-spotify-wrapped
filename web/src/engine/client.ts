import type { AnalyzeOptions, ExportFile, Progress, Request, Response, Summary } from './protocol'

export type { AnalyzeOptions, Progress, Summary } from './protocol'

export interface AnalysisResult {
  report: string
  summary: Summary
  notice?: string
}

type Pending = { resolve: (r: AnalysisResult) => void; reject: (e: Error) => void; onProgress?: (p: Progress) => void }

/**
 * On the first visit, wait (briefly) until the service worker controls the page:
 * only then do the worker's downloads of the Python runtime end up in the offline cache.
 */
function serviceWorkerControl(timeoutMs = 4000): Promise<void> {
  const sw = navigator.serviceWorker
  if (!sw || sw.controller || !import.meta.env.PROD) return Promise.resolve()
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer)
      sw.removeEventListener('controllerchange', done)
      resolve()
    }
    const timer = setTimeout(done, timeoutMs)
    sw.addEventListener('controllerchange', done)
  })
}

/** Typed promise API around the Python worker. One worker (one Python) per page. */
class Engine {
  private worker: Worker | null = null
  private ready: Promise<void> | null = null
  private nextId = 1
  private pending = new Map<number, Pending>()

  private get instance(): Worker {
    if (!this.worker) {
      this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: 'python' })
      this.worker.onmessage = (event: MessageEvent<Response>) => this.receive(event.data)
      this.worker.onerror = (event) => {
        for (const p of this.pending.values()) p.reject(new Error(event.message || 'The analysis engine crashed.'))
        this.pending.clear()
        this.worker?.terminate()
        this.worker = null
      }
    }
    return this.worker
  }

  private receive(message: Response) {
    const pending = this.pending.get(message.id)
    if (!pending) return
    if (message.type === 'progress') {
      pending.onProgress?.(message.progress)
      return
    }
    this.pending.delete(message.id)
    if (message.type === 'result') pending.resolve({ report: message.report, summary: message.summary, notice: message.notice })
    else pending.reject(new Error(message.message))
  }

  private async send(request: Request, transfer: Transferable[] = [], onProgress?: (p: Progress) => void): Promise<AnalysisResult> {
    this.ready ??= serviceWorkerControl()
    await this.ready
    return new Promise((resolve, reject) => {
      this.pending.set(request.id, { resolve, reject, onProgress })
      this.instance.postMessage(request, transfer)
    })
  }

  /** Start loading Python in the background (e.g. while the user picks files). */
  warmUp() {
    void this.send({ id: this.nextId++, type: 'boot' }).catch(() => {})
  }

  async analyze(files: File[], options: AnalyzeOptions, onProgress?: (p: Progress) => void): Promise<AnalysisResult> {
    const payload: ExportFile[] = await Promise.all(
      files.map(async (file) => ({ name: file.webkitRelativePath || file.name, buffer: await file.arrayBuffer() })),
    )
    return this.send({ id: this.nextId++, type: 'analyze', files: payload, options }, payload.map((f) => f.buffer), onProgress)
  }

  demo(options: AnalyzeOptions, onProgress?: (p: Progress) => void): Promise<AnalysisResult> {
    return this.send({ id: this.nextId++, type: 'demo', options }, [], onProgress)
  }

  skipGenres() {
    this.worker?.postMessage({ id: 0, type: 'skip-genres' } satisfies Request)
  }
}

export const engine = new Engine()

/** Only these files can contain the streaming history; everything else in an export is ignored. */
export function isExportFile(file: File): boolean {
  return /\.(json|zip)$/i.test(file.name)
}
