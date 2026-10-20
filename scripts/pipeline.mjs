#!/usr/bin/env node
// app-auditor-and-tester's .pipeline/ state layer (forked from app-factory 0.26.0): the only writer of .pipeline/state.json.
// Agents call it; nothing else edits the file. Run from the project directory. The app already exists and has no PRD
// or contract: the "features" are the nodes of its tree (N1, N2, … — screens, tabs, dialogs, sheets), the "groups" are
// the tree's branches, and each branch owns the lib/ files it uses.
// The run
//   init | claim | release   — the state, and one run per project at a time. init decides on its own whether a dead
//                              attempt here is still usable (no finished audit, and the app's code unchanged since the
//                              baseline commit `baseline <commit>` recorded — kept as is) or stale (cleared: this
//                              project's worktrees and the plugin branches in them, and .pipeline/ except the locks). The run lock and the device lock record the Claude Code
//                              process that took them: a lock whose process has exited is taken over (and logged); a
//                              live holder is never overridden
//   timing start <stage> | timing pause <reason> | timing end [note] | timing — the run's timeline and per-phase time
//   log <phase> <text...> | handoff <phase> <text...> | brief [phase] [lane1|lane2|lane3] | status | report <cleanup|run> <text...>
//   stop <project> [--run <workflow run id>] [--sdk <dir>] | resume <project> — stop a run in the middle, keeping all work; take it back
//   cleanup <project> [--done] [--devices --sdk <dir> --java <dir>] — the run's leftovers (worktrees, build output, caches,
//                              probe copies, backup files; with --done the qa-r* branches; with --devices this Mac's
//                              app-factory-* simulators and af-* emulators, only while this project holds the device lock).
//                              Keeps the app, its tests, .pipeline state, screenshots and baselines (TESTCASES.md links to them)
// The tree and the test cases
//   tree <tree.json>         — registers the mapped tree: nodes, branches, their files; writes .pipeline/TREE.md
//   node add <parentId> <screen|tab|dialog|sheet|drawer|state> <title...> -- <how it is reached...> | node seen <Nn> <shot> | node missed <Nn> <why...>
//   feature <Nn> <failing|passing|blocked> [title, or for blocked the reason...]
//   testcases [--root <dir>] — registers every test in test/app_auditor_and_tester/ and integration_test/app_auditor_and_tester/ (T1, T2, …)
//   results <report.json> --on <widget|ios-se|ios-17|ios-pro-max|android> — each test's result from `flutter test --file-reporter json:<report.json>`
//   compare <before.json> <after.json> [--before-root <dir>] — fails on a test that passed before a change and does not now (a
//                              fixer's regression check; --before-root: the checkout the before report ran in, when not this one)
//   coverage [--root <dir>]  — fails unless every node that is not blocked has a test named after it ("N12 …")
//   affected <baseRef> [--root <dir>] — nodes whose files changed since baseRef (from the branches' files) → the tests to re-run
//   shard <n> [--root <dir>] — splits integration_test/app_auditor_and_tester/*_flow_test.dart across n runners by size
//   scope <baseRef>[..<branch>] <glob...> | stray [--root <dir>] — changed files inside the globs; nothing added outside the allowlist
//   layout-lint [--root <dir>] — layout suspects in lib/ (responsive rules R1, R3, R5, R7, R12), unless marked // layout-ok: <why>
// Findings (with TREE.md they feed .pipeline/TESTCASES.md: every test case, its results, every finding's cause and fix)
//   finding add <Nn or -> <critical|major|minor> --kind <kind> --os <ios|android|both> [--impact "<what the user sees>" — required for critical/major] [--test "<the test that found it>"] <text...>
//   untested <ios|android|both> <reason...> — what this computer or run could not test (no Xcode, memory, an emulator that would not boot): never a finding
//   finding reopen <Xn> <why...> — a fix that did not hold (or was not merged): open again, its fix kept in the history
//   finding route <Xn> <lane1|lane2|lane3> — the fix planner's lanes: no file is in two lanes
//   finding fixed <Xn> --cause "<file:line — what was wrong>" --change "<file:line — what changed>" --test "<test that failed before>" | --evidence "<by-hand proof>"
//   finding resolve <Xn> --on <ios-se|ios-17|ios-pro-max|android> <how it was confirmed...> (after finding fixed: a simulator or
//                              emulator of its platform confirmed the fix), or --no-fix "<evidence it is not a defect>"
//   finding pending <Xn> <test name...> — fixed, only a device test can prove it | finding block <Xn> <reason...> — cause outside the code
// The two stages: the audit writes the report and stops; the fix stage starts only on the code the audit tested
//   runinfo set <file.json> | runinfo — values the fix stage needs from the audit (bases, branches, baseline devices, stage)
//   audit done | audit check — records the audited commit | refuses unless HEAD is it (or a stopped fix stage's commits on it), tree clean
//   audit-report <file.json> ({devices, scenarios}) — .pipeline/AUDIT_REPORT.md, rewritten from the records on every write
// Devices
//   devices claim <project> | devices release <project> | devices status — one machine-wide lock on the shared simulators and emulators
//   maestro-install — Maestro (pinned) into the plugin's own folder, for the android-screen MCP server's read_screen;
//                              once per computer, no shell profile changed; needs Java 17 (the one the Android build uses)
//   unblock [--root <dir>] [--flutter <flutter>] — removes the lock files that make git or flutter wait (stale index.lock,
//                              flutter's startup lockfile) and prunes worktrees whose folder is gone: never waited for
//   host [--root <app>] [--sdk <dir>] — this computer (os; ios = Xcode installed; androidSdk) and the app (iosProject, androidProject)
//   freemem | freedisk [<dir>] — memory the devices can use (MB); free disk (GB)
//   capacity <ios-sim|ios-runner|emulator|android-runner|android-build|writer> [--max <n>] [--beside <kind,…>] — how many fit now:
//                              (available − the reserve (1 GB; none on macOS) − what runs beside) ÷ the cost of one; eachMB with its basis
//   make-room [--root <app>] [--gradle-only] [--for <kind>] [--sdk <dir>] — frees memory the plugin's way only, while this
//                              run holds the device lock: its own booted devices (measuring each one's footprint first) and its
//                              own (capped) Gradle/Kotlin daemons; --for: refuses unless one of that kind fits with the reserve still free
//   stale <log> [--minutes 10] [--device <id> --platform ios|android --app <id> --sdk <dir>] — a device test run: finished, running or stalled
//   probe <udid|serial> --platform ios|android [--app <id>] [--sdk <dir>] — by hand: device up, app running, a hash of the screen
//   app-restart <udid|serial> --platform ios|android --app <id> [--sdk <dir>] — stuck, first: stops that device's flutter processes and the app
//   device-reset <udid|serial> --platform ios|android [--app <id>] [--sdk <dir>] — stuck again: the plugin's own device only — stops what
//                              drives it, shuts it down, erases it, boots it; prints free memory before and after
//   Every write also rewrites .pipeline/PROGRESS.md, TREE.md and TESTCASES.md, the human-readable views. selftest tests it all.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
import { execSync, execFileSync, spawnSync, spawn } from 'node:child_process'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { find as findTools } from './configure.mjs'
import { MAESTRO_VERSION, maestroDir } from './android-screen.mjs'

const dir = () => path.resolve(process.env.PIPELINE_DIR || '.pipeline')
const file = () => path.join(dir(), 'state.json')
const load = () => {
  if (!fs.existsSync(file())) throw new Error(`no ${file()} — run: init`)
  return JSON.parse(fs.readFileSync(file(), 'utf8'))
}
const save = (s) => {
  const tmp = `${file()}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(s, null, 2))
  fs.renameSync(tmp, file())
  fs.writeFileSync(path.join(dir(), 'PROGRESS.md'), progress(s))
  if (s.tree) { fs.writeFileSync(path.join(dir(), 'TREE.md'), treeMd(s)); fs.writeFileSync(path.join(dir(), 'TESTCASES.md'), testcasesMd(s)) }
  if (s.reportMeta) fs.writeFileSync(path.join(dir(), 'AUDIT_REPORT.md'), auditReportMd(s))
}
const now = () => process.env.PIPELINE_NOW || new Date().toISOString() // PIPELINE_NOW: fixed clock for the self-test
const mins = (a, b) => Math.max(0, (new Date(b) - new Date(a)) / 60000)
const dur = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${Math.round(m % 60)} min` : `${Math.round(m)} min`)

// The run's timeline. A call that starts while a run is open is the same run continuing (the design import then the
// contract step, or the build call after the questions); after a pause it is a resume. If nothing was logged for
// INTERRUPT_MIN minutes, the earlier call died — that gap is recorded as an interruption, not as working time.
// ponytail: a gap threshold, not a run id — workflow scripts cannot read the clock or make ids; raise it if one step can be silent longer.
const INTERRUPT_MIN = 30
function lastActivity(s) {
  return [...(s.timing || []).map((t) => t.at), ...Object.values(s.spans || {}).map((x) => x.last)].sort().pop()
}
function timingSummary(s) {
  let start = null, end = null, paused = 0, stopped = 0, byUser = 0, pauseAt = null, stopAt = null
  const lines = []
  for (const t of s.timing || []) {
    if (t.event === 'start') { start ||= t.at; lines.push(`- ${t.at.slice(0, 16).replace('T', ' ')} started (${t.note})`) }
    if (t.event === 'pause') { pauseAt = t.at; lines.push(`- ${t.at.slice(0, 16).replace('T', ' ')} paused: ${t.note}`) }
    if (t.event === 'stop') { stopAt = t.at; lines.push(`- ${t.at.slice(0, 16).replace('T', ' ')} stopped ${t.note}`) }
    if (t.event === 'resume' && stopAt) { const m = mins(stopAt, t.at); byUser += m; stopAt = null; lines.push(`- ${t.at.slice(0, 16).replace('T', ' ')} resumed (${t.note}) after being stopped for ${dur(m)}`) }
    else if (t.event === 'resume') { const m = pauseAt ? mins(pauseAt, t.at) : 0; paused += m; pauseAt = null; lines.push(`- ${t.at.slice(0, 16).replace('T', ' ')} resumed (${t.note}) after ${dur(m)}`) }
    if (t.event === 'interrupted') { stopped += t.minutes; lines.push(`- ${t.at.slice(0, 16).replace('T', ' ')} restarted after an interruption of ${dur(t.minutes)} (no activity since ${t.since.slice(11, 16)})`) }
    if (t.event === 'end') { end = t.at; lines.push(`- ${t.at.slice(0, 16).replace('T', ' ')} ended${t.note ? ` (${t.note})` : ''}`) }
  }
  if (!start) return { text: 'not started', lines: [] }
  const until = end || pauseAt || stopAt || now()
  const elapsed = mins(start, until)
  const active = elapsed - paused - stopped - byUser
  const state = end ? 'ended' : stopAt ? 'stopped by the user' : pauseAt ? 'paused' : 'running'
  return { text: `${state} · elapsed ${dur(elapsed)} · working ${dur(active)} · paused for questions ${dur(paused)}${byUser ? ` · stopped by the user ${dur(byUser)}` : ''}${stopped ? ` · interrupted ${dur(stopped)}` : ''}`, lines }
}
const hhmm = (iso) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' })

// The human view: rewritten on every write, so an open editor tab shows the run as it happens.
function progress(s) {
  const passing = s.features.filter((f) => f.status === 'passing').length
  const open = s.findings.filter((f) => f.status === 'open')
  const shotDir = path.join(dir(), 'screenshots')
  const shots = fs.existsSync(shotDir) ? fs.readdirSync(shotDir).filter((f) => f.endsWith('.png')).sort().slice(-6) : []
  return [
    '# Pipeline progress',
    `Updated ${hhmm(now())} — this file is rewritten on every pipeline step. Lock: ${fs.existsSync(lock()) ? 'run active' : 'free'}.`,
    '',
    `## Timing — ${timingSummary(s).text}`,
    ...timingSummary(s).lines,
    ...(s.spans && Object.keys(s.spans).length
      ? ['', '| Phase | First activity | Last activity | Time spent |', '|---|---|---|---|', ...Object.entries(s.spans).sort((x, y) => x[1].first.localeCompare(y[1].first)).map(([k, v]) => `| ${k} | ${hhmm(v.first)} | ${hhmm(v.last)} | ${dur(v.busy || 0)} |`),
        '', 'Time spent = from each activity line of that phase to the next line of any phase (gaps over 30 min are interruptions, not counted). Test rounds reuse the same phase names, so first and last activity span several rounds; the time-spent column does not, and it adds up to the working time.']
      : []),
    '',
    `## Activity (newest first)`,
    ...(s.log || []).slice(-20).reverse().map((l) => `- ${hhmm(l.at)} **${l.phase}** — ${cap(l.text, 300)}`),
    '',
    `## Acceptance criteria: ${passing}/${s.features.length} passing${s.features.some((f) => f.status === 'blocked') ? `, ${s.features.filter((f) => f.status === 'blocked').length} blocked` : ''}`,
    ...s.features.map((f) => `- ${f.status === 'passing' ? '✅' : f.status === 'blocked' ? '🚫' : '❌'} ${f.id} ${f.title}${f.blocked ? ` — BLOCKED: ${f.blocked}` : ''}`),
    '',
    `## Open findings (${open.length})`,
    ...open.map((f) => `- ${f.id} [${f.severity}]${f.owner ? ` @${f.owner}` : ''} (${f.feature}) ${cap(f.text, 400)}`),
    '',
    ...(s.findings.some((f) => f.status === 'blocked') ? ['## Blocked findings (cause outside the code — for you)', ...s.findings.filter((f) => f.status === 'blocked').map((f) => `- ${f.id} (${f.feature}) ${cap(f.text, 300)} — ${cap(f.note || '', 300)}`), ''] : []),
    ...Object.entries(s.reports || {}).flatMap(([k, r]) => [`## ${{ cleanup: 'Cleanup', run: 'Run report (measured from the agents\' transcripts)' }[k]} — ${hhmm(r.at)}`, r.text, '']),
    '## Handoffs (newest first)',
    ...s.handoffs.slice(-8).reverse().map((h) => `- ${hhmm(h.at)} **${h.phase}** — ${cap(h.text, 400)}`),
    '',
    '## Latest screenshots',
    ...shots.map((f) => `![${f}](screenshots/${f})`),
    '',
  ].join('\n')
}
const cap = (t, n = 2000) => (t.length > n ? `${t.slice(0, n)}… [truncated]` : t)

const lock = () => path.join(dir(), 'RUN.lock')
// what kind of problem a finding is — the audit report groups by it
const FINDING_KINDS = ['layout', 'text', 'keyboard', 'tap-target', 'crash', 'navigation', 'data', 'backend', 'platform', 'permission', 'appearance', 'offline', 'hang', 'test', 'other']
const OSES = ['ios', 'android', 'both']
// The platforms the app ran on, on a simulator or emulator, in this run — from what the scripts saw, never an agent's
// word: a device test result (results --on ios-…|android), a screen explored on a device (its baseline
// <Nn>-<ios-…|android>.png), or probe finding the app running there. A problem is reported only for a platform in this set:
// what no simulator or emulator showed is not claimed for it. The one exception is the app not building for a platform —
// that is why it could not run there, so it is reported for it.
export function ranOn(s) {
  const r = new Set(Object.keys(s.ranOn || {}).filter((k) => k === 'ios' || k === 'android')), add = (k) => { if (/^ios/.test(k)) r.add('ios'); else if (k === 'android') r.add('android') }
  for (const t of Object.values(s.tests || {})) for (const k of Object.keys(t.results || {})) add(k)
  for (const n of Object.values(s.tree?.nodes || {})) { const m = String(n.seen?.shot || '').match(/-(ios-[\w-]+|android)\.png$/); if (m) add(m[1]) }
  return r
}
export const buildFailure = (f) => /\bdoes not build for\b/i.test(f.text || '')
// the platforms a finding is reported for: its own, less those the app did not run on (a build failure keeps its own)
export function shownOn(f, ran) {
  const own = f.os === 'both' ? ['ios', 'android'] : OSES.includes(f.os) ? [f.os] : []
  return buildFailure(f) ? own : own.filter((k) => ran.has(k))
}
const unseen = (f, ran) => OSES.includes(f.os) && !shownOn(f, ran).length
// proven by a widget test (Flutter's layout at a phone's size, no phone needed) — never by a device
const sizeProven = (s, f) => { const ts = testsOf(Object.values(s.tests || {}).filter((t) => !t.gone), f); return !buildFailure(f) && ts.length > 0 && ts.every((t) => t.kind !== 'device flow') }
// left out of the report and the fix stage: filed for a platform the app did not run on, and no size test proves it
const leftOut = (s, f, ran) => unseen(f, ran) && !sizeProven(s, f)
// about the test run, not the app; a PROPOSAL is a product decision (R11, E1) the user makes, never a fix
const runIssue = (f) => f.kind === 'test' || /^DECIDED:/.test(f.text)
const proposal = (f) => /\bPROPOSAL\b/.test(f.text)
// What the fix stage fixes: every open problem the audit report lists — critical, major and minor, and what the fix stage
// itself found — the brief, the planner and the `blocking` count all read this one rule, so the report and the fixes
// never disagree. Left out: run notes, proposals, and a problem the report leaves out (no device of its platform ran
// and no size test proves it).
const toFix = (s, f, ran = ranOn(s)) => f.status === 'open' && !runIssue(f) && !proposal(f) && !(s.runinfo?.stage === 'fix' && leftOut(s, f, ran))
// the device keys a fix can be confirmed on, per platform
const DEVICE_OS = { 'ios-se': 'ios', 'ios-17': 'ios', 'ios-pro-max': 'ios', android: 'android' }
// the fix planner routes each finding to a lane so no file is in two lanes; the parallel fixers each take one lane
const OWNERS = ['lane1', 'lane2', 'lane3']

// Who holds a lock: the Claude Code process the command runs under — the nearest ancestor whose executable is `claude`
// (measured in VS Code: zsh → …/native-binary/claude → Code Helper; workflow agents run inside that process). A lock whose
// process has exited belongs to a dead run and is taken over; a live holder is never overridden. No claude ancestor (a
// plain terminal, Windows, a lock app-factory wrote without a pid) → no pid → never taken over, as before.
// Windows has no ps: one read of the process table (names lowercased: claude.exe), each parent looked up in it
const psParent = () => { if (process.platform !== 'win32') return (p) => run1('ps', ['-o', 'ppid=,comm=', '-p', String(p)]); let t; return (p) => (t ||= new Map(processRows().map((r) => [r.pid, `${r.ppid} ${r.exe.toLowerCase()}`]))).get(p) || '' }
export function claudePid(start = process.ppid, ps = psParent()) {
  if (process.env.APP_FACTORY_HOLDER) return +process.env.APP_FACTORY_HOLDER || null // self-test only
  for (let pid = start, i = 0; pid > 1 && i < 40; i++) {
    const m = ps(pid).trim().match(/^(\d+)\s+(.+)$/)
    if (!m) return null
    if (/(^|[/\\])claude(\.exe)?$/.test(m[2].trim())) return pid
    pid = +m[1]
  }
  return null
}
export const pidAlive = (pid) => { if (!pid) return null; try { process.kill(pid, 0); return true } catch (e) { return e.code === 'EPERM' } }
const lockInfo = (f) => { try { const t = fs.readFileSync(f, 'utf8'); try { return JSON.parse(t) } catch { return { since: t.trim() } } } catch { return null } }
// Takes a lock file atomically. Returns null when taken, else the holder that keeps it. A holder whose process has
// exited is replaced — and, with sameSession (the run lock), one held by this same Claude Code session: a workflow is
// one run at a time per project, so such a lock was left by an earlier run in this session that ended without releasing.
// Replacing is serialized by a second, short-lived lock (mkdir is atomic), and only the lock that was judged dead is
// removed — so two claimers can never both take it.
function takeLock(f, info, sameSession = false) {
  fs.mkdirSync(path.dirname(f), { recursive: true })
  const guard = `${f}.takeover`
  // up to 10 s, not a count of tries: on Windows a removed lock stays "delete pending" while another claimer has it open,
  // so creating and reading it both fail for a moment — tries without a pause ran out within milliseconds and left no one
  // holding it (seen once in 25 three-way races on windows-latest)
  for (const until = Date.now() + 10000; Date.now() < until; ) {
    try { fs.writeFileSync(f, JSON.stringify(info), { flag: 'wx' }); return null } catch { /* held */ }
    const raw = (() => { try { return fs.readFileSync(f, 'utf8') } catch { return null } })()
    if (raw === null) { sleepMs(10); continue } // released meanwhile, or (Windows) still being removed
    // the holder from what was just read — never a second read: the file may be gone by then, and an empty holder would
    // make this claimer give up on a lock nobody holds (seen on windows-latest: a race with no winner)
    const h = (() => { try { return JSON.parse(raw) } catch { return { since: raw.trim() } } })()
    const exited = h.pid && pidAlive(h.pid) === false, mine = sameSession && h.pid && h.pid === info.pid
    if (!exited && !mine) return h
    try { fs.mkdirSync(guard) } catch {
      try { if (Date.now() - fs.statSync(guard).mtimeMs > 10000) fs.rmSync(guard, { recursive: true, force: true }) } catch { /* gone */ }
      sleepMs(25); continue
    }
    try {
      if ((() => { try { return fs.readFileSync(f, 'utf8') } catch { return null } })() === raw) {
        // Windows refuses to remove a file another claimer has open at that instant (EPERM): try again, never give up
        try { fs.rmSync(f, { force: true }) } catch { sleepMs(10); continue }
        info.tookOverFrom = `${h.project || 'a run'} (Claude Code process ${h.pid}, ${mine ? 'this session — an earlier run in it ended without releasing' : 'exited'})`
      }
    } finally { fs.rmSync(guard, { recursive: true, force: true }) }
  }
  return lockInfo(f) || {}
}
const holderText = (h) => `${h.project || 'a run'} since ${h.since || '?'}${!h.pid ? ' — no process recorded, so it cannot be checked' : pidAlive(h.pid) === false ? ` — its Claude Code process ${h.pid} has exited` : ` — its Claude Code process ${h.pid} is still running`}`

// The test devices (simulators, emulators) are shared by every project on this Mac (and with app-factory), so they are locked machine-wide.
const deviceLock = () => path.join(process.env.APP_FACTORY_HOME || path.join(os.homedir(), '.app-factory'), 'devices.lock')
// `adb devices -l` lines after its header: serial, state, then key:value fields (model, device, product, transport_id…)
export const parseAdbDevices = (text) => text.split('\n').map((l) => l.trim()).filter((l) => l && l !== 'List of devices attached').map((l) => {
  const [serial, state, ...rest] = l.split(/\s+/)
  const fields = Object.fromEntries(rest.filter((x) => x.includes(':')).map((x) => { const i = x.indexOf(':'); return [x.slice(0, i), x.slice(i + 1)] }))
  return { serial, state, model: fields.model || '' }
})
// A real, connected Android phone or tablet: in state "device" (not "unauthorized"/"offline"), and never one of the
// plugin's own emulators — an emulator's serial always looks like emulator-NNNN; a real device's never does, cabled or wireless.
export const realAndroidDevices = (text) => parseAdbDevices(text).filter((d) => d.state === 'device' && !/^emulator-\d+$/.test(d.serial))
// devicectl lists every iPhone/iPad ever paired with this Mac, plugged in or not. connectionProperties.tunnelState is
// "connected" only for one reachable now; CoreDevice also has "connecting", "disconnected" and "unavailable" (the
// value seen here for paired phones that were not plugged in) — none of those can be driven.
export const realIosDevices = (json) => (json.result?.devices || []).filter((d) => d.connectionProperties?.tunnelState === 'connected')
  .map((d) => ({ udid: d.hardwareProperties?.udid || '', identifier: d.identifier || '', name: d.deviceProperties?.name || '' }))
// Real devices only — never a simulator or emulator, and never one this plugin could boot itself. Android: adb, filtered
// to a real serial. iOS (macOS only; devicectl does not exist elsewhere): its own JSON, written to a temp file because
// `--json-output -` still prints the table instead of streaming to stdout (checked with devicectl 477.39, Xcode 26.1.1).
function devicesReal(a) {
  const sdk = optOf(a)('--sdk') || findTools().androidSdk
  const android = sdk && fs.existsSync(sdkTool(sdk, 'adb')) ? realAndroidDevices(run1(sdkTool(sdk, 'adb'), ['devices', '-l'], { timeout: 15000 })) : []
  let ios = []
  if (MAC) {
    const tmp = path.join(os.tmpdir(), `devicectl-${process.pid}.json`)
    run1('xcrun', ['devicectl', 'list', 'devices', '--json-output', tmp], { timeout: 30000 })
    try { ios = realIosDevices(JSON.parse(fs.readFileSync(tmp, 'utf8'))) } catch { /* devicectl missing, too old, or found nothing to write */ }
    fs.rmSync(tmp, { force: true })
  }
  return JSON.stringify({ android, ios })
}
// A real phone is the user's own: the settings a run changes on it (text size, dark mode, Wi-Fi, mobile data, rotation)
// are saved once before the first change and put back when the run releases its devices or is stopped. The file stays
// until they are put back, so a run that died first keeps the values from before it: a later save never overwrites it.
const phoneFile = (serial) => path.join(path.dirname(deviceLock()), `phone-${serial.replace(/[^\w.-]/g, '_')}.json`)
// saved values → the adb commands that put them back (Wi-Fi last: over Wi-Fi debugging, turning it off cuts adb)
export const phoneRestoreCmds = (v) => [
  /^\d+(\.\d+)?$/.test(v.fontScale || '') ? ['shell', 'settings', 'put', 'system', 'font_scale', v.fontScale] : ['shell', 'settings', 'delete', 'system', 'font_scale'],
  ...(/^(yes|no|auto)$/.test(v.night || '') ? [['shell', 'cmd', 'uimode', 'night', v.night]] : []),
  ...(/^[01]$/.test(v.accel || '') ? [['shell', 'settings', 'put', 'system', 'accelerometer_rotation', v.accel]] : []),
  ...(/^[0-3]$/.test(v.rotation || '') ? [['shell', 'settings', 'put', 'system', 'user_rotation', v.rotation]] : []),
  ...(/^\d$/.test(v.data || '') ? [['shell', 'svc', 'data', v.data === '0' ? 'disable' : 'enable']] : []),
  ...(/^\d$/.test(v.wifi || '') ? [['shell', 'svc', 'wifi', v.wifi === '0' ? 'disable' : 'enable']] : []),
]
const phoneUp = (adb, serial) => run1(adb, ['-s', serial, 'get-state'], { timeout: 15000 }).trim() === 'device'
function restorePhone(adb, serial) {
  const f = phoneFile(serial)
  if (!fs.existsSync(f)) return `${serial}: no saved settings`
  if (!phoneUp(adb, serial)) return `${serial} is not connected — its settings stay saved in ${f} and are put back the next time devices are released with it connected`
  const v = JSON.parse(fs.readFileSync(f, 'utf8'))
  for (const c of phoneRestoreCmds(v)) run1(adb, ['-s', serial, ...c], { timeout: 15000 })
  fs.rmSync(f, { force: true })
  return `${serial}: settings put back (font_scale ${v.fontScale}, night ${v.night || '?'}, Wi-Fi ${v.wifi}, mobile data ${v.data}, auto-rotate ${v.accel}, rotation ${v.rotation})`
}
// every phone with saved settings: at `devices release` and at `stop`
function restorePhones(sdk) {
  if (!sdk || process.env.APP_FACTORY_NO_DEVICES === '1') return []
  let files = []
  try { files = fs.readdirSync(path.dirname(deviceLock())).filter((n) => /^phone-.+\.json$/.test(n)) } catch { return [] }
  return files.map((n) => { try { return restorePhone(sdkTool(sdk, 'adb'), JSON.parse(fs.readFileSync(path.join(path.dirname(deviceLock()), n), 'utf8')).serial) } catch (e) { return `${n}: not restored (${e.message})` } })
}
function phoneCmd(a) {
  const [sub, serial] = a, sdk = optOf(a)('--sdk') || findTools().androidSdk
  if (!['save', 'restore'].includes(sub) || !serial || serial.startsWith('--')) throw new Error('phone save|restore <serial> [--sdk <dir>]')
  if (/^emulator-\d+$/.test(serial)) throw new Error(`${serial} is an emulator — phone save/restore is for a real phone only`)
  if (!sdk) throw new Error('no Android SDK found — pass --sdk')
  const adb = sdkTool(sdk, 'adb'), f = phoneFile(serial)
  if (sub === 'restore') return restorePhone(adb, serial)
  if (fs.existsSync(f)) return `${serial}: kept the settings saved before an earlier run that did not put them back — they are put back at release`
  if (!phoneUp(adb, serial)) throw new Error(`${serial} is not connected (adb get-state is not "device") — record it with untested android and go on without it`)
  const sh = (...x) => run1(adb, ['-s', serial, 'shell', ...x], { timeout: 15000 }).trim()
  const v = { serial, fontScale: sh('settings', 'get', 'system', 'font_scale'), night: (sh('cmd', 'uimode', 'night').match(/:\s*(\w+)/) || [])[1] || '',
    wifi: sh('settings', 'get', 'global', 'wifi_on'), data: sh('settings', 'get', 'global', 'mobile_data'), accel: sh('settings', 'get', 'system', 'accelerometer_rotation'), rotation: sh('settings', 'get', 'system', 'user_rotation') }
  fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(v))
  return `${serial}: settings saved before the run changes any (${JSON.stringify(v)}) — put back at release or stop`
}
// Maestro, pinned to the version measured, unpacked into the plugin's own folder (a user's own Maestro is never
// touched, and no shell profile is changed — its own installer appends to .zshrc/.bashrc). The release zip holds
// maestro/bin and maestro/lib; it is unpacked beside the target and renamed in, so a failed download leaves nothing.
// SHA-256 of github.com/mobile-dev-inc/maestro/releases/download/cli-2.11.0/maestro.zip, taken 2026-10-20 (314,886,578
// bytes; its maestro-cli-2.11.0.jar matched the copy tested on the Moto): a download that differs is refused, not run
export const MAESTRO_ZIP_SHA256 = '5384593cb4e7a106489e75a821d157dd43f4e438df6bc308b72e82c685e1283a'
export function sha256File(f) {
  const h = crypto.createHash('sha256'), fd = fs.openSync(f, 'r'), b = Buffer.alloc(1 << 20)
  try { for (let n; (n = fs.readSync(fd, b, 0, b.length, null)) > 0;) h.update(b.subarray(0, n)) } finally { fs.closeSync(fd) }
  return h.digest('hex')
}
function maestroInstall() {
  const dir = maestroDir(), win = process.platform === 'win32', bin = path.join(dir, 'bin', win ? 'maestro.bat' : 'maestro')
  if (fs.existsSync(bin)) return `Maestro ${MAESTRO_VERSION} is installed: ${bin}`
  const java = findTools().javaHome
  if (!java) throw new Error('no Java 17 found (JAVA_HOME, or Homebrew openjdk@17 on macOS) — Maestro needs it, as the Android build does: install it and run maestro-install again')
  const tmp = `${dir}.part`, zip = `${tmp}.zip`, url = `https://github.com/mobile-dev-inc/maestro/releases/download/cli-${MAESTRO_VERSION}/maestro.zip`
  fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp, { recursive: true })
  try {
    execFileSync('curl', ['-fsSL', '--retry', '2', '-o', zip, url], { stdio: 'ignore', timeout: 600000 })
    const got = sha256File(zip)
    if (got !== MAESTRO_ZIP_SHA256) throw new Error(`the download is not the release this plugin was tested with (SHA-256 ${got}, expected ${MAESTRO_ZIP_SHA256}) — nothing installed`)
    if (win) execFileSync('tar', ['-xf', zip, '-C', tmp], { stdio: 'ignore', timeout: 300000 })
    else execFileSync('unzip', ['-qo', zip, '-d', tmp], { stdio: 'ignore', timeout: 300000 })
    if (!fs.existsSync(path.join(tmp, 'maestro', 'bin'))) throw new Error('the download has no maestro/bin')
    fs.renameSync(path.join(tmp, 'maestro'), dir)
  } catch (e) { throw new Error(`Maestro ${MAESTRO_VERSION} not installed: ${e.message.split('\n')[0]} (${url})`) } finally { fs.rmSync(tmp, { recursive: true, force: true }); fs.rmSync(zip, { force: true }) }
  if (!win) fs.chmodSync(bin, 0o755)
  return `Maestro ${MAESTRO_VERSION} installed: ${bin} (Java ${java})`
}
function devices([sub, project, ...rest]) {
  if (sub === 'real') return devicesReal([project, ...rest].filter(Boolean))
  const f = deviceLock()
  const holder = () => lockInfo(f)
  if (sub === 'status') { const h = holder(); return h ? `in use by ${holderText(h)}${h.pid && pidAlive(h.pid) === false ? ' (exited: the next claim takes it over)' : ''}` : 'free' }
  if (!['claim', 'release'].includes(sub) || !project) throw new Error('devices claim <project> | devices release <project> | devices status | devices real [--sdk <dir>]')
  const me = path.resolve(project)
  if (sub === 'claim') {
    const info = { project: me, since: now(), pid: claudePid() }
    const h = takeLock(f, info)
    if (!h) return `devices claimed for ${me}${info.tookOverFrom ? ` — taken over from ${info.tookOverFrom}` : ''}`
    if (h.project === me) return `devices already held by ${me}`
    throw new Error(`the shared test devices are in use by ${holderText(h)} — wait for that run to finish (or stop it with its stop command)`)
  }
  const h = holder()
  if (h && h.project !== me) throw new Error(`devices are held by ${h.project}, not ${me} — not released`)
  fs.rmSync(f, { force: true })
  return [`devices released by ${me}`, ...restorePhones(findTools().androidSdk)].join('\n')
}

// git without a shell — the same on macOS, Linux and Windows (cmd.exe would keep quotes literally)
const git = (root, ...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 256e6, timeout: 120000 }).split('\n').map((l) => l.replace(/\r$/, '')).filter(Boolean)
const gitQuiet = (root, ...args) => { try { return git(root, ...args) } catch { return [] } }
const MAC = process.platform === 'darwin'
// every helper command is killed after 120 s (a wedged adb server or simctl would otherwise hang the run); a caller may pass its own
const run1 = (cmd, args, opts = {}) => { try { return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 120000, ...opts }) } catch { return '' } }
// The emulator's limits, whatever the AVD says: 2 GB of RAM and 2 cores. Graphics: -gpu auto on every OS — the host GPU
// where the emulator trusts its driver, else its own software renderer (SwiftShader). Software rendering draws every frame
// on the CPU, which is what starved the emulator into "isn't responding" on Linux (v0.9 forced it there). A computer whose
// GPU driver misbehaves with the emulator: APP_FACTORY_EMULATOR_GPU=swiftshader_indirect forces software rendering.
export const emulatorFlags = (env = process.env) => {
  const gpu = env.APP_FACTORY_EMULATOR_GPU || 'auto'
  if (!/^[a-z_]+$/.test(gpu)) throw new Error(`APP_FACTORY_EMULATOR_GPU must be an emulator -gpu mode (auto, host, swiftshader_indirect, …), got "${gpu}"`)
  return ['-memory', String(EMU_RAM_MB), '-cores', '2', '-gpu', gpu]
}
// Android SDK tools: emulator and adb are .exe on Windows (found without the extension), avdmanager is a .bat
const sdkTool = (sdk, t) => path.join(sdk, ...{ adb: ['platform-tools', 'adb'], emulator: ['emulator', 'emulator'], avdmanager: ['cmdline-tools', 'latest', 'bin', process.platform === 'win32' ? 'avdmanager.bat' : 'avdmanager'] }[t])
const sleepMs = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
// Disk usage in KB, without du (Windows has none)
const sizeKb = (p) => { let t = 0; const go = (q) => { let st; try { st = fs.lstatSync(q) } catch { return } if (st.isDirectory()) { for (const e of fs.readdirSync(q)) go(path.join(q, e)) } else t += st.size }; go(p); return Math.round(t / 1024) }
// Glob → match, for the patterns the pipeline uses (**, *, ?, literal paths); path.matchesGlob needs a newer Node
export const globMatch = (f, g) => new RegExp(`^${g.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*\/?/g, '\u0000').replace(/\*/g, '[^/]*').replace(/\?/g, '[^/]').replace(/\u0000/g, '(?:.*/)?' ).replace(/\(\?:\.\*\/\)\?$/, '.*')}$`).test(f)

// Stops the plugin's own devices — booted app-factory-* simulators and running af-* emulators — to free memory.
// Deletes nothing; never touches another simulator or emulator. Returns what it stopped.
function stopDevices(sdk) {
  const out = []
  if (process.env.APP_FACTORY_NO_DEVICES === '1') return out // self-test: never touch this Mac's devices
  if (MAC) { // iOS simulators exist only on macOS
    const booted = JSON.parse(run1('xcrun', ['simctl', 'list', '--json', 'devices', 'booted']) || '{"devices":{}}').devices
    for (const d of Object.values(booted).flat().filter((d) => d.name.startsWith('app-factory-'))) { run1('xcrun', ['simctl', 'shutdown', d.udid]); out.push(`simulator ${d.name} shut down`) }
  }
  if (sdk && fs.existsSync(sdk)) {
    const adb = sdkTool(sdk, 'adb')
    const mine = run1(adb, ['devices']).split('\n').map((l) => l.split('\t')[0].trim()).filter((x) => /^emulator-\d+$/.test(x))
      .map((x) => [x, run1(adb, ['-s', x, 'emu', 'avd', 'name']).split(/\r?\n/)[0].trim()]).filter(([, n]) => n.startsWith('af-'))
    for (const [x, n] of mine) { run1(adb, ['-s', x, 'emu', 'kill']); out.push(`emulator ${n} stopped`) }
    for (const until = Date.now() + 60000; Date.now() < until && mine.some(([x]) => run1(adb, ['devices'], { timeout: 15000 }).includes(x)); ) sleepMs(1000) // wait until they have exited
  }
  return out
}

// The user stopped the run in the middle. Claude Code stops the workflow itself (TaskStop, or /workflows → x) and
// signals its agents' processes; this frees what the run held so nothing waits on a dead run — the device lock, the
// run lock, the plugin's devices (shut down, not deleted) — and keeps everything a relaunch needs.
function stopRun(a) {
  const project = path.resolve(a[0] || '.')
  const opt = (f) => { const i = a.indexOf(f); return i >= 0 ? a[i + 1] : null }
  load() // fails early when the project has no run
  const f = deviceLock(), h = lockInfo(f)
  const heldDevices = Boolean(h && h.project && path.resolve(h.project) === project)
  const lines = []
  // stopping devices can take minutes: done outside the write lock, which other writers take over after 30 s
  if (heldDevices) { lines.push(...stopDevices(opt('--sdk') || findTools().androidSdk), ...restorePhones(opt('--sdk') || findTools().androidSdk)); fs.rmSync(f, { force: true }); lines.push('device lock released') }
  else lines.push(h ? `devices left alone — they are held by ${h.project}` : 'devices were not held by this run')
  locked(() => {
    const s = load(), last = (s.timing || []).at(-1)
    if (last && !['end', 'stop'].includes(last.event)) { s.timing.push({ event: 'stop', at: now(), note: 'by the user' }); lines.push('timing: stopped') }
    s.stopped = { at: now(), run: opt('--run') || null, heldDevices }
    save(s)
  })
  fs.rmSync(lock(), { force: true }); lines.push('run lock released')
  return `stopped ${project}\n${lines.map((l) => `- ${l}`).join('\n')}\nKept for a relaunch: the code and its git history, .pipeline state, test worktrees and branches, screenshots, the devices themselves.`
}

// Undoes stopRun before the workflow is relaunched: takes the run lock and (if the run had them) the devices again.
function resumeRun(a) {
  const project = path.resolve(a[0] || '.')
  const s = load()
  if (!s.stopped) throw new Error('this run was not stopped with `stop` — nothing to resume')
  const holder = takeLock(lock(), { since: now(), pid: claudePid() }, true)
  if (holder) throw new Error(`another run holds ${lock()} — ${holderText(holder)}; it is not stopped`)
  if (s.stopped.heldDevices) { try { devices(['claim', project]) } catch (e) { fs.rmSync(lock(), { force: true }); throw e } }
  const run0 = s.stopped.run, held = s.stopped.heldDevices
  delete s.stopped
  ;(s.timing ||= []).push({ event: 'resume', at: now(), note: 'after a stop' })
  save(s)
  return `resumed: run lock taken${held ? ', devices claimed' : ''}${run0 ? `; relaunch workflow run ${run0}` : ''}`
}

// Starting a run: is a previous attempt's state worth continuing, or stale debris to clear? Usable only when no finished
// audit is recorded (s.audit — completed work, not something a fresh run continues) and the app's code is exactly what
// that attempt audited: no change since its baseline commit (recorded by setup with `baseline` right after it makes
// that commit), committed or not — the plugin's own test folders, .pipeline/ and files a build rewrites do not count.
// Anything else is cleared: this project's own <project>.worktrees/* and the plugin branches (qa-r*-*, fix-r*-lane*)
// checked out in them — never another app's in the same repository, never app-auditor-and-tester, never a user's branch
// — and everything in .pipeline/ except the locks (the run lock setup just took, the write lock this call holds). A
// finished audit's report is kept as AUDIT_REPORT.previous.md: it may already be with the project manager.
const OWN_OR_GENERATED = [':!.pipeline', ':!test/app_auditor_and_tester', ':!integration_test/app_auditor_and_tester', ':!pubspec.lock', ':!.metadata',
  ':!ios/Podfile.lock', ':!ios/Runner.xcodeproj/project.pbxproj', ':!ios/Runner.xcworkspace', ':!ios/Flutter', ':!android/local.properties']
export function codeChanges(root, base) {
  return [...new Set([...gitQuiet(root, 'diff', '--name-only', base, '--', '.', ...OWN_OR_GENERATED), ...gitQuiet(root, 'ls-files', '--others', '--exclude-standard', '--', '.', ...OWN_OR_GENERATED)])]
}
const KEEP_IN_PIPELINE = new Set(['WRITE.lock', 'RUN.lock', 'RUN.lock.takeover', 'AUDIT_REPORT.previous.md'])
function initCmd(a = []) {
  fs.mkdirSync(dir(), { recursive: true })
  const root = path.dirname(dir()) // init takes no project path — run from the project, as the workflow always does
  // --tablets true|false: this run's screen-size scope; an attempt that tested another scope is never continued
  const t = optOf(a)('--tablets'), want = t === null ? null : t === 'true'
  if (t !== null && !['true', 'false'].includes(t)) throw new Error(`init --tablets true|false — got "${t}"`)
  const fresh = () => save({ createdAt: now(), features: [], findings: [], handoffs: [], baseline: null, scope: { tablets: want === true } })
  if (!fs.existsSync(file())) { fresh(); return 'ok: new run' }
  const prev = load()
  const baseOk = Boolean(prev.baseline) && spawnSync('git', ['-C', root, 'cat-file', '-e', `${prev.baseline}^{commit}`], { stdio: 'ignore', timeout: 30000 }).status === 0
  const changed = baseOk ? codeChanges(root, prev.baseline) : []
  const sameScope = want === null || Boolean(prev.scope && prev.scope.tablets) === want
  if (!prev.audit && baseOk && !changed.length && sameScope)
    return `continuing: a previous unfinished attempt — the app's code is unchanged since its baseline ${prev.baseline.slice(0, 7)}, so its work is kept (${(prev.findings || []).length} finding(s), ${(prev.handoffs || []).length} handoff(s))`
  const why = prev.audit ? `a previous audit already finished here (commit ${String(prev.audit.commit || '?').slice(0, 7)}); its report is kept as .pipeline/AUDIT_REPORT.previous.md`
    : !prev.baseline ? 'the previous attempt stopped before its baseline commit, so it left nothing to keep'
    : !baseOk ? `the previous attempt's baseline commit ${prev.baseline.slice(0, 7)} no longer exists`
    : !sameScope ? `the previous attempt tested ${prev.scope && prev.scope.tablets ? 'tablet sizes too' : 'phones only'}, this run tests ${want ? 'tablet sizes too' : 'phones only'}`
    : `the app's code changed since the previous attempt's baseline ${prev.baseline.slice(0, 7)}: ${changed.slice(0, 5).join(', ')}${changed.length > 5 ? ` and ${changed.length - 5} more` : ''}`
  let removed = 0
  const wt = `${canon(`${root}.worktrees`)}/`
  const inRepo = Boolean(run1('git', ['-C', root, 'rev-parse', '--git-dir']).trim())
  const trees = !inRepo ? [] : gitQuiet(root, 'worktree', 'list', '--porcelain').join('\n').split(/\n(?=worktree )/).map((b) => ({ dir: (b.match(/^worktree (.+)$/m) || [])[1], branch: (b.match(/^branch refs\/heads\/(.+)$/m) || [])[1] }))
  for (const w of trees.filter((t) => t.dir && canon(t.dir).startsWith(wt))) {
    gitQuiet(root, 'worktree', 'remove', '--force', w.dir); fs.rmSync(w.dir, { recursive: true, force: true }); removed++
    if (w.branch && (/^qa-r\d+-\d+$/.test(w.branch) || /^fix-r\d+-lane\d+$/.test(w.branch))) { gitQuiet(root, 'branch', '-D', w.branch); removed++ }
  }
  if (inRepo) gitQuiet(root, 'worktree', 'prune')
  fs.rmSync(`${root}.worktrees`, { recursive: true, force: true })
  const report = path.join(dir(), 'AUDIT_REPORT.md')
  if (prev.audit && fs.existsSync(report)) fs.copyFileSync(report, path.join(dir(), 'AUDIT_REPORT.previous.md'))
  for (const e of fs.readdirSync(dir())) if (!KEEP_IN_PIPELINE.has(e)) { fs.rmSync(path.join(dir(), e), { recursive: true, force: true }); removed++ }
  fresh()
  return `reset: ${why} — not continued; cleared ${removed} leftover file/worktree/branch; starting fresh`
}

// End-of-run cleanup. Deletes only what this list names; everything else stays.
function cleanup(a) {
  const project = path.resolve(a[0] || '.')
  const opt = (f) => { const i = a.indexOf(f); return i >= 0 ? a[i + 1] : null }
  const g = (...args) => gitQuiet(project, ...args)
  const kb = (p) => (p && fs.existsSync(p) ? sizeKb(p) : 0)
  const gone = [], kept = []
  const rm = (p, why) => { if (!fs.existsSync(p)) return; const k = kb(p); fs.rmSync(p, { recursive: true, force: true }); gone.push([path.relative(project, p) || p, k, why]) }

  // 1. Test worktrees (<project>.worktrees/<key>) and, when the run is done, their qa-r* branches.
  const wt = `${canon(`${project}.worktrees`)}/`
  for (const w of g('worktree', 'list', '--porcelain').filter((l) => l.startsWith('worktree ')).map((l) => l.slice(9)))
    if (canon(w).startsWith(wt)) { const k = kb(w); g('worktree', 'remove', '--force', w); fs.rmSync(w, { recursive: true, force: true }); gone.push([w, k, 'test worktree']) }
  g('worktree', 'prune')
  rm(`${project}.worktrees`, 'test worktree folder')
  // only this run's runner branches (qa-r<round>-<k>), never a user's qa-release or qa-regression branch
  if (a.includes('--done'))
    for (const b of g('branch', '--list', 'qa-r*').map((l) => l.replace(/^[*+ ]+/, '').trim()).filter((b) => /^qa-r\d+-\d+$/.test(b))) { g('branch', '-D', b); gone.push([`branch ${b}`, 0, 'test branch (merged, or its change filed as a finding)']) }
  else kept.push('qa-r* branches — the run is not done; open findings point at them')
  kept.push('.pipeline/screenshots and .pipeline/baseline — the evidence .pipeline/TESTCASES.md links to')

  // 2. Build output and caches: the next flutter / xcodebuild / gradle command makes them again.
  for (const d of ['build', '.dart_tool', 'coverage', 'ios/build', 'android/.gradle', 'android/app/build']) rm(path.join(project, d), 'build output or cache — recreated by the next build')

  // 3. Pipeline leftovers.
  rm(path.join(project, '.pipeline/probe-backup'), 'break-it probe copies')
  rm(path.join(project, '.pipeline/tool-output'), 'command outputs the firewall cut (already counted in the run report)')

  // 4. Untracked files: backup and temp files go; anything else is listed, not deleted.
  for (const f of g('ls-files', '--others', '--exclude-standard'))
    if (/(\.(bak|orig|rej|tmp|swp)|~)$/.test(f)) rm(path.join(project, f), 'backup or temp file')
    else kept.push(`${f} — untracked and not a known leftover: check it`)

  // 5. Devices: only the plugin's own (app-factory-*, af-*), only while this project holds the device lock.
  if (a.includes('--devices')) {
    const f = deviceLock(), h = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null
    if (!h || path.resolve(h.project) !== project) kept.push(`devices — the device lock is ${h ? `held by ${h.project}` : 'free'}, not by this project; none deleted`)
    else {
      const sdk = opt('--sdk') || findTools().androidSdk, java = opt('--java') || findTools().javaHome
      stopDevices(sdk)
      const sims = MAC ? JSON.parse(run1('xcrun', ['simctl', 'list', 'devices', '--json']) || '{"devices":{}}').devices : {}
      for (const d of Object.values(sims).flat().filter((d) => d.name.startsWith('app-factory-'))) {
        const k = kb(d.dataPath && path.dirname(d.dataPath))
        run1('xcrun', ['simctl', 'delete', d.udid])
        const still = run1('xcrun', ['simctl', 'list', 'devices']).includes(d.udid)
        ;(still ? kept : gone).push(still ? `simulator ${d.name} — delete failed` : [`simulator ${d.name}`, k, 'plugin test device'])
      }
      if (sdk && fs.existsSync(sdk)) {
        for (const n of ownAvds()) {
          const home = avdDir(n), k = kb(path.join(home, `${n}.avd`))
          // a .bat needs a shell on Windows (Node refuses to start one without it)
          run1(sdkTool(sdk, 'avdmanager'), ['delete', 'avd', '-n', n], { input: '\n', stdio: ['pipe', 'pipe', 'ignore'], shell: process.platform === 'win32', env: { ...process.env, ...(java ? { JAVA_HOME: java } : {}) } })
          const still = fs.existsSync(path.join(home, `${n}.avd`))
          ;(still ? kept : gone).push(still ? `emulator ${n} — delete failed` : [`emulator ${n}`, k, 'plugin test device'])
        }
      } else kept.push('Android emulators — no --sdk given or the SDK is missing; none deleted')
    }
  }

  const total = gone.reduce((t, g) => t + g[1], 0)
  const mb = (k) => `${(k / 1024).toFixed(k >= 1024 ? 0 : 1)} MB`
  fs.mkdirSync(path.join(project, '.pipeline'), { recursive: true })
  const text = `Freed ${mb(total)}.\n\n| Deleted | Size | Why |\n|---|---|---|\n${gone.map(([w, k, y]) => `| ${w} | ${mb(k)} | ${y} |`).join('\n') || '| nothing | | |'}\n\n**Kept**\n${kept.map((k) => `- ${k}`).join('\n') || '- nothing to report'}\n`
  if (fs.existsSync(file())) locked(() => { const st = load(); (st.reports ||= {}).cleanup = { text, at: now() }; save(st) }) // → the Cleanup section of PROGRESS.md
  return `cleanup: freed ${mb(total)} — deleted ${gone.length} item(s), ${kept.length} note(s) in the Cleanup section of PROGRESS.md`
}

// Files that hold tests: any .dart/.swift file under a folder whose name contains "test".
const SKIP = new Set(['.git', '.pipeline', '.dart_tool', 'build', 'Pods', 'node_modules', '.gradle', 'DerivedData'])
function walk(root, rel = '', out = []) {
  for (const e of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name // forward slashes on every OS, like git
    if (e.isDirectory()) { if (!SKIP.has(e.name)) walk(root, r, out) } else out.push(r)
  }
  return out
}
// "N12 …" in a test name — a node of the app's tree; never matches N120 for N12, nor "AN12"/"N12a".
const acIds = (text) => new Set([...text.matchAll(/(?:^|[^A-Za-z0-9_])N(\d+)(?![\dA-Za-z_])/g)].map((m) => `N${m[1]}`))
const nodeNum = (id) => Number(String(id).replace(/\D/g, ''))

function coverage(s, root) {
  const all = s.features.map((f) => f.id)
  const blocked = new Set(s.features.filter((f) => f.status === 'blocked').map((f) => f.id))
  const ids = all.filter((id) => !blocked.has(id))
  // a test counts for a node when its NAME has the node's id and it is not skipped — a comment or a skip: true test does not
  const tests = {}
  for (const t of scanTests(testFiles(root).map((f) => [f, fs.readFileSync(path.join(root, f), 'utf8')]))) if (!t.skip) for (const id of t.nodes) (tests[id] ||= []).push(`${t.file}:${t.line}`)
  const rows = ids.map((id) => ({ id, t: tests[id] || [] }))
  const bad = rows.filter((r) => !r.t.length)
  const report = [
    `coverage: ${rows.length - bad.length}/${rows.length} nodes covered${blocked.size ? ` (${[...blocked].filter((id) => all.includes(id)).length} blocked, not tested)` : ''} (root ${root})`,
    ...rows.map((r) => `- ${r.id}: tests ${r.t.length}${r.t.length ? '' : ' — MISSING test'}`),
    'Presence by name only: the final audit still checks that each test really reaches and checks its node.',
  ].join('\n')
  if (bad.length) throw new Error(`${report}\nNOT COVERED: ${bad.map((r) => r.id).join(', ')}`)
  return report
}

// The nodes a change since baseRef can affect, from the tree's file map (an existing app has no app-factory commit
// history to read): a lib/ file belongs to every branch that lists it; this plugin's test files
// (<branch>_flow_test.dart, <branch>_responsive_test.dart, with _ for -) to their branch. A changed file no branch
// lists — main.dart, pubspec.yaml, a router, the theme, a test helper outside test/ — affects every node.
// Prints the nodes and the --name regex for flutter test.
const testBranch = (f) => ((f.match(/(?:^|\/)([a-z0-9_]+?)_(?:flow|responsive)_test\.dart$/) || [])[1] || '').replace(/_/g, '-')
function affected(s, a) {
  const i = a.indexOf('--root'), root = i >= 0 ? path.resolve(a[i + 1]) : process.cwd()
  const base = a.filter((x, j) => i < 0 || (j !== i && j !== i + 1))[0]
  if (!base) throw new Error('affected <baseRef> [--root <dir>]')
  const changed = [...new Set([...git(root, 'diff', '--name-only', '--relative', base), ...git(root, 'ls-files', '--others', '--exclude-standard')])]
    .filter((f) => /^(lib|integration_test|test|assets|pubspec\.yaml|ios|android)/.test(f))
  const groups = s.groups || {}, gf = s.groupFiles || {}, everywhere = new Set(s.sharedFiles || []), ids = new Set(), shared = []
  for (const f of changed) {
    const names = everywhere.has(f) ? [] : [...Object.keys(gf).filter((g) => gf[g].includes(f)), ...(groups[testBranch(f)] ? [testBranch(f)] : [])]
    if (!names.length) shared.push(f)
    for (const g of names) for (const id of groups[g] || []) ids.add(id)
  }
  if (shared.some((f) => !f.startsWith('test/'))) for (const f of s.features) ids.add(f.id) // a shared app file can affect anything
  const live = [...ids].filter((id) => s.features.find((f) => f.id === id)?.status !== 'blocked').sort((x, y) => nodeNum(x) - nodeNum(y))
  return JSON.stringify({ changed: changed.length, shared, nodes: live, name: live.length ? `\\b(${live.join('|')})\\b` : null })
}

// ── The app's tree ────────────────────────────────────────────────────────────────────────────────────────────
// The map agent writes tree.json from the code (routes, pushes, dialogs, sheets, tabs, drawers); `tree` checks it and
// registers it: every node a feature (failing until its tests pass), every branch a group with the lib/ files it uses.
const KINDS = ['screen', 'tab', 'dialog', 'sheet', 'drawer', 'state']
export function checkTree(t, exists = () => true) {
  const bad = [], nodes = Array.isArray(t && t.nodes) ? t.nodes : [], branches = Array.isArray(t && t.branches) ? t.branches : []
  if (!nodes.length) bad.push('no nodes')
  const ids = new Set()
  for (const n of nodes) {
    if (!/^N[1-9]\d*$/.test(n.id || '') || ids.has(n.id)) bad.push(`${n.id || '(no id)'}: id must be N1, N2, … and unique`)
    ids.add(n.id)
    if (!n.title) bad.push(`${n.id}: no title`)
    if (!KINDS.includes(n.kind)) bad.push(`${n.id}: kind "${n.kind}" — one of ${KINDS.join(', ')}`)
    if (!n.how) bad.push(`${n.id}: no "how" (the action that reaches it from its parent, or "app launch")`)
    if (!/^lib\/\S+\.dart:\d+/.test(n.widget || '')) bad.push(`${n.id}: widget must be "lib/<file>.dart:<line> <Widget>" — got "${n.widget || ''}"`)
  }
  for (const n of nodes) if (n.parent != null && !ids.has(n.parent)) bad.push(`${n.id}: parent ${n.parent} is not a node`)
  const byId = new Map(nodes.map((n) => [n.id, n]))
  for (const n of nodes) { // every node reaches the root through its parents, without a loop
    const path0 = new Set([n.id])
    for (let p = byId.get(n.parent); p; p = byId.get(p.parent)) { if (path0.has(p.id)) { bad.push(`${n.id}: its parents loop (${[...path0, p.id].join(' → ')})`); break } path0.add(p.id) }
  }
  const names = branches.map((b) => b.name)
  for (const nm of new Set(names.filter((x, k) => names.indexOf(x) !== k))) bad.push(`branch "${nm}" appears twice — one entry per branch`)
  if (!nodes.some((n) => n.parent == null)) bad.push('no root node (parent null: the first screen at launch)')
  const seen = new Map()
  for (const b of branches) {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(b.name || '')) bad.push(`branch "${b.name}": lowercase words joined by hyphens`)
    for (const id of b.nodes || []) { if (!ids.has(id)) bad.push(`branch ${b.name}: ${id} is not a node`); if (seen.has(id)) bad.push(`${id} is in branches ${seen.get(id)} and ${b.name} — one branch per node`); seen.set(id, b.name) }
    for (const f of b.files || []) if (!/^lib\/.+\.dart$/.test(f) || !exists(f)) bad.push(`branch ${b.name}: file ${f} — not a lib/*.dart file of this project`)
  }
  for (const id of ids) if (!seen.has(id)) bad.push(`${id} is in no branch`)
  for (const f of t && t.shared || []) if (!exists(f)) bad.push(`shared file ${f} does not exist`)
  return bad
}
function treeCmd(s, [f]) {
  if (!f) throw new Error('tree <tree.json>')
  const t = JSON.parse(fs.readFileSync(f, 'utf8')), root = path.dirname(dir())
  const bad = checkTree(t, (p) => fs.existsSync(path.join(root, p)))
  const prev = s.tree?.nodes || {}
  for (const n of t.nodes) if (prev[n.id]?.addedOnDevice && prev[n.id].title !== n.title) bad.push(`${n.id} is the id of "${prev[n.id].title}", found on the device — give this node an unused id (N${Math.max(s.tree.maxId || 0, ...Object.keys(prev).map(nodeNum)) + 1} or higher)`)
  if (bad.length) throw new Error(`TREE (${bad.length} problem(s)) — fix tree.json and run it again:\n${bad.join('\n')}`)
  const nodes = Object.fromEntries(t.nodes.map((n) => [n.id, { ...n, ...(prev[n.id]?.seen ? { seen: prev[n.id].seen } : {}) }]))
  // nodes found on the device stay while the screen they were found under is still in the app
  for (let more = true; more;) { more = false; for (const n of Object.values(prev)) if (n.addedOnDevice && !nodes[n.id] && nodes[n.parent]) { nodes[n.id] = n; more = true } }
  s.tree = { app: t.app || path.basename(root), nodes, maxId: Math.max(s.tree?.maxId || 0, ...Object.keys(prev).map(nodeNum), ...Object.keys(nodes).map(nodeNum)) }
  for (const n of t.nodes) {
    const old = s.features.find((x) => x.id === n.id)
    if (old) old.title = n.title; else s.features.push({ id: n.id, title: n.title, status: 'failing' })
    if (n.needs && n.needs.length && !old) Object.assign(s.features.at(-1), { status: 'blocked', blocked: n.needs.join('; ') })
  }
  const dropped = s.features.filter((x) => /^N\d+$/.test(x.id) && !nodes[x.id]).map((x) => x.id)
  s.features = s.features.filter((x) => !dropped.includes(x.id)) // a node the app no longer has (a re-run on the same project): no test is owed for it
  s.groups = Object.fromEntries(t.branches.map((b) => [b.name, [...b.nodes]]))
  for (const n of Object.values(nodes)) if (n.addedOnDevice) { const g = Object.keys(s.groups).find((k) => s.groups[k].includes(n.parent)); if (g && !s.groups[g].includes(n.id)) s.groups[g].push(n.id) }
  // a branch owns the files its screens import, directly or indirectly, as well as those tree.json lists
  const app = ((fs.existsSync(path.join(root, 'pubspec.yaml')) ? fs.readFileSync(path.join(root, 'pubspec.yaml'), 'utf8') : '').match(/^name:\s*([\w-]+)/m) || [])[1]
  s.groupFiles = Object.fromEntries(t.branches.map((b) => [b.name, importClosure(root, [...(b.files || []), ...b.nodes.map((id) => String(nodes[id]?.widget || '').split(':')[0]).filter((f) => f.startsWith('lib/'))], app)]))
  s.sharedFiles = t.shared || []
  save(s)
  const blocked = t.nodes.filter((n) => n.needs && n.needs.length)
  return `tree: ${t.nodes.length} nodes in ${t.branches.length} branches, ${s.sharedFiles.length} shared file(s)${dropped.length ? `; no longer in the app: ${dropped.join(', ')}` : ''}${blocked.length ? `; blocked (never tested): ${blocked.map((n) => `${n.id} needs ${n.needs.join(', ')}`).join('; ')}` : ''} — .pipeline/TREE.md`
}
// lib/ files reachable from seeds through import / export / part — relative paths and package:<this app>/… only.
export function importClosure(root, seeds, app) {
  const out = new Set(), todo = [...seeds]
  while (todo.length) {
    const f = todo.pop()
    if (out.has(f) || !f.startsWith('lib/') || !fs.existsSync(path.join(root, f))) continue
    out.add(f)
    for (const m of fs.readFileSync(path.join(root, f), 'utf8').matchAll(/^\s*(?:import|export|part)\s+['"]([^'"]+)['"]/gm)) {
      const u = m[1]
      if (app && u.startsWith(`package:${app}/`)) todo.push(`lib/${u.slice(app.length + 9)}`)
      else if (!/^[a-z]+:/.test(u)) todo.push(path.posix.normalize(path.posix.join(path.posix.dirname(f), u)))
    }
  }
  return [...out].sort()
}
function nodeCmd(s, [sub, ...a]) {
  if (!s.tree) throw new Error('no tree yet — run: tree <tree.json>')
  if (sub === 'add') {
    const k = a.indexOf('--'), [parent, kind, ...title] = k >= 0 ? a.slice(0, k) : a, how = k >= 0 ? a.slice(k + 1).join(' ') : ''
    if (!s.tree.nodes[parent] || !KINDS.includes(kind) || !title.length || !how) throw new Error(`node add <parentId> <${KINDS.join('|')}> <title...> -- <how it is reached...>`)
    const id = `N${(s.tree.maxId = Math.max(s.tree.maxId || 0, ...Object.keys(s.tree.nodes).map(nodeNum)) + 1)}` // never an id used before
    const branch = Object.keys(s.groups).find((g) => s.groups[g].includes(parent))
    s.tree.nodes[id] = { id, title: title.join(' '), kind, parent, how, widget: '(found on the device)', addedOnDevice: true }
    s.features.push({ id, title: title.join(' '), status: 'failing' })
    s.groups[branch].push(id)
    save(s)
    return `${id} added under ${parent} in branch ${branch}`
  }
  if (sub === 'seen' || sub === 'missed') {
    const [id, ...rest] = a
    if (!s.tree.nodes[id] || !rest.length) throw new Error('node seen <Nn> <screenshot path> | node missed <Nn> <what was tried...>')
    s.tree.nodes[id][sub === 'seen' ? 'seen' : 'missed'] = { at: now(), [sub === 'seen' ? 'shot' : 'why']: rest.join(' ') }
    if (sub === 'seen') delete s.tree.nodes[id].missed
    save(s)
    return `${id} ${sub}`
  }
  throw new Error('node add | node seen | node missed')
}
// The tree as a document: one line per node, indented under its parent, with how to reach it, where it is built, and
// what the run found — rewritten on every write, like PROGRESS.md.
export function treeMd(s) {
  const nodes = s.tree.nodes, kids = {}
  for (const n of Object.values(nodes)) (kids[n.parent ?? 'root'] ||= []).push(n)
  const feat = (id) => s.features.find((f) => f.id === id) || {}
  const open = (id) => s.findings.filter((f) => f.feature === id && f.status === 'open').length
  const branchOf = (id) => Object.keys(s.groups || {}).find((g) => s.groups[g].includes(id))
  const mark = (id) => ({ passing: '✅', blocked: '🚫' }[feat(id).status] || '❌')
  const lines = []
  const walk1 = (n, depth) => {
    const seen = n.seen ? `seen (${n.seen.shot})` : n.missed ? `NOT REACHED: ${n.missed.why}` : 'not visited yet'
    lines.push(`${'  '.repeat(depth)}- ${mark(n.id)} **${n.id} ${n.title}** (${n.kind}) — ${n.parent == null ? 'app launch' : n.how} · ${n.widget} · [${branchOf(n.id)}] · ${seen}${open(n.id) ? ` · ${open(n.id)} open finding(s)` : ''}${feat(n.id).blocked ? ` · BLOCKED: ${feat(n.id).blocked}` : ''}`)
    for (const c of (kids[n.id] || []).sort((x, y) => nodeNum(x.id) - nodeNum(y.id))) walk1(c, depth + 1)
  }
  for (const r of (kids.root || []).sort((x, y) => nodeNum(x.id) - nodeNum(y.id))) walk1(r, 0)
  const all = Object.values(nodes)
  return [
    `# App tree — ${s.tree.app}`,
    `${all.length} nodes · ${Object.keys(s.groups || {}).length} branches · seen on a device ${all.filter((n) => n.seen).length}/${all.length} · passing ${s.features.filter((f) => f.status === 'passing').length} · blocked ${s.features.filter((f) => f.status === 'blocked').length}. Rewritten on every pipeline step.`,
    '✅ its tests pass and no critical or major finding is open · ❌ not yet, or a finding is open · 🚫 blocked (needs something the run does not have — never tested)',
    '',
    ...lines,
    '',
    '## Branches (the lib/ files each one uses — how a change maps to the tests to re-run)',
    ...Object.entries(s.groups || {}).map(([g, ids]) => `- **${g}**: ${ids.join(', ')} — ${(s.groupFiles?.[g] || []).join(', ') || 'no own files'}`),
    `- **every node** (shared): ${(s.sharedFiles || []).join(', ') || '—'}, and any lib/ file no branch lists`,
    '',
  ].join('\n')
}

// ── Test cases: what was created, run, found and fixed ─────────────────────────────────────────────────
// Every test in this plugin's test folders is a test case (T1, T2, …), found from its source: `testWidgets(` / `test(`
// with its name and line. Results come from each run's JSON report (`flutter test --file-reporter json:<file>`): every
// test that ran, with its full name (groups included), the file and line it is defined at, and how it ended — so a
// result is matched to its test case by file and line, never by guessing from a printed name.
const TEST_DIRS = ['test/app_auditor_and_tester', 'integration_test/app_auditor_and_tester']
// a size matrix is a "… fits …" test in a responsive file; another test there (search filters, keeps the icon) is a widget test
const kindOf = (f, name = '') => (f.startsWith('integration_test/') ? 'device flow' : /\/fix_X\d+_test\.dart$/.test(f) ? 'fix reproduction (widget)' : /_responsive_test\.dart$/.test(f) && /\bfits\b/.test(name) ? 'size matrix (widget)' : 'widget')
// A Dart string expression as written: one or more adjacent literals ('a' "b" r'c'), escapes resolved; $x stays as written.
const STR = /(?:r?'(?:\\.|[^'\\\n])*'|r?"(?:\\.|[^"\\\n])*"|\s+)+/y
const unquote = (lit) => [...lit.matchAll(/(r?)(['"])((?:\\.|(?!\2)[^\\\n])*)\2/g)].map(([, raw, , body]) => (raw ? body : body.replace(/\\(.)/g, '$1'))).join('')
export function scanTests(files) {
  const out = []
  for (const [f, text] of files) {
    const calls = [...text.matchAll(/\b(testWidgets|test)\(\s*/g)]
    calls.forEach((m, k) => {
      STR.lastIndex = m.index + m[0].length
      const lit = STR.exec(text)
      if (!lit || !/['"]/.test(lit[0])) return
      const until = k + 1 < calls.length ? calls[k + 1].index : text.length
      const name = unquote(lit[0])
      out.push({ name, file: f, line: text.slice(0, m.index).split('\n').length, kind: kindOf(f, name), nodes: [...acIds(name)], skip: /\bskip\s*:\s*(?:true|['"])/.test(text.slice(m.index, until)) })
    })
  }
  return out
}
const testFiles = (root) => TEST_DIRS.filter((d) => fs.existsSync(path.join(root, d))).flatMap((d) => walk(path.join(root, d)).filter((f) => f.endsWith('_test.dart')).map((f) => `${d}/${f}`))
// a name with $x or ${…} stands for every value: the whole name must match, nothing before or after it
const nameRx = (tmpl) => new RegExp(`^${tmpl.split(/\$\{[^}]*\}|\$[A-Za-z_]\w*/).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.+')}$`)
// A test case is its file and its name; the line only tells apart two tests of one name. An edit that moves tests
// never hands a test's results to the test that now sits on its old line (an audit showed a skipped N6 test failing
// with N7's results, and N7's test "not run"). [found] = the whole scan: a test is moved to a new line only when no
// test of its name is still on its old one.
// The platforms the size cases a finding names stand for (fits_screen.dart: phoneCases, landscapeCases, tabletCases):
// iPhone and iPad cases are iOS; the Android cases are Android — but not at text ×3, a size no Android phone has (its
// largest font is ×2). Null when the text names no case (a problem seen on a device: its platform is the device's).
export function casePlatforms(t) {
  const ios = /\b(iPhone|iPad)\b[^,;'"\n]{0,24}?\d{3,4}x\d{3,4}/.test(t)
  const android = [...t.matchAll(/\b(compact 320x568|Android 411x914|Android landscape 914x411|Android tablet 800x1280)/g)]
  if (!ios && !android.length) return null
  // the text sizes named after an Android case, up to the next case: it counts as Android unless ×3 is the only one
  const scales = (m) => { const rest = t.slice(m.index + m[0].length), end = rest.search(/\b(compact|iPhone|iPad|Android)\b|[;\n]/)
    return [...(end < 0 ? rest : rest.slice(0, end)).slice(0, 60).matchAll(/(?:^|[\s,/(])[x×]\s*(\d+(?:\.\d+)?)\b/g)].map((x) => +x[1]) }
  return { ios, android: android.some((m) => { const xs = scales(m); return !xs.length || xs.some((x) => x !== 3) }), androidX3: android.length > 0 }
}
// a widget-test finding filed for a platform its cases do not show — the mistake behind 11 "Android" problems in an
// audit where only Android ran (iPhone landscape, iPhone-only screens, text ×3): refused with what to file instead
export function osMismatch(on, t) {
  // seen on a simulator or emulator: the device decides its platform, whatever sizes the text mentions
  if (/\b(simulator|emulator)\b/i.test(t)) return null
  const c = casePlatforms(t)
  if (!c) return null
  const want = c.ios && c.android ? 'both' : c.ios ? 'ios' : c.android ? 'android' : null
  if (!want) return 'the only cases named are Android sizes at text ×3 — no phone has that (Android\'s largest font is ×2), so it is no finding on its own; name an iPhone case or an Android case at ×1/×2 that fails'
  const claimed = on === 'both' ? ['ios', 'android'] : [on]
  const missing = claimed.filter((k) => !c[k])
  return missing.length ? `--os ${on} does not match the cases this finding names: they show ${want === 'both' ? 'iOS and Android' : want === 'ios' ? 'iOS only (iPhone/iPad cases, or text ×3)' : 'Android only'} — file --os ${want}, or name the ${missing.map((k) => (k === 'ios' ? 'iPhone case' : 'Android case at text ×1/×2')).join(' and the ')} it also fails on (rule E6)` : null
}
function register(s, t, found) {
  const tests = (s.tests ||= {}), same = (x) => x.file === t.file && x.name === t.name
  const stays = (x) => found.some((f) => f.file === x.file && f.name === x.name && f.line === x.line)
  const near = (xs) => xs.sort((x, y) => Math.abs(x.line - t.line) - Math.abs(y.line - t.line))[0] // two of one name: the nearest
  const old = Object.values(tests).find((x) => same(x) && x.line === t.line) || (found && near(Object.values(tests).filter((x) => same(x) && !stays(x))))
  if (old) { Object.assign(old, t); delete old.gone; if (!t.fromRun) { delete old.fromRun; delete old.src } return [old, false] } // the scan sees it now
  const id = `T${Math.max(0, ...Object.keys(tests).map(nodeNum)) + 1}`
  return [(tests[id] = { id, ...t, created: now(), results: {} }), true]
}
// Registers the tests of [only] (every test file when absent) from their source, and retires what the source no longer
// has. A test known only from a run (fromRun: defined through a helper the scan cannot see) is retired when its file is
// gone, when the scan now sees a test of its name in that file, or when its line no longer reads as it did at the run —
// an audit's report listed four "failing" tests a writer had already folded into one, recorded before that rewrite.
function rescan(s, root, only) {
  const files = (only || testFiles(root)).filter((f) => fs.existsSync(path.join(root, f))).map((f) => [f, fs.readFileSync(path.join(root, f), 'utf8')])
  const found = scanTests(files), lines = new Map(files.map(([f, text]) => [f, text.split('\n')]))
  let added = 0
  for (const t of found) if (register(s, t, found)[1]) added++
  for (const x of Object.values(s.tests || {})) {
    if (only && !only.includes(x.file)) continue
    if (!x.fromRun) { if (!found.some((t) => t.file === x.file && t.line === x.line && t.name === x.name)) x.gone = true; continue }
    const ls = lines.get(x.file)
    // recorded before the line was kept: stale once the file changed after its last result
    const last = Math.max(0, ...Object.values(x.results || {}).map((r) => Date.parse(r.at) || 0))
    const changed = () => { try { return fs.statSync(path.join(root, x.file)).mtimeMs > last } catch { return true } }
    if (!ls || found.some((t) => t.file === x.file && t.name === x.name) || (x.src != null ? (ls[x.line - 1] || '').trim() !== x.src : changed())) x.gone = true
  }
  return added
}
function testcasesCmd(s, root) {
  const added = rescan(s, root)
  save(s)
  const live = Object.values(s.tests || {}).filter((x) => !x.gone), orphan = unexplained(s, live)
  return `test cases: ${live.length} (${added} new) — ${['size matrix (widget)', 'device flow', 'fix reproduction (widget)', 'widget'].map((k) => `${k} ${live.filter((x) => x.kind === k).length}`).join(', ')}${live.some((x) => x.skip) ? `; skipped in the source (device-only): ${live.filter((x) => x.skip).length}` : ''}${orphan.length ? `; FAILING WITH NO FINDING THAT NAMES THEM (fix the test, or file the problem with --test): ${orphan.map((t) => `${t.id} ${t.name}`).join('; ')}` : ''}`
}
// The size cases a failure names, as fits_screen.dart prints them: "<case> text ×<scale>:" (the case at that text size).
// As agents write them too: with or without the colon or a comma before "text", × or a plain x, ×2 or ×2.0.
export const caseLabels = (t) => [...new Set([...String(t || '').matchAll(/\b((?:compact|iPhone|iPad|Android)[^:\n×]{0,40}?\d{3,4}x\d{3,4}),? text [×x]\s?(\d(?:\.\d+)?)\b/g)].map((m) => `${m[1]} text ×${+m[2]}`))]
// at the default text size on an upright phone most people have — not only large text, landscape or the 320-wide phone
const NORMAL_PHONES = ['iPhone SE 375x667', 'iPhone 17 Pro 402x874', 'iPhone 17 Pro Max 440x956', 'Android 411x914']
export const atNormal = (labels) => labels.some((l) => NORMAL_PHONES.some((c) => l === `${c} text ×1`))
// One JSON report → each test that ran: { name, file, line, status }. A test file that did not load (a compile error)
// → { file, status: 'did not load' }; a test that started but never ended (the run was stopped) → 'not finished'.
export function parseJsonReport(text, root) {
  // a run in a test worktree (<project>.worktrees/<key>/…) reports that worktree's paths: the same file of the project
  const wt = `${root.replace(/\\/g, '/')}.worktrees/`
  const rel = (u) => {
    let p = decodeURIComponent(String(u || '').replace(/^file:\/\//, '')).replace(/\\/g, '/')
    if (p.startsWith(wt)) p = `${root.replace(/\\/g, '/')}/${p.slice(wt.length).replace(/^[^/]+\//, '')}`
    const r = path.relative(root, p).replace(/\\/g, '/')
    if (!r.startsWith('..')) return r
    // the same folder spelled another way — a Windows 8.3 short name (C:/Users/RUNNER~1, which fs.realpathSync keeps
    // and the checkout's real path expands; the Windows CI compare check, 2026-10-19), a symlink, a letter case: compared
    // in the OS's own spelling; the part below the root keeps the report's own spelling, so keys keep their case
    // (canon spells only what exists: the deepest folder that does is spelled, the rest added — a report's test file may
    // be gone, and the CI check never writes one)
    let d = p, below = []
    while (!fs.existsSync(d) && path.dirname(d) !== d) { below.unshift(path.basename(d)); d = path.dirname(d) }
    const cr = canon(root), cp = [canon(d), ...below].join('/')
    if (!cp.startsWith(`${cr}/`)) return p
    return p.split('/').slice(-cp.slice(cr.length + 1).split('/').length).join('/')
  }
  const started = new Map(), suites = new Map(), out = [], said = new Map()
  for (const l of text.split('\n')) {
    let e; try { e = JSON.parse(l) } catch { continue }
    if (e.type === 'print' || e.type === 'error') said.set(e.testID, `${said.get(e.testID) || ''}\n${e.message || e.error || ''}`)
    if (e.type === 'suite') suites.set(e.suite.id, rel(e.suite.path))
    if (e.type === 'testStart') started.set(e.test.id, e.test)
    if (e.type !== 'testDone') continue
    const t = started.get(e.testID); started.delete(e.testID)
    if (!t) continue
    if (t.url == null && /^loading /.test(t.name)) { if (e.result !== 'success') out.push({ file: suites.get(t.suiteID), status: 'did not load' }); continue }
    if (e.hidden) continue
    const file = t.root_url ? rel(t.root_url) : rel(t.url), line = t.root_line ?? t.line
    const status = e.skipped ? 'skipped' : e.result === 'success' ? 'passed' : 'failed', fails = status === 'failed' ? caseLabels(said.get(e.testID)) : []
    out.push({ name: t.name, file, line, status, ...(fails.length ? { fails } : {}) })
  }
  for (const t of started.values()) if (t.url != null || t.root_url != null) out.push({ name: t.name, file: t.root_url ? rel(t.root_url) : rel(t.url), line: t.root_line ?? t.line, status: 'not finished' })
  return out
}
const ON_KEYS = ['widget', 'ios-se', 'ios-17', 'ios-pro-max', 'android']
function resultsCmd(s, a) {
  const o = optOf(a), report = a[0], on = o('--on'), root = path.dirname(dir())
  if (!report || !ON_KEYS.includes(on)) throw new Error(`results <json report> --on <${ON_KEYS.join('|')}> — the file written by flutter test --file-reporter json:<file>`)
  if (!fs.existsSync(report)) throw new Error(`no ${report} — run flutter test with --file-reporter json:${report}`)
  const rs = parseJsonReport(fs.readFileSync(report, 'utf8'), root)
  // the source first: a file a writer changed since the last `testcases` gets its tests from the source, so a result is
  // never recorded against a stray copy of a test the scan would have seen
  const ran = [...new Set(rs.map((r) => r.file).filter((f) => f && TEST_DIRS.some((d) => f.startsWith(`${d}/`))))]
  rescan(s, root, ran)
  const srcLine = (f, n) => { try { return (fs.readFileSync(path.join(root, f), 'utf8').split('\n')[n - 1] || '').trim() } catch { return '' } }
  const set = (t, name, status, fails) => { const k = (t.results[on] ||= { runs: {} }); k.runs[name] = status; k.at = now(); if (fails) (k.fails ||= {})[name] = fails; else if (k.fails) delete k.fails[name]; const st = Object.values(k.runs); k.status = st.includes('failed') || st.includes('did not load') ? 'failed' : st.includes('not finished') ? 'not finished' : st.every((x) => x === 'skipped') ? 'skipped' : 'passed' }
  for (const r of rs) {
    if (r.status === 'did not load') { for (const t of Object.values(s.tests || {})) if (!t.gone && t.file === r.file) set(t, '(the file did not load)', 'did not load'); continue }
    if (!TEST_DIRS.some((d) => r.file.startsWith(`${d}/`))) continue // the app's own tests: not this plugin's test cases
    let t = Object.values(s.tests || {}).find((x) => !x.gone && x.file === r.file && x.line === r.line)
    // a test defined through a helper the scan cannot see: the run is the evidence that it exists
    if (!t) t = register(s, { name: r.name, file: r.file, line: r.line, kind: kindOf(r.file, r.name), nodes: [...acIds(r.name)], skip: false, fromRun: true, src: srcLine(r.file, r.line) })[0]
    set(t, r.name, r.status, r.fails)
  }
  save(s)
  const count = (x) => rs.filter((r) => r.status === x).length
  return `${on}: ${rs.length} result(s) — passed ${count('passed')}, failed ${count('failed')}, skipped ${count('skipped')}, not finished ${count('not finished')}${count('did not load') ? `, files that did not load ${count('did not load')}` : ''}`
}
// Tests that passed in the before report and do not pass in the after one (same file, line and name): what a change broke.
// Tests that failed before and still fail are not counted — another finding's proof, not a regression.
export function regressions(before, after) {
  const key = (r) => `${r.file}:${r.line} ${r.name}`, now0 = new Map(after.filter((r) => r.name).map((r) => [key(r), r.status]))
  return before.filter((r) => r.name && r.status === 'passed' && now0.get(key(r)) !== 'passed' && now0.get(key(r)) !== 'skipped').map((r) => `${key(r)} — ${now0.get(key(r)) || 'did not run'}`)
}
// failing tests no finding names with --test: neither the app's problem filed nor the test fixed (SKILL section 3)
const unexplained = (s, tests) => tests.filter((t) => Object.values(t.results || {}).some((r) => r.status === 'failed') && !(s.findings || []).some((f) => covers(tests, f, t)))
// a finding covers a test it names, or one in the same file whose every screen it names (one cause, several screens)
const covers = (tests, f, t) => { const ts = testsOf(tests, f); return ts.includes(t) || (t.nodes.length > 0 && ts.some((u) => u.file === t.file) && t.nodes.every((n) => new RegExp(`\\b${n}\\b`).test(`${f.text} ${f.impact || ''}`))) }
// every test case a finding names (--test, repeated for one cause failing several tests)
const testsOf = (tests, f) => [f.test, ...(f.tests || [])].map((n) => testOf(tests, n)).filter(Boolean)
// the test case a finding's --test names: the name it printed, as recorded from a run, else the source name or its template
const testOf = (tests, name) => name && (tests.find((t) => Object.values(t.results || {}).some((r) => name in r.runs)) || tests.find((t) => t.name === name) || tests.find((t) => nameRx(t.name).test(name)))
// The document the user reads: every test case with its results, and every finding with what found it, its cause, its fix
// and the proof — rendered from the records, so nothing in it is written by hand.
export function testcasesMd(s) {
  const tests = Object.values(s.tests || {}).filter((t) => !t.gone).sort((x, y) => nodeNum(x.id) - nodeNum(y.id))
  const cell = (r) => (!r ? '—' : `${{ passed: '✅', failed: '❌', skipped: '⏭', 'not finished': '⏳' }[r.status] || '?'} ${Object.values(r.runs).filter((x) => x === 'passed').length}/${Object.keys(r.runs).length}`)
  const st = (t) => Object.values(t.results || {}).map((r) => r.status)
  const run = tests.filter((t) => st(t).length), failed = tests.filter((t) => st(t).includes('failed')), passed = run.filter((t) => st(t).every((x) => x === 'passed' || x === 'skipped'))
  const fs0 = s.findings, by = (k) => fs0.filter((f) => f.severity === k).length
  const fixed = fs0.filter((f) => f.status === 'resolved' && f.fix), pend = fs0.filter((f) => f.status === 'open' && f.pending), open = fs0.filter((f) => f.status === 'open' && !f.pending)
  const foundBy = (f) => { const t = testOf(tests, f.test); return t ? `${t.id} \`${t.name}\` (${t.kind}, ${t.file}:${t.line})` : f.test ? `\`${f.test}\`` : 'by hand (no test) — see Observed' }
  const node = (id) => (s.tree?.nodes?.[id] ? `${id} ${s.tree.nodes[id].title}` : id)
  return [
    `# Test cases — ${s.tree?.app || 'app'}`,
    `Test cases: ${tests.length} created (size matrix ${tests.filter((t) => t.kind === 'size matrix (widget)').length} · device flow ${tests.filter((t) => t.kind === 'device flow').length} · fix reproduction ${tests.filter((t) => t.kind === 'fix reproduction (widget)').length} · other ${tests.filter((t) => t.kind === 'widget').length}) · run ${run.length} · all passing ${passed.length} · failing ${failed.length} · not run ${tests.length - run.length}`,
    `Findings: ${fs0.length} (critical ${by('critical')} · major ${by('major')} · minor ${by('minor')}) · fixed ${fixed.length} · fixed, waiting for a device test ${pend.length} · not a defect ${fs0.filter((f) => f.noFix).length} · blocked ${fs0.filter((f) => f.status === 'blocked').length} · open ${open.length}`,
    'Rewritten on every pipeline step from the run\'s records (test sources, the runs\' JSON reports, findings) — nothing here is typed by hand. A cell is the result and passed/runs (a test with $x in its name runs once per value).',
    '',
    '## Test cases',
    `| ID | Test | File | Kind | Nodes | ${ON_KEYS.join(' | ')} | Findings |`,
    `|---|---|---|---|---|${ON_KEYS.map(() => '---').join('|')}|---|`,
    ...tests.map((t) => `| ${t.id} | ${t.name.replace(/\|/g, '\\|')}${t.skip ? ' (skipped: device-only)' : ''} | ${t.file}:${t.line} | ${t.kind} | ${t.nodes.join(' ') || '—'} | ${ON_KEYS.map((k) => cell(t.results[k])).join(' | ')} | ${fs0.filter((f) => covers(tests, f, t)).map((f) => f.id).join(' ') || '—'} |`),
    '',
    '## Findings — what failed, why, how it was fixed, and the proof',
    ...fs0.flatMap((f) => [
      `### ${f.id} · ${f.severity} · ${{ ios: 'iOS', android: 'Android', both: 'iOS and Android' }[f.os] || '—'} · ${node(f.feature)} · ${f.status === 'resolved' ? (f.noFix ? 'not a defect' : 'fixed') : f.status === 'blocked' ? 'blocked' : f.pending ? 'fixed — waiting for its device test' : 'open'}`,
      `- **Found by:** ${foundBy(f)}`,
      `- **Observed:** ${cap(f.text, 1200)}`,
      ...(f.fix ? [`- **Cause:** ${f.fix.cause}`, `- **Fix:** ${f.fix.change}${f.fix.commit ? ` (commit ${f.fix.commit})` : ''}`, `- **Proof:** ${f.fix.test ? `\`${f.fix.test}\` failed before the fix` : `by hand — ${f.fix.evidence}`}${f.status === 'resolved' ? `; ${f.note || 'passes now'}` : f.pending ? `; waiting for \`${f.pending}\` on a device` : ''}`] : []),
      ...(f.noFix ? [`- **Not a defect:** ${f.noFix}`] : []),
      ...(f.status === 'blocked' ? [`- **Blocked:** ${f.note}`] : []),
      '',
    ]),
  ].join('\n')
}

// ── The audit report: one self-contained document for a project manager ───────────────────────────────────
// Rendered from the run's records on every write, like TREE.md and TESTCASES.md: nothing in it is prose an agent
// wrote. It opens with a verdict, then per platform (iOS, Android: part of the app? tested? on what? how many
// problems?), then every problem in the app grouped by category (UI, navigation, data/network/backend, stability,
// platform) with the platform it happens on. Test-setup gaps (no Xcode, too little memory) are "not tested", never
// problems; a platform the app has no project for is "not applicable", never tested and never a problem.
const KIND_NAMES = { layout: 'Screen layout on some phone sizes', text: 'Text at large text sizes', keyboard: 'The keyboard covers what is typed', 'tap-target': 'Buttons that overlap or are too small', crash: 'Crashes and errors', navigation: 'Getting to and back from screens', data: 'Data kept or lost', backend: 'Server and API calls', platform: 'Different on iOS and Android', permission: 'A permission the user refused', appearance: 'Dark mode', offline: 'No internet connection', hang: 'The app stops responding', test: 'The test run itself', other: 'Other' }
// the same lines as rule E6 (rules/app-test.md) that the agents rate by — never a looser wording of it
const SEV_MEANING = { critical: 'the app crashes, shows an error screen or throws an error it does not handle, loses the user\'s data, shows data that contradicts itself, or does not build or start', major: 'a screen the user cannot reach or leave, typed data lost, stuck with no connection or a refused permission, content cut off, overlapping, unreadable or under a system bar or the keyboard, or a Flutter error in the device log', minor: 'a tap target under the platform minimum, or a suggestion (PROPOSAL)' }
// every app-problem kind is in exactly one category; 'test' (the test run itself) is never an app problem
export const CATEGORIES = [
  ['UI and layout', 'How screens look and fit on every phone size: content cut off, overlapping or hidden, text at large sizes, the keyboard covering a field, buttons too small or overlapping, dark mode.', ['layout', 'text', 'keyboard', 'tap-target', 'appearance']],
  ['Navigation and user flows', 'Reaching every screen and getting back: dead ends, a back button or gesture that goes to the wrong place, a journey that cannot be finished.', ['navigation']],
  ['Data, network and backend', 'What the app does with its data and its server: data kept or lost across closing and reopening, no internet connection, a server or API call that fails, is slow, or whose error is shown badly. Checked from the app\'s side only — the server and its code were not audited.', ['data', 'offline', 'backend']],
  ['Stability', 'The app crashing, showing an error screen, or freezing.', ['crash', 'hang']],
  ['Platform behaviour and permissions', 'What iOS and Android do differently, and what happens when the user refuses a permission.', ['platform', 'permission']],
  ['Other', 'Anything that fits none of the above.', ['other']],
]
const OS_NAME = { ios: 'iOS', android: 'Android' }
export function auditReportMd(s) {
  const nodes = s.tree ? Object.values(s.tree.nodes) : [], m = s.reportMeta || {}, ri = s.runinfo || {}, plat = ri.platforms || {}
  const node = (id) => (s.tree?.nodes?.[id] ? `${String(s.tree.nodes[id].title).replace(/\s*\r?\n\s*/g, ' ').replace(/\|/g, '\\|')} (${id})` : id === '-' ? 'the whole app' : id)
  const all = s.findings || []
  const notDefect = all.filter((f) => !runIssue(f) && f.noFix) // checked, and shown not to be a problem
  const ranSet = new Set([...ranOn(s)].filter((k) => plat[k]?.inApp !== false)) // ran there, and the app has that platform
  const tests = Object.values(s.tests || {}).filter((t) => !t.gone).sort((x, y) => nodeNum(x.id) - nodeNum(y.id))
  // proven by a widget test (Flutter's layout at a phone's size, no phone needed) — never by a device
  const sizeTest = (f) => sizeProven(s, f)
  // On a platform the app did not run on: a size-test problem is still a proven problem in the app's code — listed, marked
  // "size test only" and counted apart (an audit where no phone could run reported "No problem found" over 54 proven
  // ones); anything else (by hand, a device test) cannot have been seen there: left out, and named in section 8
  const unverified = all.filter((f) => !runIssue(f) && !f.noFix && unseen(f, ranSet) && !sizeTest(f))
  const sizeOnly = all.filter((f) => !runIssue(f) && !f.noFix && unseen(f, ranSet) && sizeTest(f))
  const app = all.filter((f) => !runIssue(f) && !f.noFix && !unseen(f, ranSet)), by = (k, xs = app) => xs.filter((f) => f.severity === k)
  const listed = [...app, ...sizeOnly]
  const fixStage = ri.stage === 'fix' // set by the fix stage's setup; an audit can also close a finding as not a defect
  const state = (f) => (f.status === 'resolved' ? (f.noFix ? 'not a defect' : 'fixed') : f.status === 'blocked' ? 'blocked' : f.pending ? 'fixed, waiting for its device check' : 'open')
  // still needs work: open or blocked (a blocked problem is still a problem — its cause is outside the code); in the fix
  // stage also a fix still waiting for its device check
  const unfixed = (f) => !['fixed', 'not a defect'].includes(state(f))
  // a problem reads as the platforms it was seen on: "both" with only Android run reads as Android
  const only = Object.keys(OS_NAME).filter((k) => plat[k]?.inApp)
  const tested = (k) => ranSet.has(k) && plat[k]?.inApp !== false
  const osOf = (f) => { if (!OSES.includes(f.os)) return null; const on = shownOn(f, ranSet).filter((k) => plat[k]?.inApp !== false); return on.length === 2 ? 'both' : on[0] || null }
  const OS3 = { ios: 'iOS', android: 'Android', both: 'iOS and Android' }
  const notRun = (f) => (f.os === 'both' ? ['ios', 'android'] : [f.os]).filter((k) => !ranSet.has(k)).map((k) => OS_NAME[k]).join(' and ')
  const osLabel = (f) => (sizeOnly.includes(f) ? `${OS3[f.os]} — size test only (${f.os === 'both' ? 'neither iOS nor Android ran' : `${notRun(f)} did not run`})` : OS3[osOf(f)] || 'platform not recorded')
  const onOs = (f, k) => osOf(f) === k || osOf(f) === 'both'
  // one line in a table cell: no line break, no bare pipe, never a whole log
  const cell = (x, n = 300) => cap(String(x).replace(/\s*\r?\n\s*/g, ' '), n).replace(/\|/g, '\\|')
  const evidence = (f) => { const e = (f.text.match(/Evidence:\s*([^]*?)(?:$|\s+(?:Expected|Observed|Steps):)/) || [])[1]; return cell(e || (f.test ? `test \`${f.test}\`` : '—'), Infinity) }
  // how the problem was found: on a device (by hand or a device test), or by a widget test that needs no device
  const foundHow = (f) => {
    if (buildFailure(f)) return `building the app for ${OS3[f.os] || 'it'} (no device needed)`
    const ts = testsOf(tests, f), ids = ts.map((t) => t.id).join(', ')
    return !f.test ? (shownOn(f, ranSet).length ? 'by hand on a device' : 'by hand') : !ts.length ? `test \`${f.test}\`` : ts.some((t) => t.kind === 'device flow') ? `device test ${ids}` : `widget test ${ids}, no device`
  }
  const catOf = (f) => (CATEGORIES.find(([, , ks]) => ks.includes(f.kind)) || CATEGORIES.at(-1))[0]
  const ran = tests.filter((t) => Object.keys(t.results || {}).length)
  const failing = ran.filter((t) => Object.values(t.results).some((r) => r.status === 'failed'))
  const blocked = s.features.filter((f) => f.status === 'blocked'), seen = nodes.filter((n) => n.seen), missed = nodes.filter((n) => n.missed)
  // every node not seen on a device is in exactly one of: not reached, blocked, not opened by an explorer (they add up)
  const isBlocked = (n) => blocked.some((b) => b.id === n.id), unseenN = nodes.filter((n) => !n.seen)
  const notReached = unseenN.filter((n) => n.missed && !isBlocked(n)), blockedN = unseenN.filter(isBlocked), notOpened = unseenN.filter((n) => !n.missed && !isBlocked(n))
  const coverage = `${seen.length} of ${nodes.length} opened on a device${unseenN.length ? ` — of the other ${unseenN.length}: ${[[notReached, 'could not be reached'], [blockedN, 'blocked'], [notOpened, seen.length ? 'not opened by an explorer' : 'not opened: nothing ran on a device']].filter(([x]) => x.length).map(([x, w]) => `${x.length} ${w}`).join(', ')}` : ''}`
  const deviceOnly = tests.filter((t) => t.skip), orphanT = unexplained(s, tests)
  const top = [...by('critical', listed), ...by('major', listed)]
  const openTop = top.filter(unfixed)
  // does it show at the default text size on an upright phone most people have? From the "<case> text ×N" lines in the
  // finding, else from the failures of tests only it covers; unknown when neither names a case (a device finding)
  const labelsOf = (f) => { const own = caseLabels(`${f.impact || ''} ${f.text}`); if (own.length) return own
    return [...new Set(tests.filter((t) => covers(tests, f, t) && listed.filter((g) => covers(tests, g, t)).length === 1).flatMap((t) => Object.values(t.results || {}).flatMap((r) => Object.values(r.fails || {}).flat())))] }
  const reach = (f) => { const l = labelsOf(f); return !l.length ? null : atNormal(l) }
  const reachCell = (f) => ({ true: 'yes', false: 'no — only at large text, in landscape or on the 320-wide phone', null: '—' }[reach(f)])
  // nothing in the report is cut short: section 4 is where a problem's whole record is
  const topRow = (f) => `| ${f.id} | ${f.severity} | ${catOf(f)} | ${osLabel(f)} | ${cell(foundHow(f))} | ${node(f.feature)} | ${cell(f.impact || f.text, Infinity)} | ${evidence(f)} | ${state(f)} | ${reachCell(f)} |`
  const item = (f) => [`- **${f.id}** · ${f.severity} · ${osLabel(f)} · ${foundHow(f)} · ${node(f.feature)} · **${state(f)}**${reach(f) === null ? '' : ` · at normal text on a normal phone: ${reachCell(f)}`} — ${cell(f.impact || f.text, Infinity).replace(/\\\|/g, '|')}`,
    ...(f.impact ? [`  - Technical detail: ${cell(f.text, Infinity).replace(/\\\|/g, '|')}`] : []),
    ...(f.status === 'blocked' ? [`  - Blocked: ${cell(f.note || 'no reason recorded', 300).replace(/\\\|/g, '|')} — the cause is outside the app's code, so it cannot be fixed here`] : []),
    ...(f.test && !/Evidence:/.test(f.text) ? [`  - Found by the test \`${f.test}\``] : [])]
  // one row per part of the app (the branches its screens are split into): mapped, seen on a device, open problems, blocked
  const parts = Object.entries(s.groups || {}).map(([g, ids]) => {
    const ns = ids.map((id) => s.tree.nodes[id]).filter(Boolean)
    return `| ${cell(g, 80)} | ${ns.length} | ${ns.filter((n) => n.seen).length} | ${listed.filter((f) => ids.includes(f.feature) && unfixed(f)).length} | ${ns.filter((n) => s.features.find((x) => x.id === n.id)?.status === 'blocked').length} |`
  })
  const testCell = (r) => (!r ? '—' : `${{ passed: '✅', failed: '❌', skipped: '⏭', 'not finished': '⏳' }[r.status] || '?'} ${Object.values(r.runs).filter((x) => x === 'passed').length}/${Object.keys(r.runs).length}`)
  // why a platform did not run, with the numbers when it was memory: "nothing ran on the emulator" says nothing
  const memNote = (k) => {
    const m = (s.untested || []).filter((u) => u.os === k || u.os === 'both').map((u) => String(u.reason).match(/available (\d+) MB, (\d+) MB needed/)).filter(Boolean)
    if (!m.length) return null
    const av = m.map((x) => +x[1]), lo = Math.min(...av), hi = Math.max(...av)
    return `not enough memory on this computer for ${k === 'ios' ? 'a simulator' : 'an emulator'}: ${lo === hi ? lo : `${lo}–${hi}`} MB available when tried, at least ${Math.min(...m.map((x) => +x[2]))} MB needed (section 8)`
  }
  const noteOf = (k) => { const p = plat[k] || {}; return (!tested(k) && !/build/.test(p.note || '') && memNote(k)) || p.note || '' }
  const platLine = (k) => { const p = plat[k]; return !p ? `${OS_NAME[k]} — not recorded yet` : !p.inApp ? `${OS_NAME[k]} — not part of this app (no ${k === 'ios' ? 'ios/ Xcode' : 'android/ Gradle'} project), so not applicable` : tested(k) ? `${OS_NAME[k]} — tested on ${p.devices || 'a device'}` : `${OS_NAME[k]} — in the app, not tested: ${noteOf(k) || 'the app did not run on a device'} — no problem is reported as seen on it${all.some((f) => buildFailure(f) && (f.os === k || f.os === 'both')) ? ' except its build (section 3)' : ''}` }
  const platRow = (k) => {
    const p = plat[k], na = p && !p.inApp, n = (sev) => (na || !p ? '—' : app.filter((f) => f.severity === sev && onOs(f, k)).length)
    return `| ${OS_NAME[k]} | ${!p ? '—' : p.inApp ? 'yes' : 'no'} | ${!p ? '—' : na ? 'not applicable' : tested(k) ? 'yes' : 'no'} | ${tested(k) ? cell(p?.devices || 'a device', 200) : '—'} | ${n('critical')} | ${n('major')} | ${n('minor')} | ${cell(p ? (na ? 'the app has no project for this platform' : noteOf(k)) : '')} |`
  }
  const noPhone = only.length > 0 && !only.some(tested), confirmedTop = [...by('critical', listed), ...by('major', listed)].filter(unfixed)
  const sevs = (xs) => ['critical', 'major', 'minor'].map((k) => [k, by(k, xs).length]).filter(([, n]) => n).map(([k, n]) => `${n} ${k}`).join(', ')
  // what the fix stage fixes: every listed problem, minor included, except a PROPOSAL (a product decision); a blocked one
  // has its cause outside the app's code
  const toDo = listed.filter((f) => !proposal(f)), openToDo = toDo.filter((f) => unfixed(f) && f.status !== 'blocked'), blockedToDo = toDo.filter((f) => f.status === 'blocked')
  const verdict = fixStage
    ? (!toDo.length ? '**No problem was found by the audit**, so none needed fixing (section 10 lists anything else that changed).'
      : openToDo.length ? `**Not finished:** ${openToDo.length} of ${toDo.length} problem${toDo.length === 1 ? '' : 's'} in the app not yet fixed and confirmed on a device — ${sevs(openToDo)}: ${openToDo.map((f) => f.id).join(', ')} (section 10 says where each one stands).${blockedToDo.length ? ` ${blockedToDo.length} blocked: the cause is outside the app's code (section 8).` : ''}`
      : `**Every problem in the app is fixed** on the branch \`app-auditor-and-tester\` — ${sevs(toDo.filter((f) => !blockedToDo.includes(f)))} — each proven by a test or screenshot and confirmed on a device (section 10).${blockedToDo.length ? ` ${blockedToDo.length} blocked: the cause is outside the app's code (section 8).` : ''}`)
    : (noPhone ? `**Not tested on a device:** the app did not run on a simulator or emulator in this run — section 8 says why.${listed.length ? ` Found without a device: ${sevs(listed)} (sections 3 and 4).` : ''}`
      : (confirmedTop.length ? `**Action needed:** ${[['critical', by('critical', confirmedTop).length], ['major', by('major', confirmedTop).length]].filter(([, n]) => n).map(([k, n]) => `${n} ${k}`).join(' and ')} problem${confirmedTop.length === 1 ? '' : 's'} in the app (section 3).` : listed.length ? `**No critical or major problem found** in what was tested; ${by('minor', listed).length} minor (section 4).` : '**No problem found** in what was tested — section 8 lists what could not be tested.')
        + (sizeOnly.length ? ` Of these, ${sevs(sizeOnly)} ${sizeOnly.length === 1 ? 'is' : 'are'} proven by the size tests only (the app's own layout code at each phone size, no phone needed), on a platform that did not run — marked "size test only".` : ''))
  const issues = all.filter(runIssue)
  // section 8 says each thing once: a platform the run skipped as a whole needs no agent's line about it, and a screen an
  // agent's "not tested" line already names needs no line of its own
  const wholeSkip = (k) => (ri.skipped || []).some((x) => new RegExp(`^${OS_NAME[k]}\\b[^\\n]*(not tested|nothing ran)`).test(x))
  const told = (id) => (s.untested || []).some((u) => !wholeSkip(u.os) && new RegExp(`\\b${id}\\b`).test(u.reason))
  return [
    `# App audit — ${s.tree?.app || 'app'}`,
    '',
    `${fixStage ? 'Audit, then fixed: the problems below were found on the code at the audit, then fixed on the branch `app-auditor-and-tester` — each one\'s status, cause and fix are listed.' : 'Audit only: nothing in the app was changed. The problems below are what the app does now; fixing them is a separate, later step.'} Generated from the run's records${s.audit ? ` — audited code: commit ${String(s.audit.commit).slice(0, 7)}, ${String(s.audit.at).slice(0, 16).replace('T', ' ')}` : ''}.`,
    '',
    '## 1. Summary',
    `- ${verdict}`,
    `- **Platforms:** ${platLine('ios')}; ${platLine('android')}.`,
    `- **Scope:** ${nodes.length} screens, tabs, dialogs and states in ${Object.keys(s.groups || {}).length} part(s) of the app; ${coverage} (section 8).`,
    `- **Tests:** ${tests.length} automated test cases written for this audit; ${ran.length} run, ${failing.length} failing (section 6).`,
    `- **Problems in the app:** ${listed.length} — **${by('critical', listed).length} critical**, **${by('major', listed).length} major**, ${by('minor', listed).length} minor; ${only.length === 1 ? `all on ${OS_NAME[only[0]]}, the app's only platform` : `${app.filter((f) => osOf(f) === 'ios').length} on iOS only, ${app.filter((f) => osOf(f) === 'android').length} on Android only, ${app.filter((f) => osOf(f) === 'both').length} on both`}${app.some((f) => !osOf(f)) ? `, ${app.filter((f) => !osOf(f)).length} with no platform recorded` : ''}.${sizeOnly.length ? ` Of these, proven by the size tests only, on a platform that did not run: ${sizeOnly.length} — ${sevs(sizeOnly)}.` : ''}${listed.some((f) => f.inFix) ? ` Found by the fix stage itself, while fixing: ${listed.filter((f) => f.inFix).length} (section 10).` : ''}${listed.some((f) => reach(f) !== null) ? ` At the normal text size on a normal upright phone: ${listed.filter((f) => reach(f) === true).length} of the ${listed.filter((f) => reach(f) !== null).length} whose size cases are recorded; the rest only with large text, in landscape or on the 320-wide phone (section 3, last column).` : ''}${fixStage ? ` After the fix stage: ${listed.filter((f) => state(f) === 'fixed').length} fixed and confirmed on a device, ${listed.filter((f) => state(f) === 'fixed, waiting for its device check').length} fixed but not yet confirmed on a device, ${listed.filter((f) => state(f) === 'open').length} open, ${listed.filter((f) => f.status === 'blocked').length} blocked${listed.some(proposal) ? `, ${listed.filter(proposal).length} proposal(s) left to you` : ''}.` : ''}${issues.length + notDefect.length ? ` Test-run notes, not problems in the app: ${issues.length + notDefect.length} (section 9).` : ''}`,
    '',
    `| Category | Critical | Major | Minor | Total |${sizeOnly.length ? ' Size tests only (platform did not run) |' : ''}`, `|---|---|---|---|---|${sizeOnly.length ? '---|' : ''}`,
    ...CATEGORIES.map(([c]) => { const xs = app.filter((f) => catOf(f) === c); return `| ${c} | ${by('critical', xs).length} | ${by('major', xs).length} | ${by('minor', xs).length} | ${xs.length} |${sizeOnly.length ? ` ${sizeOnly.filter((f) => catOf(f) === c).length} |` : ''}` }),
    '',
    '| Severity | What it means |', '|---|---|',
    ...['critical', 'major', 'minor'].map((k) => `| ${k} | ${SEV_MEANING[k]} |`),
    '',
    '## 2. Platforms',
    '| Platform | Part of the app | Tested | Devices | Critical | Major | Minor | Note |', '|---|---|---|---|---|---|---|---|',
    platRow('ios'), platRow('android'),
    '',
    'A problem found by a widget test (no device) is in the app\'s shared code. It is reported for the platform whose screen it fails on — the iPhone sizes, landscape where only iOS allows it, and text at 3× (iOS only: Android\'s largest is 2×) are iOS; compact 320×568 and Android 411×914 at text up to 2× are Android — and only when the app ran on that platform in this run (section 8 names the rest). "Found by" says whether a device showed it.',
    '',
    '## 3. Problems to fix first (critical and major)',
    top.length ? '| ID | Severity | Category | Platform | Found by | Screen | What the user sees | Evidence | Status | At normal text on a normal phone |' : 'None found.',
    ...(top.length ? ['|---|---|---|---|---|---|---|---|---|---|', ...top.map(topRow)] : []),
    '',
    '## 4. All problems, by category',
    ...CATEGORIES.flatMap(([c, what], i) => { const xs = listed.filter((f) => catOf(f) === c).sort((x, y) => ['critical', 'major', 'minor'].indexOf(x.severity) - ['critical', 'major', 'minor'].indexOf(y.severity)); return [`### 4.${i + 1} ${c}`, `_${what}_`, '', ...(xs.length ? xs.flatMap(item) : [noPhone ? 'No problem found by the size tests. Nothing here was tested on a device — section 8 says why.' : 'No problem found.']), ''] }),
    '## 5. Coverage by part of the app',
    '| Part of the app | Screens/states | Seen on a device | Problems not fixed | Blocked screens |', '|---|---|---|---|---|',
    ...parts,
    '',
    `${nodes.length} screen/tab/dialog/state node(s) in total; ${coverage} (section 8 says why).`,
    '',
    '## 6. Test cases',
    tests.length ? `| ID | Test | Kind | Screens | ${ON_KEYS.join(' | ')} | Problem(s) |` : 'None written.',
    ...(tests.length ? [`|---|---|---|---|${ON_KEYS.map(() => '---').join('|')}|---|`,
      ...tests.map((t) => `| ${t.id} | ${cell(t.name)}${t.skip ? ' (device-only)' : ''} | ${t.kind} | ${t.nodes.join(' ') || '—'} | ${ON_KEYS.map((k) => testCell(t.results[k])).join(' | ')} | ${all.filter((f) => covers(tests, f, t)).map((f) => f.id).join(' ') || '—'} |`)] : []),
    '',
    `Test cases by kind: ${['size matrix (widget)', 'device flow', 'fix reproduction (widget)', 'widget'].map((k) => `${k} ${tests.filter((t) => t.kind === k).length}`).join(', ')}. A cell is the result and passed/runs; — means not run on that device.`,
    ...(orphanT.length ? ['', `**Failing, but no problem names the test** — the run neither filed the app's problem nor fixed the test, so the cause is not known: ${orphanT.map((t) => `${t.id} (${cell(t.name)})`).join(', ')}.`] : []),
    '',
    '## 7. What was tested',
    ...(m.devices ? [`Devices used: ${m.devices}.`, ''] : []),
    `${m.scenarios || '—'}`,
    '',
    '## 8. Not tested, and why',
    ...(ri.skipped || []).map((x) => `- ${x}`),
    ...(ri.fixSkipped || []).map((x) => `- Fix stage — ${x}`),
    ...(s.untested || []).filter((u) => !wholeSkip(u.os)).map((u) => `- ${u.os === 'both' ? 'iOS and Android' : OS_NAME[u.os]}: ${u.reason}`),
    ...(unverified.length ? [`- ${unverified.length} problem${unverified.length === 1 ? ' was' : 's were'} recorded for a platform the app did not run on in this run, so ${unverified.length === 1 ? 'it is' : 'they are'} not reported — no simulator or emulator showed ${unverified.length === 1 ? 'it' : 'them'}: ${unverified.map((f) => `${f.id} (${{ ios: 'iOS', android: 'Android', both: 'iOS and Android' }[f.os]})`).join(', ')}.`] : []),
    ...blocked.filter((f) => !told(f.id)).map((f) => `- ${node(f.id)} — needs ${String(f.blocked).replace(/^needs\s+/i, '')}; the run has no way to get it, so it is not tested.`),
    ...app.filter((f) => f.status === 'blocked').map((f) => `- ${f.id} (${node(f.feature)}) — a problem that cannot be fixed in the app's code: ${cell(f.note || 'no reason recorded', 300).replace(/\\\|/g, '|')}.`),
    ...missed.filter((n) => !blocked.some((b) => b.id === n.id) && !told(n.id)).map((n) => `- ${n.title} (${n.id}) — not reached on a device: ${n.missed.why}.`),
    ...(!seen.length && notOpened.length > 1 ? [`- No screen was opened on a device — nothing ran on one (above). The size tests ran for ${notOpened.filter((n) => ran.some((t) => t.nodes.includes(n.id))).length} of these ${notOpened.length} screens (section 6)${notOpened.some((n) => !ran.some((t) => t.nodes.includes(n.id))) ? `; none ran for ${notOpened.filter((n) => !ran.some((t) => t.nodes.includes(n.id))).map((n) => node(n.id)).join(', ')}` : ''}.`] : []),
    ...(!seen.length && notOpened.length > 1 ? [] : notOpened).filter((n) => !told(n.id)).map((n) => { const ts = ran.filter((t) => t.nodes.includes(n.id)); return `- ${n.title} (${n.id}) — not opened on a device by an explorer; ${ts.length ? `its tests ran: ${ts.map((t) => t.id).join(', ')}` : 'and none of its tests ran'}.` }),
    ...(deviceOnly.length ? [`- ${seen.length ? 'Checked on the devices only' : 'Not checked at all: only a device could check them, and none ran'} — not in the fast size tests, which cannot start them without a real backend or native SDK: ${[...new Set(deviceOnly.flatMap((t) => t.nodes))].map(node).join(', ')}.`] : []),
    '- Whether the app\'s own rules are right (prices, calculations, business logic) is not judged: the app has no written specification, so only what the app shows to contradict itself, crashes, lost data, broken navigation and layout problems count (rule E1).',
    '- The server and its code are not audited: section 4.3 covers only how the app behaves with its data and its server.',
    '',
    '## 9. Test-run notes (not problems in the app)',
    ...(issues.length || notDefect.length ? [...issues.map((f) => `- **${f.id}** — ${/^DECIDED:/.test(f.text) ? 'a decision the run made where the app left a choice open' : 'about the test run itself'}: ${cap(f.text.replace(/^DECIDED:\s*/, ''), 400)}`),
      ...notDefect.map((f) => { const dup = f.dupOf || (String(f.noFix).match(/^(?:filed again as|the same (?:problem|defect) as|duplicate of)\s+(X\d+)/i) || [])[1]; return dup ? `- **${f.id}** — the same problem as ${dup}, closed as a duplicate: ${f.noFix}` : `- **${f.id}** — reported, then checked and shown not to be a problem: ${f.noFix}` })] : ['None.']),
    '',
    ...(fixStage ? ['## 10. After the fix stage — how each problem was fixed',
      ...listed.filter((f) => f.fix || f.status !== 'open').map((f) => `- **${f.id}** · ${f.severity}${f.inFix ? ' · found while fixing' : ''} (${state(f)})${f.fix ? ` — cause: ${f.fix.cause}; fix: ${f.fix.change}${f.fix.commit ? ` (commit ${f.fix.commit})` : ''}; proof: ${f.pending ? `${f.fix.test ? `the test \`${f.fix.test}\` failed before the fix` : f.fix.evidence}; still waiting for \`${f.pending}\` on a device` : `${f.fix.test ? `the test \`${f.fix.test}\` failed before and passes now` : f.fix.evidence}${f.checkedOn ? `; confirmed on ${f.checkedOn.device}: ${f.checkedOn.how}` : ''}`}` : f.noFix ? ` — ${f.noFix}` : f.status === 'blocked' ? ` — ${f.note}` : ''}`),
      '', `Still open: ${listed.filter((f) => state(f) === 'open' && !proposal(f)).map((f) => `${f.id} (${f.severity})`).join(', ') || 'none'}.${listed.some(proposal) ? ` Proposals — product decisions left to you, not fixed: ${listed.filter(proposal).map((f) => f.id).join(', ')}.` : ''} A screen a fix changed that no longer matches its audit screenshot is a problem in section 4.1 whose detail starts with R13.`, ''] : []),
    '## Appendix — raw evidence files (everything above is already in this report; these are the underlying screenshots and source locations, for whoever fixes the code)',
    '- Screenshots: `.pipeline/baseline/` (each screen at the audit, per device) and `.pipeline/screenshots/` (problems, comparisons).',
    '- Every test case\'s exact file and line, and the full tree with how each screen is reached: `.pipeline/TESTCASES.md`, `.pipeline/TREE.md`.',
    `- Baseline at the start: ${ri.baseline || '—'}.`,
    ...(ri.stashed ? [`- Your uncommitted changes at the start were set aside so the audit could run on the committed code, not deleted: ${ri.stashed}`] : []),
    ...(ri.fixStashed ? [`- Uncommitted changes at the start of the fix stage were set aside, not deleted: ${ri.fixStashed}`] : []),
    '',
  ].join('\n')
}

// Android's dialogs over the screen. "<app> isn't responding" (an ANR: a process's main thread did not take an input or
// focus event within 5 s) and "<app> has stopped" are system windows; the window that has focus names their process
// (dumpsys window: mCurrentFocus=Window{… Application Not Responding: <process>}). An ANR is the load of the moment as
// often as the app: a starved emulator (software rendering, a just-booted system, the host's CPU busy) misses the 5 s with
// ordinary startup work. So it is answered "Wait" (the app goes on; "Close app" would kill it and look like a crash),
// its log lines are kept, and only the app's own ANR that comes back on a settled emulator is a finding.
export function systemDialog(dumpsysWindow) {
  const m = String(dumpsysWindow).match(/mCurrentFocus=Window\{\S+ \S+ (Application Not Responding|Application Error): ([^\s}]+)\}/)
  return m ? { kind: m[1] === 'Application Error' ? 'stopped' : 'not responding', process: m[2] } : null
}
// the centre of the view with this resource id in a uiautomator dump (bounds="[x1,y1][x2,y2]")
export function buttonCenter(xml, id) {
  const m = String(xml).match(new RegExp(`resource-id="${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*?bounds="\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]"`))
  return m ? [Math.round((+m[1] + +m[3]) / 2), Math.round((+m[2] + +m[4]) / 2)] : null
}
export const whose = (proc, app) => (app && (proc === app || proc.startsWith(`${app}:`)) ? 'app' : 'other')
function answerDialog(adb, dev, app) {
  const focus = () => systemDialog(run1(adb, ['-s', dev, 'shell', 'dumpsys', 'window'], { timeout: 30000 }))
  const d = focus()
  if (!d) return null
  // its log: ActivityManager's "ANR in <process>" / "FATAL EXCEPTION" lines and the reason under them
  const log = run1(adb, ['-s', dev, 'logcat', '-d', '-t', '3000', 'ActivityManager:E', 'AndroidRuntime:E', '*:S'], { timeout: 30000 }).split('\n').map((l) => l.trim())
    .filter((l) => /ANR in |Reason: |FATAL EXCEPTION|Process: /.test(l)).slice(-6)
  const button = d.kind === 'not responding' ? ['android:id/aerr_wait', 'Wait'] : ['android:id/aerr_close', 'Close app']
  // uiautomator dump is killed (exit 137) while Maestro's driver holds Android's one UiAutomation connection (seen on a
  // Moto e22s): stop it first — android-screen starts it again on its next read_screen
  run1(adb, ['-s', dev, 'shell', 'am', 'force-stop', 'dev.mobile.maestro'], { timeout: 15000 })
  const xy = buttonCenter(run1(adb, ['-s', dev, 'shell', 'uiautomator dump /sdcard/af-dialog.xml >/dev/null 2>&1; cat /sdcard/af-dialog.xml'], { timeout: 30000 }), button[0])
  if (xy) run1(adb, ['-s', dev, 'shell', 'input', 'tap', String(xy[0]), String(xy[1])], { timeout: 15000 })
  // up to 15 s: on a slow emulator a closed "has stopped" dialog took over 5 s to go (CI, 2 cores)
  let cleared = false
  for (let i = 0; i < 15 && !cleared; i++) { sleepMs(1000); cleared = !focus() }
  return { ...d, whose: whose(d.process, app), answered: xy ? button[1] : null, cleared, log }
}
const dialogNext = (d, dev) => !d.cleared ? `the dialog could not be answered (${d.answered ? 'it stayed after the tap' : 'its button was not found'}) — \`app-restart\`, then \`device-reset\` if it is still there; never a finding by itself`
  : d.whose === 'other' ? `${d.process} — not the app — ${d.kind === 'stopped' ? 'stopped; its dialog was closed' : 'was not answering; answered Wait'}. Never a finding about the app: probe again and redo your step`
  : d.kind === 'stopped' ? 'the app has stopped (a crash): a critical finding --kind crash with your steps and these log lines; relaunch it and go on'
  : `the app did not answer input within 5 s (answered Wait, the app goes on). Not a finding yet — the emulator may have been starved: \`settle ${dev}\`, then redo the step once; "not responding" again → a major finding --kind hang "not responding in <step>" with these log lines`

// the app seen running on this platform's device: evidence for ranOn (only inside a run, under the write lock)
function noteRan(platform, dev) {
  if (!fs.existsSync(file())) return
  locked(() => { const s = load(); if (s.ranOn?.[platform]) return; (s.ranOn ||= {})[platform] = { device: dev, at: now() }; save(s) })
}
// what the screen shows now, as a short hash (null when no screenshot could be taken — a frozen device times out)
function screenHash(platform, dev, sdk) {
  const tmp = path.join(os.tmpdir(), `screen-${process.pid}.png`)
  if (platform === 'ios') run1('xcrun', ['simctl', 'io', dev, 'screenshot', tmp])
  else { try { fs.writeFileSync(tmp, execFileSync(sdkTool(sdk, 'adb'), ['-s', dev, 'exec-out', 'screencap', '-p'], { maxBuffer: 64e6, stdio: ['ignore', 'pipe', 'ignore'], timeout: 60000 })) } catch { /* none */ } }
  if (!fs.existsSync(tmp)) return null
  const h = crypto.createHash('sha1').update(fs.readFileSync(tmp)).digest('hex').slice(0, 12); fs.rmSync(tmp); return h
}
// the app's own window has the focus (dumpsys window: mCurrentFocus=Window{… u0 <app>/<activity>})
export const appFocused = (dumpsysWindow, app) => { const m = String(dumpsysWindow).match(/mCurrentFocus=Window\{\S+ \S+ ([^}\s]+)\}/); return Boolean(m && app && m[1].startsWith(`${app}/`)) }
// wait-app <udid|serial> --platform ios|android --app <id> [--max <seconds>] — instead of a fixed pause after launching or
// reopening the app: returns as soon as the app is up. Android: its process runs and its window has the focus (a system
// dialog over it is answered as probe answers it); iOS: its process runs and two screenshots 1 s apart match, or 5 s after
// it started (an app playing video never holds still). "ready": false after --max seconds (60) — then probe.
// A fixed pause (sleep 20) waits the full time on a fast device and not long enough on a slow one.
function waitApp(a) {
  const o = optOf(a), dev = a[0], platform = o('--platform'), app = o('--app'), sdk = o('--sdk') || findTools().androidSdk, max = Number(o('--max') || 60)
  if (!dev || !['ios', 'android'].includes(platform) || !app || !(max > 0)) throw new Error('wait-app <udid|serial> --platform ios|android --app <id> [--max <seconds>]')
  const t0 = Date.now(), secs = () => Math.round((Date.now() - t0) / 100) / 10, dialogs = [], adb = sdk ? sdkTool(sdk, 'adb') : null
  let aliveAt = null, last = null
  while (Date.now() - t0 < max * 1000) {
    if (appAlive(platform, dev, app, sdk)) {
      aliveAt ??= Date.now()
      if (platform === 'android') {
        const w = run1(adb, ['-s', dev, 'shell', 'dumpsys', 'window'], { timeout: 30000 })
        if (systemDialog(w)) { const d = answerDialog(adb, dev, app); if (d) dialogs.push(d); continue }
        if (appFocused(w, app)) { noteRan(platform, dev); return JSON.stringify({ ready: true, seconds: secs(), ...(dialogs.length ? { dialogs } : {}) }) }
      } else {
        const h = screenHash(platform, dev, sdk)
        if ((h && h === last) || Date.now() - aliveAt > 5000) { noteRan(platform, dev); return JSON.stringify({ ready: true, seconds: secs() }) }
        last = h
      }
    }
    sleepMs(500)
  }
  return JSON.stringify({ ready: false, seconds: secs(), appRunning: Boolean(aliveAt), ...(dialogs.length ? { dialogs } : {}), next: 'not up within the time: `probe`, then the stuck steps (app-restart, device-reset)' })
}

// Facts for a by-hand stuck check: is the device up, is the app's process running, and what the screen shows now
// (a hash — two probes with the same hash and no reaction to a tap means a frozen screen). The agent acts on these, not on a guess.
function probe(a) {
  const o = optOf(a), dev = a[0], platform = o('--platform'), app = o('--app'), sdk = o('--sdk') || findTools().androidSdk
  if (!dev || !['ios', 'android'].includes(platform)) throw new Error('probe <udid|serial> --platform ios|android [--app <id>] [--sdk <dir>]')
  const up = deviceUp(platform, dev, sdk)
  // Android's own dialog over the screen is answered first, by this script — never by the agent's tap
  const dialog = up && platform === 'android' ? answerDialog(sdkTool(sdk, 'adb'), dev, app) : null
  const alive = appAlive(platform, dev, app, sdk)
  const screen = up ? screenHash(platform, dev, sdk) : null
  if (alive === true) noteRan(platform, dev)
  if (dialog) return JSON.stringify({ device: up, app: alive, screen, state: dialog.kind, dialog, next: dialogNext(dialog, dev) })
  const state = up === false ? 'device down' : alive === false ? 'app not running' : 'up'
  return JSON.stringify({ device: up, app: alive, screen, state, next: { 'device down': '`device-reset`, then reinstall and continue', 'app not running': 'the app crashed or was closed: a critical finding if your last action closed it (with the steps), then relaunch it and go on', up: 'compare screen with the probe before your last tap: the same hash after a tap that should change the screen, twice → `app-restart`' }[state] })
}

// What a run may add to the project: the app's own folders and this plugin's tests. Files that existed before the run's
// baseline commit are the user's and never count; untracked files ignored by .gitignore (build/, .pipeline/) neither.
const ALLOWED = ['lib/**', 'test/**', 'integration_test/**', 'android/**', 'ios/**', 'pubspec.yaml', 'pubspec.lock', 'dart_test.yaml',
  'analysis_options.yaml', 'devtools_options.yaml', '.gitignore', '.metadata']
function stray(root) {
  const base = git(root, 'log', '--format=%H', '--grep=^app-auditor-and-tester: baseline$')[0] // newest: a later run on the same branch adds its own
  if (!base) return 'no "app-auditor-and-tester: baseline" commit — nothing to check'
  const added = [...new Set([...git(root, 'diff', '--name-only', '--relative', '--diff-filter=A', base), ...git(root, 'ls-files', '--others', '--exclude-standard')])]
  const bad = added.filter((f) => !ALLOWED.some((g) => globMatch(f, g)))
  if (bad.length) throw new Error(`STRAY FILES (${bad.length}) — not part of the app or its tests: ${bad.join(', ')}. Delete them (git rm -q <file>, or rm for an untracked one); keep notes in your reply or in a finding, scratch work outside the project.`)
  return `no stray files (${added.length} added since the baseline, all allowed)`
}

// Splits the integration test files across n runners, largest first onto the lightest runner (size ≈ run time).
function shard(n, root, name = null) {
  if (!(n >= 1)) throw new Error('shard <n> [--root <dir>] [--name <regex>]')
  // --name: only the files with a test the name filter can run (a node id in the file) — on a device each file is a build,
  // an install and a launch, which a file with nothing to run would cost for nothing
  const re = name ? new RegExp(name) : null
  // only this plugin's flow tests: the app's own integration tests have setups this run does not know
  const dirp = path.join(root, 'integration_test', 'app_auditor_and_tester')
  const files = fs.existsSync(dirp) ? fs.readdirSync(dirp).filter((f) => f.endsWith('_flow_test.dart') && (!re || re.test(fs.readFileSync(path.join(dirp, f), 'utf8')))).map((f) => ({ f: `integration_test/app_auditor_and_tester/${f}`, b: fs.statSync(path.join(dirp, f)).size })) : []
  const runners = Array.from({ length: n }, () => ({ files: [], bytes: 0 }))
  for (const x of files.sort((p, q) => q.b - p.b)) { const r = runners.reduce((m, r) => (r.bytes < m.bytes ? r : m)); r.files.push(x.f); r.bytes += x.b }
  return JSON.stringify(runners.map((r) => r.files))
}

// Changed files since baseRef (committed, staged, unstaged, untracked) that match none of the allowed globs.
function scope([base, ...globs]) {
  if (!base || !globs.length) throw new Error('scope <baseRef> <glob...>')
  const cwd = process.cwd()
  const changed = base.includes('..') // a branch, before merging it: its committed changes only
    ? git(cwd, 'diff', '--name-only', '--relative', ...base.split('..'))
    : [...new Set([...git(cwd, 'diff', '--name-only', '--relative', base), ...git(cwd, 'ls-files', '--others', '--exclude-standard')])]
  const outside = changed.filter((f) => !globs.some((g) => globMatch(f, g)))
  if (outside.length) throw new Error(`OUT OF SCOPE (${outside.length}): ${outside.join(', ')} — allowed: ${globs.join(' ')}. Revert these: git checkout ${base} -- <file> (or delete a new file).`)
  return `in scope: ${changed.length} changed file(s), all within ${globs.join(' ')}`
}

// Parallel builders and testers write at the same moment: every command runs under this lock so no entry is lost
// and finding ids stay unique. A lock older than 30 s belongs to a dead process and is taken over.
function locked(fn) {
  if (!fs.existsSync(dir())) return fn()
  const wl = path.join(dir(), 'WRITE.lock')
  for (let i = 0; ; i++) {
    try {
      fs.mkdirSync(wl)
      break
    } catch {
      try {
        if (Date.now() - fs.statSync(wl).mtimeMs > 30000) fs.rmSync(wl, { recursive: true, force: true })
      } catch {}
      if (i > 1200) throw new Error(`could not get ${wl} in 60 s`)
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50)
    }
  }
  try {
    return fn()
  } finally {
    fs.rmSync(wl, { recursive: true, force: true })
  }
}

// ── A stuck device test: detect it, then restart the app, then the device ──────────────────────────────────
// v4: 12 device test commands ran into the 10-minute Bash limit; some were long and some were hung, and with
// -r failures-only nothing in the log showed which. With -r expanded every test start and result is a line.
const STALL_MIN = 10 // ponytail: longer than any single flow test seen in v4 (Android files of 1–3 tests: ~6 min each); raise per app if needed
const DONE = /All tests passed!|All tests skipped\.?|Some tests failed\.|No tests ran|No tests were found|^exit=\d+/m
const optOf = (a) => (k) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : null }
function appAlive(platform, dev, app, sdk) {
  if (!app || !dev) return null
  if (platform === 'ios') return MAC ? run1('xcrun', ['simctl', 'spawn', dev, 'launchctl', 'list']).includes(`UIKitApplication:${app}`) : null
  return sdk ? run1(sdkTool(sdk, 'adb'), ['-s', dev, 'shell', 'pidof', app]).trim().length > 0 : null
}
function deviceUp(platform, dev, sdk) {
  if (!dev) return null
  if (platform === 'ios') return MAC ? run1('xcrun', ['simctl', 'list', 'devices', 'booted']).includes(dev) : null
  return sdk ? run1(sdkTool(sdk, 'adb'), ['-s', dev, 'get-state']).trim() === 'device' : null
}
export function staleOf(logText, idleMin, alive, up, minutes = STALL_MIN) {
  const lines = logText.split('\n').map((l) => l.replace(/\r$/, '')).filter(Boolean)
  const tests = lines.filter((l) => /^\d+:\d\d \+\d+/.test(l)), loading = lines.filter((l) => /loading .*_test\.dart/.test(l))
  const at = { test: (tests.at(-1) || '').replace(/^\d+:\d\d \+\d+(?: ~\d+)?(?: -\d+)?: /, ''), file: ((loading.at(-1) || '').match(/(\S+_test\.dart)/) || [])[1] || null }
  if (DONE.test(logText)) return { state: 'finished', ...at, last: lines.at(-1) || '' }
  const started = tests.length > 0 // the build is over and a test is running
  let why = null
  if (up === false) why = 'the device is not running'
  else if (started && alive === false && idleMin >= 2) why = 'the app is not running while a test is'
  else if (idleMin >= minutes) why = `no new line for ${Math.round(idleMin)} min`
  return { state: why ? 'stalled' : 'running', why, idleMinutes: Math.round(idleMin * 10) / 10, ...at, last: lines.at(-1) || '' }
}
function stale(a) {
  const o = optOf(a), log = a[0]
  if (!log) throw new Error('stale <log> [--minutes N] [--device <id> --platform ios|android --app <id> --sdk <dir>]')
  const text = fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '', idle = fs.existsSync(log) ? (Date.now() - fs.statSync(log).mtimeMs) / 60000 : 0
  const platform = o('--platform') || 'ios', sdk = o('--sdk') || findTools().androidSdk
  const res = staleOf(text, idle, appAlive(platform, o('--device'), o('--app'), sdk), deviceUp(platform, o('--device'), sdk), +(o('--minutes') || STALL_MIN))
  if (o('--device') && res.state === 'running' && process.env.APP_FACTORY_NO_DEVICES !== '1') {
    const rows = processRows(), parent = new Map(rows.map((r) => [r.pid, r.ppid])), skip = new Set()
    for (let p = process.pid, i = 0; p > 1 && i < 64; p = parent.get(p) || 0, i++) skip.add(p) // not this command or what called it
    const mb = runFootprint(rows, processMemMB(rows.map((r) => r.pid)), o('--device'), platform, skip)
    if (recordPeak(platform === 'android' ? 'android-run' : 'ios-run', mb)) res.runMB = mb
  }
  if (res.state === 'stalled') res.next = 'stop this run: `app-restart`, then re-run only the file it was on, once; stalled again → `device-reset`, re-run once; stalled a third time → a major finding "hang" with this log, and go on with the next files'
  return JSON.stringify(res)
}
// The processes driving a device: the flutter tool (it runs as dart, or flutter on Windows) whose arguments name the device
// — a stuck `flutter test … -d <device>`; with wide (device-reset only) also xcodebuild, xctest and mobilecli for it, which
// hold its memory. Matched by the program that runs, not by a word anywhere in the command line, and never this command
// itself or the shells and agent that called it (their command line names the device too).
export function devicePids(rows, dev, wide, skip) {
  const id = new RegExp(`(^|[^\\w-])${dev.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\w-])`)
  const prog = wide ? /^(dart|flutter|xcodebuild|xctest)(\.exe)?$/i : /^(dart|flutter)(\.exe)?$/i
  return rows.filter((r) => !skip.has(r.pid) && id.test(r.cmd) && (prog.test(path.basename(r.exe.replace(/\\/g, '/'))) || (wide && /\bmobilecli\b/.test(r.cmd)))).map((r) => r.pid)
}
export function processRows() {
  if (process.platform === 'win32') return run1('powershell', ['-NoProfile', '-Command', 'Get-CimInstance Win32_Process | ForEach-Object { "$($_.ProcessId)|$($_.ParentProcessId)|$($_.Name)|$($_.CommandLine)" }']).split('\n').map((l) => l.trim().split('|')).filter((x) => x.length >= 4).map(([pid, ppid, exe, ...c]) => ({ pid: +pid, ppid: +ppid, exe, cmd: c.join('|') }))
  const col = (o) => new Map(run1('ps', ['-ax', '-o', `pid=,${o}=`]).split('\n').map((l) => l.match(/^\s*(\d+)\s+(.*)$/)).filter(Boolean).map((m) => [+m[1], m[2]]))
  const exe = col('comm'), cmd = col('command'), ppid = col('ppid')
  return [...cmd].map(([pid, c]) => ({ pid, ppid: +(ppid.get(pid) || 0), exe: exe.get(pid) || '', cmd: c }))
}
function killFlutterFor(dev, wide = false) {
  const rows = processRows(), parent = new Map(rows.map((r) => [r.pid, r.ppid])), skip = new Set()
  for (let p = process.pid, i = 0; p > 1 && i < 64; p = parent.get(p) || 0, i++) skip.add(p) // this command and everything above it
  const pids = devicePids(rows, dev, wide, skip)
  for (const p of pids) { try { process.kill(p) } catch { /* already gone */ } }
  return pids
}
// Lock files that make the next command wait or fail, removed instead of waited for. git: index.lock in the repository and in
// each worktree ("index.lock': File exists") — when no git process runs, or the lock is over 60 s old; a worktree whose
// folder is gone is pruned. flutter: bin/cache/lockfile is a POSIX flock (flutter_tools/lib/src/cache.dart lock()): while
// another flutter command holds it, the next one prints "Waiting for another flutter command to release the startup lock..."
// and loops — removed, the next flutter command locks a new file.
// ponytail: two flutter commands may then update the artifact cache at once; a broken cache is repaired by `flutter precache`.
export function staleGitLocks(common, gitRunning, nowMs = Date.now()) {
  const locks = [path.join(common, 'index.lock')]
  const wt = path.join(common, 'worktrees')
  if (fs.existsSync(wt)) for (const d of fs.readdirSync(wt)) locks.push(path.join(wt, d, 'index.lock'))
  return locks.filter((f) => fs.existsSync(f) && (!gitRunning || nowMs - fs.statSync(f).mtimeMs > 60000))
}
function unblock(a) {
  const o = optOf(a), root = path.resolve(o('--root') || '.'), fl = o('--flutter')
  const rows = processRows(), parent = new Map(rows.map((r) => [r.pid, r.ppid])), skip = new Set()
  for (let p = process.pid, i = 0; p > 1 && i < 64; p = parent.get(p) || 0, i++) skip.add(p)
  const gitRunning = rows.some((r) => !skip.has(r.pid) && /^git(\.exe)?$/i.test(path.basename(r.exe.replace(/\\/g, '/'))))
  const removed = []
  const common = run1('git', ['-C', root, 'rev-parse', '--path-format=absolute', '--git-common-dir']).trim()
  if (common) {
    for (const f of staleGitLocks(common, gitRunning)) { fs.rmSync(f, { force: true }); removed.push(f) }
    run1('git', ['-C', root, 'worktree', 'prune'])
  }
  if (fl) {
    const flutterRoot = /[\\/]bin[\\/]flutter(\.bat)?$/i.test(fl) ? path.dirname(path.dirname(fl)) : fl
    const lf = path.join(flutterRoot, 'bin', 'cache', 'lockfile')
    if (fs.existsSync(lf)) { fs.rmSync(lf, { force: true }); removed.push(lf) }
  }
  return removed.length ? `unblocked — removed: ${removed.join(', ')}` : 'nothing to unblock'
}
const ownIos = (udid) => { const d = Object.values(JSON.parse(run1('xcrun', ['simctl', 'list', 'devices', '--json']) || '{"devices":{}}').devices).flat().find((x) => x.udid === udid); return d && d.name.startsWith('app-factory-') ? d : null }
const avdOf = (sdk, serial) => run1(sdkTool(sdk, 'adb'), ['-s', serial, 'emu', 'avd', 'name'], { timeout: 15000 }).split(/\r?\n/)[0].trim()
function appRestart(a) {
  const o = optOf(a), dev = a[0], platform = o('--platform'), app = o('--app'), sdk = o('--sdk') || findTools().androidSdk
  if (!dev || !platform || !app) throw new Error('app-restart <udid|serial> --platform ios|android --app <id> [--sdk <dir>]')
  const killed = killFlutterFor(dev)
  if (platform === 'ios') { if (!MAC) throw new Error('iOS simulators exist only on macOS'); run1('xcrun', ['simctl', 'terminate', dev, app]) }
  else run1(sdkTool(sdk, 'adb'), ['-s', dev, 'shell', 'am', 'force-stop', app])
  return `stopped ${killed.length} flutter process(es) for ${dev}${killed.length ? ` (${killed.join(', ')})` : ''} and the app ${app} — re-run only the file the stalled run was on`
}
// Memory a new device or agent can be given, in MB, without the system compressing or swapping anyone else's: free
// pages plus what it reclaims at once. macOS: free + file-backed (cached files; speculative pages are among them) +
// purgeable pages, from vm_stat — the same meaning as Linux's MemAvailable. Not the kernel's memorystatus level: it
// counts memory running apps are using too (measured on this Mac: level 31% while free + active + inactive +
// speculative pages were 29% of RAM, and free + file-backed + purgeable 13% — under memory pressure "warning", swap
// 6.7 of 7 GB used).
// Linux: MemAvailable ("an estimate of how much memory is available for starting new applications, without swapping" —
// docs.kernel.org/filesystems/proc.html) — and, in a container or CI runner, never more than its cgroup still allows
// (memory.max − memory.current): there /proc/meminfo shows the whole machine, while the kernel OOM-kills inside the
// cgroup at memory.max (docs.kernel.org/admin-guide/cgroup-v2.html).
// Windows: available physical memory (standby + free + zero lists — what os.freemem() returns, MEMORYSTATUSEX
// ullAvailPhys) — and never more than the commit still available (Win32_OperatingSystem FreeVirtualMemory): a new
// process that cannot commit fails however much RAM is free.
export function macAvailableMB(vmStat) {
  const pg = +(vmStat.match(/page size of (\d+)/) || [, 4096])[1], n = (k) => +((vmStat.match(new RegExp(`${k}:\\s+(\\d+)`)) || [, 0])[1])
  return Math.round(((n('Pages free') + n('File-backed pages') + n('Pages purgeable')) * pg) / 1048576)
}
export function linuxAvailableMB(meminfo, cgroupMaxBytes = Infinity, cgroupCurrentBytes = 0) {
  const m = meminfo.match(/MemAvailable:\s+(\d+) kB/), mem = m ? +m[1] / 1024 : os.freemem() / 1048576
  return Math.round(Math.max(0, Math.min(mem, (cgroupMaxBytes - cgroupCurrentBytes) / 1048576)))
}
// this process's cgroup memory limit and use, in bytes (v2, else v1); no limit → Infinity
export function cgroupMemory(read = (p) => fs.readFileSync(p, 'utf8')) {
  const num = (x) => (/^\d+$/.test(String(x).trim()) && +x < 2 ** 60 ? +x : Infinity) // "max", or v1's "no limit" near 2^63
  try {
    const line = read('/proc/self/cgroup').split('\n').find((l) => l.startsWith('0::'))
    if (line) { const dir = `/sys/fs/cgroup${line.slice(3).trim().replace(/\/$/, '')}`; return { max: num(read(`${dir}/memory.max`)), current: +read(`${dir}/memory.current`).trim() || 0 } }
  } catch { /* not cgroup v2 */ }
  try { return { max: num(read('/sys/fs/cgroup/memory/memory.limit_in_bytes')), current: +read('/sys/fs/cgroup/memory/memory.usage_in_bytes').trim() || 0 } } catch { return { max: Infinity, current: 0 } }
}
export const windowsAvailableMB = (freePhysicalKB, freeVirtualKB) => Math.round(Math.min(freePhysicalKB, freeVirtualKB) / 1024)
export function freeMB() {
  if (MAC) return macAvailableMB(run1('vm_stat', []))
  if (process.platform === 'linux') { const cg = cgroupMemory(); return linuxAvailableMB(fs.readFileSync('/proc/meminfo', 'utf8'), cg.max, cg.current) }
  if (process.platform === 'win32') {
    const [phys, virt] = run1('powershell', ['-NoProfile', '-Command', '$o = Get-CimInstance Win32_OperatingSystem; "$($o.FreePhysicalMemory)|$($o.FreeVirtualMemory)"']).trim().split('|').map(Number)
    if (phys > 0 && virt > 0) return windowsAvailableMB(phys, virt)
  }
  return Math.round(os.freemem() / 1048576)
}
// One rule for every device and every parallel agent: a reserve always stays free for the system and the user; the rest may
// be used. How many fit = (available − the reserve − what runs beside them) ÷ what one costs. A device is never started
// into the reserve; an agent without a device (a test writer, a fixer) always runs one at a time at least, because the run
// cannot do its work without its tests — when even one does not fit, the run says so in its log and the report.
// The reserve is 1 GB on Linux and Windows, none on macOS (the user's choice, 2026-10-14): an 8 GB Mac had 2853 MB
// available and a simulator with its test run takes 2400 MB, so the 1 GB kept every iPhone test off it. macOS compresses
// and swaps memory under pressure, so a Mac at its limit slows down instead of stopping a process.
export const reserveFor = (platform) => (platform === 'darwin' ? 0 : 1024)
export const RESERVE_MB = reserveFor(process.platform)
const keptFree = () => (RESERVE_MB ? ` + ${RESERVE_MB} MB always kept free` : '')
export const EMU_RAM_MB = 2048 // the emulator's guest memory (emulatorFlags)
const heapMB = (flag) => +String(flag).match(/^-Xmx(\d+)m$/)[1]
// Estimates, MB (not measured): a booted simulator; the emulator's process beyond its guest memory; what a device test
// run adds beside its device on iOS (the flutter tool, xcodebuild, the app); a writer or fixer (the flutter tool,
// frontend_server, flutter_tester, then analyze); the flutter tool next to an Android build. A device's own share is
// replaced by its measured footprint once a run has measured one on this computer (make-room, before it shuts it down).
// ponytail: the test-run and writer figures stay estimates — they are not measured yet
const EST = { 'ios-sim': 1200, emulatorOverhead: 512, iosRun: 1200, writer: 1200, flutterTool: 400 }
// A test run's own share is measured too: each `stale` check a device runner makes while its tests run adds what the run
// takes at that moment (the flutter tool and xcodebuild driving that device, and on Android the run's own Gradle and
// Kotlin daemons); the highest of the last 20 is the cost — a run is charged its peak, not its average.
const costsFile = () => path.join(process.env.APP_FACTORY_HOME || path.join(os.homedir(), '.app-factory'), 'costs.json')
const learned = () => { try { return JSON.parse(fs.readFileSync(costsFile(), 'utf8')) } catch { return {} } }
export const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)] }
const device = (kind, est) => { const xs = learned()[kind]; return Array.isArray(xs) && xs.length ? { mb: median(xs), how: 'measured on this computer' } : { mb: est, how: 'estimated' } }
const runPeak = (kind, est, how) => { const xs = learned()[kind]; return Array.isArray(xs) && xs.length ? { mb: Math.max(...xs), how: 'peak measured on this computer' } : { mb: est, how } }
// What one more of each kind costs, and how that figure was got — every part of the sum named, for the report.
// An Android test run's build can grow its Gradle and Kotlin daemons to the caps the plugin gives them (GRADLE_CAP).
export function cost(kind) {
  const sim = () => device('ios-sim', EST['ios-sim']), emu = () => device('emulator', EMU_RAM_MB + EST.emulatorOverhead)
  const androidRun = () => runPeak('android-run', heapMB(GRADLE_CAP.gradle) + heapMB(GRADLE_CAP.kotlin) + EST.flutterTool, 'Gradle and Kotlin at the plugin\'s caps and the flutter tool, until measured')
  const parts = {
    'ios-sim': () => [['the simulator', sim()]],
    'ios-runner': () => [['the simulator', sim()], ['its test run', runPeak('ios-run', EST.iosRun, 'estimated')]],
    emulator: () => [['the emulator', emu()]],
    'android-runner': () => [['the emulator', emu()], ['its test run', androidRun()]],
    // a real phone takes none of this computer's memory: only the build and test run on this side count
    'android-build': () => [['the Android build and test run', androidRun()]],
    writer: () => [['a test writer or fixer', { mb: EST.writer, how: 'estimated' }]],
  }[kind]
  if (!parts) throw new Error(`no such kind: ${kind} — ios-sim, ios-runner, emulator, android-runner, android-build or writer`)
  const p = parts()
  return { mb: p.reduce((t, [, x]) => t + x.mb, 0), basis: p.map(([what, x]) => `${what} ${x.mb} MB (${x.how})`).join(' + ') }
}
export const fit = (availableMB, eachMB, max) => Math.max(0, Math.min(max, Math.floor((availableMB - RESERVE_MB) / eachMB)))
export const needFor = (kind) => RESERVE_MB + cost(kind).mb
// A device's measured footprint, kept per kind: the median of the last 5; a figure under 200 MB means its processes
// were not found (nothing measured), over 8000 MB is not one device — neither is kept.
const keep = (kind, mb, n) => {
  const c = learned(); c[kind] = [...(c[kind] || []), Math.round(mb)].slice(-n)
  fs.mkdirSync(path.dirname(costsFile()), { recursive: true })
  const tmp = `${costsFile()}.${process.pid}.tmp`; fs.writeFileSync(tmp, JSON.stringify(c, null, 2)); fs.renameSync(tmp, costsFile())
}
export function recordCost(kind, mb) { if (!(mb >= 200 && mb <= 8000)) return false; keep(kind, mb, 5); return true }
// a test run caught at work (over 200 MB: something was running); over 16000 MB is not one run
export function recordPeak(kind, mb) { if (!(mb >= 200 && mb <= 16000)) return false; keep(kind, mb, 20); return true }
// what the test run driving `dev` takes now: its flutter/dart, xcodebuild, xctest processes and everything under them,
// and on Android the run's own capped Gradle and Kotlin daemons (started by the build, not under the flutter tool)
export function runFootprint(rows, mem, dev, platform, skip = new Set()) {
  const own = new Set([...devicePids(rows, dev, true, skip), ...(platform === 'android' ? ownDaemons(rows) : [])])
  return own.size ? treeMB(rows, mem, (r) => own.has(r.pid)) : 0
}
// Each process's own memory, MB: macOS physical footprint (top's MEM — Activity Monitor's "Memory"; shared library pages
// are not counted again in every process), Linux PSS (shared pages split between their processes), Windows private bytes.
export function parseTopMem(text) {
  const out = new Map(), unit = { K: 1 / 1024, M: 1, G: 1024, B: 1 / 1048576 }
  for (const m of text.matchAll(/^\s*(\d+)\s+([\d.]+)([BKMG])[+-]?\s*$/gm)) out.set(+m[1], +m[2] * unit[m[3]])
  return out
}
export function processMemMB(pids) {
  if (MAC) return parseTopMem(run1('top', ['-l', '1', '-stats', 'pid,mem']))
  if (process.platform === 'linux') return new Map(pids.map((p) => { try { return [p, +fs.readFileSync(`/proc/${p}/smaps_rollup`, 'utf8').match(/^Pss:\s+(\d+) kB/m)[1] / 1024] } catch { return [p, 0] } }))
  return new Map(run1('powershell', ['-NoProfile', '-Command', 'Get-Process | ForEach-Object { "$($_.Id)|$($_.PrivateMemorySize64)" }']).split('\n').map((l) => l.trim().split('|')).filter((x) => x.length === 2).map(([p, b]) => [+p, +b / 1048576]))
}
// the memory of the processes matching `isRoot` and everything they started
export function treeMB(rows, memOf, isRoot) {
  const kids = new Map(); for (const r of rows) (kids.get(r.ppid) || kids.set(r.ppid, []).get(r.ppid)).push(r.pid)
  const seen = new Set(), todo = rows.filter(isRoot).map((r) => r.pid)
  while (todo.length) { const p = todo.pop(); if (seen.has(p)) continue; seen.add(p); todo.push(...(kids.get(p) || [])) }
  return Math.round([...seen].reduce((t, p) => t + (memOf.get(p) || 0), 0))
}
// Before make-room shuts the plugin's devices down, what each one takes while it runs: a simulator's process tree (its
// launchd_sim names the device's folder, …/Devices/<udid>/), the emulator's (the process started with -avd <name>).
function measureDevices(sdk) {
  const sims = MAC ? Object.values(JSON.parse(run1('xcrun', ['simctl', 'list', '--json', 'devices', 'booted']) || '{"devices":{}}').devices).flat().filter((d) => d.name.startsWith('app-factory-')) : []
  const adb = sdk && fs.existsSync(sdk) ? sdkTool(sdk, 'adb') : null
  const emus = !adb ? [] : run1(adb, ['devices'], { timeout: 15000 }).split('\n').map((l) => l.split('\t')[0].trim()).filter((x) => /^emulator-\d+$/.test(x)).map((x) => avdOf(sdk, x)).filter((n) => n.startsWith('af-'))
  if (!sims.length && !emus.length) return []
  const rows = processRows(), mem = processMemMB(rows.map((r) => r.pid))
  return [...sims.map((d) => ({ kind: 'ios-sim', name: d.name, mb: treeMB(rows, mem, (r) => r.cmd.includes(`/Devices/${d.udid}/`)) })),
    ...emus.map((n) => ({ kind: 'emulator', name: n, mb: treeMB(rows, mem, (r) => /\bqemu|\bemulator/i.test(r.exe) && new RegExp(`-avd\\s+${n}(\\s|$)`).test(r.cmd)) }))]
}
// capacity <kind> [--max <n>] [--beside <kind,kind,…>] — how many fit now, with what runs beside them already counted
// CPU, beside memory, for agents without a device: a running emulator needs the host's CPU at once — its 2 cores and its
// rendering (EMU_HOST_CORES) — and a test writer's compile keeps about one core busy. While an af-… emulator runs, at most
// cores − 3 per emulator writers run at once (at least 1). Every flutter command also runs at low priority (nice -n 10 in
// the workflow), so what is left over goes to the emulator first.
export const EMU_HOST_CORES = 3
export function capacityFor(kind, availableMB, max = 99, besideKinds = [], cpu = null) {
  if (!Number.isInteger(max) || max < 0) throw new Error(`capacity: --max must be a whole number, got "${max}"`)
  const each = cost(kind), besideMB = besideKinds.reduce((t, k) => t + cost(k).mb, 0), byMemory = fit(availableMB - besideMB, each.mb, max)
  const byCores = kind === 'writer' && cpu && cpu.emulators > 0 ? Math.max(1, cpu.cores - EMU_HOST_CORES * cpu.emulators) : null
  return { kind, availableMB, reserveMB: RESERVE_MB, besideMB, eachMB: each.mb, basis: each.basis, count: byCores === null ? byMemory : Math.min(byMemory, byCores),
    ...(byCores === null ? {} : { coresBasis: `${cpu.cores} cores − ${EMU_HOST_CORES} for each of ${cpu.emulators} running emulator(s) = ${byCores} writer(s) at most` }) }
}
// the plugin's emulators running now: its qemu process, started with -avd af-…
export const runningEmulators = (rows) => rows.filter((r) => /qemu-system/i.test(path.basename(r.exe.replace(/\\/g, '/'))) && /-avd\s+af-/.test(r.cmd)).length
function capacity(a) {
  const o = optOf(a), m = o('--max')
  const cpu = a[0] === 'writer' ? { cores: os.availableParallelism(), emulators: runningEmulators(processRows()) } : null
  return JSON.stringify(capacityFor(a[0], freeMB(), m === null ? 99 : /^\d+$/.test(m) ? Number(m) : m, (o('--beside') || '').split(',').filter(Boolean), cpu))
}
// make-room's note of what each device took while it ran — the figure recorded, or why not
export const noteMeasured = (measured) => measured.map((m) => `${m.name}: ${m.mb} MB while running${recordCost(m.kind, m.mb) ? ' (recorded)' : ' (not recorded: its processes were not found)'}`)
// The run's own Gradle and Kotlin daemons carry the heap caps the workflow's GRADLE_OPTS gives every Android build
// (FLG in test-app.js) — values no Flutter template or Android Studio uses, so a daemon started by anything else (the
// template's -Xmx8G, a user's own 2g or 2048m) is never stopped. `gradlew --stop` would stop every daemon of that
// Gradle version, Android Studio's builds included.
export const GRADLE_CAP = { gradle: '-Xmx2000m', kotlin: '-Xmx1500m' }
export const ownDaemons = (rows) => rows.filter((r) => (/\bGradleDaemon\b/.test(r.cmd) && r.cmd.split(/\s+/).includes(GRADLE_CAP.gradle)) || (/\bKotlinCompileDaemon\b/.test(r.cmd) && r.cmd.split(/\s+/).includes(GRADLE_CAP.kotlin))).map((r) => r.pid)
function stopOwnDaemons() {
  const pids = ownDaemons(processRows())
  for (const p of pids) { try { process.kill(p) } catch { /* already gone */ } }
  for (const until = Date.now() + 15000; Date.now() < until && pids.some((p) => pidAlive(p)); ) sleepMs(500)
  return pids.length
}
// Same folder? Real paths: `devices claim "$(pwd)"` may record /tmp/… where node sees /private/tmp/…
// One spelling for a path, so git's and node's spellings of the same folder compare equal: the OS's own real path
// (on Windows that expands 8.3 short names like RUNNER~1, which fs.realpathSync leaves), forward slashes, and on
// Windows one letter case. A path that does not exist is only made absolute.
const canon = (p) => { let r; try { r = fs.realpathSync.native(p) } catch { r = path.resolve(p) } r = r.replace(/\\/g, '/').replace(/\/$/, ''); return process.platform === 'win32' ? r.toLowerCase() : r }
const samePath = (x, y) => Boolean(x && y) && canon(x) === canon(y)
// Frees memory the plugin's way only — its own booted devices (stopDevices: app-factory-* simulators, af-* emulators) and
// its own Gradle/Kotlin daemons — and measures free memory before and after. Only while this run holds the shared device
// lock (the lock names this folder, or was taken by this same Claude Code session — device-reset may run in a worktree):
// the devices are shared with other projects' runs. --gradle-only: the daemons, not the devices (after a build, with the
// emulator up). --for <kind>: fails unless one of that kind fits with the reserve still free, and the caller then does not boot it.
// ponytail: a second app's run building with the same caps at that very moment loses that build (its build step retries once)
function makeRoom(a) {
  const o = optOf(a), sdk = o('--sdk') || findTools().androidSdk
  const h = lockInfo(deviceLock()), mine = Boolean(h && h.project && (samePath(h.project, o('--root') || '.') || (h.pid && h.pid === claudePid())))
  const before = freeMB(), devicesToo = mine && !a.includes('--gradle-only')
  // what each of the plugin's devices takes while it runs, measured from its own processes, before it is shut down
  const measured = devicesToo && process.env.APP_FACTORY_NO_DEVICES !== '1' ? measureDevices(sdk) : []
  const lines = !mine ? [`devices and Gradle left alone — ${h ? `the device lock is held by ${h.project}` : 'this project does not hold the device lock'}`] : devicesToo ? stopDevices(sdk) : []
  lines.push(...noteMeasured(measured))
  if (mine && process.env.APP_FACTORY_NO_DEVICES !== '1') lines.push(`this run's Gradle/Kotlin daemons stopped: ${stopOwnDaemons()}`)
  const kind = o('--for'), after = freeMB()
  const text = `${lines.length ? lines.join('; ') : 'nothing of the plugin was running'}; available memory ${before} → ${after} MB (measured)`
  if (kind && after < needFor(kind)) throw new Error(`NOT ENOUGH MEMORY: ${text}; ${needFor(kind)} MB needed: ${cost(kind).basis}${keptFree()}; this computer has ${Math.round(os.totalmem() / 1048576)} MB in all — ${needFor(kind) - after} MB more must be free (close other apps) to run it — do not start the device; record it with untested and go on without it`)
  return text
}
// The guest's CPU busy share between two /proc/stat "cpu" lines (user nice system idle iowait irq softirq steal): steal
// counts as busy — it is the host taking the emulator's CPU away.
export function cpuBusy(a, b) {
  const f = (l) => String(l).trim().split(/\s+/).slice(1, 9).map(Number), x = f(a), y = f(b), d = y.map((v, i) => v - (x[i] || 0))
  const total = d.reduce((t, v) => t + v, 0), idle = d[3] + (d[4] || 0)
  return total > 0 ? Math.round((100 * (total - idle)) / total) : 0
}
// Settled: two 3 s samples in a row at most 50% busy (with 2 cores, one core's worth). A cold boot reports
// sys.boot_completed while it still optimizes packages and starts services for minutes; an app launched into that misses
// Android's 5 s input deadline. At most maxS seconds — then the run goes on and says so.
export const SETTLE = { busyPct: 50, samples: 2, maxS: 180 }
export function settleLoop(sample, maxS = SETTLE.maxS, clock = Date.now) {
  const t0 = clock(), samples = []
  while (clock() - t0 < maxS * 1000) {
    const b = sample()
    if (b === null) { sleepMs(2000); continue }
    samples.push(b)
    if (samples.length >= SETTLE.samples && samples.slice(-SETTLE.samples).every((x) => x <= SETTLE.busyPct)) return { settled: true, seconds: Math.round((clock() - t0) / 1000), busy: samples }
  }
  return { settled: false, seconds: Math.round((clock() - t0) / 1000), busy: samples }
}
function settle(adb, serial, maxS) {
  return settleLoop(() => { const l = run1(adb, ['-s', serial, 'shell', 'head -n 1 /proc/stat; sleep 3; head -n 1 /proc/stat'], { timeout: 20000 }).split('\n').filter((x) => x.startsWith('cpu ')); return l.length === 2 ? cpuBusy(l[0], l[1]) : null }, maxS)
}
// what draws the emulator's screen: the GPU's name, or SwiftShader (software, on the CPU)
const renderer = (adb, serial) => (run1(adb, ['-s', serial, 'shell', "dumpsys SurfaceFlinger | grep -m 1 '^GLES:'"], { timeout: 30000 }).trim().replace(/^GLES:\s*/, '') || 'unknown')
// the running emulators of an AVD, lowest serial first
const serialsOf = (sdk, avd) => run1(sdkTool(sdk, 'adb'), ['devices'], { timeout: 15000 }).split('\n').map((l) => l.split('\t')[0].trim()).filter((x) => /^emulator-\d+$/.test(x) && avdOf(sdk, x) === avd).sort((x, y) => +x.slice(9) - +y.slice(9))
const runningSerial = (sdk, avd) => serialsOf(sdk, avd)[0] || ''
// A child started detached and never waited on stays a zombie once it exits: "exited" is gone or Z (POSIX); gone (Windows)
const exited = (pid) => (process.platform === 'win32' ? !pidAlive(pid) : /^(Z|$)/.test(run1('ps', ['-o', 'stat=', '-p', String(pid)]).trim()))
// Starts an emulator (the one process allowed to keep running — a window, like the Simulator app) and waits for it to
// boot (≤ 300 s). Its output goes to ~/.app-factory/emulator-<avd>.log. One that exits at once with -gpu auto (a GPU or
// driver it cannot use) is started once more with software rendering.
export function bootEmulator(sdk, avd, extra = []) {
  const before = new Set(serialsOf(sdk, avd))
  const logf = path.join(path.dirname(costsFile()), `emulator-${avd}.log`); fs.mkdirSync(path.dirname(logf), { recursive: true })
  const dirOf = avdDir(avd), avdEnv = dirOf ? { ANDROID_AVD_HOME: dirOf } : {}
  const start = (env) => { const fd = fs.openSync(logf, 'w'), p = spawn(sdkTool(sdk, 'emulator'), ['-avd', avd, ...extra, '-no-snapshot-save', '-no-audio', ...emulatorFlags(env)], { detached: true, stdio: ['ignore', fd, fd], env: { ...process.env, ...avdEnv } }); p.unref(); fs.closeSync(fd); return p }
  const tail = () => { try { return fs.readFileSync(logf, 'utf8').trim().split('\n').slice(-5).join(' | ') } catch { return '' } }
  const t0 = Date.now()
  let p = start(process.env), soft = false, serial = ''
  for (const until = t0 + 300000; Date.now() < until && !serial; ) {
    sleepMs(2000)
    if (exited(p.pid)) {
      // a missing system library is not a graphics problem: say which, never retry
      const lib = (tail().match(/error while loading shared libraries: (\S+?):/) || [])[1]
      if (lib) throw new Error(`${avd} cannot start: this computer lacks the system library ${lib} the emulator needs — install it with the system's package manager (Ubuntu/Debian: see INSTALL.md, "Android emulator won't start"); record it with untested android`)
      if (soft || emulatorFlags().at(-1) !== 'auto') throw new Error(`${avd} exited at start: ${tail()} — record it with untested android`)
      soft = true; p = start({ ...process.env, APP_FACTORY_EMULATOR_GPU: 'swiftshader_indirect' }); continue
    }
    const x = serialsOf(sdk, avd).find((y) => !before.has(y))
    if (x && run1(sdkTool(sdk, 'adb'), ['-s', x, 'shell', 'getprop', 'sys.boot_completed'], { timeout: 15000 }).trim() === '1') serial = x
  }
  if (!serial) throw new Error(`${avd} did not boot within 5 minutes: ${tail()} — record it with untested android`)
  return { serial, bootSeconds: Math.round((Date.now() - t0) / 1000), ...(soft ? { gpuFallback: '-gpu auto exited at start; started with swiftshader_indirect (software)' } : {}) }
}
// emulator <af-…> --root <project> [--sdk <dir>] [--for emulator] — the one way a run starts the Android emulator. One
// already running is used as it is; otherwise room is made (make-room --for android-runner: NOT ENOUGH MEMORY unless the
// emulator and a build beside it fit with the reserve kept free — --for emulator: the emulator alone, when nothing is built beside
// it), 6 GB of disk checked, it is started and booted. Either way it is settled before the serial is returned.
function emulatorCmd(a) {
  const o = optOf(a), avd = a[0], sdk = o('--sdk') || findTools().androidSdk, count = Number(o('--count') || 1)
  if (!avd || !avd.startsWith('af-')) throw new Error('emulator <af-… avd> --root <project> [--sdk <dir>] [--for emulator] [--count <n>] — only the plugin\'s own emulators')
  if (!sdk) throw new Error('no Android SDK found — pass --sdk')
  const kind = o('--for') || 'android-runner'
  if (!['android-runner', 'emulator'].includes(kind)) throw new Error(`emulator: --for android-runner (the default) or emulator, got "${kind}"`)
  if (!Number.isInteger(count) || count < 1) throw new Error(`emulator: --count must be a whole number of 1 or more, got "${o('--count')}"`)
  const adb = sdkTool(sdk, 'adb'), diskGb = () => { const h = path.join(os.homedir(), '.android'), st = fs.statfsSync(fs.existsSync(h) ? h : os.homedir()); return Math.floor((st.bavail * st.bsize) / 1073741824) }
  const serials = [], started = [], settled = {}, made = []
  // a test build beside each emulator in use (android-runner): Gradle, Kotlin and the flutter tool at the plugin's caps
  const buildMB = kind === 'android-runner' ? cost('android-runner').mb - cost('emulator').mb : 0
  let stoppedAt = 'as many as asked for'
  for (let k = 1; k <= count; k++) {
    const name = instanceName(avd, k), up = runningSerial(sdk, name)
    if (up) {
      // already running: its memory is in use, so what is free now must hold the test build beside it — this run's idle
      // Gradle/Kotlin daemons are stopped first; still short → refused, as a fresh start would be
      if (k === 1 && buildMB && !roomBeside(freeMB(), buildMB).ok) {
        const text = makeRoom(['--root', o('--root') || '.', '--sdk', sdk, '--gradle-only']), r = roomBeside(freeMB(), buildMB)
        if (!r.ok) throw new Error(`NOT ENOUGH MEMORY: the emulator ${name} is running and ${r.why}; ${text} — do not build or test on it now; record it with untested android and go on without it`)
      }
      serials.push(up); continue
    }
    if (k === 1) {
      makeRoom(['--root', o('--root') || '.', '--sdk', sdk, '--for', kind])
      if (diskGb() < 6) throw new Error(`NOT ENOUGH DISK: ${diskGb()} GB free, 6 GB needed — do not start the emulator; record it with untested android`)
    } else {
      // one more only once the running ones have settled (their memory is then in use, so what is free is what one more can
      // have), while it fits — never by stopping anything
      for (const x of serials) settled[x] ||= settle(adb, x)
      const why = moreEmulators({ want: count, running: serials.length, freeMB: freeMB(), needMB: needFor('emulator') + buildMB * (serials.length + 1), cores: os.availableParallelism(), diskGb: diskGb() })
      if (why) { stoppedAt = why; break }
      try { made.push(ensureInstanceAvd(sdk, avd, name)) } catch (e) { stoppedAt = e.message; break }
    }
    const b = bootEmulator(sdk, name); serials.push(b.serial); started.push(b)
  }
  for (const x of serials) settled[x] ||= settle(adb, x)
  // emulators already running from an earlier step are used for test runs only as far as a build fits beside each
  if (buildMB && serials.length > 1) { const fitB = Math.max(1, Math.floor((freeMB() - RESERVE_MB) / buildMB)); if (fitB < serials.length) { stoppedAt = `memory: ${freeMB()} MB available, a test build beside each takes ${buildMB} MB (${RESERVE_MB} MB kept free) — ${fitB} used for test runs`; serials.splice(fitB) } }
  return JSON.stringify({ serial: serials[0], serials, avd, started: started.length > 0, ...(made.length ? { made } : {}), ...(started[0] ? { bootSeconds: started[0].bootSeconds } : {}), boots: started, settle: settled[serials[0]], settled, renderer: renderer(adb, serials[0]), ...(count > 1 ? { count: `${serials.length} of ${count}: ${stoppedAt}` } : {}) })
}
// Emulators side by side are AVDs of their own — <avd>, <avd>-2, <avd>-3 — made from the same system image and device as
// <avd>: the emulator will not run one AVD twice next to a running one ("Another emulator is still running"; -read-only
// would need every instance read-only, so every boot would start from scratch). Remade when <avd>'s image changes.
export const instanceName = (avd, k) => (k === 1 ? avd : `${avd}-${k}`)
const avdConfig = (name) => { const d = avdDir(name); try { return d ? fs.readFileSync(path.join(d, `${name}.avd`, 'config.ini'), 'utf8') : '' } catch { return '' } }
export function ensureInstanceAvd(sdk, base, name) {
  const conf = avdConfig(base), img = avdImageOf(conf), device = (conf.match(/^hw\.device\.name\s*=\s*(.+)$/m) || [, 'medium_phone'])[1].trim()
  if (!img) throw new Error(`${base} has no system image recorded — make it first`)
  if (avdImageOf(avdConfig(name)) === img) return `${name}: ready`
  const java = findTools().javaHome || process.env.JAVA_HOME, win = process.platform === 'win32'
  // a .bat needs a shell on Windows, and there the image's ; must be quoted
  run1(sdkTool(sdk, 'avdmanager'), ['create', 'avd', '-n', name, '-k', win ? `"${img}"` : img, '-d', device, '--force'], { input: 'no\n', stdio: ['pipe', 'pipe', 'ignore'], shell: win, timeout: 180000, env: { ...process.env, ...(java ? { JAVA_HOME: java } : {}) } })
  if (avdImageOf(avdConfig(name)) !== img) throw new Error(`${name} could not be made from ${img} with avdmanager — the other emulators go on without it`)
  return `${name}: made from ${img} (${device})`
}
// A test build beside an emulator that already runs: it fits when what is free now holds the build and the reserve
export const roomBeside = (free, buildMB) => (free >= RESERVE_MB + buildMB ? { ok: true } : { ok: false, why: `a test build beside it needs ${buildMB} MB${keptFree()}, ${free} MB available — ${RESERVE_MB + buildMB - free} MB more must be free (close other apps)` })
// Why no more instance is started ('' = start one): enough already, or one more does not fit — its memory (with the reserve
// kept free, measured with the others running) or the CPU (EMU_HOST_CORES cores each) or the disk (6 GB)
export function moreEmulators({ want, running, freeMB: free, needMB, cores, diskGb }) {
  if (running >= want) return 'as many as asked for'
  if (running >= Math.max(1, Math.floor(cores / EMU_HOST_CORES))) return `CPU: ${cores} cores, ${EMU_HOST_CORES} for each emulator`
  if (free < needMB) return `memory: ${free} MB available, ${needMB} MB needed for one more (${RESERVE_MB} MB always kept free)`
  if (diskGb < 6) return `disk: ${diskGb} GB free, 6 GB needed`
  return ''
}
// The system image an AVD was made from, as sdkmanager names it — config.ini's image.sysdir.1
// (system-images/android-35/google_apis/x86_64/ → system-images;android-35;google_apis;x86_64); "" when there is none
export const avdImageOf = (configIni) => { const m = String(configIni).match(/^image\.sysdir\.1\s*=\s*(.+)$/m); return m ? m[1].trim().replace(/[\\/]+$/, '').split(/[\\/]+/).join(';') : '' }
// Where AVDs live. avdmanager (cmdline-tools) writes them under $XDG_CONFIG_HOME/.android/avd when XDG_CONFIG_HOME is set
// (GitHub's Linux runners, some Linux desktops), while the emulator only looks in $ANDROID_AVD_HOME, $ANDROID_SDK_HOME/avd
// and ~/.android/avd ("Unknown AVD name"). The folder that holds <avd>.ini is the one — given to the emulator as ANDROID_AVD_HOME.
export const avdHomes = (env = process.env, home = os.homedir()) => [...new Set([env.ANDROID_AVD_HOME, env.ANDROID_USER_HOME && path.join(env.ANDROID_USER_HOME, 'avd'),
  env.ANDROID_SDK_HOME && path.join(env.ANDROID_SDK_HOME, 'avd'), path.join(home, '.android', 'avd'), env.XDG_CONFIG_HOME && path.join(env.XDG_CONFIG_HOME, '.android', 'avd'),
  path.join(home, '.config', '.android', 'avd')].filter(Boolean))]
export const avdDir = (avd, env, home) => avdHomes(env, home).find((d) => fs.existsSync(path.join(d, `${avd}.ini`))) || null
// the plugin's own AVDs (af-…), wherever avdmanager put them
const ownAvds = () => [...new Set(avdHomes().flatMap((d) => { try { return fs.readdirSync(d).filter((f) => /^af-.*\.ini$/.test(f)).map((f) => f.slice(0, -4)) } catch { return [] } }))]

function deviceReset(a) {
  const o = optOf(a), dev = a[0], platform = o('--platform'), app = o('--app'), sdk = o('--sdk') || findTools().androidSdk
  if (!dev || !platform) throw new Error('device-reset <udid|serial> --platform ios|android [--app <id>] [--sdk <dir>]')
  const before = freeMB(), mem = () => `free memory ${before} → ${freeMB()} MB (measured)`
  // the device must be the plugin's before anything driving it is stopped — never a user's device or its processes
  if (platform === 'ios') {
    if (!MAC) throw new Error('iOS simulators exist only on macOS')
    const d = ownIos(dev); if (!d) throw new Error(`${dev} is not one of the plugin's simulators (app-factory-*) — never reset a user's device`)
    const killed = killFlutterFor(dev, true)
    run1('xcrun', ['simctl', 'shutdown', dev]); run1('xcrun', ['simctl', 'erase', dev]); run1('xcrun', ['simctl', 'boot', dev])
    const up = run1('xcrun', ['simctl', 'list', 'devices', 'booted']).includes(dev)
    if (!up) throw new Error(`${d.name} did not boot again after the reset`)
    return `reset ${d.name} (${dev}): ${killed.length} process(es) driving it stopped (flutter, xcodebuild, xctest, mobilecli), shut down, erased (its apps, data, caches and temp files removed), booted; ${mem()} — reinstall happens on the next flutter test; for mobile-mcp run npx -y mobilecli agent install --device ${dev}`
  }
  if (!sdk) throw new Error('no Android SDK found — pass --sdk')
  if (!/^emulator-\d+$/.test(dev)) throw new Error(`${dev} is a real phone: it is never reset, erased or rebooted. Instead: \`adb -s ${dev} get-state\` — not "device" → the phone is gone: untested android "the phone ${dev} disconnected", go on without it; "device" → reinstall the app on it (uninstall, install, launch) and redo once; stuck a third time → the hang finding`)
  const avd = avdOf(sdk, dev); if (!avd.startsWith('af-')) throw new Error(`${dev} (${avd || 'unknown'}) is not one of the plugin's emulators (af-*) — never reset a user's device`)
  const killed = killFlutterFor(dev, true), adb = sdkTool(sdk, 'adb'), quick = { timeout: 15000 }
  if (app) run1(adb, ['-s', dev, 'shell', 'am', 'force-stop', app], quick)
  run1(adb, ['-s', dev, 'emu', 'kill'], quick)
  for (const until = Date.now() + 60000; Date.now() < until && run1(adb, ['devices'], quick).includes(dev); ) sleepMs(1000)
  // the same memory floor as a first boot: an emulator booted into too little memory freezes the computer, not the app
  // with another of the plugin's emulators running (side by side), nothing is stopped to make room for it — memory is only checked
  if (run1(adb, ['devices'], quick).split('\n').some((l) => /^emulator-\d+\s+device/.test(l) && avdOf(sdk, l.split('\t')[0]).startsWith('af-'))) { if (freeMB() < needFor('emulator')) throw new Error(`NOT ENOUGH MEMORY: ${freeMB()} MB available, ${needFor('emulator')} MB needed to start it again — record it with untested android and go on with the other emulators`) }
  else makeRoom(['--sdk', sdk, '--for', 'emulator'])
  const { serial } = bootEmulator(sdk, avd, ['-wipe-data', '-no-snapshot-load'])
  const st = settle(adb, serial)
  return `reset ${avd}: ${killed.length} process(es) driving it stopped, emulator stopped, started with its data wiped (apps, caches, temp files), booted as ${serial}, ${st.settled ? `settled in ${st.seconds} s` : `still busy after ${st.seconds} s (${st.busy.at(-1)}% CPU) — expect it slow`}; ${mem()} — use that serial from now on`
}

// ── Layout suspects (responsive rules R1, R3, R5, R7, R12) ─────────────────────────────────────────────────
// A literal wider than the smallest phone (320 pt) or taller than its screen (568 pt) (R3); a size scaled by the screen
// (R5); a Positioned top offset over 200 pt — an absolute layout (R3); a layout switched on orientation (R1); the
// user's text size switched off (R7); MediaQuery.of(context).size/.padding/.viewInsets where sizeOf/paddingOf/
// viewInsetsOf rebuild less (R12). Marked lines are skipped: `// layout-ok: <why>` on the line or the line before.
// A suspect is not yet a defect: the responsive tests prove which ones break a screen size (skill R0).
// ponytail: a text scan, not a Dart parser — the size-matrix widget tests catch what it cannot see
export function layoutLint(files) {
  const bad = []
  for (const [f, text] of files) {
    const lines = text.split('\n')
    lines.forEach((l, i) => {
      if (/layout-ok:/.test(l) || /layout-ok:/.test(lines[i - 1] || '')) return
      const code = l.replace(/(['"])(?:\\.|(?!\1)[^\\])*\1/g, "''").replace(/\/\/.*$/, ''), at = `${f}:${i + 1}` // strings blanked first: a URL is not a comment
      for (const m of code.matchAll(/\b(width|minWidth)\s*:\s*(\d+(?:\.\d+)?)/g)) if (+m[2] > 320) bad.push(`${at}: R3 ${m[1]}: ${m[2]} — wider than the smallest phone (320 pt): let it fill its parent (Expanded, double.infinity, constraints) or cap it with ConstrainedBox(maxWidth)`)
      for (const m of code.matchAll(/\b(height|minHeight)\s*:\s*(\d+(?:\.\d+)?)/g)) if (+m[2] > 568) bad.push(`${at}: R3 ${m[1]}: ${m[2]} — taller than the smallest phone (568 pt): scroll, or size from the content`)
      if (/MediaQuery\.(?:of\(context\)\.size|sizeOf\(context\))\.(?:width|height)\s*\*/.test(code) || /constraints\.max(?:Width|Height)\s*\*\s*0?\.\d/.test(code)) bad.push(`${at}: R5 a size scaled by the screen — logical points are about the same visual size on every device; a bigger screen shows more content (cap a fraction with ConstrainedBox, or choose a layout with it)`)
      for (const m of code.matchAll(/Positioned\([^)]*\btop\s*:\s*(\d+(?:\.\d+)?)/g)) if (+m[1] > 200) bad.push(`${at}: R3 Positioned(top: ${m[1]}) — an absolute layout: lay it out in a Column, or place it from its nearest edge`)
      if (/\bOrientationBuilder\b|\.orientation\s*==|orientationOf\(/.test(code)) bad.push(`${at}: R1 a layout chosen by orientation — choose it by the space available (LayoutBuilder or MediaQuery.sizeOf with the 600/840 breakpoints)`)
      if (/TextScaler\.noScaling|MediaQuery\.withNoTextScaling|textScaleFactor\s*:\s*1(?:\.0+)?(?![\d.])|TextScaler\.linear\(\s*1(?:\.0+)?\s*\)|\.clamp\(\s*maxScaleFactor\s*:\s*1(?:\.0+)?(?![\d.])/.test(code)) bad.push(`${at}: R7 the user's text size is switched off — the app must stay usable at the size the user set (Android 14: up to 200%)`)
      if (/MediaQuery\.of\(context\)\.(?:size|padding|viewInsets|viewPadding)\b/.test(code)) bad.push(`${at}: R12 MediaQuery.of(context).${code.match(/MediaQuery\.of\(context\)\.(\w+)/)[1]} — use MediaQuery.${{ size: 'sizeOf', padding: 'paddingOf', viewInsets: 'viewInsetsOf', viewPadding: 'viewPaddingOf' }[code.match(/MediaQuery\.of\(context\)\.(\w+)/)[1]]}(context): it rebuilds only when that value changes`)
    })
  }
  return bad
}
const GENERATED = /\.(g|freezed|gr|mocks|config)\.dart$|^lib\/(generated|l10n)\//
function layoutLintCmd(root) {
  const files = walk(root).filter((f) => f.startsWith('lib/') && f.endsWith('.dart') && !GENERATED.test(f)).map((f) => [f, fs.readFileSync(path.join(root, f), 'utf8')])
  const bad = layoutLint(files)
  if (bad.length) throw new Error(`LAYOUT SUSPECTS (${bad.length}) — responsive rules R0: each is a defect only when a size-matrix test fails on it:\n${bad.join('\n')}\nA deliberate one is marked with // layout-ok: <why>.`)
  return `layout ok — ${files.length} file(s) in lib/, no suspect`
}

function run([cmd, ...a]) {
  if (cmd === 'stale') return stale(a)
  if (cmd === 'probe') return probe(a)
  if (cmd === 'app-restart') return appRestart(a)
  if (cmd === 'device-reset') return deviceReset(a)
  if (cmd === 'emulator') return emulatorCmd(a)
  if (cmd === 'wait-app') return waitApp(a)
  if (cmd === 'settle') { const sdk = optOf(a)('--sdk') || findTools().androidSdk; if (!a[0] || !sdk) throw new Error('settle <serial> [--sdk <dir>]'); return JSON.stringify(settle(sdkTool(sdk, 'adb'), a[0])) }
  if (cmd === 'avd-image') { if (!a[0]) throw new Error('avd-image <avd>'); try { return avdImageOf(fs.readFileSync(path.join(avdDir(a[0]), `${a[0]}.avd`, 'config.ini'), 'utf8')) } catch { return '' } }
  if (cmd === 'make-room') return makeRoom(a)
  if (cmd === 'capacity') return capacity(a)
  if (cmd === 'layout-lint') return layoutLintCmd(a[0] === '--root' ? path.resolve(a[1]) : process.cwd())
  if (cmd === 'scope') return scope(a)
  if (cmd === 'devices') return devices(a)
  if (cmd === 'phone') return phoneCmd(a)
  if (cmd === 'maestro-install') return maestroInstall()
  if (cmd === 'cleanup') return cleanup(a)
  if (cmd === 'stop') return stopRun(a)
  if (cmd === 'resume') return resumeRun(a)
  if (cmd === 'stray') return stray(a[0] === '--root' ? path.resolve(a[1]) : process.cwd())
  if (cmd === 'unblock') return unblock(a)
  if (cmd === 'shard') { const o = optOf(a); return shard(Number(a[0]), path.resolve(o('--root') || '.'), o('--name')) }
  if (cmd === 'claim') {
    const info = { since: now(), pid: claudePid() }
    const h = takeLock(lock(), info, true)
    if (h) throw new Error(`another run holds ${lock()}: ${holderText(h)} — wait for it, or stop it with /app-auditor-and-tester:stop`)
    return info.tookOverFrom ? `claimed — taken over from ${info.tookOverFrom}` : 'claimed'
  }
  if (cmd === 'release') {
    // only the run that holds it (this Claude Code session), or a lock whose holder has exited
    const h = lockInfo(lock()), me = claudePid()
    if (h && h.pid && me && h.pid !== me && pidAlive(h.pid)) throw new Error(`not released: ${lock()} is held by another Claude Code session (process ${h.pid}) — stop that run with /app-auditor-and-tester:stop from its own chat`)
    fs.rmSync(lock(), { force: true })
    return 'released'
  }
  // the machine: iOS (simulators, Xcode builds) only on macOS with Xcode's command-line tools
  // What this app targets and what this computer can build. A platform the app has no project for is not tested and is
  // never a problem; a platform it has but this computer cannot build is "not tested here", also never a problem.
  // ios: Xcode itself (xcodebuild -version exits 0) — xcrun alone also comes with the Command Line Tools, which cannot build iOS.
  // androidSdk: the SDK folder with sdkmanager or adb in it — a missing package inside it is installed during the run.
  if (cmd === 'host') {
    const o = optOf(a), root = path.resolve(o('--root') || '.'), sdk = o('--sdk') || findTools().androidSdk
    const has = (d, re) => { try { return fs.readdirSync(path.join(root, d)).some((f) => re.test(f)) } catch { return false } }
    const sdkOk = Boolean(sdk) && [['cmdline-tools', 'latest', 'bin', process.platform === 'win32' ? 'sdkmanager.bat' : 'sdkmanager'], ['platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb']].some((p) => fs.existsSync(path.join(sdk, ...p)))
    return JSON.stringify({ os: process.platform, ios: MAC && spawnSync('xcodebuild', ['-version'], { stdio: 'ignore', timeout: 30000 }).status === 0,
      iosProject: has('ios', /\.xcodeproj$/), androidProject: has('android', /^(settings|build)\.gradle(\.kts)?$/), androidSdk: sdkOk })
  }
  // memory the test devices can use, in MB: macOS free + inactive pages (vm_stat), Linux MemAvailable, Windows free physical memory
  if (cmd === 'freemem') return String(freeMB())
  // free disk space in GB where the project is (df's flags differ between systems; Windows has none)
  if (cmd === 'freedisk') { const st = fs.statfsSync(path.resolve(a[0] || '.')); return String(Math.floor((st.bavail * st.bsize) / 1073741824)) }
  if (cmd === 'init') return initCmd(a)
  const s = load()
  if (cmd === 'tree') return treeCmd(s, a)
  if (cmd === 'node') return nodeCmd(s, a)
  if (cmd === 'feature') {
    const [id, status, ...title] = a
    if (!id || !['failing', 'passing', 'blocked'].includes(status)) throw new Error('feature <id> <failing|passing|blocked> [title...]')
    let f = s.features.find((x) => x.id === id)
    if (!f) s.features.push((f = { id, title: status === 'blocked' ? '' : title.join(' '), status }))
    if (status === 'blocked') {
      if (!title.length) throw new Error('feature <id> blocked <reason — what is missing>')
      f.blocked = title.join(' ') // a blocked criterion is built up to the missing piece and never tested
    } else delete f.blocked
    f.status = status
    save(s)
    return `${id}=${status}`
  }
  if (cmd === 'finding' && a[0] === 'add') {
    let [, feature, severity, ...text] = a
    const take = (k) => { const i = text.indexOf(k); if (i < 0) return undefined; const v = text[i + 1]; text.splice(i, 2); return v }
    // one finding per cause names every test that cause fails (--test repeated): none of them reads as unexplained
    const names = []; for (let t; (t = take('--test')) !== undefined;) names.push(t)
    const test = names[0], kind = take('--kind'), impact = take('--impact'), on = take('--os')
    const usage = `finding add <Nn or -> <critical|major|minor> --kind <${FINDING_KINDS.join('|')}> --os <ios|android|both> [--impact "<what the user sees, in plain words>"] [--test "<test name>" …one per test the cause fails] <text...>`
    if (!feature || !['critical', 'major', 'minor'].includes(severity) || !text.length) throw new Error(usage)
    if (!FINDING_KINDS.includes(kind)) throw new Error(`--kind is required: one of ${FINDING_KINDS.join(', ')} — ${usage}`)
    // the report groups every problem by platform: where it happens — never the platform that happened to run (rule E6)
    if (!OSES.includes(on)) throw new Error(`--os is required: ios, android or both — where the problem happens: the device's platform, or for a widget test the platform of the size cases it fails on (rule E6) — ${usage}`)
    if (kind !== 'test' && !/^DECIDED:/.test(text.join(' '))) { const bad = osMismatch(on, `${impact || ''} ${text.join(' ')}`); if (bad) throw new Error(bad) }
    // the audit report is read by someone who does not read code: a problem that matters says what the user sees
    if (severity !== 'minor' && (!impact || impact.trim().length < 15)) throw new Error(`a ${severity} finding needs --impact "<what the user sees or cannot do, in plain words — no widget names>" — ${usage}`)
    const id = `X${s.findings.length + 1}`
    s.findings.push({ id, feature, severity, kind, os: on, ...(impact ? { impact } : {}), ...(test ? { test } : {}), ...(names.length > 1 ? { tests: names.slice(1) } : {}), text: text.join(' '), status: 'open', at: now(), ...(s.runinfo?.stage === 'fix' ? { inFix: true } : {}) })
    save(s)
    return id
  }
  // the same problem filed twice: closed as a duplicate of the one that stays — never "shown not to be a problem"
  if (cmd === 'finding' && a[0] === 'duplicate') {
    const f = s.findings.find((x) => x.id === a[1]), of = s.findings.find((x) => x.id === a[2])
    if (!f || !of || f === of || f.status !== 'open' || a.length < 4) throw new Error('finding duplicate <Xn> <the Xm that stays> "<why they are the same problem>" (an open finding)')
    Object.assign(f, { status: 'resolved', dupOf: of.id, noFix: `the same problem as ${of.id}: ${a.slice(3).join(' ')}` })
    if (f.test && f.test !== of.test && !(of.tests || []).includes(f.test)) (of.tests ||= []).push(f.test) // the test it named stays named
    save(s)
    return `${f.id} closed as the same problem as ${of.id}`
  }
  if (cmd === 'finding' && a[0] === 'reopen') {
    const f = s.findings.find((x) => x.id === a[1])
    if (!f || !['open', 'resolved'].includes(f.status) || a.length < 3) throw new Error('finding reopen <Xn> <what still fails: the test line, or the steps and screenshot> (a pending or resolved finding)')
    ;(f.reopened ||= []).push({ at: now(), why: a.slice(2).join(' '), fix: f.fix })
    Object.assign(f, { status: 'open' }); delete f.pending; delete f.fix; delete f.note; delete f.checkedOn
    save(s)
    return `${f.id} reopened — back in the fixers' inbox`
  }
  if (cmd === 'finding' && a[0] === 'pending') {
    const f = s.findings.find((x) => x.id === a[1])
    if (!f || f.status !== 'open' || a.length < 3) throw new Error('finding pending <Xn> <the device test that will prove the fix> (open findings only)')
    if (!f.fix) throw new Error(`${f.id}: record the cause and the fix first — finding fixed ${f.id} --cause … --change … --test "<that device test>"`)
    f.pending = a.slice(2).join(' ')
    save(s)
    return `${f.id} pending: the next test round runs "${f.pending}"`
  }
  if (cmd === 'finding' && a[0] === 'block') {
    const f = s.findings.find((x) => x.id === a[1])
    if (!f || a.length < 3) throw new Error('finding block <Xn> <reason: the missing key/API/account, or the platform API that does not exist>')
    Object.assign(f, { status: 'blocked', note: a.slice(2).join(' '), resolvedAt: now() })
    save(s)
    return `${f.id} blocked — not blocking; listed in PROGRESS.md`
  }
  if (cmd === 'finding' && a[0] === 'route') {
    const f = s.findings.find((x) => x.id === a[1])
    if (!f || !OWNERS.includes(a[2])) throw new Error(`finding route <Xn> <${OWNERS.join('|')}>`)
    f.owner = a[2]
    save(s)
    return `${f.id} → ${f.owner}`
  }
  if (cmd === 'coverage') {
    const i = a.indexOf('--root')
    const root = i >= 0 ? path.resolve(a[i + 1]) : path.dirname(dir())
    return coverage(s, root)
  }
  if (cmd === 'finding' && a[0] === 'fixed') {
    const f = s.findings.find((x) => x.id === a[1])
    const o = optOf(a)
    if (!f || f.status !== 'open') throw new Error('finding fixed <Xn> --cause "<file:line — what was wrong>" --change "<file:line — what changed>" --test "<test name>" (open findings only)')
    const where = /\S+\.(dart|swift|kt|kts|xml|plist|gradle|yaml|xcconfig|pbxproj):\d+/
    const bad = [['--cause', 'what was wrong'], ['--change', 'what changed']].filter(([k]) => !o(k) || !where.test(o(k)) || o(k).replace(where, '').trim().length < 10).map(([k, w]) => `${k} needs <file:line> and ${w}, in words`)
    // the proof: a test that failed because of it — or, for a defect only visible on a device by hand (a screen-diff
    // region, a senior-QA step), the evidence that shows it gone
    if (!o('--test') === !o('--evidence')) bad.push('give exactly one proof: --test "<the test that failed because of it>" or --evidence "<the screenshot or region image and steps that show it fixed>"')
    if (bad.length) throw new Error(`finding fixed ${f.id}: ${bad.join('; ')}`)
    // recorded after the fixer committed, so HEAD is the fix's commit
    f.fix = { cause: o('--cause'), change: o('--change'), ...(o('--test') ? { test: o('--test') } : { evidence: o('--evidence') }), at: now(), commit: run1('git', ['rev-parse', '--short', 'HEAD']).trim() || null } // the checkout the fixer works in (its worktree)
    save(s)
    return `${f.id}: cause and fix recorded — now resolve it with the test's evidence, or mark it pending a device test`
  }
  if (cmd === 'finding' && a[0] === 'resolve') {
    const f = s.findings.find((x) => x.id === a[1])
    if (!f) throw new Error(`no finding ${a[1]}`)
    const nf = a.indexOf('--no-fix'), noFix = nf >= 0 ? a.slice(nf + 1).join(' ') : null
    if (nf >= 0 && !noFix) throw new Error(`finding resolve ${f.id} --no-fix "<the evidence that it is not a defect: the steps on a fresh install, the result>"`)
    if (!f.fix && !noFix) throw new Error(`${f.id} has no recorded cause and fix — first: finding fixed ${f.id} --cause "<file:line — what was wrong>" --change "<file:line — what changed>" --test "<test name>" (or resolve ${f.id} --no-fix "<evidence>")`)
    // A fix is resolved only on a simulator or emulator of the problem's platform: its device test passing there, or its
    // steps redone there by hand — a widget test alone proves the code, not the app on a phone (fixers mark it pending).
    const oi = a.indexOf('--on'), on = oi >= 0 ? a[oi + 1] : null, how = a.slice(2).filter((_, i) => i + 2 !== oi && i + 2 !== oi + 1).join(' ')
    if (!noFix) {
      if (!DEVICE_OS[on]) throw new Error(`finding resolve ${f.id} --on <${Object.keys(DEVICE_OS).join('|')}> "<the device test that passed there, or the steps redone there and the screenshot>" — a fix is resolved only once a simulator or emulator confirms it; until then: finding pending ${f.id} "<that device test, or by hand: on <device>: the steps>"`)
      if (OSES.includes(f.os) && f.os !== 'both' && f.os !== DEVICE_OS[on]) throw new Error(`${f.id} is ${f.os === 'ios' ? 'an iOS' : 'an Android'} problem: confirm its fix on ${f.os === 'ios' ? 'an iPhone simulator (ios-se, ios-17, ios-pro-max)' : 'the Android emulator (android)'}, not on ${on}`)
      if (!how.trim()) throw new Error(`finding resolve ${f.id} --on ${on} "<the device test that passed, or the steps and the screenshot>"`)
    }
    Object.assign(f, { status: 'resolved', note: noFix ? `not a defect: ${noFix}` : how, resolvedAt: now(), ...(noFix ? { noFix } : { checkedOn: { device: on, how, at: now() } }) })
    delete f.pending
    save(s)
    return `${f.id} resolved`
  }
  // The commit setup just made as this audit's baseline: the next init compares the app's code with it (continue or clear)
  if (cmd === 'baseline') {
    const sha = run1('git', ['-C', path.dirname(dir()), 'rev-parse', '--verify', `${a[0] || ''}^{commit}`]).trim()
    if (!a[0] || !sha) throw new Error('baseline <commit> — the commit setup made as this audit\'s baseline')
    s.baseline = sha; save(s)
    return `baseline recorded: ${sha.slice(0, 7)}`
  }
  // What this computer or run could not test, and why — never a finding: a missing tool, too little memory or disk, an
  // emulator that would not boot is about the test setup, not the app, so it goes in the report's "Not tested" section.
  // senior QA's scenarios, recorded as each one finishes, so an attempt that stops (an API stall, a restart) is continued
  // by the next one instead of redone: scenario done <ios-se|ios-17|ios-pro-max|android> <n> "<what was checked, filed ids>"
  // and scenario list <device> — the ones already done on that device
  if (cmd === 'scenario') {
    const [sub, on, n, ...rest] = a, devs = ON_KEYS.filter((k) => k !== 'widget')
    if (!['done', 'list'].includes(sub) || !devs.includes(on) || (sub === 'done' && (!/^\d+$/.test(n || '') || !rest.length))) throw new Error(`scenario done <${devs.join('|')}> <n> "<what was checked, filed ids>" | scenario list <device>`)
    const mine = ((s.scenarios ||= {})[on] ||= {})
    if (sub === 'list') return Object.keys(mine).length ? Object.entries(mine).map(([k, v]) => `scenario ${k} done on ${on} at ${v.at}: ${v.summary}`).join('\n') : `no scenario done on ${on} yet`
    mine[n] = { summary: rest.join(' '), at: now() }; save(s)
    return `scenario ${n} recorded as done on ${on}`
  }
  if (cmd === 'untested') {
    const [on, ...why] = a
    if (!OSES.includes(on) || !why.length) throw new Error('untested <ios|android|both> <what could not be tested, and why...>')
    const reason = why.join(' ')
    s.untested ||= []
    if (!s.untested.some((u) => u.os === on && u.reason === reason)) s.untested.push({ os: on, reason, at: now() })
    save(s)
    return `recorded as not tested (${on}): ${reason}`
  }
  if (cmd === 'runinfo') {
    if (a[0] === 'set') { if (!a[1] || !fs.existsSync(a[1])) throw new Error('runinfo set <file.json>'); s.runinfo = { ...(s.runinfo || {}), ...JSON.parse(fs.readFileSync(a[1], 'utf8')) }; save(s); return 'runinfo saved' }
    return JSON.stringify(s.runinfo || {})
  }
  if (cmd === 'audit' && a[0] === 'done') {
    s.audit = { at: now(), commit: (run1('git', ['-C', path.dirname(dir()), 'rev-parse', 'HEAD']).trim() || null) }
    save(s)
    return `audit recorded at commit ${s.audit.commit}`
  }
  if (cmd === 'audit' && a[0] === 'check') {
    // the fix stage starts only on the code the audit tested: same commit, nothing changed since
    if (!s.audit) throw new Error('no audit has finished in this project — run the audit first (the workflow with no stage)')
    const root = path.dirname(dir()), head = run1('git', ['-C', root, 'rev-parse', 'HEAD']).trim()
    const dirty = run1('git', ['-C', root, 'status', '--porcelain', '--', '.', ':!.pipeline']).trim()
    // a fix stage that stopped part-way continues on its own commits: the audited commit is still under them
    const resumed = s.runinfo?.stage === 'fix' && spawnSync('git', ['-C', root, 'merge-base', '--is-ancestor', s.audit.commit, head], { timeout: 30000 }).status === 0
    if (head !== s.audit.commit && !resumed) throw new Error(`the code changed since the audit (audit at ${s.audit.commit.slice(0, 7)}, now ${head.slice(0, 7)}): its findings and screenshots no longer describe this code — run the audit again`)
    if (dirty) throw new Error(`uncommitted changes since the audit — commit or stash them first:\n${dirty}`)
    return JSON.stringify({ ...(s.runinfo || {}), auditCommit: s.audit.commit, auditAt: s.audit.at })
  }
  if (cmd === 'audit-report') {
    // a file, not arguments: the scenarios are several lines of markdown, which a shell argument mangles
    const m = a[0] && fs.existsSync(a[0]) ? JSON.parse(fs.readFileSync(a[0], 'utf8')) : {}
    if (!m.devices || !m.scenarios) throw new Error('audit-report <file.json> — {"devices": "<the devices used>", "scenarios": "<what was tested, markdown lines>"}')
    s.reportMeta = { devices: m.devices, scenarios: m.scenarios, at: s.reportMeta?.at || now() }
    save(s)
    return `audit report: ${path.join(dir(), 'AUDIT_REPORT.md')}`
  }
  if (cmd === 'compare') {
    const [b0, a0] = a, bi = a.indexOf('--before-root')
    if (!b0 || !a0 || !fs.existsSync(b0) || !fs.existsSync(a0)) throw new Error('compare <before.json> <after.json> [--before-root <the checkout the before report ran in>] — two reports of the same flutter test command, before and after your change')
    // the planner runs the "before" suite once per round in the main checkout; each lane runs "after" in its own worktree
    // of the same commit — each report's paths are read relative to where it ran, so the same test has the same key
    const real = (d) => { try { return fs.realpathSync.native(d) } catch { return path.resolve(d) } }, root = real(process.cwd()), broot = bi >= 0 ? real(a[bi + 1]) : root
    const bad = regressions(parseJsonReport(fs.readFileSync(b0, 'utf8'), broot), parseJsonReport(fs.readFileSync(a0, 'utf8'), root))
    if (bad.length) throw new Error(`REGRESSIONS (${bad.length}) — passed before your change, not now:\n${bad.join('\n')}`)
    return 'no regression: every test that passed before your change still passes'
  }
  if (cmd === 'testcases') { const i = a.indexOf('--root'); return testcasesCmd(s, i >= 0 ? path.resolve(a[i + 1]) : path.dirname(dir())) }
  if (cmd === 'results') return resultsCmd(s, a)
  if (cmd === 'timing') {
    const [ev, ...rest] = a
    const note = rest.join(' ')
    const tl = (s.timing ||= [])
    const last = tl[tl.length - 1]
    if (!ev) return timingSummary(s).text
    if (ev === 'start') {
      if (!note) throw new Error('timing start <stage>')
      const open = last && last.event !== 'end'
      if (open && (last.event === 'pause' || last.event === 'stop')) tl.push({ event: 'resume', at: now(), note })
      else if (open) {
        const since = lastActivity(s)
        if (since && mins(since, now()) > INTERRUPT_MIN) tl.push({ event: 'interrupted', at: now(), since, minutes: mins(since, now()), note })
        else return `already running (${note} continues the same run)` // e.g. the contract step right after the design import
      } else tl.push({ event: 'start', at: now(), note })
    } else if (ev === 'pause') {
      if (!note) throw new Error('timing pause <reason>')
      tl.push({ event: 'pause', at: now(), note })
    } else if (ev === 'end') {
      tl.push({ event: 'end', at: now(), note })
    } else if (ev === 'stop') {
      tl.push({ event: 'stop', at: now(), note: note || 'by the user' })
    } else throw new Error('timing start <stage> | timing pause <reason> | timing stop [note] | timing end [note] | timing')
    save(s)
    return timingSummary(s).text
  }
  if (cmd === 'log') {
    const [ph, ...text] = a
    if (!ph || !text.length) throw new Error('log <phase> <text...>')
    s.log = [...(s.log || []), { phase: ph, text: text.join(' '), at: now() }].slice(-200)
    // per-phase first/last activity, kept in full (the log above keeps only the last 200 lines)
    const sp = ((s.spans ||= {})[ph] ||= { first: now() })
    sp.last = now()
    // time spent: the gap since the previous activity line belongs to that line's phase
    if (s.lastLog && s.spans[s.lastLog.phase]) { const gap = mins(s.lastLog.at, now()); if (gap <= INTERRUPT_MIN) s.spans[s.lastLog.phase].busy = (s.spans[s.lastLog.phase].busy || 0) + gap }
    s.lastLog = { phase: ph, at: now() }
    save(s)
    return 'ok'
  }
  if (cmd === 'report') {
    const [k, ...text] = a
    if (!['cleanup', 'run'].includes(k) || !text.length) throw new Error('report <cleanup|run> <text...>')
    ;(s.reports ||= {})[k] = { text: text.join(' '), at: now() }
    save(s)
    return `report ${k} saved`
  }
  if (cmd === 'affected') return affected(s, a)
  if (cmd === 'handoff') {
    const [ph, ...text] = a
    if (!ph || !text.length) throw new Error('handoff <phase> <text...>')
    s.handoffs.push({ phase: ph, text: text.join(' '), at: now() })
    save(s)
    return 'ok'
  }
  if (cmd === 'brief') {
    // The briefing builder: what the next agent needs, generated from state, not from chat history.
    const open = s.findings.filter((f) => f.status === 'open')
    const who = a.filter((x) => OWNERS.includes(x))
    const line = (f) => `- ${f.id} [${f.severity}]${f.owner ? ` @${f.owner}` : ''} (${f.feature}) ${cap(f.text, 800)}`
    // With a lane, the brief is that fixer's inbox: its own findings to fix, everyone else's to leave alone.
    const isMine = (f) => who.includes(f.owner)
    const pend = open.filter((f) => f.pending)
    // the fix stage fixes what the report lists: seen on a device, or proven by a size test; a problem filed for a platform
    // that never ran and proven by no size test is not in the report
    const ranNow = ranOn(s)
    const live = open.filter((f) => !f.pending && toFix(s, f, ranNow))
    const mine = who.length ? live.filter(isMine) : live
    const others = who.length ? live.filter((f) => !isMine(f)) : []
    return [
      `# Briefing${a[0] ? ` for ${a.join(' ')}` : ''}`,
      'The app is the spec: its tree is .pipeline/TREE.md (nodes N1…, how to reach each, where it is built)',
      '## Nodes',
      ...s.features.map((f) => `- ${f.id} [${f.status}] ${f.title}`),
      ...(s.groups ? ['## Branches', ...Object.entries(s.groups).map(([g, ids]) => `- ${g}: ${ids.join(', ')}`)] : []),
      `## ${who.length ? `Your inbox (${who.join(' ')})` : 'Open findings — every problem the audit report lists, critical, major and minor, and what the fix stage found'} (${mine.length}) — fix every one`,
      ...mine.map(line),
      ...(others.length ? [`## Open findings routed to other agents (${others.length}) — do NOT fix these`, ...others.map(line)] : []),
      ...(pend.length ? [`## Fixed, awaiting a device test (${pend.length}) — do NOT fix again; resolved only on a simulator or emulator of its platform (resolve --on <device>) when its test passes or its steps are redone there`, ...pend.map((f) => `${line(f)} [${f.os}] — check: ${f.pending}`)] : []),
      ...(open.some((f) => !runIssue(f) && proposal(f)) ? ['## Proposals — product decisions left to the user, never fixed', ...open.filter((f) => !runIssue(f) && proposal(f)).map(line)] : []),
      '## Last handoffs',
      ...s.handoffs.slice(-3).map((h) => `- [${h.phase}] ${cap(h.text)}`),
    ].join('\n')
  }
  if (cmd === 'status') {
    const count = (xs, k, v) => xs.filter((x) => x[k] === v).length
    return JSON.stringify({
      features: s.features.length,
      passing: count(s.features, 'status', 'passing'),
      blocked: count(s.features, 'status', 'blocked'),
      openFindings: count(s.findings, 'status', 'open'),
      // every problem the report lists, minor included; a fix awaiting its device check still blocks (in no fixer's inbox)
      blocking: s.findings.filter((f) => toFix(s, f)).length,
      pendingDevice: s.findings.filter((f) => f.status === 'open' && f.pending).length,
      handoffs: s.handoffs.length,
    })
  }
  throw new Error(`unknown command: ${[cmd, ...a].join(' ')}`)
}

function selftest() {
  // the self-test's shell commands run in bash on every OS — the plugin runs under Git Bash on Windows; cmd.exe would keep
  // single quotes as part of an argument (`git branch --list 'qa-r*'`) and has no `for … & done`
  const sh = (c, o = {}) => execSync(c, { shell: 'bash', ...o })
  // project paths in the lock tests are /p/…; on Windows they resolve to <drive>:\p\…, spelled back here so one expected
  // message holds on every OS
  const unwin = (s) => String(s).replace(/[A-Za-z]:\\p((?:\\[\w.-]+)*)/g, (m, r) => `/p${r.replace(/\\/g, '/')}`)
  const runP = (args) => { try { return unwin(run(args)) } catch (e) { e.message = unwin(e.message); throw e } }
  process.env.PIPELINE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'pipe-'))
  assert.equal(run(['init', 'PRD.md']), 'ok: new run')
  assert.match(run(['init', 'PRD.md']), /^reset: the previous attempt stopped before its baseline commit, so it left nothing to keep — not continued; cleared \d+ leftover file\/worktree\/branch; starting fresh$/, 'no baseline recorded (an early stop, or an older plugin version) — never trusted, always cleared')

  // init, in the order setup really runs it: init → switch to the audit branch → baseline commit → `baseline` → work → the
  // run dies → init again. Continued only when the app's code is unchanged; otherwise cleared, keeping the locks
  {
    const save0 = process.env.PIPELINE_DIR
    const pi = fs.mkdtempSync(path.join(os.tmpdir(), 'init-'))
    const gi = (c) => sh(c, { cwd: pi, stdio: 'ignore' })
    const ci = (m) => gi(`git add -A && git -c user.email=t@t -c user.name=t commit -q --allow-empty -m "${m}"`)
    const put = (f, x) => { fs.mkdirSync(path.dirname(path.join(pi, f)), { recursive: true }); fs.writeFileSync(path.join(pi, f), x) }
    process.env.PIPELINE_DIR = path.join(pi, '.pipeline')
    gi('git init -q -b main'); put('.gitignore', '.pipeline/\n'); put('lib/a.dart', 'x'); put('pubspec.yaml', 'name: a'); ci('app')
    assert.equal(run(['init']), 'ok: new run')
    assert.match(run(['init']), /^reset: the previous attempt stopped before its baseline commit, so it left nothing to keep/)
    gi('git switch -q -c app-auditor-and-tester'); put('pubspec.yaml', 'name: a\ndev: integration_test'); put('test/app_auditor_and_tester/fits_screen.dart', 't'); ci('app-auditor-and-tester: baseline')
    assert.throws(() => run(['baseline', 'nope']), /baseline <commit>/)
    assert.match(run(['baseline', 'HEAD']), /^baseline recorded: [0-9a-f]{7}$/)
    run(['finding', 'add', 'N1', 'minor', '--kind', 'other', '--os', 'both', 'left over from a dead run'])
    put('integration_test/app_auditor_and_tester/a_flow_test.dart', 'f'); ci('app-auditor-and-tester: tests a') // a writer got this far
    gi(`git worktree add -q "${pi}.worktrees/r1" -b qa-r1-1`); gi('git branch qa-r1-2') // qa-r1-2: no worktree here — another app's, say
    put('pubspec.lock', 'regenerated by pub get'); put('.pipeline/RUN.lock', '{"pid":1}')
    assert.match(run(['init']), /^continuing: a previous unfinished attempt — the app's code is unchanged since its baseline [0-9a-f]{7}, so its work is kept \(1 finding\(s\)/, 'only plugin folders and generated files changed since the baseline: continue')
    assert.equal(load().findings.length, 1); assert.ok(fs.existsSync(`${pi}.worktrees/r1`), 'continuing touches nothing')

    put('lib/a.dart', 'changed by the user')
    assert.match(run(['init']), /^reset: the app's code changed since the previous attempt's baseline [0-9a-f]{7}: lib\/a\.dart — not continued/, 'an uncommitted change to the app counts, and is named')
    assert.equal(load().findings.length, 0, 'a stale attempt is cleared')
    assert.ok(!fs.existsSync(`${pi}.worktrees/r1`) && !sh("git branch --list 'qa-r1-1'", { cwd: pi, encoding: 'utf8' }).trim(), 'its worktree and the plugin branch checked out in it are removed')
    assert.ok(sh("git branch --list 'qa-r1-2'", { cwd: pi, encoding: 'utf8' }).trim(), 'a plugin-named branch with no worktree of this project (another app in the same repository) is left alone')
    assert.ok(sh('git branch --list app-auditor-and-tester', { cwd: pi, encoding: 'utf8' }).trim(), 'the audit branch is never touched')
    assert.ok(fs.existsSync(path.join(pi, '.pipeline/RUN.lock')), 'the run lock setup just took survives the reset')

    ci('the user commits'); run(['baseline', 'HEAD']); run(['audit', 'done']); put('.pipeline/AUDIT_REPORT.md', '# the finished report')
    assert.match(run(['init']), /^reset: a previous audit already finished here \(commit [0-9a-f]{7}\); its report is kept as \.pipeline\/AUDIT_REPORT\.previous\.md/)
    assert.equal(fs.readFileSync(path.join(pi, '.pipeline/AUDIT_REPORT.previous.md'), 'utf8'), '# the finished report', 'a report the project manager may already have is kept')
    run(['baseline', 'HEAD']); gi('git -c user.email=t@t -c user.name=t commit -q --amend --allow-empty -m rewritten')
    const gone = load().baseline; gi(`git reflog expire --expire=now --all && git gc -q --prune=now`)
    assert.match(run(['init']), new RegExp(`^reset: the previous attempt's baseline commit ${gone.slice(0, 7)} no longer exists`))
    // the screen-size scope: an attempt is continued only with the same tablet choice
    run(['baseline', 'HEAD'])
    assert.match(run(['init', '--tablets', 'false']), /^continuing:/, 'the same scope (phones only): continued')
    assert.match(run(['init', '--tablets', 'true']), /^reset: the previous attempt tested phones only, this run tests tablet sizes too — not continued/, 'a phones-only attempt is never continued as a tablet run')
    assert.equal(load().scope.tablets, true); run(['baseline', 'HEAD'])
    assert.match(run(['init', '--tablets', 'false']), /^reset: the previous attempt tested tablet sizes too, this run tests phones only/)
    assert.throws(() => run(['init', '--tablets', 'yes']), /init --tablets true\|false/)
    process.env.PIPELINE_DIR = save0
  }

  run(['feature', 'N1', 'failing', 'bill', '100', 'totals'])
  const id = run(['finding', 'add', 'N1', 'major', '--kind', 'layout', '--os', 'both', '--impact', 'the user sees part of the screen cut off', 'rounding', 'wrong'])
  assert.equal(id, 'X1')
  assert.match(run(['brief', 'build']), /X1 \[major\] \(N1\) rounding wrong/) // findings reach the next agent
  run(['finding', 'fixed', 'X1', '--cause', 'lib/a.dart:3 — the rounding used floor here', '--change', 'lib/a.dart:3 — rounding changed to half-up', '--test', 'N1 total rounds half-up']); assert.throws(() => run(['finding', 'resolve', 'X1', 'fixed']), /resolved only once a simulator or emulator confirms it/, 'a widget test alone never resolves a fix')
  run(['finding', 'resolve', 'X1', '--on', 'ios-17', 'N1 flow passes on the iPhone 17'])
  assert.match(run(['brief']), /Open findings[^\n]*\(0\)/)
  run(['feature', 'N1', 'passing'])
  run(['handoff', 'audit', 'all good'])
  assert.deepEqual(JSON.parse(run(['status'])), { features: 1, passing: 1, blocked: 0, openFindings: 0, blocking: 0, pendingDevice: 0, handoffs: 1 })
  run(['log', 'build', 'running', 'xcodebuild', 'test'])
  const md = fs.readFileSync(path.join(dir(), 'PROGRESS.md'), 'utf8')
  assert.match(md, /\*\*build\*\* — running xcodebuild test/) // live activity reaches the human view
  assert.match(md, /1\/1 passing/)
  process.env.APP_FACTORY_HOLDER = String(process.pid) // this Claude Code session — set, so the test does not depend on running under claude
  assert.equal(run(['claim']), 'claimed')
  assert.match(run(['claim']), /claimed — taken over from a run \(Claude Code process \d+, this session/) // an earlier run in this session ended without releasing
  process.env.APP_FACTORY_HOLDER = String(process.ppid) // another, live Claude Code session
  assert.throws(() => run(['claim']), /another run holds/) // a run of another session is never overridden…
  assert.throws(() => run(['release']), /held by another Claude Code session/) // …nor released by it
  process.env.APP_FACTORY_HOLDER = String(process.pid) // back to this session, which holds it
  run(['release'])
  delete process.env.APP_FACTORY_HOLDER
  assert.equal(run(['claim']), 'claimed')
  assert.throws(() => run(['feature', 'N1', 'done']), /failing\|passing/)
  assert.throws(() => run(['finding', 'add', 'N1', 'huge', 'x']), /critical\|major\|minor/)
  // 20 processes writing at once: none may be lost, finding ids must be unique
  const me = process.argv[1]
  sh(`for i in $(seq 1 20); do node "${me}" finding add N1 major --kind layout --os both --impact "the user sees part of the screen cut off" "parallel $i" & done; wait`, { env: process.env })
  const ids = JSON.parse(fs.readFileSync(file(), 'utf8')).findings.map((f) => f.id)
  assert.equal(ids.length, 21)
  assert.equal(new Set(ids).size, 21)
  assert.equal(JSON.parse(run(['status'])).blocking, 20)

  // lanes and inboxes: each fixer sees its own lane's findings to fix and the others' marked "do NOT fix"
  const xu = run(['finding', 'add', 'N1', 'major', '--kind', 'layout', '--os', 'both', '--impact', 'the user sees part of the screen cut off', 'button', 'clipped']); run(['finding', 'route', xu, 'lane1'])
  const xl = run(['finding', 'add', 'N1', 'critical', '--kind', 'layout', '--os', 'both', '--impact', 'the user sees part of the screen cut off', 'total', 'wrong']); run(['finding', 'route', xl, 'lane2'])
  const bu = run(['brief', 'test', 'lane1'])
  assert.match(bu.split('do NOT fix')[0], new RegExp(`${xu} \\[major\\] @lane1`))
  assert.match(bu.split('do NOT fix')[1], new RegExp(`${xl} \\[critical\\] @lane2`))
  assert.doesNotMatch(bu.split('do NOT fix')[0], /parallel 1\b/) // unrouted: in no lane's inbox
  assert.equal(JSON.parse(run(['status'])).blocking, 22)
  // pending: fixed but only a device test can prove it — still blocking, out of every fixer's inbox
  const xp = run(['finding', 'add', 'N1', 'major', '--kind', 'layout', '--os', 'both', '--impact', 'the user sees part of the screen cut off', 'only', 'on', 'device']); run(['finding', 'route', xp, 'lane2'])
  const s0 = JSON.parse(run(['status']))
  run(['finding', 'fixed', xp, '--cause', 'lib/a.dart:3 — the rounding used floor here', '--change', 'lib/a.dart:3 — rounding changed to half-up', '--test', 'checkout N1 N2'])
  assert.match(run(['finding', 'pending', xp, 'checkout N1 N2']), /next test round runs "checkout N1 N2"/)
  const s1 = JSON.parse(run(['status']))
  assert.equal(s1.blocking, s0.blocking); assert.doesNotMatch(run(['brief', 'test', 'lane2']).split('do NOT fix')[0].split('awaiting a device test')[0], new RegExp(`${xp} `)); assert.equal(s1.pendingDevice, 1)
  const bl = run(['brief', 'test', 'lane2'])
  assert.doesNotMatch(bl.split('awaiting a device test')[0], new RegExp(`${xp} `)) // not in the inbox…
  assert.match(bl.split('awaiting a device test')[1], new RegExp(`${xp} .* \\[both\\] — check: checkout N1 N2`)) // …listed apart
  run(['finding', 'resolve', xp, '--on', 'android', 'checkout N1 N2 passes on the emulator'])
  assert.equal(JSON.parse(run(['status'])).pendingDevice, 0)
  run(['finding', 'route', xl, 'lane3'])
  assert.match(run(['brief', 'test', 'lane3']).split('do NOT fix')[0], new RegExp(`${xl} \\[critical\\] @lane3`))
  assert.throws(() => run(['finding', 'route', xl, 'backend']), /lane1\|lane2\|lane3/)

  // coverage: every node that is not blocked has a test named after it
  run(['feature', 'N2', 'failing', 'second'])
  run(['feature', 'N12', 'failing', 'twelfth'])
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cov-'))
  fs.mkdirSync(path.join(root, 'test/app_auditor_and_tester'), { recursive: true })
  fs.writeFileSync(path.join(root, 'test/app_auditor_and_tester/calc_test.dart'), "test('N1 total', () {}); test('N120 other', () {}); // N2 in a comment does not count\ntestWidgets('N12 device-only', (t) async {}, skip: true);")
  fs.mkdirSync(path.join(root, 'lib'))
  fs.writeFileSync(path.join(root, 'lib/x.dart'), '// N2 mentioned outside a test folder does not count')
  fs.mkdirSync(path.join(root, 'test/domain'), { recursive: true }); fs.writeFileSync(path.join(root, 'test/domain/own_test.dart'), "test('N2 the app\\'s own test', () {});") // not this plugin's test
  assert.throws(() => run(['coverage', '--root', root]), /NOT COVERED: N2, N12$/m) // N120 is not N12; a comment, a skipped test, lib/ and the app's own tests do not count
  fs.writeFileSync(path.join(root, 'test/app_auditor_and_tester/b_test.dart'), "testWidgets('N2 shows it', (t) async {});")
  fs.mkdirSync(path.join(root, 'integration_test/app_auditor_and_tester'), { recursive: true }); fs.writeFileSync(path.join(root, 'integration_test/app_auditor_and_tester/x_flow_test.dart'), "testWidgets('x flow N12', (t) async {});")
  assert.match(run(['coverage', '--root', root]), /3\/3 nodes covered/)
  // a blocked criterion (key not provided) needs no test, never counts as blocking, and shows in PROGRESS.md
  assert.throws(() => run(['feature', 'N2', 'blocked']), /blocked <reason/)
  fs.rmSync(path.join(root, 'test/app_auditor_and_tester/b_test.dart')); fs.rmSync(path.join(root, 'integration_test'), { recursive: true })
  assert.throws(() => run(['coverage', '--root', root]), /NOT COVERED: N2, N12/)
  run(['feature', 'N2', 'blocked', 'needs', 'MAPS_API_KEY'])
  run(['feature', 'N12', 'blocked', 'needs', 'store', 'product', 'ids'])
  assert.match(run(['coverage', '--root', root]), /1\/1 nodes covered \(2 blocked, not tested\)/)
  assert.match(fs.readFileSync(path.join(dir(), 'PROGRESS.md'), 'utf8'), /🚫 N2 second — BLOCKED: needs MAPS_API_KEY/)
  run(['feature', 'N12', 'failing']) // the key arrived: back to normal
  assert.equal(JSON.parse(run(['status'])).blocked, 1)
  fs.writeFileSync(path.join(root, 'test/app_auditor_and_tester/b_test.dart'), "testWidgets('N2 shows it', (t) async {});")
  const xb = run(['finding', 'add', 'N1', 'major', '--kind', 'layout', '--os', 'both', '--impact', 'the user sees part of the screen cut off', 'tap', 'opens', 'Apple', 'viewer'])
  const before = JSON.parse(run(['status'])).blocking
  assert.match(run(['finding', 'block', xb, 'MKLookAroundViewController has no public API to stop it']), /not blocking/)
  assert.equal(JSON.parse(run(['status'])).blocking, before - 1)
  assert.throws(() => run(['finding', 'block', xb]), /finding block <Xn> <reason/)
  run(['report', 'run', 'Run measured: 3 agents'])
  const rmd = fs.readFileSync(path.join(dir(), 'PROGRESS.md'), 'utf8')
  assert.match(rmd, /## Blocked findings[\s\S]*MKLookAroundViewController/)
  assert.match(rmd, /## Run report \(measured from the agents' transcripts\)[^\n]*\nRun measured: 3 agents/)
  assert.throws(() => run(['report', 'notes', 'x']), /report <cleanup\|run>/)

  // scope: a change outside the allowed globs is reported, one inside is not
  sh('git init -q && git -c user.email=a@b -c user.name=t commit -q --allow-empty -m base && mkdir -p lib/ui lib/domain && echo a > lib/ui/v.dart', { cwd: root })
  const cwd = process.cwd()
  process.chdir(root)
  try {
    assert.match(run(['scope', 'HEAD', 'lib/ui/**', 'test/**', 'lib/x.dart']), /in scope: 5 changed/)
    fs.writeFileSync('lib/domain/rule.dart', 'x')
    assert.throws(() => run(['scope', 'HEAD', 'lib/ui/**']), /OUT OF SCOPE \(\d\): .*lib\/domain\/rule\.dart/)
    // a branch is checked before merging: only its committed files count
    const g = 'git -c user.email=a@b -c user.name=t'
    sh(`git add -A && ${g} commit -qm base2 && git checkout -qb qa && echo b > lib/ui/v.dart && ${g} commit -qam ui && git checkout -q -`)
    const base2 = sh('git rev-parse HEAD', { encoding: 'utf8' }).trim()
    assert.match(run(['scope', `${base2}..qa`, 'lib/ui/**']), /in scope: 1 changed/)
    assert.throws(() => run(['scope', `${base2}..qa`, 'lib/domain/**']), /OUT OF SCOPE \(1\): lib\/ui\/v\.dart/)
  } finally {
    process.chdir(cwd)
  }

  // stray: only the allowlist may be added after the baseline; the user's earlier files never count
  const pj = fs.mkdtempSync(path.join(os.tmpdir(), 'stray-'))
  const gg = (c) => sh(c, { cwd: pj, stdio: 'ignore' })
  const put0 = (f, t = 'x') => { fs.mkdirSync(path.dirname(path.join(pj, f)), { recursive: true }); fs.writeFileSync(path.join(pj, f), t) }
  put0('notes-from-user.md'); put0('.gitignore', '.pipeline/\nbuild/\n')
  gg('git init -q && git add -A && git -c user.email=t@t -c user.name=t commit -qm "app-auditor-and-tester: baseline"')
  for (const f of ['lib/main.dart', 'integration_test/app_auditor_and_tester/home_flow_test.dart', 'test/app_auditor_and_tester/home_responsive_test.dart', 'build/x', '.pipeline/state.json']) put0(f)
  assert.match(run(['stray', '--root', pj]), /no stray files \(3 added since the baseline, all allowed\)/)
  put0('LOGIC.md'); put0('scratch/t.txt')
  assert.throws(() => run(['stray', '--root', pj]), /STRAY FILES \(2\).*LOGIC\.md.*scratch\/t\.txt/)

  // shard: largest file first, onto the lightest runner
  const it = 'integration_test/app_auditor_and_tester'
  put0(`${it}/a_flow_test.dart`, 'x'.repeat(900)); put0(`${it}/b_flow_test.dart`, 'x'.repeat(500)); put0(`${it}/c_flow_test.dart`, 'x'.repeat(400)); put0(`${it}/helpers.dart`, 'x'.repeat(9999)); put0('integration_test/app_own_test.dart', 'x'.repeat(5000))
  assert.deepEqual(JSON.parse(run(['shard', '2', '--root', pj])), [[`${it}/a_flow_test.dart`, `${it}/home_flow_test.dart`], [`${it}/b_flow_test.dart`, `${it}/c_flow_test.dart`]])
  // --name (the nodes a fix changed): only the files with one of those nodes — a file with nothing to run costs a build and an install on a device
  put0(`${it}/b_flow_test.dart`, "testWidgets('F2 Search N3 N4', (t) async {});"); put0(`${it}/c_flow_test.dart`, "testWidgets('F3 Settings N13', (t) async {});")
  assert.deepEqual(JSON.parse(run(['shard', '1', '--root', pj, '--name', '\\b(N3|N9)\\b'])), [[`${it}/b_flow_test.dart`]], 'N3 is in b; N13 in c is not N3')
  assert.deepEqual(JSON.parse(run(['shard', '1', '--root', pj, '--name', '\\b(N9)\\b'])), [[]])

  // tree + affected: an existing app's tree registers nodes and branches; a changed file maps to the branches that list it
  const pa = fs.mkdtempSync(path.join(os.tmpdir(), 'aff-'))
  const ga = (c) => sh(c, { cwd: pa, stdio: 'ignore' })
  const put1 = (f, t) => { fs.mkdirSync(path.dirname(path.join(pa, f)), { recursive: true }); fs.writeFileSync(path.join(pa, f), t) }
  const ci = (m) => ga(`git add -A && git -c user.email=t@t -c user.name=t commit -qm "${m}"`)
  const treeDir = process.env.PIPELINE_DIR
  process.env.PIPELINE_DIR = path.join(pa, '.pipeline')
  ga('git init -q'); put1('.gitignore', '.pipeline/\n')
  for (const f of ['lib/main.dart', 'lib/home.dart', 'lib/items/list.dart', 'lib/items/detail.dart', 'lib/settings/page.dart', 'lib/common/card.dart']) put1(f, 'x')
  ci('app-auditor-and-tester: baseline')
  run(['init'])
  const nd = (id, title, kind, parent, how, file, extra = {}) => ({ id, title, kind, parent, how, widget: `lib/${file}.dart:3 W`, ...extra })
  const tree = { app: 'demo', nodes: [nd('N1', 'Home', 'screen', null, 'app launch', 'home'), nd('N2', 'Items', 'tab', 'N1', 'tap the Items tab', 'items/list'),
    nd('N3', 'Item detail', 'screen', 'N2', 'tap a row', 'items/detail'), nd('N4', 'Settings', 'tab', 'N1', 'tap the Settings tab', 'settings/page'),
    nd('N5', 'Delete item?', 'dialog', 'N3', 'tap the trash icon', 'items/detail'), nd('N6', 'Sign in', 'screen', 'N4', 'tap Account', 'settings/page', { needs: ['a login account'] })],
  branches: [{ name: 'home', nodes: ['N1'], files: ['lib/home.dart'] }, { name: 'items', nodes: ['N2', 'N3', 'N5'], files: ['lib/items/list.dart', 'lib/items/detail.dart', 'lib/common/card.dart'] },
    { name: 'settings', nodes: ['N4', 'N6'], files: ['lib/settings/page.dart', 'lib/common/card.dart'] }], shared: ['lib/main.dart'] }
  const tf = path.join(pa, '..', `tree-${process.pid}.json`)
  fs.writeFileSync(tf, JSON.stringify({ ...tree, nodes: [...tree.nodes, nd('N3', 'dup', 'popup', 'N9', '', 'nope')], branches: [...tree.branches, { name: 'Bad Name', nodes: ['N2'], files: ['lib/missing.dart'] }] }))
  const terr = (() => { try { run(['tree', tf]) } catch (e) { return e.message } })()
  for (const m of [/N3: id must be N1, N2, … and unique/, /kind "popup"/, /parent N9 is not a node/, /branch "Bad Name"/, /N2 is in branches items and Bad Name/, /file lib\/missing\.dart/, /N3: no "how"/]) assert.match(terr, m)
  fs.writeFileSync(tf, JSON.stringify(tree))
  assert.match(run(['tree', tf]), /6 nodes in 3 branches, 1 shared file\(s\); blocked \(never tested\): N6 needs a login account/)
  fs.rmSync(tf)
  const treeText = () => fs.readFileSync(path.join(pa, '.pipeline/TREE.md'), 'utf8')
  assert.match(treeText(), /^- ❌ \*\*N1 Home\*\* \(screen\) — app launch · lib\/home\.dart:3 W · \[home\] · not visited yet$/m)
  assert.match(treeText(), /^      - ❌ \*\*N5 Delete item\?\*\* \(dialog\) — tap the trash icon/m) // N1 → N2 → N3 → N5: three levels in
  assert.match(treeText(), /^    - 🚫 \*\*N6 Sign in\*\*.*BLOCKED: a login account$/m)
  assert.match(run(['node', 'add', 'N3', 'sheet', 'Share', '--', 'tap', 'the', 'share', 'icon']), /N7 added under N3 in branch items/)
  run(['node', 'seen', 'N1', '.pipeline/screenshots/N1.png']); run(['node', 'missed', 'N4', 'no', 'Settings', 'tab', 'on', 'screen'])
  assert.match(treeText(), /N1 Home.*seen \(\.pipeline\/screenshots\/N1\.png\)/); assert.match(treeText(), /N4 Settings.*NOT REACHED: no Settings tab on screen/)
  assert.throws(() => run(['node', 'add', 'N99', 'screen', 'X', '--', 'y']), /node add <parentId>/)
  const head = sh('git rev-parse HEAD', { cwd: pa, encoding: 'utf8' }).trim()
  const aff = () => JSON.parse(run(['affected', head, '--root', pa]))
  put1('lib/items/detail.dart', 'x2')
  assert.deepEqual(aff().nodes, ['N2', 'N3', 'N5', 'N7']); assert.equal(aff().name, '\\b(N2|N3|N5|N7)\\b')
  ga('git checkout -q -- .'); put1('lib/common/card.dart', 'x2') // used by two branches: both, without the blocked N6
  assert.deepEqual(aff().nodes, ['N2', 'N3', 'N4', 'N5', 'N7'])
  ga('git checkout -q -- .'); put1('integration_test/app_auditor_and_tester/settings_flow_test.dart', 't') // a branch's own test file
  assert.deepEqual(aff().nodes, ['N4'])
  fs.rmSync(path.join(pa, 'integration_test'), { recursive: true }); put1('lib/main.dart', 'x2') // a shared file: every node that is not blocked
  assert.deepEqual(aff().nodes, ['N1', 'N2', 'N3', 'N4', 'N5', 'N7'])
  ga('git checkout -q -- .'); put1('lib/new_helper.dart', 'x') // a file no branch lists: every node
  assert.equal(aff().nodes.length, 6)
  fs.rmSync(path.join(pa, 'lib/new_helper.dart'))
  assert.equal(aff().name, null)
  assert.deepEqual([...acIds("testWidgets('N12 fits', …); test('N120 x'); 'AN3' 'N4a' N5")], ['N12', 'N120', 'N5'])
  process.env.PIPELINE_DIR = treeDir

  // test cases + results + TESTCASES.md (in the tree project pa, whose .pipeline is still set up above)
  process.env.PIPELINE_DIR = path.join(pa, '.pipeline')
  assert.match(run(['testcases']), /test cases: 0 \(0 new\)/) // neither test folder exists yet
  put1('test/app_auditor_and_tester/items_responsive_test.dart', "void main() {\n  for (final c in phoneCases) {\n    testWidgets('N3 Item detail fits ${c.name}', (t) async {});\n  }\n  testWidgets(\"N5 Delete item? fits every size\", (t) async {}, skip: true);\n  testWidgets('N2 shows the user\\'s ' 'list', (t) async {});\n}\n")
  put1('integration_test/app_auditor_and_tester/items_flow_test.dart', "void main() { group('items', () { testWidgets(r'items flow N2 N3 N5', (t) async {}); }); }\n")
  put1('test/app_auditor_and_tester/fits_screen.dart', '// helper, no tests')
  assert.match(run(['testcases']), /test cases: 4 \(4 new\) — size matrix \(widget\) 2, device flow 1, fix reproduction \(widget\) 0, widget 1; skipped in the source \(device-only\): 1/)
  const reg = JSON.parse(fs.readFileSync(file(), 'utf8')).tests
  assert.deepEqual(Object.values(reg).map((t) => `${t.id}:${t.line}:${t.name}`), ["T1:3:N3 Item detail fits ${c.name}", 'T2:5:N5 Delete item? fits every size', "T3:6:N2 shows the user's list", 'T4:1:items flow N2 N3 N5'])
  // a JSON report as flutter test --file-reporter json:<file> writes it (structure from a real Flutter 3.38.5 run)
  const W = path.join(pa, 'test/app_auditor_and_tester/items_responsive_test.dart'), I = path.join(pa, 'integration_test/app_auditor_and_tester/items_flow_test.dart')
  const ev = (o) => JSON.stringify(o)
  const start = (id, name, line, f = W) => ev({ type: 'testStart', test: { id, name, suiteID: 0, line: 174, url: 'package:flutter_test/src/widget_tester.dart', root_line: line, root_url: `file://${f}` } })
  const done = (id, result, skipped = false) => ev({ type: 'testDone', testID: id, result, skipped, hidden: false })
  const jf = path.join(pa, 'w.json')
  fs.writeFileSync(jf, [ev({ type: 'suite', suite: { id: 0, path: W } }), ev({ type: 'testStart', test: { id: 1, name: `loading ${W}`, suiteID: 0, line: null, url: null } }), ev({ type: 'testDone', testID: 1, result: 'success', hidden: true }),
    start(2, 'N3 Item detail fits compact 320x568', 3), done(2, 'success'), start(3, 'N3 Item detail fits iPhone SE 375x667', 3), done(3, 'error'),
    start(4, 'N5 Delete item? fits every size', 5), done(4, 'success', true), start(5, "N2 shows the user's list", 6), done(5, 'success'),
    ev({ type: 'testStart', test: { id: 6, name: 'N9 the app\'s own test', suiteID: 0, line: 2, url: `file://${path.join(pa, 'test/own_test.dart')}` } }), done(6, 'success'), ev({ type: 'done', success: false })].join('\n'))
  assert.match(run(['results', jf, '--on', 'widget']), /widget: 5 result\(s\) — passed 3, failed 1, skipped 1, not finished 0$/)
  assert.throws(() => run(['results', path.join(pa, 'missing.json'), '--on', 'widget']), /no .*missing\.json — run flutter test with --file-reporter/)
  assert.throws(() => run(['results', jf, '--on', 'iphone']), /--on <widget\|ios-se/)
  fs.writeFileSync(jf, [ev({ type: 'suite', suite: { id: 0, path: I } }), ev({ type: 'testStart', test: { id: 9, name: 'items items flow N2 N3 N5', suiteID: 0, line: 1, url: `file://${I}` } })].join('\n')) // stopped mid-test
  assert.match(run(['results', jf, '--on', 'ios-se']), /not finished 1/)
  const tid = run(['finding', 'add', 'N3', 'major', '--kind', 'layout', '--os', 'both', '--impact', 'the user sees part of the screen cut off', '--test', 'N3 Item detail fits iPhone SE 375x667', 'R4 Item detail on iPhone SE: RenderFlex overflowed by 38 pixels'])
  assert.throws(() => run(['finding', 'pending', tid, 'items flow']), /record the cause and the fix first/)
  assert.throws(() => run(['finding', 'resolve', tid, 'passes']), /no recorded cause and fix/)
  assert.throws(() => run(['finding', 'fixed', tid, '--cause', 'the row', '--change', 'lib/items/detail.dart:52 — title wrapped in Expanded', '--test', 'x']), /--cause needs <file:line>/)
  run(['finding', 'fixed', tid, '--cause', 'lib/items/detail.dart:52 — a Row of a 200-pt price box and the title, no Expanded', '--change', 'lib/items/detail.dart:52 — the title wrapped in Expanded', '--test', 'N3 Item detail fits iPhone SE 375x667'])
  run(['finding', 'resolve', tid, '--on', 'ios-se', 'N3 Item detail fits iPhone SE 375x667: failed before the fix, passes now; items flow N2 N3 N5 passes on the iPhone SE'])
  const tc = () => fs.readFileSync(path.join(pa, '.pipeline/TESTCASES.md'), 'utf8')
  assert.match(tc(), /Test cases: 4 created \(size matrix 2 · device flow 1 · fix reproduction 0 · other 1\) · run 4 · all passing 2 · failing 1 · not run 0/)
  assert.match(tc(), /\| T1 \| N3 Item detail fits \$\{c\.name\} \| test\/app_auditor_and_tester\/items_responsive_test\.dart:3 \| size matrix \(widget\) \| N3 \| ❌ 1\/2 \| — \|.*\| X\d+ \|/)
  assert.match(tc(), /\| T2 \| N5 Delete item\? fits every size \(skipped: device-only\) \|[^\n]*\| ⏭ 0\/1 \|/)
  assert.match(tc(), /\| T4 \| items flow N2 N3 N5 \| integration_test\/app_auditor_and_tester\/items_flow_test\.dart:1 \| device flow \| N2 N3 N5 \| — \| ⏳ 0\/1 \|/)
  assert.doesNotMatch(tc(), /the app's own test/) // the app's own tests are not this plugin's test cases
  assert.match(tc(), new RegExp(`### ${tid} · major · iOS and Android · N3 Item detail · fixed\\n- \\*\\*Found by:\\*\\* T1 \`N3 Item detail fits \\$\\{c\\.name\\}\``))
  assert.match(tc(), /- \*\*Cause:\*\* lib\/items\/detail\.dart:52 — a Row of a 200-pt price box and the title, no Expanded\n- \*\*Fix:\*\* lib\/items\/detail\.dart:52 — the title wrapped in Expanded/)
  assert.match(tc(), /- \*\*Proof:\*\* `N3 Item detail fits iPhone SE 375x667` failed before the fix; N3 Item detail fits iPhone SE 375x667: failed before the fix, passes now/)
  // a re-run of one instance by name keeps the other instances' results; a file that does not compile fails its tests
  fs.writeFileSync(jf, [ev({ type: 'suite', suite: { id: 0, path: W } }), start(2, 'N3 Item detail fits iPhone SE 375x667', 3), done(2, 'success')].join('\n'))
  run(['results', jf, '--on', 'widget'])
  assert.match(tc(), /\| T1 \|[^\n]*\| ✅ 2\/2 \|/)
  fs.writeFileSync(jf, [ev({ type: 'suite', suite: { id: 0, path: W } }), ev({ type: 'testStart', test: { id: 1, name: `loading ${W}`, suiteID: 0, line: null, url: null } }), ev({ type: 'testDone', testID: 1, result: 'error', hidden: false })].join('\n'))
  assert.match(run(['results', jf, '--on', 'widget']), /files that did not load 1/)
  assert.match(tc(), /\| T1 \|[^\n]*\| ❌ 2\/3 \|/)
  // a test case is its file and name: a skipped N6 test inserted above N7 never takes over N7's results (seen in an audit)
  { const st = { tests: {} }, n7 = { name: 'N7 Import fits every size', file: 'test/app_auditor_and_tester/h_responsive_test.dart', line: 3, kind: 'size matrix (widget)', nodes: ['N7'], skip: false }
    register(st, n7, [n7]); st.tests.T1.results = { widget: { status: 'failed', runs: { [n7.name]: 'failed' } } }
    const n6 = { ...n7, name: 'N6 Video fits every size', nodes: ['N6'], skip: true }, moved = { ...n7, line: 9 }
    register(st, n6, [n6, moved]); register(st, moved, [n6, moved])
    assert.equal(st.tests.T1.line, 9, 'N7 moved with its results'); assert.equal(st.tests.T1.results.widget.status, 'failed')
    assert.equal(st.tests.T2.name, 'N6 Video fits every size'); assert.deepEqual(st.tests.T2.results, {}, 'N6 has no result of its own')
    assert.equal(kindOf('test/app_auditor_and_tester/h_responsive_test.dart', 'N13 search filters the channels'), 'widget', 'a behaviour test in a responsive file is no size matrix') }
  // two tests of one name, the first deleted: the survivor keeps its own results, never the deleted one's
  { const st = { tests: {} }, f = 'test/app_auditor_and_tester/h_responsive_test.dart', t3 = { name: 'N3 fits ${c.name}', file: f, line: 3, kind: 'size matrix (widget)', nodes: ['N3'], skip: false }, t10 = { ...t3, line: 10 }
    register(st, t3, [t3, t10]); register(st, t10, [t3, t10]); st.tests.T2.results = { widget: { status: 'passed', runs: { x: 'passed' } } }
    const t9 = { ...t3, line: 9 }; register(st, t9, [t9])
    assert.equal(st.tests.T2.line, 9, 'the nearest one of that name moved'); assert.equal(st.tests.T1.line, 3) }
  // --os is checked against the size cases the finding names: the findings of a real audit, as filed then
  const fa = (os, t) => run(['finding', 'add', 'N2', 'major', '--kind', 'layout', '--os', os, '--impact', 'the Continue button runs off the screen', t])
  assert.throws(() => fa('android', 'R4 Intro on iPhone SE landscape 667x375, text ×2: RenderFlex overflowed by 69 pixels'), /--os android does not match[^]*file --os ios/, 'X1: an iPhone-landscape problem is never Android')
  assert.throws(() => fa('android', 'R4/R7 Privacy Policy on compact 320x568 text x3: overflowed by 43 pixels. Every other case and text size passes.'), /Android sizes at text ×3 — no phone has that/, 'X43: an Android case at ×3 is no real phone')
  assert.throws(() => fa('android', 'R4 Import Playlist URL on compact 320x568, text x3 - the same title bar on N8 (x3)'), /no phone has that/, 'X12 as filed')
  assert.throws(() => fa('both', 'How to Add Playlist on iPhone SE landscape 667x375 x1: the step is outside the screen'), /--os both does not match[^]*file --os ios/, '"both" needs an Android case too')
  assert.throws(() => run(['finding', 'add', 'N2', 'major', '--kind', 'layout', '--impact', 'the Continue button runs off the screen', 'x']), /--os is required[^]*never the platform that happened to run|--os is required[^]*the platform of the size cases it fails on/)
  assert.equal(osMismatch('android', 'N9 on compact 320x568 text x2.0: overflowed by 80 pixels'), null)
  assert.equal(osMismatch('both', 'compact 320x568 x2 overflowed by 395 pixels; iPhone SE landscape 667x375 x1 outside'), null)
  assert.equal(osMismatch('ios', 'Premium offer on iPhone SE landscape 667x375, text ×1'), null)
  assert.equal(osMismatch('android', 'Unhandled exception in the device log (emulator-5554), as on an iPhone'), null, 'a device finding names no case: its device decides')
  // the case and text size each failure names (fits_screen.dart prints "<case> text ×<scale>:"), and which are the default
  const lab = caseLabels('N3 fails on:\niPhone SE 375x667 text ×3: overflow or layout error\ncompact 320x568 text ×2: InkWell is outside the screen\nAndroid 411x914 text ×1: "Save" is cut off')
  assert.deepEqual(lab, ['iPhone SE 375x667 text ×3', 'compact 320x568 text ×2', 'Android 411x914 text ×1'])
  assert.equal(atNormal(lab), true); assert.equal(atNormal(lab.slice(0, 2)), false, 'large text and the 320-wide phone are not the normal size')
  assert.equal(atNormal(['iPhone SE landscape 667x375 text ×1']), false, 'landscape is not an upright phone')
  // as agents write them: no colon, a plain x, ×2.0 — every one is read (the report's "normal phone" column was blank)
  assert.deepEqual(caseLabels('fails on iPhone SE 375x667 text ×3 and compact 320x568 text x2.0; Android 411x914, text x1'), ['iPhone SE 375x667 text ×3', 'compact 320x568 text ×2', 'Android 411x914 text ×1'])
  // an Android case listed with several text sizes is Android when one of them is a real one (×1, ×2)
  assert.equal(osMismatch('android', 'N4 on compact 320x568 x1, x2, x3: overflowed'), null); assert.equal(osMismatch('android', 'N4 on compact 320x568 text x2/x3: overflowed'), null)
  assert.match(osMismatch('android', 'N4 on compact 320x568 text x3; iPhone SE 375x667 text x1') || '', /file --os ios/)
  assert.equal(osMismatch('both', 'seen on the iPhone SE 375x667 simulator and on the emulator'), null, 'seen on devices: the devices decide')
  { const ev = (o) => JSON.stringify(o), rep2 = parseJsonReport([ev({ type: 'testStart', test: { id: 1, name: 'N3 fits every size', suiteID: 0, line: 3, url: 'file:///p/test/app_auditor_and_tester/x_responsive_test.dart' } }), ev({ type: 'print', testID: 1, message: 'compact 320x568 text ×2: overflow or layout error' }), ev({ type: 'testDone', testID: 1, result: 'failure', hidden: false })].join('\n'), '/p')
    assert.deepEqual(rep2[0].fails, ['compact 320x568 text ×2'], 'a failed test keeps the cases it failed on') }
  // template names match whole names only: "fits ${x}" is not "N5 Delete item? fits every size"
  assert.equal(nameRx('fits ${c.name}').test('N5 Delete item? fits every size'), false)
  assert.equal(nameRx('N3 fits ${c.name}').test('N3 fits iPhone SE 375x667'), true)
  // scanTests: escaped quotes, adjacent strings, raw strings, skip
  assert.deepEqual(scanTests([['t.dart', "test('a\\'s', () {});\ntest(r'raw $x', () {});\ntestWidgets('one ' \"two\", (t) async {}, skip: true);"]]).map((t) => [t.name, t.skip]), [["a's", false], ['raw $x', false], ['one two', true]])
  // a run in a test worktree records against the project's own test file
  const Iw = path.join(`${pa}.worktrees`, 'r2', 'integration_test/app_auditor_and_tester/items_flow_test.dart')
  fs.writeFileSync(jf, [ev({ type: 'testStart', test: { id: 3, name: 'items items flow N2 N3 N5', suiteID: 0, line: 1, url: `file://${Iw}` } }), ev({ type: 'testDone', testID: 3, result: 'success', skipped: false, hidden: false })].join('\n'))
  run(['results', jf, '--on', 'ios-se'])
  assert.match(tc(), /\| T4 \| items flow N2 N3 N5 \|[^\n]*\| ✅ 1\/1 \|/) // this pass replaces the earlier stopped run of the same test
  // a by-hand defect is proven by evidence instead of a test; both, or neither, is refused
  const hx = run(['finding', 'add', 'N2', 'major', '--kind', 'layout', '--os', 'ios', '--impact', 'the user sees part of the screen cut off', 'R13 Items on ios-se: the list moved 12 pt down'])
  assert.throws(() => run(['finding', 'fixed', hx, '--cause', 'lib/items/list.dart:20 — a padding of 12 added by X1', '--change', 'lib/items/list.dart:20 — the extra padding removed']), /exactly one proof/)
  run(['finding', 'fixed', hx, '--cause', 'lib/items/list.dart:20 — a padding of 12 added by X1', '--change', 'lib/items/list.dart:20 — the extra padding removed', '--evidence', '.pipeline/screenshots/consistency-N2-ios-se: no region left'])
  assert.throws(() => run(['finding', 'resolve', hx, '--on', 'android', 'no region left']), /is an iOS problem: confirm its fix on an iPhone simulator/, 'an iOS fix is never confirmed on the emulator')
  run(['finding', 'resolve', hx, '--on', 'ios-se', 'no region left on ios-se'])
  assert.match(tc(), /- \*\*Proof:\*\* by hand — \.pipeline\/screenshots\/consistency-N2-ios-se: no region left; no region left on ios-se/)
  // findings carry a kind; a critical or major one says what the user sees
  assert.throws(() => run(['finding', 'add', 'N3', 'major', 'no kind']), /--kind is required/)
  assert.throws(() => run(['finding', 'add', 'N3', 'major', '--kind', 'layout', '--os', 'both', 'no impact']), /needs --impact/)
  assert.throws(() => run(['finding', 'add', 'N3', 'major', '--kind', 'colours', '--impact', 'the user cannot read the price', 'x']), /--kind is required/)
  assert.throws(() => run(['finding', 'add', 'N3', 'major', '--kind', 'layout', '--impact', 'the user cannot read the price', 'x']), /--os is required: ios, android or both/, 'every finding says which platform it is on')
  assert.throws(() => run(['finding', 'add', 'N3', 'major', '--kind', 'layout', '--os', 'web', '--impact', 'the user cannot read the price', 'x']), /--os is required/)
  const rx = run(['finding', 'add', 'N2', 'critical', '--kind', 'crash', '--os', 'android', '--impact', 'the app closes when the user opens the item list offline', 'crash offline on Android. Evidence: .pipeline/screenshots/offline.png'])
  // reopen: a fix that a device run proves did not work goes back to the fixers, its old fix kept in the history
  run(['finding', 'fixed', rx, '--cause', 'lib/items/list.dart:9 — the network error was not caught', '--change', 'lib/items/list.dart:9 — the error is caught and a message shown', '--test', 'items flow N2 N3 N5'])
  run(['finding', 'pending', rx, 'items flow N2 N3 N5'])
  assert.match(run(['finding', 'reopen', rx, 'items flow still fails: the app closes']), /reopened/)
  const rf = JSON.parse(fs.readFileSync(file(), 'utf8')).findings.find((f) => f.id === rx)
  assert.ok(rf.status === 'open' && !rf.pending && !rf.fix && rf.reopened[0].fix.cause.includes('not caught'))
  // runinfo and the audit gate: the fix stage starts only on the audited code
  const rif = path.join(pa, 'ri.json'); fs.writeFileSync(rif, JSON.stringify({ baseline: 'analyze 0 issue(s); own tests 2 passed, 0 failed', iosBase: 'abc' }))
  run(['runinfo', 'set', rif]); fs.rmSync(rif)
  assert.throws(() => run(['audit', 'check']), /no audit has finished/)
  ga('git add -A && git -c user.email=t@t -c user.name=t commit -qm "tests"')
  assert.match(run(['audit', 'done']), /audit recorded at commit/)
  assert.equal(JSON.parse(run(['audit', 'check'])).iosBase, 'abc')
  put1('lib/home.dart', 'changed after the audit')
  assert.throws(() => run(['audit', 'check']), /uncommitted changes since the audit/)
  ga('git add -A && git -c user.email=t@t -c user.name=t commit -qm "a later change"')
  assert.throws(() => run(['audit', 'check']), /the code changed since the audit/)
  ga('git reset -q --hard HEAD~1')
  // stale lock files: a live git keeps a fresh index.lock, an old or ownerless one is removed
  const gc = path.join(pa, 'gitcommon'); fs.mkdirSync(path.join(gc, 'worktrees', 'r1'), { recursive: true })
  fs.writeFileSync(path.join(gc, 'index.lock'), ''); fs.writeFileSync(path.join(gc, 'worktrees', 'r1', 'index.lock'), '')
  assert.equal(staleGitLocks(gc, true).length, 0, 'a git that runs now may own a fresh lock')
  assert.equal(staleGitLocks(gc, true, Date.now() + 61000).length, 2, 'over 60 s old: stale even while some git runs')
  assert.equal(staleGitLocks(gc, false).length, 2, 'no git runs: every lock is stale')
  fs.rmSync(gc, { recursive: true })
  // the report: one document for a project manager — verdict, platforms, problems by category and platform, coverage, tests
  assert.throws(() => run(['audit-report']), /audit-report <file\.json>/)
  const rmf = path.join(pa, 'rm.json'); fs.writeFileSync(rmf, JSON.stringify({ devices: 'iPhone 17, iPhone SE, Android af-standard', scenarios: '- size matrix on 5 phones at text ×1/×2/×3\n- flow tests on 3 iPhones and Android' }))
  { const st = load(); st.ranOn = { ios: { device: 'S1', at: 't' }, android: { device: 'emulator-5554', at: 't' } }; save(st) } // the app ran on both
  run(['audit-report', rmf]); fs.rmSync(rmf)
  const ar = () => fs.readFileSync(path.join(pa, '.pipeline/AUDIT_REPORT.md'), 'utf8')
  assert.match(ar(), /^# App audit — demo\n\nAudit only: nothing in the app was changed\./)
  assert.match(ar(), /## 1\. Summary\n- \*\*Action needed:\*\* 1 critical problem in the app \(section 3\)\./, 'the report opens with a verdict; a fixed problem no longer counts as needing action')
  assert.match(ar(), /- \*\*Problems in the app:\*\* 3 — \*\*1 critical\*\*, \*\*2 major\*\*, 0 minor; 1 on iOS only, 1 on Android only, 1 on both\./)
  assert.match(ar(), /\| UI and layout \| 0 \| 2 \| 0 \| 2 \|\n\| Navigation and user flows \| 0 \| 0 \| 0 \| 0 \|\n\| Data, network and backend \| 0 \| 0 \| 0 \| 0 \|\n\| Stability \| 1 \| 0 \| 0 \| 1 \|/, 'every category is listed, also those with no problem')
  assert.match(ar(), new RegExp(`\\| ${rx} \\| critical \\| Stability \\| Android \\| by hand on a device \\| Items \\(N2\\) \\| the app closes when the user opens the item list offline \\| \\.pipeline/screenshots/offline\\.png \\|`))
  assert.match(ar(), /### 4\.1 UI and layout\n_How screens look and fit[^\n]*_\n\n- \*\*X\d+\*\* · major · /)
  assert.match(ar(), /### 4\.3 Data, network and backend\n_[^\n]*the server and its code were not audited\._\n\nNo problem found\./, 'an empty category says so, and the backend section says what it does not cover')
  assert.match(ar(), /- \*\*Platforms:\*\* iOS — not recorded yet; Android — not recorded yet\./)
  // test-run issues and decisions are listed apart and never counted as problems in the app
  run(['finding', 'add', '-', 'major', '--kind', 'test', '--os', 'both', '--impact', 'some test results of this run are missing from the report', 'qa-r1-2 not merged: conflict'])
  run(['finding', 'add', '-', 'minor', '--kind', 'other', '--os', 'both', 'DECIDED: kept the app\'s date format'])
  assert.match(ar(), /- \*\*Problems in the app:\*\* 3 — [^\n]* Test-run notes, not problems in the app: 2 \(section 9\)\./)
  assert.match(ar(), /## 9\. Test-run notes \(not problems in the app\)\n- \*\*X\d+\*\* — about the test run itself: qa-r1-2 not merged: conflict\n- \*\*X\d+\*\* — a decision the run made where the app left a choice open: kept the app's date format/)
  assert.ok(!/\| X\d+ \| major \| Other \|/.test(ar()) && !/### 4\.6 Other\n_[^\n]*_\n\n- /.test(ar()), 'neither appears among the problems')
  // a test-setup gap is "not tested", never a problem
  assert.throws(() => run(['untested', 'web', 'x']), /untested <ios\|android\|both>/)
  // senior QA continues where a stopped attempt left off
  assert.equal(run(['scenario', 'list', 'android']), 'no scenario done on android yet')
  assert.equal(run(['scenario', 'done', 'android', '3', 'navigation: back on every node; filed X7']), 'scenario 3 recorded as done on android')
  assert.match(run(['scenario', 'list', 'android']), /^scenario 3 done on android at .*: navigation: back on every node; filed X7$/); assert.equal(run(['scenario', 'list', 'ios-se']), 'no scenario done on ios-se yet', 'per device: scenario 6 runs on every iPhone')
  assert.throws(() => run(['scenario', 'done', 'android', 'three', 'x']), /scenario done <ios-se\|ios-17\|ios-pro-max\|android> <n>/); assert.throws(() => run(['scenario', 'done', 'widget', '1', 'x']), /scenario done/)
  run(['untested', 'android', 'the emulator was not started: free memory 1300 MB, 4096 MB needed']); run(['untested', 'android', 'the emulator was not started: free memory 1300 MB, 4096 MB needed'])
  assert.equal((ar().match(/- Android: the emulator was not started: free memory 1300 MB, 4096 MB needed/g) || []).length, 1, 'recorded once in section 8')
  // the platforms: one the app has no project for is not applicable — no counts, and "both" problems read as the other platform
  const rip = path.join(pa, 'rip.json'); fs.writeFileSync(rip, JSON.stringify({ platforms: { ios: { inApp: false, tested: false }, android: { inApp: true, tested: true, devices: 'Android emulator af-standard' } } })); run(['runinfo', 'set', rip]); fs.rmSync(rip)
  assert.match(ar(), /- \*\*Platforms:\*\* iOS — not part of this app \(no ios\/ Xcode project\), so not applicable; Android — tested on Android emulator af-standard\./)
  assert.match(ar(), /\| iOS \| no \| not applicable \| — \| — \| — \| — \| the app has no project for this platform \|/)
  assert.match(ar(), /\| Android \| yes \| yes \| Android emulator af-standard \| 1 \| 1 \| 0 \|/, 'on an Android-only app a problem filed for both counts on Android')
  assert.match(ar(), /- 1 problem was recorded for a platform the app did not run on in this run, so it is not reported — no simulator or emulator showed it: X\d+ \(iOS\)\./, 'one filed for iOS, where the app never ran, is left out and named')
  assert.doesNotMatch(ar().split('## 8.')[0], /· iOS · /, 'and appears nowhere among the problems')
  assert.match(ar(), /- \*\*X1\*\* · major · Android · widget test T1, no device · Item detail \(N3\)/, 'a shared-code problem on an Android-only app is an Android problem')
  // the report is self-contained: coverage by part of the app and the full test-case table are in it
  assert.match(ar(), /## 5\. Coverage by part of the app\n\| Part of the app \| Screens\/states \| Seen on a device \| Problems not fixed \| Blocked screens \|\n\|---\|---\|---\|---\|---\|\n\| home \| 1 \| 1 \| 0 \| 0 \|\n\| items \| 4 \| 0 \| 1 \| 0 \|\n\| settings \| 2 \| 0 \| 0 \| 1 \|/)
  assert.match(ar(), /## 6\. Test cases\n\| ID \| Test \| Kind \| Screens \| widget \| ios-se \| ios-17 \| ios-pro-max \| android \| Problem\(s\) \|/)
  assert.match(ar(), /\| T1 \| N3 Item detail fits \$\{c\.name\} \| size matrix \(widget\) \| N3 \| ❌ 2\/3 \| — \| — \| — \| — \| X1 \|/)
  assert.match(ar(), /## 8\. Not tested, and why[\s\S]*Whether the app's own rules[\s\S]*The server and its code are not audited/)
  assert.ok(ar().indexOf('TESTCASES.md') > ar().indexOf('## Appendix'), 'TESTCASES.md/TREE.md are named only in the appendix — never load-bearing')
  const rif3 = path.join(pa, 'ri3.json'); fs.writeFileSync(rif3, JSON.stringify({ skipped: ['iOS: the app did not build for iOS (finding X9), so nothing ran on an iPhone'], stashed: 'git stash "app-auditor-and-tester: before the audit" on branch main — restore with: git switch main && git stash pop' }))
  run(['runinfo', 'set', rif3]); fs.rmSync(rif3)
  assert.match(ar(), /## 8\. Not tested, and why\n- iOS: the app did not build for iOS/)
  assert.match(ar(), /set aside so the audit could run on the committed code, not deleted: git stash .* git switch main && git stash pop/)
  const rif2 = path.join(pa, 'ri2.json'); fs.writeFileSync(rif2, JSON.stringify({ stage: 'fix' })); run(['runinfo', 'set', rif2]); fs.rmSync(rif2)
  assert.match(ar(), /^# App audit — demo\n\nAudit, then fixed:/)
  assert.match(ar(), /- \*\*Not finished:\*\* 1 of 2 problems in the app not yet fixed and confirmed on a device — 1 critical: X3 /)
  assert.match(ar(), /## 10\. After the fix stage — how each problem was fixed/)
  ga('git -c user.email=t@t -c user.name=t commit -q --allow-empty -m "a fix"')
  assert.equal(JSON.parse(run(['audit', 'check'])).stage, 'fix', 'a stopped fix stage continues on its own commits')
  ga('git reset -q --hard HEAD~1')
  assert.match(ar(), new RegExp(`\\| ${rx} \\| critical \\|[^\\n]*\\| open \\|`))

  // the report's edge cases (each found by the audit of this renderer): render hand-built states and read the lines
  {
    const save1 = process.env.PIPELINE_DIR
    const render = (st) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'rep-')); process.env.PIPELINE_DIR = path.join(d, '.pipeline'); fs.mkdirSync(dir()); fs.writeFileSync(file(), JSON.stringify({ features: [], findings: [], handoffs: [], reportMeta: { scenarios: '- s' }, ...st }))
      const ri = path.join(d, 'ri.json'); fs.writeFileSync(ri, '{}'); run(['runinfo', 'set', ri]); return fs.readFileSync(path.join(dir(), 'AUDIT_REPORT.md'), 'utf8') }
    const tree = { app: 'Shop', nodes: { N1: { id: 'N1', title: 'Pay', kind: 'screen', parent: null, seen: { shot: 'x' } }, N2: { id: 'N2', title: 'Cart | list', kind: 'screen', parent: 'N1' } } }
    const both = { ios: { inApp: true, tested: true, devices: 'iPhone 17' }, android: { inApp: true, tested: true, devices: 'Android emulator af-standard' } }
    let r = render({ tree, groups: { 'ma|p': ['N1', 'N2'] }, reportMeta: { devices: 'iPhone 17, Android emulator af-standard', scenarios: '- s' }, runinfo: { stage: 'audit', platforms: both }, ranOn: { ios: {}, android: {} }, findings: [
      { id: 'X1', feature: 'N1', severity: 'critical', kind: 'backend', os: 'ios', impact: 'paying fails', text: 'POST /pay 503', status: 'blocked', note: 'needs a payment sandbox account' },
      { id: 'X2', feature: 'N2', severity: 'minor', kind: 'layout', os: 'both', text: 'chip small', status: 'open' },
      { id: 'X3', feature: 'N2', severity: 'major', kind: 'layout', os: 'android', impact: 'the list\nruns off | the edge', text: 'R4 overflow. Evidence: line1\nline2 | x', status: 'open' },
      { id: 'X4', feature: 'N2', severity: 'minor', kind: 'text', text: 'no os recorded (an older state)', status: 'open' },
      { id: 'X5', feature: 'N2', severity: 'minor', kind: 'layout', os: 'both', text: 'suspect', status: 'resolved', noFix: 'its size test passes on every size' }] })
    assert.match(r, /- \*\*Action needed:\*\* 1 critical and 1 major problems in the app \(section 3\)\./, 'a blocked critical still needs action')
    assert.match(r, /\*\*Problems in the app:\*\* 4 — \*\*1 critical\*\*, \*\*1 major\*\*, 2 minor; 1 on iOS only, 1 on Android only, 1 on both, 1 with no platform recorded\. Test-run notes, not problems in the app: 1 \(section 9\)\./, 'every problem is in the platform split; a not-a-defect is a test-run note')
    assert.match(r, /\| X1 \| critical \| Data, network and backend \| iOS \| by hand on a device \| Pay \(N1\) \| paying fails \| — \| blocked \|/, 'the status shows in the audit too')
    assert.match(r, /\| X3 \| major \| UI and layout \| Android \| by hand on a device \| Cart \\\| list \(N2\) \| the list runs off \\\| the edge \| line1 line2 \\\| x \| open \|/, 'line breaks and pipes never break a table row')
    assert.match(r, /  - Blocked: needs a payment sandbox account — the cause is outside the app's code/)
    assert.match(r, /## 8\. Not tested, and why\n[^]*- X1 \(Pay \(N1\)\) — a problem that cannot be fixed in the app's code: needs a payment sandbox account\./)
    assert.match(r, /\| ma\\\|p \| 2 \| 1 \| 4 \| 0 \|/, 'a group name with a pipe stays one cell; problems not fixed = open + blocked, never a not-a-defect')
    assert.match(r, /## 7\. What was tested\nDevices used: iPhone 17, Android emulator af-standard\./)
    assert.match(r, /X4\*\* · minor · platform not recorded · /)
    assert.match(r, /- \*\*X5\*\* — reported, then checked and shown not to be a problem: its size test passes on every size/)
    r = render({ tree, groups: {}, runinfo: { stage: 'audit', platforms: { ios: { inApp: true, tested: false }, android: { inApp: false } } }, findings: [{ id: 'X1', feature: 'N1', severity: 'minor', kind: 'layout', os: 'both', text: 'chip', status: 'open' }] })
    assert.match(r, /- \*\*Not tested on a device:\*\* the app did not run on a simulator or emulator in this run — section 8 says why\.\n/, 'nothing ran on a device: no problem is claimed')
    assert.match(r, /iOS — in the app, not tested: the app did not run on a device — no problem is reported as seen on it; Android — not part of this app/, 'a missing note never prints undefined')
    assert.match(r, /not reported — no simulator or emulator showed it: X1 \(iOS and Android\)\./)
    // the app not building for iOS is why iOS did not run: that problem is reported for iOS all the same
    r = render({ tree, groups: {}, runinfo: { stage: 'audit', platforms: { ios: { inApp: true, tested: false, note: 'the app does not build for iOS (section 3)' }, android: { inApp: true, tested: true } } }, ranOn: { android: {} }, findings: [
      { id: 'X1', feature: '-', severity: 'critical', kind: 'platform', os: 'ios', impact: 'the app cannot be installed on an iPhone', text: 'the app does not build for iOS at the start of the run: pod install fails', status: 'open' },
      { id: 'X2', feature: 'N1', severity: 'major', kind: 'layout', os: 'ios', impact: 'the total is cut off', text: 'guessed from the code', status: 'open' },
      { id: 'X3', feature: 'N1', severity: 'major', kind: 'layout', os: 'both', impact: 'the price is cut off', text: 'size test', status: 'open' }] })
    assert.match(r, /\| X1 \| critical \| [^|]+ \| iOS \|/, 'the build failure stays, for iOS'); assert.match(r, /\| X3 \| major \| [^|]+ \| Android \|/, 'a both-platform problem reads as Android, where it was seen')
    assert.doesNotMatch(r.split('## 8.')[0], /X2/); assert.match(r, /not reported — no simulator or emulator showed it: X2 \(iOS\)\./)
    assert.ok(!/undefined|NaN|\[object Object\]/.test(r))
    assert.match(r, /iOS — in the app, not tested: the app does not build for iOS \(section 3\) — no problem is reported as seen on it except its build \(section 3\)/, 'the build is named only when it failed')
    // nothing cut short; the screens add up; section 8 says each thing once; a failing test nobody explained is named
    const long = `R4 overflow ${'x'.repeat(1200)} END-OF-DETAIL`
    r = render({ tree: { app: 'Shop', nodes: { ...tree.nodes, N3: { id: 'N3', title: 'Plans', kind: 'screen', parent: 'N1' } } }, groups: {}, features: [{ id: 'N3', status: 'blocked', blocked: 'needs a store account' }],
      untested: [{ os: 'ios', reason: 'iOS cannot be built on this Linux computer (no Xcode)' }, { os: 'android', reason: 'N2 is iOS-only by the app\'s code' }],
      runinfo: { stage: 'audit', skipped: ['iOS: not tested on this computer — no Xcode'], platforms: { ios: { inApp: true, tested: false }, android: { inApp: true, tested: true } } }, ranOn: { android: {} },
      tests: { T1: { id: 'T1', name: 'N1 fits every size', file: 'test/app_auditor_and_tester/a_responsive_test.dart', line: 3, kind: 'size matrix (widget)', nodes: ['N1'], results: { widget: { status: 'failed', runs: { 'N1 fits every size': 'failed' } } } } },
      findings: [{ id: 'X1', feature: 'N1', severity: 'major', kind: 'layout', os: 'android', impact: 'the total is cut off', text: long, status: 'open' }] })
    assert.ok(!r.includes('[truncated]') && r.includes('END-OF-DETAIL'), 'no problem is cut short')
    assert.match(r, /1 of 3 opened on a device — of the other 2: 1 blocked, 1 not opened by an explorer \(section 8\)/)
    assert.match(r, /- iOS: not tested on this computer — no Xcode\n/); assert.doesNotMatch(r, /iOS cannot be built on this Linux/, 'the platform skip says it once')
    assert.match(r, /- Android: N2 is iOS-only by the app's code/); assert.doesNotMatch(r, /Cart \\\| list \(N2\) — not opened|Cart \| list \(N2\) — not opened/, 'N2 is told once')
    assert.match(r, /\*\*Failing, but no problem names the test\*\*[^\n]*T1 \(N1 fits every size\)/)
    assert.match(r, /\| X1 \| major \| UI and layout \| Android \| by hand on a device \|/)
    // nothing ran on a device (a real audit: the iOS build failed, no memory for an emulator): what the size tests prove is
    // listed and marked, never "No problem found"; a by-hand problem on a platform that never ran is left out
    {
      const F = 'test/app_auditor_and_tester/a_responsive_test.dart', fail = (n) => ({ widget: { status: 'failed', at: '2026-01-01T00:00:00Z', runs: { [n]: 'failed' } } })
      const st = { tree: { app: 'Shop', nodes: { N1: { id: 'N1', title: 'Home', kind: 'screen', parent: null }, N2: { id: 'N2', title: 'Cart', kind: 'screen', parent: 'N1' }, N3: { id: 'N3', title: 'Player', kind: 'screen', parent: 'N1' } } }, groups: { shop: ['N1', 'N2', 'N3'] },
        runinfo: { stage: 'audit', platforms: { ios: { inApp: true, tested: false, note: 'the app does not build for iOS (section 3)' }, android: { inApp: true, tested: false, note: 'nothing ran on the emulator (section 8)' } } },
        untested: [{ os: 'android', reason: 'NOT ENOUGH MEMORY: available 2504 MB, 3584 MB needed for one emulator' }, { os: 'android', reason: 'NOT ENOUGH MEMORY: available 1410 MB, 3584 MB needed to start an emulator for senior QA' }],
        tests: { T1: { id: 'T1', name: 'N1 Home fits every size', file: F, line: 3, kind: 'size matrix (widget)', nodes: ['N1'], results: fail('N1 Home fits every size') }, T2: { id: 'T2', name: 'N2 Cart fits every size', file: F, line: 9, kind: 'size matrix (widget)', nodes: ['N2'], results: fail('N2 Cart fits every size') }, T3: { id: 'T3', name: 'N3 Player fits every size', file: F, line: 15, kind: 'size matrix (widget)', nodes: ['N3'], skip: true, results: {} } },
        findings: [{ id: 'X1', feature: '-', severity: 'critical', kind: 'crash', os: 'ios', impact: 'the app cannot be built for iOS', text: 'the app does not build for iOS: Podfile line 37', status: 'open' },
          { id: 'X2', feature: 'N1', severity: 'critical', kind: 'crash', os: 'both', impact: 'Home shows an error box after a first launch offline', text: 'GetX error', test: 'N1 Home fits every size', status: 'open' },
          { id: 'X3', feature: 'N1', severity: 'major', kind: 'layout', os: 'ios', impact: 'the title runs off the screen', text: 'the shared header of N1 and N2: iPhone SE 375x667 text ×3: overflow or layout error', test: 'N1 Home fits every size', status: 'open' },
          { id: 'X4', feature: 'N2', severity: 'major', kind: 'navigation', os: 'android', impact: 'back leaves the app', text: 'seen by hand', status: 'open' },
          { id: 'X5', feature: 'N1', severity: 'major', kind: 'layout', os: 'ios', impact: 'the title runs off the screen', text: 'x', test: 'N1 Home fits every size', status: 'resolved', noFix: 'filed again as X3 so it names both tests' }] }
      r = render(st)
      assert.match(r, /- \*\*Not tested on a device:\*\* the app did not run on a simulator or emulator in this run — section 8 says why\. Found without a device: 2 critical, 1 major \(sections 3 and 4\)\.\n/); assert.match(r, /\*\*Problems in the app:\*\* 3 — \*\*2 critical\*\*, \*\*1 major\*\*, 0 minor;[^\n]* Of these, proven by the size tests only, on a platform that did not run: 2 — 1 critical, 1 major\./, 'the summary counts every problem section 3 lists')
      assert.match(r, /\| X1 \| critical \| Stability \| iOS \| building the app for iOS \(no device needed\) \|/, 'a build failure is found by the build')
      assert.match(r, /\| X2 \| critical \| Stability \| iOS and Android — size test only \(neither iOS nor Android ran\) \| widget test T1, no device \|/)
      assert.match(r, /### 4\.1 UI and layout\n_[^\n]*_\n\n- \*\*X3\*\* · major · iOS — size test only \(iOS did not run\)/, 'a size-test problem is listed, never "No problem found"')
      assert.match(r, /\| UI and layout \| 0 \| 0 \| 0 \| 0 \| 1 \|/)
      assert.match(r, /not reported — no simulator or emulator showed it: X4 \(Android\)\./, 'by hand on a platform that never ran: left out')
      assert.match(r, /\| Android \| yes \| no \| — \| 0 \| 0 \| 0 \| not enough memory on this computer for an emulator: 1410–2504 MB available when tried, at least 3584 MB needed \(section 8\) \|/)
      assert.match(r, /\| T2 \| N2 Cart fits every size \|[^\n]*\| X3 \|/, 'a finding covers the test of a screen it names in the same file'); assert.doesNotMatch(r, /Failing, but no problem names the test/)
      assert.match(r, /- No screen was opened on a device — nothing ran on one \(above\)\. The size tests ran for 2 of these 3 screens \(section 6\); none ran for Player \(N3\)\./)
      assert.match(r, /- Not checked at all: only a device could check them, and none ran — [^\n]*Player \(N3\)/)
      assert.match(r, /- \*\*X5\*\* — the same problem as X3, closed as a duplicate: filed again as X3/)
      assert.match(r, /- \*\*X3\*\* · major · [^\n]* · at normal text on a normal phone: no — only at large text/, 'iPhone SE at text ×3 only: not at the normal size')
      assert.match(r, /### 4\.2 Navigation and user flows\n_[^\n]*_\n\nNo problem found by the size tests\. Nothing here was tested on a device — section 8 says why\./, 'never "No problem found" for what nothing tested')
      // the fix stage fixes what the report lists: the size-test problems, never the one no device could have shown
      fs.writeFileSync(file(), JSON.stringify({ ...JSON.parse(fs.readFileSync(file(), 'utf8')), runinfo: { ...st.runinfo, stage: 'fix' } }))
      const b = run(['brief']); assert.match(b, /- X2 \[critical\]/); assert.match(b, /- X3 \[major\]/); assert.doesNotMatch(b, /- X4 \[/)
      // commands: one cause names every test it fails; a duplicate is closed as one; results before testcases makes no stray copy
      const root = path.dirname(dir()); fs.mkdirSync(path.join(root, 'test/app_auditor_and_tester'), { recursive: true })
      fs.writeFileSync(path.join(root, F), "void main() {\n  testWidgets('N1 Home fits every size', (t) async {});\n  testWidgets('N2 Cart fits every size', (t) async {});\n  fits('N9 helper');\n}\n")
      const xa = run(['finding', 'add', 'N1', 'major', '--kind', 'layout', '--os', 'ios', '--impact', 'the header title runs off the screen', '--test', 'N1 Home fits every size', '--test', 'N2 Cart fits every size', 'header Row on iPhone SE 375x667 text x3'])
      const xb = run(['finding', 'add', 'N2', 'major', '--kind', 'layout', '--os', 'ios', '--impact', 'the header title runs off the screen', 'the same header on iPhone SE 375x667 text x3'])
      assert.deepEqual(JSON.parse(fs.readFileSync(file(), 'utf8')).findings.find((f) => f.id === xa).tests, ['N2 Cart fits every size'])
      assert.throws(() => run(['finding', 'duplicate', xb, xb, 'x']), /finding duplicate <Xn> <the Xm that stays>/)
      assert.match(run(['finding', 'duplicate', xb, xa, 'the same header Row']), new RegExp(`${xb} closed as the same problem as ${xa}`))
      const ev = (o) => JSON.stringify(o), jf = path.join(root, 'r.json'), P = path.join(root, F)
      fs.writeFileSync(jf, [ev({ type: 'testStart', test: { id: 1, name: 'N1 Home fits every size', suiteID: 0, line: 1, url: 'package:flutter_test/x.dart', root_line: 2, root_url: `file://${P}` } }), ev({ type: 'testDone', testID: 1, result: 'error', hidden: false }),
        ev({ type: 'testStart', test: { id: 2, name: 'N9 helper fits every size', suiteID: 0, line: 1, url: 'package:flutter_test/x.dart', root_line: 4, root_url: `file://${P}` } }), ev({ type: 'testDone', testID: 2, result: 'success', hidden: false })].join('\n'))
      run(['results', jf, '--on', 'widget'])
      let ts = Object.values(JSON.parse(fs.readFileSync(file(), 'utf8')).tests).filter((t) => !t.gone)
      assert.equal(ts.filter((t) => t.name === 'N1 Home fits every size').length, 1, 'results before testcases: the source test, no stray copy')
      const helper = ts.find((t) => t.name === 'N9 helper fits every size'); assert.ok(helper && helper.fromRun && helper.src === "fits('N9 helper');")
      fs.writeFileSync(P, "void main() {\n  testWidgets('N1 Home fits every size', (t) async {});\n  // N2 folded into N1\n}\n"); run(['testcases'])
      ts = Object.values(JSON.parse(fs.readFileSync(file(), 'utf8')).tests); assert.ok(ts.find((t) => t.name === 'N9 helper fits every size').gone, 'a run-only test whose line changed is retired')
    }
    // iOS ran, a size test proves an Android-only major problem: the summary never says "no problem" over section 3
    r = render({ tree, groups: {}, runinfo: { stage: 'audit', platforms: { ios: { inApp: true, tested: true }, android: { inApp: true, tested: false } } }, ranOn: { ios: {} },
      tests: { T1: { id: 'T1', name: 'N1 fits every size', file: 'test/app_auditor_and_tester/a_responsive_test.dart', line: 3, kind: 'size matrix (widget)', nodes: ['N1'], results: { widget: { status: 'failed', runs: { 'N1 fits every size': 'failed' } } } } },
      findings: [{ id: 'X1', feature: 'N1', severity: 'major', kind: 'layout', os: 'android', impact: 'the Save button is off the screen', text: 'compact 320x568 text ×2: overflow', test: 'N1 fits every size', status: 'open' }] })
    assert.match(r, /- \*\*Action needed:\*\* 1 major problem in the app \(section 3\)\. Of these, 1 major is proven by the size tests only/); assert.match(r, /\*\*Problems in the app:\*\* 1 — /)
    r = render({ tree, groups: {}, runinfo: { stage: 'fix' }, findings: [] })
    assert.match(r, /- \*\*No problem was found by the audit\*\*, so none needed fixing/, 'nothing to fix: never "each with a test that proves it"')
    r = render({ tree, groups: {}, runinfo: { stage: 'fix' }, ranOn: { ios: {}, android: {} }, findings: [{ id: 'X1', feature: 'N1', severity: 'major', kind: 'layout', os: 'both', impact: 'the price is cut off on small phones', text: 'R4', status: 'open', pending: 'pay flow N1', fix: { cause: 'lib/a.dart:3 — fixed width', change: 'lib/a.dart:3 — Expanded', test: 'N1 fits', commit: 'abc1234' } }] })
    assert.match(r, /- \*\*X1\*\* · major \(fixed, waiting for its device check\) — [^\n]*proof: the test `N1 fits` failed before the fix; still waiting for `pay flow N1` on a device/, 'a fix waiting for its device check never "passes now"')
    assert.match(r, /- \*\*Not finished:\*\* 1 of 1 problem in the app not yet fixed and confirmed on a device — 1 major: X1 /, 'a fix not confirmed on a device is not finished')
    // the fix stage fixes every problem the report lists, minor included, and what it finds while fixing; a proposal is
    // the user's decision; a fix counts only once a device confirmed it — and the brief's inbox is exactly that list
    {
      const fx = (id, sev, o = {}) => ({ id, feature: 'N1', severity: sev, kind: 'layout', os: 'both', impact: 'the price is cut off on small phones', text: 'R4 price', status: 'open', ...o })
      const st = { tree, groups: {}, runinfo: { stage: 'fix' }, ranOn: { ios: {}, android: {} }, findings: [
        fx('X1', 'major', { status: 'resolved', fix: { cause: 'lib/a.dart:3 — fixed width', change: 'lib/a.dart:3 — Expanded', test: 'N1 fits', commit: 'abc1234' }, checkedOn: { device: 'ios-se', how: 'N1 flow passes on the iPhone SE' } }),
        fx('X2', 'minor', { kind: 'tap-target', text: 'R8 the close icon is 24x24' }),
        fx('X3', 'minor', { kind: 'other', text: 'PROPOSAL: allow landscape' }),
        fx('X4', 'major', { inFix: true, text: 'R4 the same fixed width on N2, found while fixing X1' }),
        fx('X5', 'major', { kind: 'test', text: 'a branch could not be merged' })] }
      r = render(st)
      assert.match(r, /- \*\*Not finished:\*\* 2 of 3 problems in the app not yet fixed and confirmed on a device — 1 major, 1 minor: X2, X4 /, 'a minor problem is fixed too; a proposal is not counted')
      assert.match(r, /- \*\*X1\*\* · major \(fixed\) — [^\n]*passes now; confirmed on ios-se: N1 flow passes on the iPhone SE/)
      assert.match(r, /Found by the fix stage itself, while fixing: 1 \(section 10\)/); assert.match(r, /Still open: X2 \(minor\), X4 \(major\)\. Proposals — product decisions left to you, not fixed: X3\./)
      const b = run(['brief']).split('## Proposals')[0]
      assert.deepEqual([...b.matchAll(/^- (X\d+) \[/gm)].map((m) => m[1]), ['X2', 'X4'], 'the inbox is what the report says is still to fix')
      assert.equal(JSON.parse(run(['status'])).blocking, 2)
      st.findings = st.findings.map((f) => (['X2', 'X4'].includes(f.id) ? { ...f, status: 'resolved', fix: { cause: 'lib/a.dart:9 — a 24-pt icon button', change: 'lib/a.dart:9 — 48-pt hit area, same icon', test: 'N1 fits' }, checkedOn: { device: 'android', how: 'N1 flow passes on the emulator' } } : f))
      assert.match(render(st), /- \*\*Every problem in the app is fixed\*\* on the branch `app-auditor-and-tester` — 2 major, 1 minor — each proven by a test or screenshot and confirmed on a device/)
    }
    r = render({ tree: { app: 'x', nodes: {} }, groups: {} })
    assert.ok(!/undefined|NaN|\[object Object\]/.test(r), 'an empty run renders without placeholders')
    process.env.PIPELINE_DIR = save1
  }
  // a re-mapped tree keeps the nodes found on the device (N7 Share) and never reuses an id; without N6 no test is owed for it
  fs.writeFileSync(tf, JSON.stringify({ ...tree, nodes: tree.nodes.filter((n) => n.id !== 'N6'), branches: tree.branches.map((b) => ({ ...b, nodes: b.nodes.filter((x) => x !== 'N6') })) }))
  assert.match(run(['tree', tf]), /no longer in the app: N6/); fs.rmSync(tf)
  const st2 = JSON.parse(fs.readFileSync(file(), 'utf8'))
  assert.ok(!st2.features.some((x) => x.id === 'N6') && st2.tree.nodes.N7 && st2.groups.items.includes('N7'))
  assert.match(run(['node', 'add', 'N3', 'dialog', 'Rename', '--', 'tap', 'Rename']), /N8 added/) // N6 and N7 were used: never reused
  process.env.PIPELINE_DIR = treeDir

  const deadPid = (() => { const r = spawnSync(process.execPath, ['-e', 'process.stdout.write(String(process.pid))'], { encoding: 'utf8' }); return +r.stdout })()
  // tree checks: a node that is its own parent, a loop of parents, a branch listed twice
  const tl = checkTree({ nodes: [nd('N1', 'Home', 'screen', null, 'app launch', 'home'), nd('N2', 'A', 'screen', 'N2', 'tap', 'home'), nd('N3', 'B', 'screen', 'N4', 'tap', 'home'), nd('N4', 'C', 'screen', 'N3', 'tap', 'home')], branches: [{ name: 'home', nodes: ['N1', 'N2'] }, { name: 'home', nodes: ['N3', 'N4'] }] })
  assert.ok(tl.some((x) => /N2: its parents loop \(N2 → N2\)/.test(x)) && tl.some((x) => /N3: its parents loop/.test(x)) && tl.some((x) => /branch "home" appears twice/.test(x)))
  // a branch owns what its screens import (relative and package:<app>/), not only what tree.json lists
  const ic = fs.mkdtempSync(path.join(os.tmpdir(), 'imp-'))
  for (const [f, t] of [['lib/a/screen.dart', "import 'widgets/card.dart';\nimport 'package:demo/core/theme.dart';\nimport 'package:flutter/material.dart';\npart 'screen.g.dart';"], ['lib/a/widgets/card.dart', "export '../../core/format.dart';"], ['lib/core/theme.dart', ''], ['lib/core/format.dart', ''], ['lib/a/screen.g.dart', ''], ['lib/other.dart', '']]) { fs.mkdirSync(path.dirname(path.join(ic, f)), { recursive: true }); fs.writeFileSync(path.join(ic, f), t) }
  assert.deepEqual(importClosure(ic, ['lib/a/screen.dart'], 'demo'), ['lib/a/screen.dart', 'lib/a/screen.g.dart', 'lib/a/widgets/card.dart', 'lib/core/format.dart', 'lib/core/theme.dart'])
  // a node id found on the device is not given to another node by a later tree.json
  process.env.PIPELINE_DIR = path.join(pa, '.pipeline')
  fs.writeFileSync(tf, JSON.stringify({ ...tree, nodes: [...tree.nodes.filter((n) => n.id !== 'N6'), nd('N7', 'Something else', 'screen', 'N1', 'tap X', 'home')], branches: [...tree.branches.map((b) => ({ ...b, nodes: b.nodes.filter((x) => x !== 'N6') })), { name: 'x', nodes: ['N7'], files: [] }] }))
  assert.throws(() => run(['tree', tf]), /N7 is the id of "Share", found on the device — give this node an unused id \(N9 or higher\)/); fs.rmSync(tf)
  // affected without --root, from the app folder; and an app in a subfolder of its repository (paths relative to the app)
  const cwd0 = process.cwd(); process.chdir(pa)
  try { put1('lib/items/detail.dart', 'x3'); assert.deepEqual(JSON.parse(run(['affected', head])).nodes.slice(0, 2), ['N2', 'N3']) } finally { sh('git checkout -q -- .', { cwd: pa }); process.chdir(cwd0) }
  const mono = fs.mkdtempSync(path.join(os.tmpdir(), 'mono-')), appd = path.join(mono, 'app')
  fs.mkdirSync(path.join(appd, 'lib'), { recursive: true }); fs.writeFileSync(path.join(appd, 'lib/home.dart'), 'a')
  sh('git init -q && git add -A && git -c user.email=t@t -c user.name=t commit -qm base', { cwd: mono })
  const mbase = sh('git rev-parse HEAD', { cwd: mono, encoding: 'utf8' }).trim()
  fs.writeFileSync(path.join(appd, 'lib/home.dart'), 'b')
  assert.equal(JSON.parse(run(['affected', mbase, '--root', appd])).changed, 1)
  process.env.PIPELINE_DIR = treeDir
  // stuck checks: timestamps past 99 minutes, a run where every test was skipped
  assert.equal(staleOf('100:03 +5: N7 flow\n', 11, true, true).state, 'stalled')
  assert.equal(staleOf('100:03 +5: N7 flow\n', 11, true, true).test, 'N7 flow')
  assert.equal(staleOf('00:01 +0 ~2: All tests skipped.\n', 30, false, false).state, 'finished')
  // layout lint: 1.5 is not "switched off"; a URL is not a comment
  const l3 = layoutLint([['lib/b.dart', ['MediaQuery.withClampedTextScaling(maxScaleFactor: 1.5, child: c)', 'Text(t, textScaleFactor: 1.3)', "Image.network('https://x.example/a.png', width: 400)"].join('\n')]])
  assert.deepEqual(l3.map((x) => x.split(': ')[1].slice(0, 2)), ['R3'])
  // killing a stuck run: the flutter tool for that device, never the shell or agent that called the command
  const rows = [
    { pid: 10, exe: '/bin/zsh', cmd: 'zsh -c node pipeline.mjs app-restart SIM-1 --platform ios --app com.example.flutter_demo' },
    { pid: 11, exe: '/Users/u/Flutter Workspace/flutter/bin/cache/dart-sdk/bin/dart', cmd: 'dart flutter_tools.snapshot test integration_test -d SIM-1' },
    { pid: 12, exe: '/Applications/Xcode.app/Contents/Developer/usr/bin/xcodebuild', cmd: 'xcodebuild -destination id=SIM-1' },
    { pid: 13, exe: '/usr/local/bin/node', cmd: 'node mobilecli agent install --device SIM-1' },
    { pid: 14, exe: '/Users/u/flutter/bin/cache/dart-sdk/bin/dart', cmd: 'dart flutter_tools.snapshot test -d SIM-12' }, // another device
    { pid: 15, exe: '/Users/u/flutter/bin/cache/dart-sdk/bin/dart', cmd: 'dart pipeline-caller -d SIM-1' }, // the caller's ancestor
  ]
  assert.deepEqual(devicePids(rows, 'SIM-1', false, new Set([15])), [11])
  assert.deepEqual(devicePids(rows, 'SIM-1', true, new Set([15])), [11, 12, 13])
  // two claimers racing for a lock whose holder exited: exactly one gets it
  const raceHome = fs.mkdtempSync(path.join(os.tmpdir(), 'race-'))
  const wrong = []
  for (let k = 0; k < 25; k++) {
    fs.writeFileSync(path.join(raceHome, 'devices.lock'), JSON.stringify({ project: '/p/dead', since: 't', pid: deadPid }))
    const out = sh(`for p in a b c; do APP_FACTORY_HOME="${raceHome}" APP_FACTORY_HOLDER=${process.pid} node "${process.argv[1]}" devices claim /p/$p 2>&1 & done; wait`, { encoding: 'utf8' })
    const won = (out.match(/devices claimed for/g) || []).length
    if (won !== 1) wrong.push(`${won} winner(s): ${out.replace(/\s+/g, ' ').slice(0, 300)}`)
  }
  assert.deepEqual(wrong, [], 'each race for a dead lock has exactly one winner — listed: the winners of each race that did not')

  // compare: a fixer's change broke what passed before; another finding's failing proof is not a regression
  const mk = (rs) => rs.map(([n, l, st], i) => [JSON.stringify({ type: 'testStart', test: { id: i + 1, name: n, suiteID: 0, line: l, url: 'file:///p/test/app_auditor_and_tester/a_test.dart' } }), JSON.stringify({ type: 'testDone', testID: i + 1, result: st, skipped: false, hidden: false })].join('\n')).join('\n')
  const rb = parseJsonReport(mk([['N1 a', 1, 'success'], ['N2 b', 2, 'error'], ['N3 c', 3, 'success']]), '/p'), ra = parseJsonReport(mk([['N1 a', 1, 'error'], ['N2 b', 2, 'error'], ['N3 c', 3, 'success']]), '/p')
  assert.deepEqual(regressions(rb, ra), ['test/app_auditor_and_tester/a_test.dart:1 N1 a — failed'])
  assert.deepEqual(regressions(rb, rb), [])
  // the report spells the project folder another way than its root (a symlink here; on Windows an 8.3 short name):
  // still the same test, keyed below the root in the report's own spelling
  { const real = fs.mkdtempSync(path.join(os.tmpdir(), 'spell-')), link = `${real}-link`
    fs.mkdirSync(path.join(real, 'test', 'A'), { recursive: true }); fs.writeFileSync(path.join(real, 'test', 'A', 'b_test.dart'), '')
    let linked = false; try { fs.symlinkSync(real, link, 'dir'); linked = true } catch { /* Windows without the symlink right: the 8.3 check below covers it */ }
    if (linked) try {
      const rep = [JSON.stringify({ type: 'testStart', test: { id: 1, name: 'N1 a', suiteID: 0, line: 1, url: `file://${link.replace(/\\/g, '/')}/test/A/b_test.dart` } }), JSON.stringify({ type: 'testDone', testID: 1, result: 'success', hidden: false })].join('\n')
      assert.deepEqual(parseJsonReport(rep, fs.realpathSync.native(real)).map((t) => t.file), ['test/A/b_test.dart'], 'a second spelling of the root is the same root; the case below it is kept')
      assert.deepEqual(parseJsonReport(rep, path.join(os.tmpdir(), 'not-this-project')).map((t) => t.file)[0].endsWith('/test/A/b_test.dart'), true, 'a file outside the root keeps its whole path')
      fs.rmSync(path.join(real, 'test', 'A', 'b_test.dart'))
      assert.deepEqual(parseJsonReport(rep, fs.realpathSync.native(real)).map((t) => t.file), ['test/A/b_test.dart'], 'and when the test file is gone (the CI compare check writes none)')
    } finally { fs.rmSync(link, { force: true }) }
    fs.rmSync(real, { recursive: true, force: true }) }
  // the "before" suite once per round in the main checkout, "after" in a lane's worktree of the same commit: read each
  // relative to where it ran — without --before-root every test would look missing from the worktree
  { const main = fs.mkdtempSync(path.join(os.tmpdir(), 'cmp-main-')), lane = fs.mkdtempSync(path.join(os.tmpdir(), 'cmp-lane-')), cwd0 = process.cwd()
    const rep2 = (root, st) => [JSON.stringify({ type: 'testStart', test: { id: 1, name: 'N1 a', suiteID: 0, line: 1, url: `file://${root}/test/app_auditor_and_tester/a_test.dart` } }), JSON.stringify({ type: 'testDone', testID: 1, result: st, hidden: false })].join('\n')
    fs.writeFileSync(path.join(main, 'before.json'), rep2(fs.realpathSync(main), 'success')); fs.writeFileSync(path.join(lane, 'after.json'), rep2(fs.realpathSync(lane), 'success'))
    process.chdir(lane)
    try {
      assert.throws(() => run(['compare', path.join(main, 'before.json'), 'after.json']), /REGRESSIONS \(1\)/, 'without --before-root the lane misreads the planner\'s report')
      assert.match(run(['compare', path.join(main, 'before.json'), 'after.json', '--before-root', main]), /^no regression/)
      fs.writeFileSync(path.join(lane, 'after.json'), rep2(fs.realpathSync(lane), 'error'))
      assert.throws(() => run(['compare', path.join(main, 'before.json'), 'after.json', '--before-root', main]), /REGRESSIONS \(1\)[^]*N1 a — failed/, 'and still finds a real one')
    } finally { process.chdir(cwd0) } }

  // the Maestro download check reads the file in pieces (the zip is 314 MB) and gives the standard SHA-256
  { const f = path.join(os.tmpdir(), `sha-${process.pid}`); fs.writeFileSync(f, 'abc')
    try { assert.equal(sha256File(f), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad') } finally { fs.rmSync(f) }
    assert.match(MAESTRO_ZIP_SHA256, /^[0-9a-f]{64}$/) }
  // locks: the holder is the Claude Code process; a lock whose process exited is taken over, a live one never
  assert.equal(pidAlive(deadPid), false); assert.equal(pidAlive(process.pid), true)
  const fakePs = { 50: '40 /bin/zsh', 40: '30 /Users/x/.vscode/extensions/anthropic.claude-code-2.1.283/resources/native-binary/claude', 30: '1 /Applications/Code' }
  assert.equal(claudePid(50, (p) => fakePs[p] || ''), 40)
  assert.equal(claudePid(30, (p) => fakePs[p] || ''), null)
  const winPs = { 50: '40 bash.exe', 40: '30 claude.exe', 30: '4 explorer.exe' }, macApp = { 50: '40 /Applications/Claude.app/Contents/MacOS/Claude', 40: '1 launchd' }
  assert.equal(claudePid(50, (p) => winPs[p] || ''), 40, 'Windows: claude.exe'); assert.equal(claudePid(50, (p) => macApp[p] || ''), null, 'the Claude desktop app is not Claude Code')
  const lockHome = fs.mkdtempSync(path.join(os.tmpdir(), 'lockhome-')), oldHome = process.env.APP_FACTORY_HOME
  process.env.APP_FACTORY_HOME = lockHome
  process.env.APP_FACTORY_HOLDER = String(deadPid); runP(['devices', 'claim', '/p/dead'])
  process.env.APP_FACTORY_HOLDER = String(process.pid)
  assert.match(runP(['devices', 'claim', '/p/live']), /claimed for \/p\/live — taken over from \/p\/dead \(Claude Code process \d+, exited\)/)
  assert.throws(() => runP(['devices', 'claim', '/p/other']), /in use by \/p\/live since .* its Claude Code process \d+ is still running/)
  fs.writeFileSync(path.join(lockHome, 'devices.lock'), JSON.stringify({ project: '/p/old', since: 't' })) // written by app-factory: no pid
  assert.throws(() => runP(['devices', 'claim', '/p/other']), /no process recorded, so it cannot be checked/)
  if (oldHome === undefined) delete process.env.APP_FACTORY_HOME; else process.env.APP_FACTORY_HOME = oldHome
  delete process.env.APP_FACTORY_HOLDER

  // timing: start → pause for questions → resume → end; an interruption is not counted as working time
  const T = (iso, args) => { process.env.PIPELINE_NOW = iso; try { return run(args) } finally { delete process.env.PIPELINE_NOW } }
  T('2026-10-05T09:00:00Z', ['timing', 'start', 'design-import'])
  T('2026-10-05T09:01:00Z', ['log', 'design-import', 'importing'])
  assert.match(T('2026-10-05T09:12:00Z', ['timing', 'start', 'contract']), /already running/) // same call, 11 min of import
  T('2026-10-05T09:20:00Z', ['log', 'contract', 'writing the contract'])
  T('2026-10-05T09:30:00Z', ['timing', 'pause', 'questions in the chat'])
  assert.match(T('2026-10-05T09:40:00Z', ['timing']), /paused · elapsed 30 min · working 30 min/)
  T('2026-10-05T09:45:00Z', ['timing', 'start', 'build']) // resumes after 15 min of questions
  T('2026-10-05T10:00:00Z', ['log', 'build', 'building'])
  T('2026-10-05T12:00:00Z', ['timing', 'start', 'build']) // that call died at 10:00 — 2 h with no activity
  T('2026-10-05T12:30:00Z', ['log', 'audit', 'auditing'])
  assert.match(T('2026-10-05T13:00:00Z', ['timing', 'end']), /ended · elapsed 4 h 0 min · working 1 h 45 min · paused for questions 15 min · interrupted 2 h 0 min/)
  const tmd = fs.readFileSync(path.join(dir(), 'PROGRESS.md'), 'utf8')
  assert.match(tmd, /## Timing — ended/)
  assert.match(tmd, /paused: questions in the chat/)
  assert.match(tmd, /\| contract \| .* \| .* \| 0 min \|/)
  // time spent per phase: gaps go to the phase of the earlier line; a gap over 30 min is an interruption
  T('2026-10-05T14:00:00Z', ['log', 'test-a', 'start']); T('2026-10-05T14:20:00Z', ['log', 'test-b', 'start']); T('2026-10-05T14:30:00Z', ['log', 'test-a', 'again']); T('2026-10-05T15:30:00Z', ['log', 'test-b', 'after a long gap'])
  const busy = fs.readFileSync(path.join(dir(), 'PROGRESS.md'), 'utf8')
  assert.match(busy, /\| test-a \| .* \| .* \| 20 min \|/) // 14:00→14:20 counted; 14:30→15:30 (60 min) is an interruption
  assert.match(busy, /\| test-b \| .* \| .* \| 10 min \|/)
  assert.throws(() => runP(['timing', 'start']), /timing start <stage>/)

  // devices: one machine-wide lock; the same project may claim again; another project is refused; only the holder releases
  process.env.APP_FACTORY_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'afhome-'))
  assert.equal(runP(['devices', 'status']), 'free')
  assert.match(runP(['devices', 'claim', '/p/a']), /devices claimed for \/p\/a/)
  assert.match(runP(['devices', 'claim', '/p/a']), /already held by \/p\/a/)
  assert.throws(() => runP(['devices', 'claim', '/p/b']), /in use by \/p\/a since/)
  assert.throws(() => runP(['devices', 'release', '/p/b']), /held by \/p\/a, not \/p\/b/)
  assert.match(runP(['devices', 'release', '/p/a']), /released by \/p\/a/)
  assert.match(runP(['devices', 'claim', '/p/b']), /claimed for \/p\/b/)

  // cleanup: deletes the run's leftovers only; keeps source, state and unknown files; devices only with the lock
  const proj = fs.mkdtempSync(path.join(os.tmpdir(), 'clean-'))
  const g = (c) => sh(c, { cwd: proj, stdio: 'ignore' })
  const put = (f) => { fs.mkdirSync(path.dirname(path.join(proj, f)), { recursive: true }); fs.writeFileSync(path.join(proj, f), 'x') }
  fs.writeFileSync(path.join(proj, '.gitignore'), '.pipeline/\nbuild/\n.dart_tool/\ncoverage/\n')
  put('lib/main.dart')
  g('git init -q && git -c user.email=t@t -c user.name=t add -A && git -c user.email=t@t -c user.name=t commit -qm base')
  g(`git worktree add -q "${proj}.worktrees/ui" -b qa-r1-2`); g('git branch qa-release-2.0') // a runner branch, and a user's own
  for (const f of ['build/ios/x', '.dart_tool/flutter_build/y', 'coverage/lcov.info', '.pipeline/probe-backup/a.dart', '.pipeline/screenshots/s.png', '.pipeline/state.json', 'lib/view.dart.bak', 'notes.txt']) put(f)
  assert.match(runP(['cleanup', proj]), /cleanup: freed/) // not done: evidence stays
  assert.ok(fs.existsSync(path.join(proj, '.pipeline/screenshots/s.png')) && /qa-r1-2/.test(sh("git branch --list 'qa-r*'", { cwd: proj, encoding: 'utf8' })))
  assert.match(runP(['cleanup', proj, '--done']), /cleanup: freed .* — deleted \d+ item/)
  for (const f of ['build', '.dart_tool', 'coverage', '.pipeline/probe-backup', 'lib/view.dart.bak']) assert.ok(!fs.existsSync(path.join(proj, f)), `${f} should be gone`)
  assert.ok(fs.existsSync(path.join(proj, '.pipeline/screenshots/s.png')), 'screenshots stay: TESTCASES.md links to them as evidence')
  assert.ok(!fs.existsSync(`${proj}.worktrees`), 'worktree folder should be gone')
  for (const f of ['lib/main.dart', '.pipeline/state.json', 'notes.txt']) assert.ok(fs.existsSync(path.join(proj, f)), `${f} should stay`)
  assert.equal(sh("git branch --list 'qa-r*'", { cwd: proj, encoding: 'utf8' }).trim(), 'qa-release-2.0') // the user's branch stays
  assert.match(fs.readFileSync(path.join(dir(), 'PROGRESS.md'), 'utf8'), /## Cleanup[\s\S]*notes.txt — untracked and not a known leftover/)
  runP(['cleanup', proj, '--devices']) // the device lock is held by /p/b (above): no device may be touched
  assert.match(unwin(fs.readFileSync(path.join(dir(), 'PROGRESS.md'), 'utf8')), /device lock is held by \/p\/b, not by this project; none deleted/)

  // stop / resume: frees the locks and records the stop; resume takes them back; the stop time is not "questions"
  process.env.APP_FACTORY_NO_DEVICES = '1'
  process.env.PIPELINE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'pipe-stop-'))
  process.env.APP_FACTORY_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'afhome-stop-'))
  runP(['init', 'PRD.md'])
  T('2026-10-05T10:00:00Z', ['timing', 'start', 'build'])
  runP(['claim'])
  runP(['devices', 'claim', '/p/s'])
  const st = T('2026-10-05T10:30:00Z', ['stop', '/p/s', '--run', 'wf_abc123'])
  assert.match(st, /device lock released/)
  assert.match(st, /run lock released/)
  assert.ok(!fs.existsSync(lock()))
  assert.equal(runP(['devices', 'status']), 'free')
  assert.match(runP(['timing']), /^stopped by the user · elapsed 30 min · working 30 min/)
  assert.throws(() => runP(['devices', 'claim', '/p/other']) && runP(['resume', '/p/s']), /in use by \/p\/other/) // another project took the devices: resume refused…
  assert.ok(!fs.existsSync(lock())) // …and the run lock is not left behind
  runP(['devices', 'release', '/p/other'])
  assert.equal(T('2026-10-05T11:30:00Z', ['resume', '/p/s']), 'resumed: run lock taken, devices claimed; relaunch workflow run wf_abc123')
  assert.ok(fs.existsSync(lock()))
  assert.match(runP(['devices', 'status']), /in use by \/p\/s/)
  assert.match(T('2026-10-05T12:00:00Z', ['timing']), /^running · elapsed 2 h 0 min · working 1 h 0 min · paused for questions 0 min · stopped by the user 1 h 0 min/)
  assert.throws(() => runP(['resume', '/p/s']), /not stopped with `stop`/)
  runP(['devices', 'release', '/p/s']); runP(['devices', 'claim', '/p/x'])
  assert.match(runP(['stop', '/p/s']), /devices left alone — they are held by \/p\/x/)
  // stale: a run that prints, finishes, hangs, or loses its app or device
  const log = '00:00 +0: loading /p/integration_test/a_test.dart\nRunning Xcode build...\nXcode build done. 24.0s\n00:41 +0: F1 First launch N1\n'
  assert.equal(staleOf(log, 3, true, true).state, 'running')
  assert.deepEqual([staleOf(log, 11, true, true).state, staleOf(log, 11, true, true).file, staleOf(log, 11, true, true).test], ['stalled', '/p/integration_test/a_test.dart', 'F1 First launch N1'])
  assert.match(staleOf(log, 2.5, false, true).why, /app is not running/)
  assert.equal(staleOf('Running Xcode build...\n', 2.5, false, true).state, 'running', 'still building: no app yet is normal')
  assert.match(staleOf(log, 0.5, true, false).why, /device is not running/)
  assert.equal(staleOf(`${log}00:59 +1: All tests passed!\n`, 30, false, false).state, 'finished')
  const sl = path.join(os.tmpdir(), `stale-${process.pid}.log`); fs.writeFileSync(sl, log); assert.equal(JSON.parse(run(['stale', sl])).state, 'running'); fs.rmSync(sl)
  // layout-lint: frame copies flagged, normal sizes and marked lines not
  const ll = layoutLint([['lib/ui/a.dart', ['SizedBox(width: 375, height: 44)', 'Container(height: 812)', 'width: MediaQuery.sizeOf(context).width * 0.12,', 'Positioned(top: 780, left: 16, child: b)', 'Positioned(top: 8, right: 8, child: badge)', 'SizedBox(width: 48, height: 48)', 'ConstrainedBox(constraints: BoxConstraints(maxWidth: 600)) // layout-ok: tablet cap', '// layout-ok: the map is full-bleed', 'SizedBox(height: 900)', 'ConstrainedBox(constraints: BoxConstraints(maxWidth: 342))'].join('\n')]])
  assert.deepEqual(ll.map((x) => x.split(':')[1]), ['1', '2', '3', '4'])
  const l2 = layoutLint([['lib/a.dart', ['if (MediaQuery.orientationOf(context) == Orientation.landscape) {', 'MediaQuery(data: d.copyWith(textScaler: TextScaler.noScaling), child: app)', 'return MediaQuery.withNoTextScaling(child: child);', 'final w = MediaQuery.of(context).size.width;', 'final p = MediaQuery.paddingOf(context);', 'OrientationBuilder(builder: (c, o) => x) // layout-ok: a video player'].join('\n')]])
  assert.deepEqual(l2.map((x) => x.split(': ')[1].slice(0, 3)), ['R1 ', 'R7 ', 'R7 ', 'R12'])
  assert.match(l2[3], /use MediaQuery\.sizeOf\(context\)/)
  // portability: our glob matcher agrees with Node's path.matchesGlob on every pattern the plugin uses
  const pats = [...ALLOWED, 'integration_test/**', 'dart_test.yaml', 'ios/Podfile.lock', 'ios/Runner.xcworkspace/**', 'ios/Flutter/**', 'lib/domain/**', 'test/ui/**', 'lib/main.dart']
  const files = ['lib/a.dart', 'lib/ui/x/y.dart', 'libx/a.dart', 'test/ui/fits_screen.dart', 'integration_test/a_test.dart', 'dart_test.yaml', 'ios/Runner.xcworkspace/contents.xcworkspacedata', 'ios/Flutter/Generated.xcconfig', 'ios/Podfile.lock', 'design/screens/a.context.md', 'CONTRACT.md', 'notes.txt', 'scratch/t.txt', 'pubspec.yaml', '.gitignore', 'README.md', 'lib/main.dart', 'lib/domain/m.dart']
  if (typeof path.matchesGlob === 'function') for (const g of pats) for (const f of files) assert.equal(globMatch(f, g), path.matchesGlob(f, g), `${f} ~ ${g}`)
  const host = JSON.parse(run(['host'])); assert.equal(host.os, process.platform); assert.equal(typeof host.ios, 'boolean')
  // the app's own platforms: an ios/*.xcodeproj and android/(settings|build).gradle(.kts); an empty SDK folder is no SDK
  const hp = fs.mkdtempSync(path.join(os.tmpdir(), 'host-')), hsdk = fs.mkdtempSync(path.join(os.tmpdir(), 'sdk-'))
  assert.deepEqual((({ iosProject, androidProject, androidSdk }) => ({ iosProject, androidProject, androidSdk }))(JSON.parse(run(['host', '--root', hp, '--sdk', hsdk]))), { iosProject: false, androidProject: false, androidSdk: false }, 'an Android-only or iOS-only app: the other platform is simply not there')
  fs.mkdirSync(path.join(hp, 'ios', 'Runner.xcodeproj'), { recursive: true }); fs.mkdirSync(path.join(hp, 'android')); fs.writeFileSync(path.join(hp, 'android', 'settings.gradle.kts'), '')
  fs.mkdirSync(path.join(hsdk, 'platform-tools')); fs.writeFileSync(path.join(hsdk, 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb'), '')
  assert.deepEqual((({ iosProject, androidProject, androidSdk }) => ({ iosProject, androidProject, androidSdk }))(JSON.parse(run(['host', '--root', hp, '--sdk', hsdk]))), { iosProject: true, androidProject: true, androidSdk: true })
  // only this run's daemons — the caps its builds carry; Android Studio's (the app's -Xmx8G) or a user's own 2g never match
  const rowsD = [{ pid: 1, cmd: 'java -Xmx2000m -cp gradle-daemon-main.jar org.gradle.launcher.daemon.bootstrap.GradleDaemon 9.3' }, { pid: 2, cmd: 'java -Xmx8G -cp x org.gradle.launcher.daemon.bootstrap.GradleDaemon 9.3' },
    { pid: 3, cmd: 'java -Xmx2g -cp x GradleDaemon' }, { pid: 4, cmd: 'java -Xmx1500m -cp k org.jetbrains.kotlin.daemon.KotlinCompileDaemon' }, { pid: 5, cmd: 'java -Xmx2000m -jar something-else.jar' }]
  assert.deepEqual(ownDaemons(rowsD), [1, 4])
  const wf = fs.readFileSync(new URL('../workflows/test-app.js', import.meta.url), 'utf8')
  assert.ok(wf.includes(`-Dorg.gradle.jvmargs=${GRADLE_CAP.gradle} -Dkotlin.daemon.jvm.options=${GRADLE_CAP.kotlin}`), 'the workflow caps every Android build with the signature make-room stops')
  assert.ok(!/BOOT_NEED|mem >= 3500|const slots = |\b1024\b/.test(wf), 'the workflow has no memory threshold or reserve of its own — it asks capacity, and prints the reserve capacity reports')
  assert.ok(+run(['freemem']) >= 0 && +run(['freedisk', os.tmpdir()]) >= 0)
  // available memory = free + file-backed + purgeable pages — memory in use (active, inactive) never counts
  const vmFix = 'Mach Virtual Memory Statistics: (page size of 16384 bytes)\nPages free:                               1000.\nPages active:                            80000.\nPages inactive:                          70000.\nPages speculative:                         500.\nPages purgeable:                           100.\nFile-backed pages:                       60000.\n'
  assert.equal(macAvailableMB(vmFix), Math.round(((1000 + 60000 + 100) * 16384) / 1048576), 'active and inactive pages are in use: never available')
  if (MAC) { const live = macAvailableMB(run1('vm_stat', [])), got = freeMB(); assert.ok(Math.abs(got - live) <= Math.max(128, live * 0.15), `freeMB (${got}) is the vm_stat measure (${live}), not the kernel's memorystatus level`) }
  assert.match(run(['make-room', '--root', os.tmpdir()]), /available memory \d+ → \d+ MB \(measured\)/)
  // what one more of each kind costs, every part named
  assert.equal(cost('ios-runner').mb, cost('ios-sim').mb + 1200); assert.match(cost('ios-runner').basis, /^the simulator \d+ MB \((estimated|measured on this computer)\) \+ its test run 1200 MB \(estimated\)$/)
  assert.equal(cost('android-runner').mb, cost('emulator').mb + 2000 + 1500 + 400, 'an Android test run is charged the Gradle and Kotlin caps the plugin itself sets')
  assert.equal(needFor('android-runner'), RESERVE_MB + cost('android-runner').mb); assert.throws(() => cost('tablet'), /no such kind/)
  assert.deepEqual(emulatorFlags('darwin').slice(0, 2), ['-memory', String(EMU_RAM_MB)], 'the emulator\'s memory and its cost come from one number')
  // the rule: (available − the reserve) ÷ one
  assert.equal(reserveFor('darwin'), 0, 'no reserve on macOS'); assert.equal(reserveFor('linux'), 1024); assert.equal(reserveFor('win32'), 1024); assert.equal(RESERVE_MB, reserveFor(process.platform))
  assert.equal(fit(RESERVE_MB + 1199, 1200, 3), 0); assert.equal(fit(RESERVE_MB + 2400, 1200, 3), 2); assert.equal(fit(99999, 1200, 3), 3); assert.equal(fit(RESERVE_MB + 3600, 1200, 99), 3)
  if (MAC) assert.equal(fit(2853, 2400, 3), 1, 'the audited 8 GB Mac (2853 MB available) fits one simulator with its test run')
  // capacity reports the figures it decided from, and its count is that rule applied to them
  { const c = JSON.parse(run(['capacity', 'ios-runner', '--max', '3', '--beside', 'writer'])); assert.equal(c.count, fit(c.availableMB - c.besideMB, c.eachMB, 3)); assert.equal(c.besideMB, cost('writer').mb) }
  // decided from fixed figures, so it is a test on any computer: 10000 MB available
  assert.equal(capacityFor('writer', RESERVE_MB + 8400).count, 7, '(available − the reserve) ÷ 1200')
  assert.equal(capacityFor('writer', 10000, 2).count, 2, '--max caps it')
  assert.equal(capacityFor('ios-runner', 10000, 3).count, 3); assert.equal(capacityFor('ios-runner', 10000, 3, ['writer']).count, 3)
  assert.equal(capacityFor('ios-runner', RESERVE_MB + 4976, 3).count, 2); assert.equal(capacityFor('ios-runner', RESERVE_MB + 4976, 3, ['writer']).count, 1, 'the probes beside take one iPhone\'s room')
  assert.equal(capacityFor('ios-runner', RESERVE_MB + 2400, 3).count, 1); assert.equal(capacityFor('ios-runner', RESERVE_MB + 2399, 3).count, 0, 'one MB short of one: none — never into the reserve')
  assert.equal(capacityFor('android-runner', RESERVE_MB + 6459).count, 0); assert.equal(capacityFor('android-runner', RESERVE_MB + 6460).count, 1, 'the emulator + a build at the caps + the reserve')
  assert.throws(() => capacityFor('writer', 10000, 1.5), /--max must be a whole number/)
  assert.throws(() => run(['capacity', 'writer', '--max', 'abc']), /--max must be a whole number, got "abc"/); assert.throws(() => run(['capacity', 'writer', '--max', '-1']), /--max must be a whole number/)
  // a device's footprint: its own process tree, read from each process's own memory
  assert.deepEqual([...parseTopMem('PID    MEM\n12     848K\n13     120M+\n14     1.5G\n15     0B\n')].map(([p, m]) => [p, Math.round(m)]), [[12, 1], [13, 120], [14, 1536], [15, 0]])
  const rowsT = [{ pid: 10, ppid: 1, exe: 'launchd_sim', cmd: 'launchd_sim /Users/u/Library/Developer/CoreSimulator/Devices/UD-1/data/var/run/launchd_bootstrap.plist' }, { pid: 11, ppid: 10, exe: 'SpringBoard', cmd: 'SpringBoard' }, { pid: 12, ppid: 11, exe: 'x', cmd: 'x' },
    { pid: 20, ppid: 1, exe: 'launchd_sim', cmd: 'launchd_sim /Users/u/Library/Developer/CoreSimulator/Devices/UD-2/data/var/run/launchd_bootstrap.plist' }, { pid: 21, ppid: 20, exe: 'y', cmd: 'y' }]
  assert.equal(treeMB(rowsT, new Map([[10, 100], [11, 600], [12, 300], [20, 999], [21, 999]]), (r) => r.cmd.includes('/Devices/UD-1/')), 1000, 'one simulator: its launchd_sim and every process under it, never another simulator')
  {
    const home0 = process.env.APP_FACTORY_HOME; process.env.APP_FACTORY_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'cost-'))
    assert.deepEqual([cost('ios-sim').mb, cost('ios-sim').basis], [1200, 'the simulator 1200 MB (estimated)'], 'nothing measured yet: the estimate, said as one')
    assert.equal(recordCost('ios-sim', 150), false, 'its processes were not found'); assert.equal(recordCost('ios-sim', 9000), false, 'not one device')
    for (const mb of [900, 2000, 2000, 1000, 1100, 1000]) recordCost('ios-sim', mb)
    assert.deepEqual(JSON.parse(fs.readFileSync(costsFile(), 'utf8'))['ios-sim'], [2000, 2000, 1000, 1100, 1000], 'the last 5 only')
    assert.equal(cost('ios-sim').mb, 1100, 'their median — not the mean (1420), not the oldest')
    assert.equal(cost('ios-sim').basis, 'the simulator 1100 MB (measured on this computer)')
    // make-room's note: what it recorded, and what it could not
    assert.deepEqual(noteMeasured([{ kind: 'emulator', name: 'af-standard', mb: 2700 }, { kind: 'ios-sim', name: 'app-factory-iphone-se', mb: 40 }]), ['af-standard: 2700 MB while running (recorded)', 'app-factory-iphone-se: 40 MB while running (not recorded: its processes were not found)'])
    assert.equal(cost('emulator').mb, 2700, 'the recorded footprint is the emulator\'s cost from then on')
    // Linux: MemAvailable, and never more than the cgroup still allows (a container or CI runner is killed at memory.max)
    const mi = 'MemTotal:       16384000 kB\nMemFree:          512000 kB\nMemAvailable:    8388608 kB\n'
    assert.equal(linuxAvailableMB(mi), 8192)
    assert.equal(linuxAvailableMB(mi, 4 * 2 ** 30, 3 * 2 ** 30), 1024, 'a 4 GB cgroup with 3 GB used leaves 1 GB, whatever the machine has')
    assert.equal(linuxAvailableMB(mi, 2 * 2 ** 30, 3 * 2 ** 30), 0, 'over its limit: nothing')
    const fake = (files) => (p) => { if (!(p in files)) throw new Error('ENOENT'); return files[p] }
    assert.deepEqual(cgroupMemory(fake({ '/proc/self/cgroup': '0::/user.slice/run-1\n', '/sys/fs/cgroup/user.slice/run-1/memory.max': 'max\n', '/sys/fs/cgroup/user.slice/run-1/memory.current': '1073741824\n' })), { max: Infinity, current: 1073741824 }, 'v2 "max" is no limit')
    assert.deepEqual(cgroupMemory(fake({ '/proc/self/cgroup': '0::/docker/abc\n', '/sys/fs/cgroup/docker/abc/memory.max': '4294967296\n', '/sys/fs/cgroup/docker/abc/memory.current': '1073741824\n' })), { max: 4294967296, current: 1073741824 })
    assert.deepEqual(cgroupMemory(fake({ '/proc/self/cgroup': '12:memory:/docker/abc\n', '/sys/fs/cgroup/memory/memory.limit_in_bytes': '9223372036854771712\n', '/sys/fs/cgroup/memory/memory.usage_in_bytes': '524288000\n' })), { max: Infinity, current: 524288000 }, 'v1 "no limit" (near 2^63)')
    assert.deepEqual(cgroupMemory(fake({ '/sys/fs/cgroup/memory/memory.limit_in_bytes': '2147483648\n', '/sys/fs/cgroup/memory/memory.usage_in_bytes': '1073741824\n' })), { max: 2147483648, current: 1073741824 }, 'v1 limit')
    assert.deepEqual(cgroupMemory(fake({})), { max: Infinity, current: 0 }, 'no cgroup files: no limit')
    // Windows: available physical memory, and never more than the commit still available
    assert.equal(windowsAvailableMB(8 * 1048576, 2 * 1048576), 2048, 'plenty of RAM but 2 GB of commit left: 2 GB'); assert.equal(windowsAvailableMB(1048576, 8 * 1048576), 1024)
    // a test run's footprint: the flutter tool and xcodebuild for that device and all under them; on Android its own daemons
    const rowsR = [{ pid: 50, ppid: 1, exe: 'dart', cmd: 'dart flutter_tools.snapshot test integration_test -d S1' }, { pid: 51, ppid: 50, exe: 'xcodebuild', cmd: 'xcodebuild -destination id=S1' }, { pid: 52, ppid: 51, exe: 'clang', cmd: 'clang x.m' },
      { pid: 60, ppid: 1, exe: 'dart', cmd: 'dart flutter_tools.snapshot test -d S2' }, { pid: 70, ppid: 1, exe: 'java', cmd: 'java -Xmx2000m org.gradle.launcher.daemon.bootstrap.GradleDaemon 9' }, { pid: 71, ppid: 1, exe: 'java', cmd: 'java -Xmx8G GradleDaemon 9' },
      { pid: 80, ppid: 1, exe: 'dart', cmd: 'dart flutter_tools.snapshot test -d emulator-5554' }]
    const memR = new Map([[50, 400], [51, 700], [52, 300], [60, 999], [70, 1600], [71, 4000], [80, 450]])
    assert.equal(runFootprint(rowsR, memR, 'S1', 'ios'), 1400, 'one iPhone\'s run: its flutter tool, xcodebuild and what xcodebuild started — never another iPhone\'s')
    assert.equal(runFootprint(rowsR, memR, 'emulator-5554', 'android'), 450 + 1600, 'an Android run: its flutter tool and the run\'s own Gradle daemon — never one Android Studio started')
    const withSelf = [...rowsR, { pid: 90, ppid: 91, exe: 'node', cmd: 'node pipeline.mjs stale /tmp/flow-S1.log --device S1 --platform ios' }, { pid: 91, ppid: 1, exe: 'zsh', cmd: 'zsh -c node pipeline.mjs stale --device S1' }]
    assert.equal(runFootprint(withSelf, new Map([...memR, [90, 60], [91, 5]]), 'S1', 'ios', new Set([90, 91])), 1400, 'the command measuring and its shell name the device too, and are never counted')
    // a run is charged its peak
    assert.match(cost('ios-runner').basis, /its test run 1200 MB \(estimated\)$/); assert.match(cost('android-runner').basis, /its test run 3900 MB \(Gradle and Kotlin at the plugin's caps and the flutter tool, until measured\)$/)
    assert.equal(recordPeak('ios-run', 150), false, 'nothing running'); for (const mb of [900, 1500, 1200]) recordPeak('ios-run', mb)
    assert.equal(cost('ios-runner').mb, cost('ios-sim').mb + 1500, 'the highest measured, not the latest (1200) or the mean'); assert.match(cost('ios-runner').basis, /its test run 1500 MB \(peak measured on this computer\)$/)
    for (let i = 0; i < 6; i++) recordPeak('ios-run', 1000)
    assert.equal(cost('ios-runner').mb, cost('ios-sim').mb + 1500, 'a peak 7 checks ago is still among the last 20')
    for (let i = 0; i < 14; i++) recordPeak('ios-run', 1000)
    assert.equal(cost('ios-runner').mb, cost('ios-sim').mb + 1000, 'after 20 more checks it no longer counts')
    recordPeak('android-run', 2500); assert.equal(cost('android-runner').mb, cost('emulator').mb + 2500, 'measured, an Android run costs what it took, not its caps')
    assert.ok(!fs.readdirSync(process.env.APP_FACTORY_HOME).some((f) => f.endsWith('.tmp')), 'costs.json is replaced whole, never left half-written')
    fs.rmSync(process.env.APP_FACTORY_HOME, { recursive: true, force: true }); process.env.APP_FACTORY_HOME = home0
  }
  // the device lock names a folder by any path to it (/tmp vs /private/tmp, a trailing slash)
  assert.ok(samePath(os.tmpdir(), fs.realpathSync(os.tmpdir())) && samePath(`${os.tmpdir()}/`, os.tmpdir()) && !samePath(os.tmpdir(), os.homedir()) && !samePath(null, os.tmpdir()))
  // device-reset refuses a user's device before stopping anything that drives it
  if (process.platform !== 'win32') {
    const fd = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'fakedart-')), 'dart'); fs.copyFileSync('/bin/sh', fd); fs.chmodSync(fd, 0o755)
    const fake = spawn(fd, ['-c', 'sleep 30', 'FAKE-UDID-1234'], { stdio: 'ignore' }); sleepMs(300)
    assert.throws(() => run(['device-reset', 'FAKE-UDID-1234', '--platform', 'ios']), MAC ? /not one of the plugin's simulators/ : /exist only on macOS/)
    assert.equal(pidAlive(fake.pid), true, 'a process driving a device that is not the plugin\'s is never killed'); fake.kill()
  }
  // ran on a device: only what the scripts saw — a device test result, a screen explored on a device, probe seeing the app
  assert.deepEqual([...ranOn({ tests: { T1: { results: { widget: {}, 'ios-se': {} } } } })], ['ios'], 'a size test on the host is not a device')
  assert.deepEqual([...ranOn({ tree: { nodes: { N1: { seen: { shot: '.pipeline/baseline/N1-android.png' } }, N2: { seen: { shot: 'x.png' } } } } })], ['android'])
  assert.deepEqual([...ranOn({ ranOn: { android: {}, web: {} } })], ['android']); assert.deepEqual([...ranOn({ tests: { T1: { results: { widget: {} } } } })], [])
  assert.deepEqual(shownOn({ os: 'both', text: 'x' }, new Set(['android'])), ['android']); assert.deepEqual(shownOn({ os: 'ios', text: 'x' }, new Set(['android'])), [])
  assert.deepEqual(shownOn({ os: 'ios', text: 'the app does not build for iOS: pod install fails' }, new Set()), ['ios'], 'a build failure is reported for its platform')
  { // the fix stage fixes what the audit saw: a problem filed for a platform that never ran is in no inbox and blocks nothing
    const save1 = process.env.PIPELINE_DIR, d = fs.mkdtempSync(path.join(os.tmpdir(), 'ranon-')); process.env.PIPELINE_DIR = path.join(d, '.pipeline'); fs.mkdirSync(dir())
    const st = { features: [{ id: 'N1', status: 'failing', title: 'Pay' }], handoffs: [], runinfo: { stage: 'fix' }, ranOn: { android: {} }, findings: [
      { id: 'X1', feature: 'N1', severity: 'major', kind: 'layout', os: 'ios', text: 'iOS only, never run', status: 'open' },
      { id: 'X2', feature: 'N1', severity: 'major', kind: 'layout', os: 'both', text: 'seen on Android', status: 'open' }] }
    fs.writeFileSync(file(), JSON.stringify(st))
    assert.equal(JSON.parse(run(['status'])).blocking, 1, 'only X2 blocks'); const b = run(['brief']); assert.match(b, /X2/); assert.doesNotMatch(b, /X1/)
    st.runinfo.stage = 'audit'; fs.writeFileSync(file(), JSON.stringify(st)); assert.equal(JSON.parse(run(['status'])).blocking, 2, 'during the audit nothing is set aside — its devices have not all run yet')
    fs.rmSync(d, { recursive: true, force: true }); process.env.PIPELINE_DIR = save1
  }
  // the emulator: -gpu auto on every OS (the host GPU, else software), software forced only by the user's knob
  assert.deepEqual(emulatorFlags({}), ['-memory', '2048', '-cores', '2', '-gpu', 'auto'])
  // more emulators side by side: while one more fits — memory measured with the others running, 3 cores each, 6 GB disk
  const em = { want: 3, running: 1, freeMB: 9000, needMB: 3584, cores: 12, diskGb: 40 }
  assert.equal(moreEmulators(em), ''); assert.equal(moreEmulators({ ...em, running: 3 }), 'as many as asked for')
  // an emulator already running: a test build beside it needs the build and the reserve free now (else NOT ENOUGH MEMORY)
  assert.equal(roomBeside(RESERVE_MB + 3900, 3900).ok, true); assert.equal(roomBeside(RESERVE_MB + 3899, 3900).ok, false)
  assert.match(roomBeside(1295, 3900).why, new RegExp(`needs 3900 MB[^]*1295 MB available — ${RESERVE_MB + 3900 - 1295} MB more must be free`))
  assert.match(moreEmulators({ ...em, freeMB: 3000 }), /^memory: 3000 MB available, 3584 MB needed for one more/)
  assert.match(moreEmulators({ ...em, cores: 4 }), /^CPU: 4 cores, 3 for each emulator/); assert.equal(moreEmulators({ ...em, cores: 6 }), '', '6 cores: a second fits')
  assert.match(moreEmulators({ ...em, cores: 6, running: 2 }), /^CPU/); assert.match(moreEmulators({ ...em, diskGb: 5 }), /^disk: 5 GB free/)
  assert.throws(() => run(['emulator', 'af-x', '--sdk', os.tmpdir(), '--count', '0']), /--count must be a whole number of 1 or more/)
  assert.deepEqual([1, 2, 3].map((k) => instanceName('af-standard', k)), ['af-standard', 'af-standard-2', 'af-standard-3'], 'side by side: AVDs of their own, all the plugin\'s (af-…)')
  assert.throws(() => ensureInstanceAvd(os.tmpdir(), 'af-none', 'af-none-2'), /af-none has no system image recorded/)
  assert.throws(() => run(['emulator', 'af-x', '--sdk', os.tmpdir(), '--for', 'writer']), /--for android-runner \(the default\) or emulator/)
  assert.throws(() => run(['emulator', 'Pixel_8', '--sdk', os.tmpdir()]), /only the plugin's own emulators/)
  assert.deepEqual(emulatorFlags({ APP_FACTORY_EMULATOR_GPU: 'swiftshader_indirect' }).slice(-2), ['-gpu', 'swiftshader_indirect'])
  assert.throws(() => emulatorFlags({ APP_FACTORY_EMULATOR_GPU: 'auto -wipe-data' }), /must be an emulator -gpu mode/)
  // settled: two 3 s samples in a row ≤ 50% busy; steal (the host taking the CPU) counts as busy
  assert.equal(cpuBusy('cpu  100 0 100 800 0 0 0 0 0 0', 'cpu  150 0 150 900 0 0 0 0 0 0'), 50)
  assert.equal(cpuBusy('cpu  0 0 0 0 0 0 0 0', 'cpu  10 0 10 20 0 0 0 60 0 0'), 80, 'steal is busy')
  assert.equal(cpuBusy('cpu  0 0 0 0 0 0 0 0', 'cpu  0 0 0 50 50 0 0 0'), 0, 'iowait is idle')
  { let t = 0; const seq = [95, 80, 40, 70, 30, 20, 10], clock = () => t, sample = () => { t += 3000; return seq.shift() }
    assert.deepEqual(settleLoop(sample, 180, clock), { settled: true, seconds: 18, busy: [95, 80, 40, 70, 30, 20] }) }
  { let t = 0; assert.deepEqual(settleLoop(() => { t += 3000; return 90 }, 9, () => t), { settled: false, seconds: 9, busy: [90, 90, 90] }, 'never settled: it goes on after maxS') }
  // Android's dialogs: the focused window names the process (taken from a real emulator's dumpsys window and uiautomator dump)
  assert.deepEqual(systemDialog('  mCurrentFocus=Window{47bbcea u0 Application Not Responding: com.livestreetview.live_street_view}\n  mFocusedApp=ActivityRecord{a41604e u0 com.google.android.permissioncontroller/.GrantPermissionsActivity t9}'), { kind: 'not responding', process: 'com.livestreetview.live_street_view' })
  assert.deepEqual(systemDialog('mCurrentFocus=Window{1a2b u0 Application Error: com.android.systemui}'), { kind: 'stopped', process: 'com.android.systemui' })
  assert.equal(systemDialog('mCurrentFocus=Window{5c u0 com.example.app/com.example.app.MainActivity}'), null)
  const dump = '<node index="0" text="Close app" resource-id="android:id/aerr_close" class="android.widget.Button" package="android" clickable="true" bounds="[70,1138][1010,1264]" /><node index="1" text="Wait" resource-id="android:id/aerr_wait" class="android.widget.Button" package="android" clickable="true" bounds="[70,1264][1010,1390]" />'
  assert.deepEqual(buttonCenter(dump, 'android:id/aerr_wait'), [540, 1327]); assert.deepEqual(buttonCenter(dump, 'android:id/aerr_close'), [540, 1201]); assert.equal(buttonCenter(dump, 'android:id/aerr_mute'), null)
  assert.ok(appFocused('  mCurrentFocus=Window{d2177ff u0 com.example.app/com.example.app.MainActivity}', 'com.example.app'))
  assert.ok(!appFocused('mCurrentFocus=Window{1 u0 com.google.android.apps.nexuslauncher/.NexusLauncherActivity}', 'com.example.app') && !appFocused('mCurrentFocus=Window{1 u0 com.example.application/.Main}', 'com.example.app') && !appFocused('mCurrentFocus=Window{1 u0 Application Not Responding: com.example.app}', 'com.example.app'))
  assert.throws(() => run(['wait-app', 'emulator-5554', '--platform', 'android']), /wait-app <udid\|serial> --platform ios\|android --app <id>/)
  assert.equal(whose('com.example.app', 'com.example.app'), 'app'); assert.equal(whose('com.example.app:remote', 'com.example.app'), 'app')
  assert.equal(whose('com.android.systemui', 'com.example.app'), 'other'); assert.equal(whose('com.example.application', 'com.example.app'), 'other')
  // a real, connected phone or tablet — never the plugin's own emulator-NNNN serial, and never one that is offline/unauthorized
  assert.deepEqual(realAndroidDevices('List of devices attached\n0a388e93\tdevice usb:1-1 product:razor model:Nexus_7 device:flo\nemulator-5554\tdevice product:sdk_gphone64_arm64 model:sdk_gphone64_arm64\n192.168.1.5:5555\tunauthorized\n'),
    [{ serial: '0a388e93', state: 'device', model: 'Nexus_7' }], 'the emulator and the unauthorized Wi-Fi phone are both left out')
  assert.deepEqual(realAndroidDevices('List of devices attached\n'), [], 'no devices attached')
  // an iPhone/iPad devicectl has ever paired with, but is not plugged in or on the same network right now, is left out —
  // only connectionProperties.tunnelState decides that, the same value its own printed "State" column uses
  assert.deepEqual(realIosDevices({ result: { devices: [
    { identifier: 'A', connectionProperties: { tunnelState: 'unavailable' }, hardwareProperties: { udid: 'U-A' }, deviceProperties: { name: 'Paired, unplugged' } },
    { identifier: 'B', connectionProperties: { tunnelState: 'connected' }, hardwareProperties: { udid: 'U-B' }, deviceProperties: { name: 'Plugged in' } },
    { identifier: 'C', connectionProperties: { tunnelState: 'disconnected' }, hardwareProperties: { udid: 'U-C' }, deviceProperties: { name: 'On Wi-Fi, tunnel down' } },
  ] } }), [{ udid: 'U-B', identifier: 'B', name: 'Plugged in' }], 'only a connected tunnel can be driven')
  // a phone's own settings go back exactly as saved; Wi-Fi last, so a Wi-Fi-debugging link is cut only by the user's own state
  assert.deepEqual(phoneRestoreCmds({ fontScale: '1.15', night: 'no', wifi: '1', data: '0', accel: '1', rotation: '0' }), [
    ['shell', 'settings', 'put', 'system', 'font_scale', '1.15'], ['shell', 'cmd', 'uimode', 'night', 'no'], ['shell', 'settings', 'put', 'system', 'accelerometer_rotation', '1'],
    ['shell', 'settings', 'put', 'system', 'user_rotation', '0'], ['shell', 'svc', 'data', 'disable'], ['shell', 'svc', 'wifi', 'enable']])
  assert.deepEqual(phoneRestoreCmds({ fontScale: 'null', night: '', wifi: 'null', data: '', accel: '', rotation: '' }), [['shell', 'settings', 'delete', 'system', 'font_scale']], 'a value the phone never had is not invented')
  assert.equal(cost('android-build').mb, cost('android-runner').mb - cost('emulator').mb, 'beside a real phone only the build counts')
  assert.throws(() => run(['device-reset', 'ZD2228DZJ5', '--platform', 'android', '--sdk', '/nonexistent']), /real phone: it is never reset/)
  assert.throws(() => run(['phone', 'save', 'emulator-5554', '--sdk', '/x']), /is an emulator/)
  // the AVD's system image, as sdkmanager names it — an older AVD from the Play Store image is made again
  assert.equal(avdImageOf('hw.cpu.ncore=2\nimage.sysdir.1=system-images/android-35/google_apis_playstore/x86_64/\n'), 'system-images;android-35;google_apis_playstore;x86_64')
  assert.equal(avdImageOf('image.sysdir.1 = system-images\\android-35\\google_apis\\x86_64\\\r\n'), 'system-images;android-35;google_apis;x86_64'); assert.equal(avdImageOf('hw.lcd.density=420'), '')
  { const h = fs.mkdtempSync(path.join(os.tmpdir(), 'avdhome-')), xdg = path.join(h, '.config'), at = path.join(xdg, '.android', 'avd')
    fs.mkdirSync(at, { recursive: true }); fs.writeFileSync(path.join(at, 'af-standard.ini'), 'path=x')
    assert.equal(avdDir('af-standard', { XDG_CONFIG_HOME: xdg }, h), at, 'avdmanager under XDG_CONFIG_HOME: found there, not in ~/.android/avd')
    assert.equal(avdDir('af-standard', {}, h), at, 'the XDG default ~/.config too')
    assert.equal(avdDir('af-other', { XDG_CONFIG_HOME: xdg }, h), null)
    fs.rmSync(h, { recursive: true, force: true }) }
  // CPU: while an emulator runs, writers ≤ cores − 3 per emulator (at least 1), and never more than memory allows
  assert.equal(capacityFor('writer', 64000, 99, [], { cores: 8, emulators: 1 }).count, 5)
  assert.equal(capacityFor('writer', 64000, 99, [], { cores: 4, emulators: 1 }).count, 1)
  assert.equal(capacityFor('writer', 64000, 99, [], { cores: 2, emulators: 1 }).count, 1, 'at least one')
  assert.equal(capacityFor('writer', RESERVE_MB + 62400, 99, [], { cores: 8, emulators: 0 }).count, 52, 'no emulator: memory decides')
  assert.equal(capacityFor('writer', 3500, 99, [], { cores: 32, emulators: 1 }).count, 2, 'memory still caps it')
  assert.match(capacityFor('writer', 64000, 99, [], { cores: 8, emulators: 1 }).coresBasis, /8 cores − 3 for each of 1 running emulator\(s\) = 5/)
  assert.equal(runningEmulators([{ exe: '/sdk/emulator/qemu/linux-x86_64/qemu-system-x86_64', cmd: '/sdk/emulator/qemu/linux-x86_64/qemu-system-x86_64 -avd af-standard -memory 2048' }, { exe: 'C:\\sdk\\emulator\\qemu\\windows-x86_64\\qemu-system-x86_64.exe', cmd: 'qemu-system-x86_64.exe -avd af-standard' }, { exe: '/sdk/emulator/qemu/qemu-system-aarch64', cmd: 'qemu-system-aarch64 -avd Pixel_8' }, { exe: '/usr/bin/vim', cmd: 'vim -avd af-x' }]), 2, 'only the plugin\'s af-… emulators')
  // flutter commands run at low priority (nice -n 10) on every OS — under Git Bash on Windows too — so the emulator is served first
  { const mine = os.getPriority(), niced = +sh(`nice -n 10 "${process.execPath}" -e "console.log(require('os').getPriority())"`, { encoding: 'utf8' }).trim()
    assert.ok(niced > mine, `nice lowers the priority below the caller's: caller ${mine}, under nice ${niced}`) }
  return 'selftest ok'
}

// the command line only when run as `node pipeline.mjs …` — imported (by simulate.mjs), it only exports
const direct = process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)
if (direct) try {
  const argv = process.argv.slice(2)
  // Device commands never write state and can take minutes (device-reset waits for a boot): outside the write lock,
  // which other writers take over after 30 s. `devices real` only reads adb/devicectl, never the device lock itself
  // (unlike claim/release/status), so it is read-only the same way.
  const unlocked = ['stale', 'probe', 'wait-app', 'app-restart', 'device-reset', 'emulator', 'settle', 'avd-image', 'make-room', 'capacity', 'stop', 'cleanup', 'unblock', 'phone', 'maestro-install'].includes(argv[0]) || (argv[0] === 'devices' && argv[1] === 'real')
  console.log(argv[0] === 'selftest' ? selftest() : unlocked ? run(argv) : locked(() => run(argv)))
} catch (e) {
  console.error(`pipeline: ${e.message}`)
  process.exit(1)
}
