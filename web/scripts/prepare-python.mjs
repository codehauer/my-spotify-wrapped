#!/usr/bin/env node
// Prepares everything the browser needs to run the shared Python core (../core):
//
//   public/py/<hash>/spotify_wrapped_core-*.whl   the core, built with `uv build`
//   public/pyodide/<version>/                     the Pyodide runtime (from node_modules/pyodide)
//                                                 and the wheels of the core's dependencies
//                                                 (pandas, numpy, python-dateutil, ...)
//   public/py/manifest.json                       where all of that is (read by vite.config.ts)
//
// The directories are named after the content hash / Pyodide version, so the
// service worker can cache them forever without ever serving a stale file.
// Everything is served from the app's own origin: no CDN is contacted at runtime.
//
// The dependency wheels are downloaded once (and verified against the sha256 in
// pyodide-lock.json): from the Pyodide CDN or, if that is not reachable, from the
// full release archive on GitHub. Set PYODIDE_TARBALL=/path/pyodide-<version>.tar.bz2
// to extract them from a local copy of that archive instead.

import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const WEB = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const CORE = resolve(WEB, '..', 'core')
const PUBLIC = join(WEB, 'public')
const PYODIDE_SRC = join(WEB, 'node_modules', 'pyodide')
const PY_OUT = join(PUBLIC, 'py')

/** Python packages the core needs in the browser (their dependencies are resolved from the lock file). */
const REQUIRED = ['pandas', 'python-dateutil', 'tzdata']
const RUNTIME_FILES = ['pyodide.mjs', 'pyodide.asm.mjs', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json']

const sha256 = (file) => createHash('sha256').update(readFileSync(file)).digest('hex')
const log = (message) => console.log(`[prepare-python] ${message}`)

function buildCoreWheel() {
  rmSync(PY_OUT, { recursive: true, force: true })
  mkdirSync(PY_OUT, { recursive: true })
  execFileSync('uv', ['build', '--wheel', '--out-dir', PY_OUT, CORE], { stdio: ['ignore', 'ignore', 'inherit'] })
  const wheel = readdirSync(PY_OUT).find((f) => f.endsWith('.whl'))
  if (!wheel) throw new Error('uv build did not produce a wheel')
  const hash = sha256(join(PY_OUT, wheel)).slice(0, 16)
  mkdirSync(join(PY_OUT, hash))
  renameSync(join(PY_OUT, wheel), join(PY_OUT, hash, wheel))
  rmSync(join(PY_OUT, '.gitignore'), { force: true })
  log(`core wheel: ${wheel} (${hash})`)
  return `py/${hash}/${wheel}`
}

function copyRuntime() {
  const { version } = JSON.parse(readFileSync(join(PYODIDE_SRC, 'package.json'), 'utf8'))
  const dir = join(PUBLIC, 'pyodide', version)
  mkdirSync(dir, { recursive: true })
  // Drop other Pyodide versions.
  for (const other of readdirSync(join(PUBLIC, 'pyodide'))) if (other !== version) rmSync(join(PUBLIC, 'pyodide', other), { recursive: true })
  for (const file of RUNTIME_FILES) copyFileSync(join(PYODIDE_SRC, file), join(dir, file))
  log(`Pyodide runtime ${version}`)
  return { version, dir }
}

function requiredPackages(dir) {
  const lock = JSON.parse(readFileSync(join(dir, 'pyodide-lock.json'), 'utf8'))
  const wanted = new Set()
  const visit = (name) => {
    if (wanted.has(name)) return
    const pkg = lock.packages[name]
    if (!pkg) throw new Error(`Package ${name} is not part of this Pyodide release`)
    wanted.add(name)
    pkg.depends.forEach(visit)
  }
  REQUIRED.forEach(visit)
  return [...wanted].map((name) => lock.packages[name])
}

async function downloadFromCdn(version, dir, packages) {
  for (const pkg of packages) {
    const url = `https://cdn.jsdelivr.net/pyodide/v${version}/full/${pkg.file_name}`
    const response = await fetch(url)
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`)
    writeFileSync(join(dir, pkg.file_name), Buffer.from(await response.arrayBuffer()))
  }
}

function extractFromTarball(version, dir, packages) {
  let tarball = process.env.PYODIDE_TARBALL
  const scratch = mkdtempSync(join(tmpdir(), 'pyodide-'))
  try {
    if (!tarball) {
      tarball = join(scratch, 'pyodide.tar.bz2')
      const url = `https://github.com/pyodide/pyodide/releases/download/${version}/pyodide-${version}.tar.bz2`
      log(`downloading ${url} (large, one time only) ...`)
      execFileSync('curl', ['-fsSL', '-o', tarball, url], { stdio: 'inherit' })
    }
    execFileSync('tar', ['-xjf', tarball, '-C', scratch, ...packages.map((p) => `pyodide/${p.file_name}`)], { stdio: 'inherit' })
    for (const pkg of packages) renameSync(join(scratch, 'pyodide', pkg.file_name), join(dir, pkg.file_name))
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
}

async function fetchPackages(version, dir) {
  const packages = requiredPackages(dir)
  const isValid = (pkg) => existsSync(join(dir, pkg.file_name)) && sha256(join(dir, pkg.file_name)) === pkg.sha256
  const missing = packages.filter((p) => !isValid(p))
  if (missing.length) {
    log(`fetching ${missing.map((p) => p.name).join(', ')} ...`)
    try {
      if (process.env.PYODIDE_TARBALL) throw new Error('PYODIDE_TARBALL is set')
      await downloadFromCdn(version, dir, missing)
    } catch (error) {
      log(`CDN not usable (${error.message}); using the release archive`)
      extractFromTarball(version, dir, missing)
    }
  }
  const broken = packages.filter((p) => !isValid(p))
  if (broken.length) throw new Error(`Checksum mismatch: ${broken.map((p) => p.file_name).join(', ')}`)
  const keep = new Set([...RUNTIME_FILES, ...packages.map((p) => p.file_name)])
  for (const file of readdirSync(dir)) if (!keep.has(file)) rmSync(join(dir, file))
  log(`packages: ${packages.map((p) => `${p.name} ${p.version}`).join(', ')}`)
  return packages.map((p) => p.name)
}

const wheel = buildCoreWheel()
const { version, dir } = copyRuntime()
const packages = await fetchPackages(version, dir)
writeFileSync(join(PY_OUT, 'manifest.json'), JSON.stringify({ wheel, pyodide: `pyodide/${version}/`, packages }, null, 2) + '\n')
