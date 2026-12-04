#!/usr/bin/env node
// Renders the PNG app icons (PWA manifest, Apple touch icon) from public/icons/icon.svg.
// Needs Playwright with Chromium. The PNGs are committed; rerun after changing the SVG.
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

// A CommonJS require also finds a globally installed Playwright.
const { chromium } = createRequire(import.meta.url)('playwright')

const ICONS = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'public', 'icons')
const svg = readFileSync(join(ICONS, 'icon.svg'), 'utf8')
// Maskable icons are cropped to a circle/squircle by the OS: full-bleed background,
// artwork scaled into the 80 % safe zone.
const maskable = svg
  .replace('rx="112"', 'rx="0"')
  .replace('<g fill="#fff">', '<g fill="#fff" transform="translate(51.2 51.2) scale(0.8)">')

const browser = await chromium.launch()
const page = await browser.newPage()
for (const [name, source, size] of [
  ['icon-192.png', svg, 192],
  ['icon-512.png', svg, 512],
  ['icon-maskable-512.png', maskable, 512],
  ['apple-touch-icon.png', maskable, 180],
]) {
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${source}`)
  await page.screenshot({ path: join(ICONS, name), omitBackground: true })
  console.log(`wrote ${name}`)
}
await browser.close()
