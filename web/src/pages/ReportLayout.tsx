import { useEffect, type ComponentType } from 'react'
import { Link, Outlet, useNavigate, useParams, useSearch } from '@tanstack/react-router'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { HStack, Layout, LayoutContent, VStack } from '@astryxdesign/core/Layout'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { Selector } from '@astryxdesign/core/Selector'
import { Text } from '@astryxdesign/core/Text'
import { TopNav, TopNavHeading, TopNavItem } from '@astryxdesign/core/TopNav'
import { ArrowLeft, ArrowRight, CalendarRange, Clock3, Download, FileUp, Heart, Palette, Sparkles, type LucideIcon } from 'lucide-react'
import { useIsWide } from '../hooks'
import { useInstall } from '../pwa'
import { useStore } from '../store'
import type { Report, WrappedStatistics } from '../types'
import { ColorModeButton } from './ColorModeButton'
import { DataCard } from './DataCard'
import { Equalizer, Favourites, Footer, Habits, Hero, Overview, Taste, Timeline, Tone, type Tone as ToneName } from '../report/sections'

interface Section {
  id: string
  label: string
  icon: LucideIcon
  tone: ToneName
  Component: ComponentType<{ stats: WrappedStatistics; report: Report }>
}

export const SECTIONS: Section[] = [
  {
    id: 'overview', label: 'Overview', icon: Sparkles, tone: 'green',
    Component: ({ stats, report }) => (
      <>
        <Hero stats={stats} report={report} />
        <Tone tone="green"><Overview stats={stats} /></Tone>
      </>
    ),
  },
  { id: 'favourites', label: 'Favourites', icon: Heart, tone: 'pink', Component: ({ stats }) => <Favourites stats={stats} /> },
  { id: 'timeline', label: 'Timeline', icon: CalendarRange, tone: 'violet', Component: ({ stats }) => <Timeline stats={stats} /> },
  { id: 'habits', label: 'Habits', icon: Clock3, tone: 'orange', Component: ({ stats }) => <Habits stats={stats} /> },
  { id: 'taste', label: 'Taste', icon: Palette, tone: 'blue', Component: ({ stats }) => <Taste stats={stats} /> },
]

/** The report and the selected period (`?view=`), falling back to the default view. */
function useView(): { report: Report; stats: WrappedStatistics; view: string | undefined } {
  const report = useStore((s) => s.report)!
  const { view } = useSearch({ from: '/report' })
  const stats = (view && report.views[view]) || report.views[report.default_view]
  return { report, stats, view }
}

export function ReportLayout() {
  const report = useStore((s) => s.report)
  const navigate = useNavigate()
  useEffect(() => {
    if (!report) void navigate({ to: '/', replace: true }) // e.g. after "Forget this report"
  }, [report, navigate])
  if (!report) return null
  return <ReportFrame />
}

function ReportFrame() {
  const { report, stats, view } = useView()
  const { section } = useParams({ strict: false })
  const navigate = useNavigate()
  const wide = useIsWide()
  const { install } = useInstall()
  const viewOptions = ['all', ...report.years.map(String)].map((key) => ({ value: key, label: report.views[key].label }))
  const selectView = (next: string) =>
    void navigate({ to: '.', search: { view: next === report.default_view ? undefined : next }, resetScroll: false })

  const period =
    wide && viewOptions.length <= 5 ? (
      <SegmentedControl label="Period" value={stats.key} onChange={selectView} size="sm">
        {viewOptions.map((o) => <SegmentedControlItem key={o.value} value={o.value} label={o.label} />)}
      </SegmentedControl>
    ) : (
      <Selector label="Period" isLabelHidden size="sm" variant="secondary" options={viewOptions} value={stats.key} onChange={selectView} presentation="adaptive" />
    )

  return (
    <div className={wide ? 'report-shell' : 'report-shell has-bottom-nav'}>
      <Layout
        height="auto"
        header={
          <TopNav
            label="Report sections"
            heading={<TopNavHeading logo={<Equalizer />} heading={wide ? 'My Spotify Wrapped' : 'My Wrapped'} />}
            startContent={wide && SECTIONS.map((s) => (
              <TopNavItem key={s.id} label={s.label} href={`/report/${s.id}`} isSelected={s.id === section} />
            ))}
            endContent={
              <HStack gap={1} vAlign="center">
                {period}
                {install && wide && (
                  <IconButton label="Install the app" tooltip="Install the app" variant="ghost" size="sm" icon={<Icon icon={Download} />} onClick={() => void install()} />
                )}
                <IconButton label="Analyse another export" tooltip="Analyse another export" variant="ghost" size="sm" icon={<Icon icon={FileUp} />} onClick={() => void navigate({ to: '/' })} />
                <ColorModeButton />
              </HStack>
            }
          />
        }
        content={
          <LayoutContent padding={wide ? 6 : 4}>
            <div className="page">
              <Outlet />
              <Pager section={section} view={view} />
              <VStack gap={4}>
                <DataCard />
                <Footer report={report} />
              </VStack>
            </div>
          </LayoutContent>
        }
      />
      {!wide && <BottomNav section={section} view={view} />}
    </div>
  )
}

export function SectionPage() {
  const { report, stats } = useView()
  const { section } = useParams({ from: '/report/$section' })
  const current = SECTIONS.find((s) => s.id === section) ?? SECTIONS[0]
  useEffect(() => {
    document.title = `${current.label} · My Spotify Wrapped`
  }, [current.label])
  const { Component } = current
  return (
    // Keyed by section and period, so every switch replays the entrance animations.
    <div key={`${current.id}-${stats.key}`} className={`page-enter tone tone-${current.tone}`}>
      <VStack gap={10}>
        <Component stats={stats} report={report} />
      </VStack>
    </div>
  )
}

/** Previous / next section, so the report reads like a story. */
function Pager({ section, view }: { section?: string; view?: string }) {
  const index = SECTIONS.findIndex((s) => s.id === section)
  if (index < 0) return null
  const previous = SECTIONS[index - 1]
  const next = SECTIONS[index + 1]
  return (
    <nav className="pager" aria-label="Sections">
      {previous ? (
        <Link className="pager-link" to="/report/$section" params={{ section: previous.id }} search={{ view }}>
          <ArrowLeft size={18} aria-hidden="true" />
          <span><Text type="supporting">Previous</Text><Text weight="semibold">{previous.label}</Text></span>
        </Link>
      ) : <span />}
      {next && (
        <Link className="pager-link next" to="/report/$section" params={{ section: next.id }} search={{ view }}>
          <span><Text type="supporting">Next</Text><Text weight="semibold">{next.label}</Text></span>
          <ArrowRight size={18} aria-hidden="true" />
        </Link>
      )}
    </nav>
  )
}

/** Phones and portrait tablets: the sections as a tab bar at the bottom, in thumb reach. */
function BottomNav({ section, view }: { section?: string; view?: string }) {
  return (
    <nav className="bottom-nav" aria-label="Report sections">
      {SECTIONS.map((s) => {
        const IconComponent = s.icon
        const selected = s.id === section
        return (
          <Link
            key={s.id}
            to="/report/$section"
            params={{ section: s.id }}
            search={{ view }}
            className={`bottom-nav-item tone-${s.tone}`}
            aria-current={selected ? 'page' : undefined}
          >
            <IconComponent size={22} aria-hidden="true" strokeWidth={selected ? 2.4 : 1.8} />
            <span>{s.label}</span>
          </Link>
        )
      })}
    </nav>
  )
}

