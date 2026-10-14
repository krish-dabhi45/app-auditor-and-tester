#!/usr/bin/env node
// Live check, on a Linux machine with KVM, of how the plugin runs the Android emulator. Run by .github/workflows/emulator.yml.
//   node scripts/emucheck.mjs --config before|after --avd <af-…> --apk <app.apk> --pkg <application id> --app <flutter app dir>
//                             [--writer-cpu <file: "user sys real" seconds of one widget test run>] --out <file.json>
// before — what v0.15 did: the emulator started with -gpu swiftshader on the AVD it is given (the Play Store image), the app
//   used as soon as sys.boot_completed is 1, beside it as many test writers as memory allowed, at normal priority.
// after — this version: `pipeline.mjs emulator` (-gpu auto, settled after boot), `pipeline.mjs capacity writer`'s count at
//   nice -n 10, and `pipeline.mjs probe` answering real "isn't responding" and "has stopped" dialogs.
// Both then run one scenario: 15 cold starts of the app with taps, under that load. Android's own event log (am_anr) counts
// every ANR of every process since boot. A writer is a CPU-bound process (one test writer's compile keeps about one core
// busy — --writer-cpu measures it). The functional checks of `after` fail the run; the numbers are the measurement.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { capacityFor, freeMB, systemDialog, emulatorFlags, avdDir, bootEmulator, ensureInstanceAvd, instanceName } from './pipeline.mjs'

