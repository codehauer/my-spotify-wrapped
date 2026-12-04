import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Card } from '@astryxdesign/core/Card'
import { HStack, VStack } from '@astryxdesign/core/Layout'
import { Switch } from '@astryxdesign/core/Switch'
import { Heading, Text } from '@astryxdesign/core/Text'
import { ShieldCheck } from 'lucide-react'
import { store, useStore } from '../store'

/** What happens with the data, and the controls to keep or forget the report. */
export function DataCard() {
  const keep = useStore((s) => s.keep)
  const source = useStore((s) => s.source)
  const notice = useStore((s) => s.notice)
  return (
    <VStack gap={3}>
      {notice && <Banner status="warning" title={notice} isDismissable />}
      <Card className="data-card">
        <VStack gap={3}>
          <HStack gap={2} vAlign="center">
            <ShieldCheck size={20} aria-hidden="true" className="data-card-icon" />
            <Heading level={3}>Your data stays with you</Heading>
          </HStack>
          <Text type="supporting">
            {source === 'demo'
              ? 'This report shows a fictional listening history.'
              : 'This report was computed in your browser. Your export was not uploaded anywhere, and it is not stored.'}
          </Text>
          <HStack gap={4} vAlign="center" hAlign="between" wrap="wrap">
            <Switch
              label="Keep this report on this device"
              description="Shows it again next time, also offline. Only the statistics are kept, not your export."
              value={keep}
              onChange={(value) => void store.setKeep(value)}
            />
            <Button label="Forget this report" variant="secondary" onClick={() => void store.forget()} />
          </HStack>
        </VStack>
      </Card>
    </VStack>
  )
}
