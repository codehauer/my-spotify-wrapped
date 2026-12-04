/**
 * Routes (TanStack Router, hash history so deep links work on GitHub Pages and offline):
 *
 *   /                      start: pick the export, options, demo
 *   /analyzing             progress while Python crunches the data
 *   /report/<section>      the report, one page per section; ?view=2024 selects a year
 */
import { createHashHistory, createRootRoute, createRoute, createRouter, Outlet, redirect } from '@tanstack/react-router'
import { UpdatePrompt } from './pwa'
import { AnalyzingPage } from './pages/AnalyzingPage'
import { StartPage } from './pages/StartPage'
import { ReportLayout, SECTIONS, SectionPage } from './pages/ReportLayout'
import { store } from './store'

const rootRoute = createRootRoute({
  component: () => (
    <>
      <Outlet />
      <UpdatePrompt />
    </>
  ),
  notFoundComponent: () => {
    throw redirect({ to: '/' })
  },
})

export const startRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  validateSearch: (search: Record<string, unknown>): { genres?: boolean; shared?: boolean } => ({
    genres: search.genres === true || search.genres === 'true' ? true : undefined,
    shared: search.shared === 1 || search.shared === '1' || search.shared === true ? true : undefined,
  }),
  beforeLoad: () => store.restore(),
  component: StartPage,
})

const analyzingRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/analyzing',
  beforeLoad: () => {
    // After a reload there is no running analysis to show.
    if (store.get().job.status === 'idle') {
      throw store.get().report ? redirect({ to: '/report/$section', params: { section: 'overview' } }) : redirect({ to: '/' })
    }
  },
  component: AnalyzingPage,
})

export const reportRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/report',
  // Years arrive as numbers from the URL parser; views are keyed by strings.
  validateSearch: (search: Record<string, unknown>): { view?: string } => ({
    view: search.view === undefined || search.view === null || search.view === '' ? undefined : String(search.view),
  }),
  beforeLoad: async () => {
    if (!(await store.restore())) throw redirect({ to: '/' })
  },
  component: ReportLayout,
})

const reportIndexRoute = createRoute({
  getParentRoute: () => reportRoute,
  path: '/',
  beforeLoad: ({ search }) => {
    throw redirect({ to: '/report/$section', params: { section: 'overview' }, search })
  },
})

export const sectionRoute = createRoute({
  getParentRoute: () => reportRoute,
  path: '$section',
  params: {
    parse: ({ section }) => {
      if (!SECTIONS.some((s) => s.id === section)) throw redirect({ to: '/report/$section', params: { section: 'overview' } })
      return { section }
    },
  },
  component: SectionPage,
})

const routeTree = rootRoute.addChildren([startRoute, analyzingRoute, reportRoute.addChildren([reportIndexRoute, sectionRoute])])

export const router = createRouter({
  routeTree,
  history: createHashHistory(),
  scrollRestoration: true,
  defaultPreload: 'intent',
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
