import { StrictMode, forwardRef, type AnchorHTMLAttributes } from 'react'
import { createRoot } from 'react-dom/client'
import { Link, RouterProvider } from '@tanstack/react-router'
import { LinkProvider } from '@astryxdesign/core/Link'
import { Theme } from '@astryxdesign/core/theme'
import { neutralTheme } from '@astryxdesign/theme-neutral/built'
import '@fontsource-variable/figtree'
import './styles.css'
import { ColorModeProvider } from './colorMode'
import { router } from './router'

/**
 * Astryx renders links (TopNavItem, Button with href, ...) through this component:
 * app paths ("/report/taste") go through the router and keep the selected period;
 * everything else stays a normal link.
 */
const RouterLink = forwardRef<HTMLAnchorElement, AnchorHTMLAttributes<HTMLAnchorElement> & { href?: string }>(
  function RouterLink({ href, ...props }, ref) {
    if (href?.startsWith('/')) {
      return <Link ref={ref} to={href} search={(previous: { view?: string }) => ({ view: previous.view })} {...props} />
    }
    return <a ref={ref} href={href} {...props} />
  },
)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ColorModeProvider>
      {(mode) => (
        <Theme theme={neutralTheme} mode={mode}>
          <LinkProvider component={RouterLink}>
            <RouterProvider router={router} />
          </LinkProvider>
        </Theme>
      )}
    </ColorModeProvider>
  </StrictMode>,
)
