#!/usr/bin/env node
// Runs the shared core inside Pyodide (Node), as the browser does, and checks that
// it produces exactly the same report as native Python. Run after prepare-python.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadPyodide } from 'pyodide'

const WEB = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const manifest = JSON.parse(readFileSync(join(WEB, 'public', 'py', 'manifest.json'), 'utf8'))
const indexURL = join(WEB, 'public', manifest.pyodide)
const packages = manifest.packages

const started = performance.now()
const pyodide = await loadPyodide({ indexURL })
await pyodide.loadPackage([...packages, join(WEB, 'public', manifest.wheel)])
console.log(`booted in ${Math.round(performance.now() - started)} ms`)

const script = `
import json
from spotify_wrapped_core.browser import Session
from spotify_wrapped_core.sample import generate_records
records = json.dumps(generate_records(days=90)).encode()
session = Session()
summary = session.load([("Streaming_History_Audio_0.json", records)], "Europe/Berlin")
session.report(top_n=10)
`
const browserReport = JSON.parse(await pyodide.runPythonAsync(script))
const native = execFileSync('uv', ['run', '--project', join(WEB, '..', 'core'), 'python', '-c', `
import json
from spotify_wrapped_core.browser import Session
from spotify_wrapped_core.sample import generate_records
s = Session(); s.load([("a.json", json.dumps(generate_records(days=90)).encode())], "Europe/Berlin")
print(s.report(top_n=10))`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
const nativeReport = JSON.parse(native)
delete browserReport.generated_at
delete nativeReport.generated_at
const same = JSON.stringify(browserReport) === JSON.stringify(nativeReport)
console.log(`streams: ${browserReport.views.all.overview.total_streams}, identical to native: ${same}`)
if (!same) process.exit(1)
