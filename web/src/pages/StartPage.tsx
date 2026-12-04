import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Card } from '@astryxdesign/core/Card'
import { FileInput } from '@astryxdesign/core/FileInput'
import { Grid } from '@astryxdesign/core/Grid'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { HStack, Layout, LayoutContent, VStack } from '@astryxdesign/core/Layout'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { Selector } from '@astryxdesign/core/Selector'
import { Switch } from '@astryxdesign/core/Switch'
import { Heading, Text } from '@astryxdesign/core/Text'
import { TopNav, TopNavHeading } from '@astryxdesign/core/TopNav'
import { Download, FolderOpen, Lock, Share, Smartphone, WifiOff } from 'lucide-react'
import { engine, isExportFile } from '../engine/client'
import { useIsWide } from '../hooks'
import { GENRE_ARTIST_CHOICES, TOP_N_CHOICES, allTimezones, lookupMinutes, readOptions, writeOptions } from '../options'
import { needsIosInstallHint, useIncomingFiles, useInstall } from '../pwa'
import { store, useStore } from '../store'
import { Equalizer } from '../report/sections'
import { ColorModeButton } from './ColorModeButton'
import type { AnalyzeOptions } from '../engine/client'

const SPOTIFY_PRIVACY_URL = 'https://www.spotify.com/account/privacy/'
const REPO_URL = 'https://github.com/codehauer/my-spotify-wrapped'

/** Folder upload is a desktop feature; phones and tablets get the ZIP straight from Spotify's email. */
const canPickFolder = () =>
  typeof document !== 'undefined' && 'webkitdirectory' in document.createElement('input') && !window.matchMedia('(pointer: coarse)').matches

