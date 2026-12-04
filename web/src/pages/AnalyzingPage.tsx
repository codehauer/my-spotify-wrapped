import { useEffect, type CSSProperties } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { Button } from '@astryxdesign/core/Button'
import { Card } from '@astryxdesign/core/Card'
import { HStack, VStack } from '@astryxdesign/core/Layout'
import { ProgressBar } from '@astryxdesign/core/ProgressBar'
import { Heading, Text } from '@astryxdesign/core/Text'
import { Check } from 'lucide-react'
import type { Stage } from '../engine/protocol'
import { store, useStore } from '../store'

const STAGES: { id: Stage; label: string }[] = [
  { id: 'boot', label: 'Start Python' },
  { id: 'read', label: 'Read your export' },
  { id: 'genres', label: 'Look up genres' },
  { id: 'compute', label: 'Compute your statistics' },
]

export function AnalyzingPage() {
  const job = useStore((s) => s.job)
  const report = useStore((s) => s.report)
  const navigate = useNavigate()

  useEffect(() => {
    if (job.status === 'idle') void navigate({ to: report ? '/report/$section' : '/', params: { section: 'overview' }, replace: true })
    if (job.status === 'error') void navigate({ to: '/', replace: true })
  }, [job.status, report, navigate])

  if (job.status !== 'running') return null
  const { progress } = job
  const current = STAGES.findIndex((s) => s.id === progress.stage)
  const counting = progress.total !== undefined && progress.done !== undefined

  return (
    <main className="analyzing">
      <div className="hero-glow" aria-hidden="true">
        <span className="blob blob-1" /><span className="blob blob-2" /><span className="blob blob-3" />
      </div>
      <Card className="analyzing-card">
        <VStack gap={5}>
          <div className="analyzing-eq" aria-hidden="true">
            {Array.from({ length: 12 }, (_, i) => <span key={i} style={{ '--i': i } as CSSProperties} />)}
          </div>
          <VStack gap={1}>
            <Heading level={1}>{job.source === 'demo' ? 'Making up a music life…' : 'Wrapping your music…'}</Heading>
            <Text type="supporting" aria-live="polite">{progress.message}</Text>
          </VStack>
          <ol className="stages">
            {STAGES.filter((s) => s.id !== 'genres' || progress.stage === 'genres').map((stage) => {
              const index = STAGES.findIndex((s) => s.id === stage.id)
              const state = index < current ? 'done' : index === current ? 'active' : 'todo'
              return (
                <li key={stage.id} data-state={state}>
                  <span className="stage-dot" aria-hidden="true">{state === 'done' && <Check size={14} strokeWidth={3} />}</span>
                  <Text weight={state === 'active' ? 'semibold' : undefined} color={state === 'todo' ? 'secondary' : undefined}>
                    {stage.label}
                    <span className="visually-hidden">{state === 'done' ? ' (done)' : state === 'active' ? ' (in progress)' : ''}</span>
                  </Text>
                </li>
              )
            })}
          </ol>
          {counting && (
            <VStack gap={2}>
              <ProgressBar value={progress.done!} max={progress.total!} label={`Genres of ${progress.done} of ${progress.total} artists`} />
              <HStack hAlign="between" vAlign="center" gap={3} wrap="wrap">
                <Text type="supporting" hasTabularNumbers>{progress.done} of {progress.total} artists · cached artists are instant</Text>
                <Button label="Skip the rest" size="sm" variant="secondary" onClick={() => store.skipGenres()} />
              </HStack>
            </VStack>
          )}
          <Text type="supporting">Nothing is uploaded: this all happens on your device.</Text>
        </VStack>
      </Card>
    </main>
  )
}