const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null }
const config = arg('--config'), avd = arg('--avd'), apk = arg('--apk'), pkg = arg('--pkg'), appDir = arg('--app'), out = arg('--out')
if (!['before', 'after'].includes(config) || !avd || !apk || !pkg || !appDir || !out) throw new Error('usage: --config before|after --avd --apk --pkg --app --out')
const sdk = process.env.ANDROID_HOME, adbPath = path.join(sdk, 'platform-tools', 'adb'), P = path.join(path.dirname(fileURLToPath(import.meta.url)), 'pipeline.mjs')
const run = (cmd, args, t = 90000) => { try { return execFileSync(cmd, args, { encoding: 'utf8', timeout: t, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64e6 }) } catch (e) { return String(e.stdout || '') } }
const pipe = (...a) => execFileSync(process.execPath, [P, ...a], { encoding: 'utf8', timeout: 600000, stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const results = []
const check = (name, ok, detail) => { results.push({ name, ok: Boolean(ok), detail }); console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} — ${JSON.stringify(detail)}`) }
let serial = ''
const adb = (...a) => run(adbPath, ['-s', serial, ...a])
const median = (xs) => { const s = xs.filter((x) => x !== null).sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null }
const report = { config, avd, cores: os.availableParallelism(), totalMB: Math.round(os.totalmem() / 1048576) }

// 1. the emulator
const t0 = Date.now()
if (config === 'before') {
  // its own output kept (the workflow uploads it); up to 600 s — v0.15 gave up at 300 s, so a later boot is a failed start there
  const fd = fs.openSync(path.join(os.homedir(), '.app-factory-before-emulator.log'), 'w')
  spawn(path.join(sdk, 'emulator', 'emulator'), ['-avd', avd, '-memory', '2048', '-cores', '2', '-gpu', 'swiftshader', '-no-snapshot-save', '-no-audio'], { detached: true, stdio: ['ignore', fd, fd], env: { ...process.env, ANDROID_AVD_HOME: avdDir(avd) || '' } }).unref()
  let seenAt = null
  while (!serial && Date.now() - t0 < 600000) {
    await sleep(2000)
    const x = run(adbPath, ['devices'], 15000).split('\n').map((l) => l.split('\t')[0].trim()).find((d) => /^emulator-\d+$/.test(d))
    if (x && seenAt === null) seenAt = Math.round((Date.now() - t0) / 1000)
    if (x && run(adbPath, ['-s', x, 'shell', 'getprop', 'sys.boot_completed'], 15000).trim() === '1') serial = x
  }
  const secs = Math.round((Date.now() - t0) / 1000)
  report.boot = { booted: Boolean(serial), bootSeconds: serial ? secs : null, adbSawItAfterSeconds: seenAt, withinV015Limit300s: Boolean(serial) && secs <= 300, flags: '-memory 2048 -cores 2 -gpu swiftshader', settle: 'none (v0.15 used the emulator at sys.boot_completed)' }
  if (!serial) {
    report.results = []; report.ok = true
    fs.writeFileSync(out, JSON.stringify(report, null, 2)); console.log(`the emulator did not boot within ${secs} s`, JSON.stringify(report.boot)); process.exit(0)
  }
} else {
  // the real run's gate first: the emulator and a build beside it (android-runner) with 1 GB kept free. On a runner too
  // small for that (GitHub's private-repository runners: 2 cores, 8 GB) it refuses, as on such a computer; the emulator
  // alone (--for emulator, the gate device-reset uses) is then started for the rest of the check.
  let gate
  try { gate = JSON.parse(pipe('emulator', avd, '--root', appDir, '--sdk', sdk)) } catch (e) { gate = String(e.stderr || e.message).trim() }
  report.realRunGate = typeof gate === 'string' ? gate : 'passed: the emulator and a build beside it fit'
  if (typeof gate === 'string') check('the real run\'s gate refuses only for memory, with the figures', /NOT ENOUGH MEMORY: .*\d+ MB needed/.test(gate) && freeMB() < 7484 + 600, gate)
  let r = gate
  if (typeof gate === 'string') {
    try { r = JSON.parse(pipe('emulator', avd, '--root', appDir, '--sdk', sdk, '--for', 'emulator')) } catch (e) {
      // a computer too small to boot it in time: the plugin must stop with its message (untested android), never hang.
      // Only on 1 core — on 2 or more the emulator must boot and everything below must pass.
      const msg = String(e.stderr || e.message).trim()
      check('one core: the emulator does not boot within the plugin\'s 5 minutes, and the plugin says so and stops', report.cores < 2 && /did not boot within 5 minutes: [^]* — record it with untested android/.test(msg), msg.slice(0, 300))
      report.results = results; report.ok = results.every((x) => x.ok); fs.writeFileSync(out, JSON.stringify(report, null, 2)); process.exit(report.ok ? 0 : 1)
    }
  }
  serial = r.serial; report.boot = { ...r, flags: emulatorFlags().join(' ') }
  check('pipeline.mjs emulator: started, booted and settled, with the plugin\'s flags', r.started && r.serial && r.settle && r.settle.settled, r)
  check('pipeline.mjs emulator: an emulator already running is used as it is (no second one)', JSON.parse(pipe('emulator', avd, '--root', appDir, '--sdk', sdk, '--for', 'emulator')).serial === serial && run(adbPath, ['devices'], 15000).split('\n').filter((l) => /^emulator-\d+\s+device/.test(l)).length === 1, {})
}
report.renderer = adb('shell', "dumpsys SurfaceFlinger | grep -m 1 '^GLES:'").trim()
report.image = run(process.execPath, [P, 'avd-image', avd]).trim()
const inst = Date.now(); adb('install', '-r', apk); report.installSeconds = Math.round((Date.now() - inst) / 1000)

// 2. the writers' load: v0.15's count (memory only) at normal priority, or capacity writer's (memory and cores) at nice 10
const memOnly = capacityFor('writer', freeMB()).count
let writers = Math.min(memOnly, 8), basis = `memory only (${memOnly} fit; at most 8 here)`
if (config === 'after') {
  const c = JSON.parse(pipe('capacity', 'writer'))
  writers = c.count; basis = c.coresBasis || 'memory only — no running emulator was found'
  check('capacity writer: an emulator is running, so writers ≤ cores − 3 (at least 1)', c.coresBasis && c.count === Math.min(memOnly, Math.max(1, report.cores - 3)), c)
}
const wc = arg('--writer-cpu') && fs.existsSync(arg('--writer-cpu')) ? fs.readFileSync(arg('--writer-cpu'), 'utf8').trim().split(/\s+/).map(Number) : null
report.writerCoresMeasured = wc && wc[2] > 0 ? Math.round(((wc[0] + wc[1]) / wc[2]) * 100) / 100 : null
const nice = config === 'after' ? 'nice -n 10 ' : ''
const load = Array.from({ length: writers }, () => spawn('bash', ['-c', `exec ${nice}"${process.execPath}" -e "for(;;){}"`], { stdio: 'ignore', detached: true }))
await sleep(1500)
const niceOf = (pid) => { try { return +fs.readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ')[1].split(' ')[16] } catch { return null } }
report.load = { writers, basis, niceness: load.map((p) => niceOf(p.pid)) }
if (config === 'after') check('the writers\' load runs at low priority (nice 10)', report.load.niceness.every((n) => n === 10), report.load)

// 3. the scenario: 15 cold starts with taps, under the load
const scenarioAt = +adb('shell', 'date', '+%s').trim() // device clock: ANRs before it came while booting or settling
const starts = [], startRaw = []
for (let i = 0; i < 15; i++) {
  adb('shell', 'am', 'force-stop', pkg)
  const t = Date.now(), o = adb('shell', 'am', 'start', '-W', '-n', `${pkg}/.MainActivity`), m = o.match(/TotalTime: (\d+)/)
  starts.push(m ? +m[1] : null)
  // what `am start -W` said and how long it took (it is killed after 90 s) — the reason a start has no time
  startRaw.push({ seconds: Math.round((Date.now() - t) / 1000), status: (o.match(/Status: \S+/) || [o.trim().split('\n').pop() || '(no output)'])[0] })
  for (let k = 0; k < 3; k++) { adb('shell', 'input', 'tap', '540', String(1000 + 100 * k)); await sleep(300) }
  await sleep(2000)
}
for (const p of load) { try { process.kill(-p.pid, 'SIGKILL') } catch { /* gone */ } }
const anrLines = adb('logcat', '-b', 'events', '-d', '-v', 'epoch').split('\n').filter((l) => /\bam_anr\b/.test(l))
const byProcess = {}, inScenario = {}
for (const l of anrLines) {
  const m = l.match(/am_anr\s*:\s*\[\d+,\d+,([^,]+),/), k = m ? m[1] : '?', at = +(l.trim().match(/^(\d+)\./) || [, 0])[1]
  byProcess[k] = (byProcess[k] || 0) + 1
  if (at >= scenarioAt) inScenario[k] = (inScenario[k] || 0) + 1
}
report.scenario = { coldStartMs: starts, medianColdStartMs: median(starts), failedStarts: starts.filter((x) => x === null).length, starts: startRaw }
report.anrs = { total: anrLines.length, byProcess, whileTheAppWasUsed: Object.values(inScenario).reduce((t, n) => t + n, 0), whileTheAppWasUsedByProcess: inScenario, reasons: adb('logcat', '-d', '-s', 'ActivityManager:E').split('\n').filter((l) => /ANR in |Reason: /.test(l)).slice(-8).map((l) => l.trim()) }
console.log(JSON.stringify({ scenario: report.scenario, anrs: report.anrs }))

// 4. after: real dialogs, answered by probe — and wait-app instead of a fixed pause after a cold start
if (config === 'after') {
  adb('shell', 'am', 'force-stop', pkg); adb('shell', 'monkey', '-p', pkg, '1')
  const w = JSON.parse(pipe('wait-app', serial, '--platform', 'android', '--app', pkg, '--sdk', sdk))
  check('wait-app: after a cold start it returns as soon as the app has the screen, with how long that took', w.ready === true && w.seconds > 0 && w.seconds < 60, w)
  report.waitAppSeconds = w.seconds
  const probe = (app) => JSON.parse(pipe('probe', serial, '--platform', 'android', '--app', app, '--sdk', sdk))
  // what Android did meanwhile — its ANR events and the focused window — so a dialog that never shows says why
  const trace = []
  // the first dialog of that kind; any other one (a frozen app's leftover "isn't responding") is answered by probe, as in a run
  const dialogFor = async (ms, kind = null) => {
    for (const until = Date.now() + ms; Date.now() < until; await sleep(1000)) {
      const w = adb('shell', 'dumpsys', 'window'), d = systemDialog(w); trace.push((w.match(/mCurrentFocus=\S+ \S+ ([^}]*)\}/) || [, '?'])[1])
      if (d && (!kind || d.kind === kind)) return d
      if (d) probe(pkg)
    }
    return null
  }
  const anrEvents = () => adb('logcat', '-b', 'events', '-d').split('\n').filter((l) => /\bam_anr\b/.test(l)).length
  const hang = async () => {
    adb('shell', 'am', 'force-stop', pkg); trace.length = 0
    const before = anrEvents()
    adb('shell', 'am', 'start', '-W', '-n', `${pkg}/.MainActivity`, '--el', 'hang_ms', '90000')
    await sleep(15000) // on screen (a cold start here takes 10–17 s); the first tap puts its main thread to sleep for 90 s
    // input left waiting — near the top, clear of where the dialog's buttons appear (mid-screen), and no more once it is
    // up: a tap there would press "Close app" and kill the app (seen on this runner: taps at y 1100–1240)
    for (let k = 0; k < 8 && !systemDialog(adb('shell', 'dumpsys', 'window')); k++) { adb('shell', 'input', 'tap', '540', '300'); await sleep(2000) }
    const d = await dialogFor(70000)
    hangInfo.push({ dialog: d, newAnrEvents: anrEvents() - before, focus: [...new Set(trace)].slice(-6) })
    return d
  }
  const hangInfo = []
  let d = await hang()
  check('a real "isn\'t responding" dialog for the app (its main thread asleep 90 s)', d && d.kind === 'not responding' && d.process === pkg, hangInfo.at(-1))
  let pr = probe(pkg)
  check('probe: the app\'s ANR answered "Wait", the dialog gone, the app still running, next = settle and redo once', pr.state === 'not responding' && pr.dialog.whose === 'app' && pr.dialog.answered === 'Wait' && pr.dialog.cleared && pr.app === true && /settle/.test(pr.next), pr)
  d = await hang()
  pr = probe('com.example.someotherapp')
  report.hangs = hangInfo
  check('probe: another process\'s ANR answered "Wait" and never a finding about the app under test', d && pr.state === 'not responding' && pr.dialog.whose === 'other' && pr.dialog.answered === 'Wait' && pr.dialog.cleared && /Never a finding about the app/.test(pr.next), pr)
  // "has stopped": shown for a first crash only with these settings on; a crash right after it shows "keeps stopping" anyway
  adb('shell', 'settings', 'put', 'global', 'show_first_crash_dialog', '1'); adb('shell', 'settings', 'put', 'secure', 'show_first_crash_dialog_dev_option', '1')
  adb('shell', 'am', 'force-stop', pkg)
  let s = null
  for (let k = 0; k < 2 && !s; k++) { adb('shell', 'am', 'start', '-n', `${pkg}/.MainActivity`, '--ez', 'crash', 'true'); s = await dialogFor(30000, 'stopped') }
  pr = s ? probe(pkg) : null
  check('probe: the app\'s "has stopped" dialog closed, reported as a crash (critical)', s && s.kind === 'stopped' && pr && pr.state === 'stopped' && pr.dialog.whose === 'app' && pr.dialog.cleared && /critical finding --kind crash/.test(pr.next), { dialog: s, probe: pr })
  adb('shell', 'am', 'force-stop', pkg); await dialogFor(20000, 'none') // the frozen app's leftover dialogs answered first
  const quiet = JSON.parse(pipe('probe', serial, '--platform', 'android', '--app', pkg, '--sdk', sdk))
  check('probe with no dialog: the usual facts, no dialog', !quiet.dialog && quiet.device === true, quiet)
}

// 5. after: several emulators side by side. The plugin asks for 2; on this runner its CPU rule (3 cores per emulator) allows
// one — checked live. Then the mechanism itself, started directly: the copy <avd>-2 is made from the same image and phone,
// boots beside the first with its own serial, takes the app and is ready, while the first keeps running.
if (config === 'after') {
  const two = JSON.parse(pipe('emulator', avd, '--root', appDir, '--sdk', sdk, '--for', 'emulator', '--count', '2'))
  check('emulator --count 2: no second emulator where the CPU cannot carry it, and it says why', report.cores >= 6 ? two.serials.length === 2 : two.serials.length === 1 && /^1 of 2: CPU: \d+ cores, 3 for each emulator/.test(two.count), { serials: two.serials, count: two.count })
  let b = null
  try { b = { made: ensureInstanceAvd(sdk, avd, instanceName(avd, 2)), ...bootEmulator(sdk, instanceName(avd, 2)) } } catch (e) { b = { error: String(e.message).slice(0, 300) } }
  const both = run(adbPath, ['devices'], 15000).split('\n').filter((l) => /^emulator-\d+\s+device/.test(l)).map((l) => l.split('\t')[0])
  let w2 = null
  if (b && b.serial) { run(adbPath, ['-s', b.serial, 'install', '-r', apk], 300000); run(adbPath, ['-s', b.serial, 'shell', 'monkey', '-p', pkg, '1']); w2 = JSON.parse(pipe('wait-app', b.serial, '--platform', 'android', '--app', pkg, '--sdk', sdk, '--max', '120')) }
  check(`a second emulator (${instanceName(avd, 2)}, made from ${avd}'s image and phone) boots beside the first, with its own serial, and runs the app`, b && b.serial && b.serial !== serial && both.includes(serial) && both.includes(b.serial) && w2 && w2.ready === true, { second: b, devices: both, waitApp: w2 })
  if (b && b.serial) run(adbPath, ['-s', b.serial, 'emu', 'kill'])
}

adb('emu', 'kill')
report.results = results; report.ok = results.every((r) => r.ok)
fs.writeFileSync(out, JSON.stringify(report, null, 2))
console.log(report.ok ? `all ${results.length} checks passed` : `${results.filter((r) => !r.ok).length} of ${results.length} checks FAILED`)
process.exit(report.ok ? 0 : 1)