export function StartPage() {
  const navigate = useNavigate()
  const search = useSearch({ from: '/' })
  const wide = useIsWide()
  const report = useStore((s) => s.report)
  const job = useStore((s) => s.job)
  const keep = useStore((s) => s.keep)
  const { install } = useInstall()
  const [files, setFiles] = useState<File[]>([])
  const [options, setOptions] = useState<AnalyzeOptions>(() => {
    const saved = readOptions()
    return search.genres ? { ...saved, genres: true } : saved
  })
  const folderInput = useRef<HTMLInputElement>(null)
  const timezones = useMemo(() => allTimezones().map((tz) => ({ value: tz, label: tz.replaceAll('_', ' ') })), [])
  const incoming = useIncomingFiles(search.shared === true)

  // Start Python while the user is still picking files: it takes a few seconds the first time.
  useEffect(() => engine.warmUp(), [])
  useEffect(() => {
    if (incoming?.length) setFiles(incoming.filter(isExportFile))
  }, [incoming])

  const update = (patch: Partial<AnalyzeOptions>) => {
    const next = { ...options, ...patch }
    setOptions(next)
    writeOptions(next)
  }

  const start = (input: File[] | 'demo') => {
    void store.analyze(input, options)
    void navigate({ to: '/analyzing' })
  }

  const selected = files.filter(isExportFile)
  const ignored = files.length - selected.length
  const errorMessage = job.status === 'error' ? job.message : null

  return (
    <Layout
      height="auto"
      header={
        <TopNav
          label="My Spotify Wrapped"
          heading={<TopNavHeading logo={<Equalizer />} heading="My Spotify Wrapped" />}
          endContent={
            <HStack gap={1} vAlign="center">
              {install && (
                <IconButton label="Install the app" tooltip="Install the app" variant="ghost" size="sm" icon={<Icon icon={Download} />} onClick={() => void install()} />
              )}
              <ColorModeButton />
            </HStack>
          }
        />
      }
      content={
        <LayoutContent padding={wide ? 6 : 4}>
          <main className="page start-page">
            <VStack gap={wide ? 10 : 8}>
              <section className="hero start-hero">
                <div className="hero-glow" aria-hidden="true">
                  <span className="blob blob-1" /><span className="blob blob-2" /><span className="blob blob-3" /><span className="blob blob-4" />
                </div>
                <VStack gap={3}>
                  <span className="privacy-pill"><Lock size={14} aria-hidden="true" /> Private by design: your data never leaves this device</span>
                  <div className="hero-title"><Text type="display-2" as="h1">Your music, wrapped. Any time of the year.</Text></div>
                  <Text type="large" color="secondary">
                    Drop in your Spotify data export and see your top artists and tracks, your listening habits, your genres and
                    your holy trinity. Everything is computed right here in your browser.
                  </Text>
                  <div className="hero-eq" aria-hidden="true">
                    {Array.from({ length: 28 }, (_, i) => <span key={i} style={{ '--i': i } as CSSProperties} />)}
                  </div>
                </VStack>
              </section>

              {errorMessage && (
                <Banner status="error" title="That did not work" description={errorMessage} isDismissable onDismiss={() => store.dismissError()} />
              )}

              {report && (
                <Banner
                  status="info"
                  title={keep ? 'Your last report is saved on this device' : 'Your last report is still open'}
                  endContent={
                    <HStack gap={2}>
                      <Button label="Open report" size="sm" variant="primary" onClick={() => void navigate({ to: '/report/$section', params: { section: 'overview' } })} />
                      <Button label="Forget" size="sm" variant="secondary" onClick={() => void store.forget()} />
                    </HStack>
                  }
                />
              )}

              <div className="start-grid">
                <Card className="upload-card tone tone-green">
                  <VStack gap={5}>
                    <VStack gap={1}>
                      <Heading level={2}>Analyse your data</Heading>
                      <Text type="supporting">
                        Choose the ZIP file Spotify sent you ({'"'}my_spotify_data.zip{'"'}). Unpacked JSON files work too.
                      </Text>
                    </VStack>
                    <FileInput
                      label="Your Spotify data export"
                      isLabelHidden
                      mode="dropzone"
                      isMultiple
                      accept=".zip,.json,application/zip,application/json"
                      placeholder={wide ? 'Drop the ZIP here or click to choose it' : 'Tap to choose the ZIP file'}
                      value={files}
                      onChange={(value) => setFiles(value ? (Array.isArray(value) ? value : [value]) : [])}
                      status={
                        files.length && !selected.length
                          ? { type: 'error', message: 'These are not Spotify export files (.zip or .json).' }
                          : ignored
                            ? { type: 'warning', message: `${ignored} other ${ignored === 1 ? 'file is' : 'files are'} ignored.` }
                            : undefined
                      }
                    />
                    {canPickFolder() && (
                      <>
                        <input
                          ref={folderInput}
                          type="file"
                          hidden
                          // @ts-expect-error: non-standard, supported by all desktop browsers
                          webkitdirectory=""
                          onChange={(event) => setFiles([...(event.currentTarget.files ?? [])])}
                        />
                        <div>
                          <Button label="Choose an unpacked folder instead" variant="ghost" size="sm" icon={<Icon icon={FolderOpen} />} onClick={() => folderInput.current?.click()} />
                        </div>
                      </>
                    )}

                    <VStack gap={4}>
                      <Switch
                        label="Look up genres"
                        description={
                          options.genres
                            ? `Sends the names of your ${options.genreArtists} most played artists (nothing else) to MusicBrainz, a free music encyclopedia. Takes up to ${lookupMinutes(options.genreArtists)} min the first time.`
                            : 'Unlocks genres, mood and your atzig / fotzig / mausig trinity. Needs an internet connection.'
                        }
                        value={options.genres}
                        onChange={(genres) => update({ genres })}
                      />
                      {options.genres && (
                        <div className="indent">
                          <SegmentedControl label="Artists to look up" value={String(options.genreArtists)} onChange={(v) => update({ genreArtists: Number(v) })} size="sm">
                            {GENRE_ARTIST_CHOICES.map((n) => <SegmentedControlItem key={n} value={String(n)} label={`Top ${n}`} />)}
                          </SegmentedControl>
                        </div>
                      )}
                      <Grid columns={{ minWidth: 220, repeat: 'fit' }} gap={4}>
                        <Selector
                          label="Timezone"
                          description="For hours and weekdays"
                          options={timezones}
                          value={options.timezone}
                          onChange={(timezone) => update({ timezone })}
                          hasSearch
                          presentation="adaptive"
                        />
                        <VStack gap={1}>
                          <Text type="label">Ranking length</Text>
                          <SegmentedControl label="Ranking length" value={String(options.topN)} onChange={(v) => update({ topN: Number(v) })}>
                            {TOP_N_CHOICES.map((n) => <SegmentedControlItem key={n} value={String(n)} label={`Top ${n}`} />)}
                          </SegmentedControl>
                        </VStack>
                      </Grid>
                      <Switch
                        label="Keep the result on this device"
                        description="Only the statistics, in this browser. Off: everything is gone when you close the tab."
                        value={keep}
                        onChange={(value) => void store.setKeep(value)}
                      />
                    </VStack>

                    <div className="start-actions">
                      <Button
                        label={selected.length ? 'Show my Wrapped' : 'Choose your export first'}
                        variant="primary"
                        size="lg"
                        isDisabled={!selected.length}
                        onClick={() => start(selected)}
                      />
                      <Button label="Try it with demo data" variant="secondary" size="lg" onClick={() => start('demo')} />
                    </div>
                  </VStack>
                </Card>

                <VStack gap={4}>
                  <HowTo />
                  <PrivacyCard />
                  <InstallCard canInstall={!!install} onInstall={() => void install?.()} />
                </VStack>
              </div>

              <Text type="supporting">
                My Spotify Wrapped is an independent open source project and not affiliated with Spotify. Prefer the terminal? The
                same statistics are available as a <a href={REPO_URL} target="_blank" rel="noreferrer noopener">terminal app</a>.
              </Text>
            </VStack>
          </main>
        </LayoutContent>
      }
    />
  )
}

function HowTo() {
  return (
    <Card className="tone tone-violet">
      <VStack gap={3}>
        <Heading level={3}>How to get your data</Heading>
        <ol className="steps">
          <li>
            <Text>
              Open your <a href={SPOTIFY_PRIVACY_URL} target="_blank" rel="noreferrer noopener">Spotify privacy settings</a> and
              request your data.
            </Text>
          </li>
          <li>
            <Text>
              <b>Account data</b> covers the last year and arrives within days. <b>Extended streaming history</b> covers your whole
              Spotify life and takes up to 30 days. Both work.
            </Text>
          </li>
          <li><Text>Download the ZIP file from Spotify{"'"}s email and choose it here. No need to unpack it.</Text></li>
        </ol>
      </VStack>
    </Card>
  )
}

function PrivacyCard() {
  return (
    <Card className="tone tone-green">
      <VStack gap={3}>
        <Heading level={3}>Why this is private</Heading>
        <ul className="facts">
          <li><Lock size={18} aria-hidden="true" /><Text>There is no server. Python runs inside your browser and reads your file locally.</Text></li>
          <li><WifiOff size={18} aria-hidden="true" /><Text>After the first visit it even works offline. The only optional connection is the genre lookup.</Text></li>
          <li><Smartphone size={18} aria-hidden="true" /><Text>Nothing is stored unless you choose to keep the result on this device.</Text></li>
        </ul>
      </VStack>
    </Card>
  )
}

function InstallCard({ canInstall, onInstall }: { canInstall: boolean; onInstall: () => void }) {
  const ios = needsIosInstallHint()
  if (!canInstall && !ios) return null
  return (
    <Card className="tone tone-orange">
      <VStack gap={3} hAlign="start">
        <Heading level={3}>Install the app</Heading>
        {ios ? (
          <Text type="supporting">
            Tap <Share size={16} aria-label="Share" className="inline-icon" /> and then <b>Add to Home Screen</b> to use My Spotify
            Wrapped like an app, also offline.
          </Text>
        ) : (
          <>
            <Text type="supporting">Use it like an app, offline, and open your export ZIP straight from your files or share sheet.</Text>
            <Button label="Install" variant="primary" size="sm" icon={<Icon icon={Download} />} onClick={onInstall} />
          </>
        )}
      </VStack>
    </Card>
  )
}
