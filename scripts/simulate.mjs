// Runs workflows/test-app.js with fake agents (no Claude, no devices): checks which steps run, in what order and in
// parallel, for each scenario below — the audit stage (the default) and the fix stage. Run after every change to the
// workflow: node scripts/simulate.mjs
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { check as guardCheck } from './guard.mjs'
// the memory figures every device mock carries come from the script's own rule, with its estimates (no learned costs of
// this computer): a mock never hands the workflow a count the rule would not give
process.env.APP_FACTORY_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'sim-home-'))
const { fit, cost, RESERVE_MB } = await import('./pipeline.mjs')
// what `capacity` reports when `slots` iPhones fit (the audit sizes them with one writer beside), plus writers
const mem = (slots, writerSlots) => {
  const each = cost('ios-runner').mb, beside = cost('writer').mb, freeMemoryMB = RESERVE_MB + beside + slots * each + 100
  return { freeMemoryMB, reserveMB: RESERVE_MB, iosSlots: fit(freeMemoryMB - beside, each, 3), iosEachMB: each, iosBasis: cost('ios-runner').basis, besideMB: beside, writerSlots: writerSlots ?? fit(freeMemoryMB, cost('writer').mb, 99) }
}
const src = fs.readFileSync(new URL('../workflows/test-app.js', import.meta.url), 'utf8').replace(/^export const meta = /m, 'const meta = ')
const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor

const st = (b = 0, p = 0) => ({ blocking: b, pendingDevice: p })
const BR = (n) => Array.from({ length: n }, (_, i) => ({ name: `b${i + 1}`, nodes: [`N${i + 1}`] }))
const SETUP = { ready: true, reason: '', projectDir: '/p/app', iosHost: true, iosProject: true, androidSdk: true, hostOs: 'darwin', bundleId: 'com.x.app', applicationId: 'com.x.app', iosExecutable: 'Runner', baseline: 'analyze 2 issue(s); own tests 5 passed, 0 failed', baselineCommit: 'b0a5e11', iosApp: 'build/ios/iphonesimulator/My App.app', android: true, landscape: false }
// what `audit check` hands the fix stage
const FIX_SETUP = { ...SETUP, iosBase: 'IB', androidBase: 'AB', baselineDevices: ['ios-17', 'ios-se', 'ios-pro-max'], branches: BR(2), blocked: [] }
// the runinfo the audit's closing agent is told to record
const close0 = (p) => JSON.parse(p.match(/runinfo set <that file>`: (\{.*?\})\n/)[1])
let ci
async function sim(name, args, over = {}) {
  const calls = [], logs = [], prompts = {}, active = new Set()
  let maxPar = 0, maxWriters = 0
  const overlaps = []
  const fix = typeof args === 'string' ? /^\s*fix(?![\w-])/i.test(args) || /"stage"\s*:\s*"fix"/.test(args) : Boolean(args && args.stage === 'fix') // the workflow's own reading of what was typed
  const def = (label) => {
    if (label === 'setup') return fix ? FIX_SETUP : SETUP
    if (label === 'map') return { nodes: 4, branches: BR(2), blocked: [] }
    if (label === 'devices') return { ios: { standard: 'S1', small: 'S2', large: 'S3' }, android: { standard: 'af-standard' }, ...mem(3) }
    if (/^explore \d/.test(label)) return { seen: 2, missed: [], added: [], filed: [] }
    if (label.startsWith('consistency ios') || label === 'consistency android') return { compared: 2, regressions: [], table: 'N1: 0 regions — ok' }
    if (label === 'test-quality probes') return { probed: ['b1: lib/a.dart:3 → N1 fits failed'], weak: [], rewritten: [] }
    if (label === 'layout suspects') return { suspects: 2, proven: ['X1'], dismissed: ['lib/b.dart:9'], ...st() }
    if (label === 'final fixes') return { fixed: [], ...st() }
    if (label.startsWith('write ')) return { responsiveTests: 2, deviceOnly: [], flowTest: 'x', filed: [], ...st() }
    if (label === 'tests gate') return { ok: true, summary: 'coverage ok' }
    if (label.startsWith('test setup')) return { base: 'B', shards: [['a_flow_test.dart'], ['b_flow_test.dart'], ['c_flow_test.dart']], name: fix ? '\\b(N1)\\b' : '', runTests: true }
    if (label === 'android setup A1') return { base: 'A1', serials: ['emulator-5554'], shards: [['integration_test/app_auditor_and_tester/b1_flow_test.dart']], name: '', runTests: true }
    if (label === 'senior QA Android setup') return { serials: ['emulator-5554'] }
    if (label === 'explore setup') return { writerSlots: 2, serials: ['emulator-5554'] }
    if (label.startsWith('android setup')) return { base: 'A2', shards: [], name: '\\b(N1)\\b', runTests: true }
    if (label === 'iOS cross-check setup') return { base: 'XB', shards: [], name: null, runTests: false } // the Android phase changed nothing
    if (label.startsWith('test ')) return { testsRun: 5, passed: 5, failed: 0, testsFixed: [], filed: [], blocked: [], resolved: [], ...st() }
    if (label.startsWith('merge')) return { merged: [], rejected: [], ...st() }
    if (label.startsWith('plan fixes')) return { lanes: [], ...st() }
    if (label.startsWith('fix ')) return { fixed: [], pendingDevice: [], outsideLane: [], ...st() }
    if (label.startsWith('recheck')) return { rechecked: ['X5'], resolved: ['X5'], reopened: [], ...st() }
    if (label.startsWith('senior QA') && label !== 'senior QA setup') return { scenarios: ['1'], filed: [], ...st() }
    if (label.startsWith('final audit')) return { verdict: 'pass', passing: [], fixed: [], consistency: 'N1: 0 regions — ok', ...st() }
    if (label === 'final checks') return { coverageOk: true, strayOk: true, ownTestsOk: true, analyzeOk: true, widgetOk: true, output: 'ok' }
    if (label === 'audit report + close') return { summary: '- **Problems found:** 3', timing: 'paused' }
    if (label.startsWith('report')) return { summary: '- **Every problem in the app is fixed**', timing: 'ended', cleanup: 'cleanup: freed 1 MB' }
    return 'done' // an agent without a schema returns its final text
  }
  const agent = async (prompt, opts = {}) => {
    const label = opts.label || '?'
    calls.push(label); prompts[label] = prompt
    active.add(label); maxPar = Math.max(maxPar, active.size)
    maxWriters = Math.max(maxWriters, [...active].filter((l) => l.startsWith('write ')).length)
    if (active.size > 1) overlaps.push([...active].sort().join(' + '))
    await new Promise((r) => setTimeout(r, /^explore \d/.test(label) ? 8 : 2))
    active.delete(label)
    const o = over[label]
    return typeof o === 'function' ? o(calls.filter((c) => c === label).length) : o !== undefined ? o : def(label)
  }
  const parallel = async (fns) => Promise.all(fns.map((f) => f().catch(() => null)))
  const fn = new AsyncFunction('args', 'agent', 'parallel', 'phase', 'log', src)
  const res = await fn(args, agent, parallel, () => {}, (l) => logs.push(l))
  return { name, calls, logs, res, maxPar, maxWriters, overlaps, prompts }
}
const show = (x) => console.log(`\n## ${x.name}\n${x.calls.join(' | ')}\n→ stage=${x.res.stage} done=${x.res.done} maxParallel=${x.maxPar}`)
const bad = (x) => Object.entries(x.prompts).filter(([, p]) => /undefined|\[object Object\]|NaN|\$\{/.test(p)).map(([l]) => l)
const check = (cond, msg) => { if (!cond) { console.log(`   FAIL: ${msg}`); process.exitCode = 1 } else console.log(`   ok: ${msg}`) }
const together = (x, a, b) => x.overlaps.some((o) => o.includes(a) && o.includes(b))
const FIXING = (c) => /^(plan fixes|fix r|merge fixes|final|consistency|recheck)/.test(c)
const FIX = { stage: 'fix' }

// ───────────────────────────── the audit stage ─────────────────────────────
let x = await sim('audit (no input): the whole audit, nothing fixed', undefined)
show(x)
check(x.res.stage === 'audit' && x.res.done === true && x.calls[0] === 'setup' && x.calls.at(-1) === 'audit report + close', 'starts with setup, ends with the report and close')
check(!x.calls.some(FIXING), 'the audit plans, fixes, merges and finalizes nothing')
check(/change NOTHING in the app/.test(x.prompts['test r1 iOS runner 1']) && /change NOTHING in the app/.test(x.prompts['senior QA 1']), 'every agent is told the audit changes nothing in the app')
check(/\/app-auditor-and-tester:fix-app/.test(x.res.nextStep) && /runs only when they run that command/.test(x.res.nextStep) && !/\bcontinue\b/.test(x.res.nextStep) && /WAIT/.test(x.res.nextStep) && x.res.report === '/p/app/.pipeline/AUDIT_REPORT.md', 'it returns the report path and the next step: wait; the fix stage is /app-auditor-and-tester:fix-app, never "continue"')
check(/rules\/app-test\.md/.test(Object.values(x.prompts).join('\n')) && /rules\/responsive\.md/.test(Object.values(x.prompts).join('\n')) && !/skills\/(app-test|responsive)/.test(Object.values(x.prompts).join('\n')), 'the agents read the rules from rules/ — app-test and responsive are no longer commands')
check(together(x, 'devices', 'map'), 'the map and the device setup run at the same time')
check(x.prompts.setup.indexOf('devices claim') < x.prompts.setup.indexOf('Build the app now') && /make-room --root \. --gradle-only` — it stops this run's Gradle and Kotlin daemons now/.test(x.prompts.setup) && !/\n8\. /.test(x.prompts.setup), 'audit setup: the device lock before the build; its Gradle and Kotlin daemons stopped as it ends, not 11 minutes later')
check(x.calls.indexOf('explore setup') < x.calls.indexOf('write b1'), 'one build for all explorers, finished before the writers run flutter test')
check(together(x, 'explore 1', 'explore 2') && together(x, 'explore 1', 'write b1'), 'explorers on their own devices at once, while the tests are written')
check(/Your branches: b1 \(N1\)/.test(x.prompts['explore 1']) && /Your branches: b2 \(N2\)/.test(x.prompts['explore 2']) && /baseline\/<Nn>-ios-17\.png/.test(x.prompts['explore 1']) && /baseline\/<Nn>-ios-se\.png/.test(x.prompts['explore 2']), 'each explorer has its own branches; baselines are named after the device')
check(x.calls.indexOf('tests gate') > x.calls.indexOf('write b2') && x.calls.indexOf('tests gate') > x.calls.indexOf('explore 2'), 'the tests gate waits for the writers and the explorers')
check(/results "<your scratchpad>\/w-b1\.json" --on widget/.test(x.prompts['write b1']) && /--kind </.test(x.prompts['write b1']) && /--impact "/.test(x.prompts['write b1']), 'writers record each result; every finding has a kind and a plain-words impact')
check(together(x, 'test r1 iOS runner 1', 'test r1 iOS runner 3') && together(x, 'test r1 iOS runner 1', 'test-quality probes'), 'three iOS runners at once, with the test-quality probes')
check(/worktrees\/probe/.test(x.prompts['test-quality probes']) && /qa-r1-9 \(allowed: test\/app_auditor_and_tester\/\*\*\)/.test(x.prompts['merge r1']) && /qa-r1-1 \(allowed: integration_test\/app_auditor_and_tester\/\*\*\)/.test(x.prompts['merge r1']), 'the probes break code only in their worktree; only their test files are merged')
check(/--file-reporter json:"<your scratchpad>\/flow-S2\.json"/.test(x.prompts['test r1 iOS runner 2']) && /results "<that run's \.json report>" --on ios-se/.test(x.prompts['test r1 iOS runner 2']) && /results "<that run's \.json report>" --on android/.test(x.prompts['test A1 Android runner']), 'every runner records each test case\'s result on its device')
check(together(x, 'senior QA 1', 'senior QA 3') && together(x, 'senior QA 1', 'layout suspects'), 'the iOS senior QA testers at once, with the layout suspects')
check(/Run scenario\(s\) 1, 2, 7, 6 /.test(x.prompts['senior QA 1']) && /Run scenario\(s\) 3, 4, 8, 6 /.test(x.prompts['senior QA 2']) && /Run scenario\(s\) 5, 9, 6 /.test(x.prompts['senior QA 3']), 'the ten scenarios are split over the three iPhones (6 on each, 10 on Android)')
check(/this is the iPhone SE: scenario 6 includes the largest iOS text size/.test(x.prompts['senior QA 2']) && /font_scale 2\.0/.test(x.prompts['senior QA Android']), 'largest text size: iPhone SE and Android')
check(/Run, in order: scenario 5 \(navigation\)[^]*; scenario 7 the Android way section 8 gives; scenario 8[^]*scenario 10 the Android way[^]*; scenario 11: set the largest font size/.test(x.prompts['senior QA Android']) && x.calls.indexOf('senior QA Android') > x.calls.indexOf('test A1 Android runner') && x.calls.indexOf('test A1 Android runner') > x.calls.indexOf('senior QA 3'), 'iOS first, then Android: every flow test, then what Android does differently')
check(/never shut one down between rounds/.test(x.prompts['test setup r1']) && /already started and settled by your setup step; use exactly this serial/.test(x.prompts['test A1 Android runner']) && /settles each: serials = its "serials"/.test(x.prompts['android setup A1']), 'simulators stay booted through the iOS phase, the emulator through the Android phase')
check(/close and reopen the app \(`xcrun simctl terminate <udid> com\.x\.app` then `xcrun simctl launch/.test(x.prompts['senior QA 1']) && /am force-stop com\.x\.app/.test(x.prompts['senior QA Android']) && /to confirm a defect before filing it: reproduce it on a fresh install/.test(x.prompts['senior QA 2']), 'by hand the app is closed and reopened; a defect is confirmed on a fresh install')
check(/stale "<its log>" --device S2 --platform ios --app com\.x\.app/.test(x.prompts['test r1 iOS runner 2']) && /device-reset S2/.test(x.prompts['test r1 iOS runner 2']) && /probe S1 --platform ios --app com\.x\.app/.test(x.prompts['explore 1']), 'every device agent gets the scripted stuck ladder for its own device')
const close = x.prompts['audit report + close']
check(/"iosBase":"B"/.test(close) && /"androidBase":"A1"/.test(close) && /"baselineDevices":\["ios-17","ios-se","ios-pro-max"\]/.test(close) && /runinfo set/.test(close), 'the close records what the fix stage needs: the bases and the baseline devices')
check(/audit-report <that file>/.test(close) && /"devices":"iPhone 17 \(S1\), iPhone SE \(S2\), iPhone 17 Pro Max \(S3\), Android emulator af-standard"/.test(close) && /Real-user journeys by hand/.test(close) && /The tests themselves were tested/.test(close), 'the report lists the devices and only the scenarios that ran')
check(/audit done/.test(close) && /cleanup "\/p\/app"` \(no --done, no --devices/.test(close) && /timing pause "audit report ready/.test(close) && /devices release/.test(close), 'the audit is recorded, leftovers cleaned, the devices kept, the run paused and released')
check(/git status --porcelain -- \. ':!\.pipeline'/.test(x.prompts.setup) && /timing start audit/.test(x.prompts.setup), 'setup refuses uncommitted user work and starts the audit clock')
check(/it decides on its own whether a previous unfinished attempt here is still usable[^]*log exactly what it returns/.test(x.prompts.setup), 'setup logs init\'s own continue-or-clear decision instead of silently trusting or discarding old state')
check(/Build the app now, directly/.test(x.prompts.setup) && /never a reason to stop, ask, or wait/.test(x.prompts.setup) && /rm -rf build\/ios\/iphonesimulator/.test(x.prompts.setup) && /Never return ready=false because of a build/.test(x.prompts.setup) && /unblock --flutter/.test(x.prompts.setup) && /flutter" clean/.test(x.prompts.setup), 'audit setup builds the app itself without asking; a failed build is unblocked, cleaned and rebuilt once, and never stops the run')
check(/gem install cocoapods --user-install && export PATH="\$\(ruby -e 'puts Gem\.user_dir'\)\/bin:\$PATH"/.test(x.prompts.setup) && /export JAVA_HOME="[^"]+" && yes \| "[^"]+\/sdkmanager" --licenses/.test(x.prompts.setup) && /with `--install "<the package, exactly as the error names it>"`/.test(x.prompts.setup), 'a missing CocoaPods (then put on PATH), unaccepted SDK license, or missing SDK package is installed on the spot, with JAVA_HOME set')
check(/the tool could not be installed[^\n]*untested <ios\|android> "<the tool> could not be installed[^\n]*iosBuildIssue \/ androidBuildIssue = "tool" — never a finding/.test(x.prompts.setup) && /it still fails with an error in the app's own code or project files/.test(x.prompts.setup), 'a tool that cannot be installed is "not tested here"; only an error in the app\'s own code is a build finding')
check(/record it with `[^`]*baseline <baselineCommit>`/.test(x.prompts.setup), 'setup records the baseline commit the next start compares the app\'s code with')
check(/install it yourself, immediately, with `yes \|`[^]*never stop the run and never ask the user to install it themselves/.test(x.prompts.setup) && /Xcode itself \(the App Store, a human sign-in\) cannot be installed this way/.test(x.prompts.setup), 'every agent is told to self-install a missing tool rather than stop or ask, with Xcode named as the one honest exception')
check(/sdkmanager" --install "system-images;android-35/.test(x.prompts.devices) && /yes \|/.test(x.prompts.devices) && /never asking/.test(x.prompts.devices), 'a missing Android system image is installed before the run gives up on Android')
check(/stash push -u -m "app-auditor-and-tester: your uncommitted work, set aside before the audit" -- \. ':!\.pipeline'/.test(x.prompts.setup) && !/commit or stash them, then run again/.test(x.prompts.setup) && /devicesClaimed = false/.test(x.prompts.setup), 'uncommitted work is set aside (stashed), never refused or deleted; busy devices never stop setup')
check(/Nothing blocks you and nothing is waited for/.test(x.prompts['test r1 iOS runner 1']) && /not found — going on without it/.test(x.prompts['senior QA 1']), 'every agent unblocks locks instead of waiting, and goes on without a device that is not found')
check(/"skipped":\[\]/.test(x.prompts['audit report + close']) && /"stashed":""/.test(x.prompts['audit report + close']), 'nothing skipped and nothing stashed is recorded as such')
check(/xcrun simctl install <udid> "build\/ios\/iphonesimulator\/My App\.app"/.test(x.prompts['explore setup']) && /CFBundleIdentifier/.test(x.prompts.setup) && /aapt2" dump packagename/.test(x.prompts.setup), 'the app ids and the installed app come from the build')
check(bad(x).length === 0, `no undefined/NaN in any prompt ${bad(x).join(', ')}`)

x = await sim('audit: uncommitted changes → set aside, the audit runs; the report says how to restore them', undefined, { setup: { ...SETUP, stashed: 'git stash "app-auditor-and-tester: your uncommitted work, set aside before the audit" on branch main (lib/a.dart) — restore it with: git switch main && git stash pop' } })
show(x); check(x.res.done === true && x.calls.includes('test r1 iOS runner 1') && x.logs.some((l) => /set aside, not deleted/.test(l)) && /"stashed":"git stash \\"app-auditor-and-tester: your uncommitted work[^]*git switch main && git stash pop"/.test(x.prompts['audit report + close']), 'the run goes on; the stash and its restore command reach the report')

x = await sim('audit: the app does not build for iOS → the audit goes on with Android', undefined, { setup: { ...SETUP, iosBuilt: false, bundleId: '', iosApp: '' } })
show(x)
check(!x.calls.some((c) => /^test r\d iOS runner/.test(c) || /^senior QA \d/.test(c)) && x.calls.includes('test A1 Android runner') && x.calls.includes('senior QA Android') && /the app did not build for iOS/.test(x.prompts['audit report + close']) && x.res.done === true, 'no iOS step runs; Android, the report and the skip reason do')
check(/the Android emulator emulator-5554 — already started and settled by your setup step/.test(x.prompts['explore 1']) && /iOS: none — iOS is not tested in this run/.test(x.prompts.devices), 'explore runs on Android; no iPhone is set up')

x = await sim('audit: neither platform builds → tree and widget tests still run, report written', undefined, { setup: { ...SETUP, iosBuilt: false, androidBuilt: false } })
show(x); check(!x.calls.includes('devices') && x.calls.includes('map') && x.calls.includes('write b1') && x.calls.includes('tests gate') && !x.calls.some((c) => /^test |^explore|^senior QA/.test(c)) && x.calls.at(-1) === 'audit report + close' && /did not build for iOS[^"]*"[^\]]*did not build for Android/.test(x.prompts['audit report + close']), 'no device work; everything else runs and the report says why')

x = await sim('audit: devices busy → goes on without devices', undefined, { setup: { ...SETUP, devicesClaimed: false } })
show(x); check(!x.calls.includes('devices') && x.calls.includes('write b2') && !x.calls.some((c) => /^test |^explore \d|^senior QA/.test(c)) && /in use by another project's run/.test(x.prompts['audit report + close']) && x.res.done === true, 'nothing waits for the devices; the report says device testing did not run and why')

x = await sim('audit: the iPhone SE simulator cannot be made → goes on with the other iPhones', undefined, { devices: { ios: { standard: 'S1', small: '', large: 'S3' }, android: { standard: 'af-standard' }, ...mem(3) } })
show(x); check(x.calls.includes('test r1 iOS runner 2') && !x.calls.includes('test r1 iOS runner 3') && /iPhone SE: its simulator could not be found or created/.test(x.prompts['audit report + close']) && /found or created[^]*return "" for it and go on — never wait/.test(x.prompts.devices), 'two runners, the missing size is in the report')

x = await sim('audit: setup dies → the locks it may hold are released', undefined, { setup: null })
show(x); check(x.calls.join() === 'setup,release' && /devices release "\$\(pwd\)"/.test(x.prompts.release), 'a dead setup leaves no lock behind')

x = await sim('audit: no tree → locks released, stops', undefined, { map: { nodes: 0, branches: [], blocked: [] } })
show(x); check(x.calls.includes('release') && !x.calls.some((c) => c.startsWith('explore')) && x.res.aborted, 'releases the locks and stops before exploring')

x = await sim('audit: five branches, three writers fit → three at a time', undefined, { map: { nodes: 5, branches: BR(5), blocked: ['N5'] }, 'explore setup': { writerSlots: 3 } })
show(x); check(x.maxWriters === 3 && x.calls.filter((c) => c.startsWith('write ')).length === 5, 'three writers fit: all five branches get tests, three at a time')

x = await sim('audit: memory for five writers → all five at once (no fixed cap)', undefined, { map: { nodes: 5, branches: BR(5), blocked: [] }, 'explore setup': { writerSlots: 5 } })
show(x); check(x.maxWriters === 5 && /capacity writer --max 5/.test(x.prompts['explore setup']), 'five writers fit → five at once: no fixed limit of three')

x = await sim('audit: low memory with the devices up → one writer at a time', undefined, { map: { nodes: 5, branches: BR(5), blocked: [] }, 'explore setup': { writerSlots: 0 } })
show(x); check(x.maxWriters === 1 && x.calls.filter((c) => c.startsWith('write ')).length === 5 && x.logs.some((l) => /test writers: 1 at once/.test(l)), 'not even one fits with 1 GB kept free: the writers still run, one at a time')
check(/`[^`]*capacity writer --max 5` → writerSlots/.test(x.prompts['explore setup']), 'explore setup asks the script how many writers fit, with the devices up')

x = await sim('fix: low memory → the lanes are fixed one at a time', FIX, { 'plan fixes r1': { lanes: [{ lane: 'lane1', files: ['lib/a.dart'], findings: ['X1'] }, { lane: 'lane2', files: ['lib/b.dart'], findings: ['X2'] }], laneSlots: 1, ...st(2) } })
show(x); check(!together(x, 'fix r1 lane1', 'fix r1 lane2') && x.calls.includes('fix r1 lane2') && x.logs.some((l) => /2 lanes, 1 at once/.test(l)), 'both lanes are fixed, never at the same time')

x = await sim('audit: Linux → the emulator started, settled and gated by one script; flutter at low priority; Gradle capped', undefined, { setup: { ...SETUP, iosHost: false, hostOs: 'linux' }, devices: { ios: { standard: '', small: '', large: '' }, android: { standard: 'af-standard' }, ...mem(3) } })
const lin = x.prompts['test A1 Android runner']
check(/pipeline\.mjs" emulator af-standard --root "\/p\/app" --count 3` — run it with the Bash tool's timeout at 600000 ms/.test(x.prompts['android setup A1']) && /NOT ENOUGH MEMORY or NOT ENOUGH DISK/.test(x.prompts['android setup A1']) && Object.values(x.prompts).every((p) => !/-avd af-standard|swiftshader|emulator\/emulator" -avd/.test(p)), 'Linux: the emulator is started, settled and gated only through pipeline.mjs emulator — no emulator command line left to the agent')
check(/One command per file, run with the Bash tool's timeout at 600000 ms/i.test(lin) && /pipeline\.mjs" shard 1` → its one list/.test(lin) && /test <file> -d emulator-5554 /.test(lin), 'Android: one flow test file per command (each within the 10-minute limit, stale read between files), the files from shard 1')
check(/An Android "isn't responding" or "has stopped" dialog is never tapped by you: probe answers it/.test(lin) && /Run probe before each test file too/.test(lin) && /An Android "isn't responding"/.test(x.prompts['senior QA Android']) && !/An Android "isn't responding"/.test(x.prompts['test r1 iOS runner 1'] || ''), 'Android: the system dialog is answered by probe, never tapped by the agent (Android prompts only)')
check(/avd-image af-standard/.test(x.prompts.devices) && /create avd -n "af-standard" -k "system-images;android-35;google_apis;[^"]*" -d medium_phone --force/.test(x.prompts.devices) && !/playstore"/.test(x.prompts.devices), 'the emulator is made from the google_apis image (no Play Store), and an older af-standard is made again')
check(Object.values(x.prompts).every((p) => !/(?<!nice -n 10 |--flutter )"[^"]*\/flutter" (test|build|analyze|pub|clean)/.test(p)) && /nice -n 10 "[^"]*flutter" build apk/.test(x.prompts['explore setup']), 'every flutter command runs at low priority (nice -n 10)')
check(/GRADLE_OPTS="-Dorg\.gradle\.jvmargs=-Xmx2000m -Dkotlin\.daemon\.jvm\.options=-Xmx1500m" nice -n 10 "[^"]*flutter" test <file>/.test(lin) && /make-room --root "\/p\/app" --gradle-only/.test(lin) && /GRADLE_OPTS=[^`]*build apk --debug` once, then `[^`]*make-room --root "\/p\/app" --gradle-only/.test(x.prompts['explore setup']), 'Android builds and device tests run with Gradle capped, and its daemons are stopped after them')
check(/GRADLE_OPTS=[^`]*build apk --debug/.test(x.prompts.setup) && /make-room --root "\/p\/app"`/.test(x.prompts.devices) && /make-room --root "\/p\/app"`/.test(x.prompts['audit report + close']) && !/shut down every booted simulator/.test(x.prompts['audit report + close']), 'setup builds capped; the device setup and the close free memory with make-room, never with xcrun on Linux')
check(Object.values(x.prompts).filter((p) => /Project directory:/.test(p)).every((p) => /no sudo, no kill\/pkill\/killall\/taskkill/.test(p)), 'every agent is told never to touch the computer itself')
x = await sim('audit: macOS → the same emulator command as Linux', undefined)
check(x.prompts['test A1 Android runner'].includes(lin.slice(lin.indexOf('Android emulator af-standard:'), lin.indexOf('Leave the emulator running'))), 'one emulator command on every OS (flags, GPU and gate decided by pipeline.mjs)')
check(/pipeline\.mjs" scenario list android`/.test(x.prompts['senior QA Android']) && /scenario done android <n>/.test(x.prompts['senior QA Android']) && /scenario list ios-se`/.test(Object.entries(x.prompts).filter(([k]) => /^senior QA \d/.test(k)).map(([, v]) => v).join('\n')), 'senior QA continues a stopped attempt: scenarios recorded as done per device, skipped on restart')
check(/already shows as "seen \(…-ios-17\.png\)"/.test(x.prompts['explore 1']), 'a restarted explorer skips the nodes it already saw on its device')
check(['senior QA Android', 'senior QA 1', 'explore 1'].every((k) => /wait-app <(serial|udid)> --platform (android|ios) --app /.test(x.prompts[k]) && /Never pause a fixed time \(sleep N, or timeout N with tail -f on \/dev\/null — the guard refuses one of 5 s or more\)/.test(x.prompts[k])), 'after a launch wait-app, never a fixed pause')
check(/never move a problem to the platform that ran/.test(x.prompts['senior QA Android']) && /iPhone landscape and text ×3 are ios/.test(x.prompts['senior QA Android']) && /copied exactly as the element list or the source gives it, never retyped/.test(x.prompts['senior QA Android']) && /names every case it fails on exactly as the test prints it — "<case> text ×<scale>"/.test(x.prompts['senior QA Android']), 'a problem is filed for the platform it happens on; the report leaves out one that did not run')
check(Object.values(x.prompts).every((v) => !/\$\{/.test(v)), 'no prompt carries an unfilled ${…}')

x = await sim('audit: low memory → one iOS runner; senior QA on the iPhone SE only', undefined, { devices: { ios: { standard: 'S1', small: 'S2', large: 'S3' }, android: { standard: 'af-standard' }, ...mem(1) }, 'test setup r1': { base: 'B', shards: [['a_flow_test.dart', 'b_flow_test.dart']], name: '', runTests: true } })
show(x); check(x.calls.includes('test r1 iOS runner 1') && !x.calls.includes('test r1 iOS runner 2') && /simulator: iOS simulator S2/.test(x.prompts['senior QA 1']) && /scenario\(s\) 1, 2, 3, 4, 5, 6, 7, 8, 9 /.test(x.prompts['senior QA 1']), 'one runner; the one senior QA simulator is the smallest iPhone and runs every iOS scenario')

x = await sim('audit: two simulators → scenarios split in two', undefined, { devices: { ios: { standard: 'S1', small: 'S2', large: 'S3' }, android: { standard: 'af-standard' }, ...mem(2) } })
show(x); check(/simulator: iOS simulator S2/.test(x.prompts['senior QA 1']) && /simulator: iOS simulator S3/.test(x.prompts['senior QA 2']) && /1, 2, 3, 7, 6/.test(x.prompts['senior QA 1']) && /4, 5, 8, 9, 6/.test(x.prompts['senior QA 2']), 'the SE and the Pro Max split the scenarios')

x = await sim('audit: no Mac (Linux) → Android only', undefined, { setup: { ...SETUP, iosHost: false, hostOs: 'linux' }, devices: { ios: { standard: '', small: '', large: '' }, android: { standard: 'af-standard' }, ...mem(3) } })
show(x); check(!x.calls.some((c) => /iOS runner|senior QA \d/.test(c)) && x.calls.includes('test A1 Android runner') && /the Android emulator emulator-5554 — already started/.test(x.prompts['explore 1']), 'explore and every test on the Android emulator')
check(x.calls.includes('test-quality probes') && x.calls.includes('layout suspects') && /^First `[^`]*"app-auditor-and-tester: probes start"`/m.test(x.prompts['test-quality probes']) && /Base: the "app-auditor-and-tester: probes start" commit[^]*qa-r1-9/.test(x.prompts['merge r1']), 'no iPhone: the two checks that need no device run all the same, the probes merged from their own start commit')
check(/\(no iOS simulator here\)/.test(x.prompts['senior QA Android']) && /scenario 1 the Android way[^]*scenario 10 the Android way section 8 gives; scenario 11: set the largest font size/.test(x.prompts['senior QA Android']) && /"baselineDevices":\["android"\]/.test(x.prompts['audit report + close']), 'Android senior QA runs every scenario; the baselines are the emulator\'s')

// several emulators side by side when they fit: explorers, flow-test shards (worktrees, merged) and senior QA split across them
const E3 = ['emulator-5554', 'emulator-5556', 'emulator-5558']
x = await sim('audit: Linux with room for 3 emulators → Android work split across them', undefined, { setup: { ...SETUP, iosHost: false, hostOs: 'linux' }, devices: { ios: { standard: '', small: '', large: '' }, android: { standard: 'af-standard' }, ...mem(3) },
  'explore setup': { writerSlots: 2, serials: E3.slice(0, 2) },
  'android setup A1': { base: 'A1', serials: E3, shards: [['integration_test/app_auditor_and_tester/b1_flow_test.dart'], ['integration_test/app_auditor_and_tester/b2_flow_test.dart'], []] },
  'senior QA Android setup': { serials: E3 } })
show(x)
check(/--for emulator --count 2`/.test(x.prompts['explore setup']) && /the Android emulator emulator-5554 — /.test(x.prompts['explore 1']) && /the Android emulator emulator-5556 — /.test(x.prompts['explore 2']) && together(x, 'explore 1', 'explore 2'), 'explorers: one per emulator the setup started, at the same time (the count asked for = the branches, at most 3)')
const r1 = x.prompts['test A1 Android runner 1'] || '', r2 = x.prompts['test A1 Android runner 2'] || ''
check(r1 && r2 && !x.prompts['test A1 Android runner 3'] && together(x, 'test A1 Android runner 1', 'test A1 Android runner 2') && /\/p\/app\.worktrees\/a1/.test(r1) && /b1_flow_test\.dart/.test(r1) && /-d emulator-5554 /.test(r1) && /\/p\/app\.worktrees\/a2/.test(r2) && /-d emulator-5556 /.test(r2), 'flow tests: one shard per emulator, each in its own worktree on its own serial; an empty shard runs nothing')
check([r1, r2].every((r) => /do not stop Gradle — the other runners are still building/.test(r) && !/--gradle-only/.test(r)) && /qa-r1-5 \(allowed[^;]*; qa-r1-6 \(allowed/.test(x.prompts['merge rA1']) && /"app-auditor-and-tester: android A1 start" commit/.test(x.prompts['merge rA1']) && /once every runner is done: `[^`]*make-room --root "\/p\/app" --gradle-only`/.test(x.prompts['merge rA1']), 'no runner stops the others\' Gradle builds: it is stopped once, after the merge of their branches')
const qa = [1, 2, 3].map((i) => x.prompts[`senior QA Android ${i}`] || ''), nums = qa.map((q) => [...q.matchAll(/scenario (\d+)(?: \(|:| the Android)/g)].map((m) => +m[1]))
check(qa.every(Boolean) && qa.every((q, i) => q.includes(`Android emulator ${E3[i]} — already started`)) && JSON.stringify(nums.flat().sort((a, b) => a - b)) === JSON.stringify([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]) && together(x, 'senior QA Android 1', 'senior QA Android 3') && qa.every((q) => /never build it again/.test(q) && !/nice -n 10 "[^"]*flutter" build apk/.test(q)), 'senior QA: the 11 scenarios split across the 3 emulators, each once; built once by its setup, never by a tester')
check(/build apk --debug` once/.test(x.prompts['senior QA Android setup']) && /--for emulator --count 3`/.test(x.prompts['senior QA Android setup']) && /--count 3` — run it/.test(x.prompts['android setup A1']) && !/--for emulator/.test(x.prompts['android setup A1']), 'by-hand work gates on the emulator alone, test runs on an emulator with a build beside it')
x = await sim('audit: Linux, no emulator could be started → no Android test, said why', undefined, { setup: { ...SETUP, iosHost: false, hostOs: 'linux' }, devices: { ios: { standard: '', small: '', large: '' }, android: { standard: 'af-standard' }, ...mem(3) },
  'android setup A1': { base: 'A1', serials: [], shards: [] }, 'senior QA Android setup': { serials: [] } })
ci = close0(x.prompts['audit report + close'])
check(!x.calls.some((c) => /^test A1 Android runner|^senior QA Android( \d)?$/.test(c)) && ci.skipped.some((l) => /^Android: the flow tests did not run — no emulator could be started for them/.test(l)) && ci.skipped.some((l) => /^Android: the journeys by hand \(senior QA\) did not run — no emulator could be started for them/.test(l)), 'no emulator: no Android runner or tester runs, and section 8 says why')
// the audit of a real report: "android setup A1" stopped without a result — the flow tests did not run, nothing said why,
// and senior QA was skipped with them. Now senior QA still runs and section 8 names what did not.
x = await sim('audit: Linux, the flow tests\' setup gave no result → senior QA still runs, the report says what did not', undefined, { setup: { ...SETUP, iosHost: false, hostOs: 'linux' }, devices: { ios: { standard: '', small: '', large: '' }, android: { standard: 'af-standard' }, ...mem(3) },
  'android setup A1': null })
ci = close0(x.prompts['audit report + close'])
check(!x.calls.some((c) => /^test A1 Android runner/.test(c)) && x.calls.some((c) => /^senior QA Android( \d)?$/.test(c)) && ci.skipped.some((l) => /^Android: the flow tests did not run — preparing their run gave no result/.test(l)) && ci.platforms.android.tested === true && ci.platforms.android.note === 'the flow tests did not run (section 8)' && /"devices":"Android emulator af-standard"/.test(x.prompts['audit report + close']), 'a failed flow-test setup: senior QA runs, the devices name the emulator, and the platform note points at a real section 8 line')

x = await sim('audit: explore setup fails → no explorers; no baselines recorded; logged', undefined, { 'explore setup': null })
show(x); check(!x.calls.some((c) => /^explore \d/.test(c)) && x.calls.includes('write b1') && x.logs.some((l) => /exploring is skipped/.test(l)) && /"baselineDevices":\[\]/.test(x.prompts['audit report + close']), 'the writers still run; exploring is skipped and says why')

x = await sim('audit: the tests gate fails → no device testing, the report is still written', undefined, { 'tests gate': { ok: false, summary: 'NOT COVERED: N3' } })
show(x); check(!x.calls.some((c) => c.startsWith('test setup') || c.startsWith('senior QA')) && x.calls.at(-1) === 'audit report + close' && !/One automated journey/.test(x.prompts['audit report + close']), 'stops testing; the report says only what ran')

x = await sim('audit: fewer flow files than runners → no runner without tests', undefined, { 'test setup r1': { base: 'B', shards: [['integration_test/app_auditor_and_tester/a_flow_test.dart'], [], []], name: '', runTests: true } })
show(x); check(x.calls.includes('test r1 iOS runner 1') && !x.calls.includes('test r1 iOS runner 2') && !/qa-r1-2/.test(x.prompts['merge r1']), 'an empty shard starts no runner and is not merged')

x = await sim('audit: no iPhone 17 could be made → the SE explores', undefined, { devices: { ios: { standard: '', small: 'S2', large: 'S3' }, android: { standard: 'af-standard' }, ...mem(3) } })
show(x); check(/Your device: iOS simulator S2/.test(x.prompts['explore 1']) && !/-d  /.test(Object.values(x.prompts).join(' ')), 'explore uses the SE; no command with an empty device')

x = await sim('audit: a note typed after the command', 'focus on the checkout screens')
check(/The user's note for this run: "focus on the checkout screens"/.test(x.prompts.map) && x.res.stage === 'audit', 'free text becomes a note every agent reads; it is still the audit')

// ───────────────────────────── the fix stage ─────────────────────────────
x = await sim('fix: everything fixed', FIX)
show(x)
check(x.res.stage === 'fix' && x.res.done === true && x.calls.at(-1) === 'report + cleanup + release', 'the fix stage ends done with cleanup and release')
check(/audit check/.test(x.prompts.setup) && /"stage":"fix"/.test(x.prompts.setup) && /timing start fix/.test(x.prompts.setup), 'setup refuses unless the code is what the audit tested; marks the stage; resumes the clock')
check(/Build the app now, directly/.test(x.prompts.setup) && /never a reason to stop, ask, or wait/.test(x.prompts.setup), 'fix setup builds the app itself without asking')
check(!x.calls.some((c) => c === 'map' || /^(explore|write |tests gate|senior QA|layout suspects|test-quality)/.test(c)), 'no re-mapping, re-exploring, re-writing or re-auditing')
check(x.calls.indexOf('plan fixes r1') < x.calls.indexOf('test setup r1') && /affected IB/.test(x.prompts['test setup r1']), 'fixes first, then only the iOS tests the fixes affect since the audit\'s run')
check(/affected AB/.test(x.prompts['android setup A1']) && /--name '\\b\(N1\)\\b'/.test(x.prompts['test r1 iOS runner 1']), 'Android: only what changed since the audit\'s Android run')
check(together(x, 'consistency ios-17', 'consistency ios-se') && together(x, 'consistency ios-17', 'consistency ios-pro-max') && /baseline commit b0a5e11/.test(x.prompts['consistency ios-se']), 'the consistency check on every baseline device at once, against the audit\'s baseline')
check(x.calls.indexOf('final fixes') < x.calls.indexOf('consistency setup') && x.calls.indexOf('final checks') === x.calls.indexOf('final audit + fix') + 1, 'final: code fixes, the consistency check, the verdict, then the separate script checks')
check(/--done --devices/.test(x.prompts['report + cleanup + release']) && x.res.report === '/p/app/.pipeline/AUDIT_REPORT.md', 'done: full cleanup; the same report now shows each fix')
check(bad(x).length === 0, `no undefined/NaN in any prompt ${bad(x).join(', ')}`)
check(/every problem the audit report lists — critical, major and minor/.test(x.prompts['plan fixes r1']) && /every finding of the list is routed, none left out/.test(x.prompts['plan fixes r1']) && /FAILING WITH NO FINDING THAT NAMES THEM/.test(x.prompts['plan fixes r1']), 'the planner routes every problem the report lists, minor included, and settles every failing test no finding explains')
check(/finding resolve <Xn> --on ios-17 /.test(x.prompts['test r1 iOS runner 1']) && /finding resolve <Xn> --on ios-se /.test(x.prompts['test r1 iOS runner 2']) && /marked \[ios\] or \[both\]/.test(x.prompts['test r1 iOS runner 1']) && /finding resolve <Xn> --on android /.test(x.prompts['test A1 Android runner']), 'a runner confirms a pending fix on its own device, for that platform only')
check(/blocking 0 — every problem the report lists, critical, major and minor, and every one found while fixing, fixed and confirmed on a device/.test(x.prompts['final audit + fix']) && /Fixed, awaiting a device test[^]*do its check on the device it names/.test(x.prompts['final audit + fix']) && /every finding still in [^\n]*"Open findings"/.test(x.prompts['final fixes']), 'the final steps fix whatever is still open and confirm every waiting fix on its device; pass needs nothing left')
check(x.res.summary === '- **Every problem in the app is fixed**' && /the summary above, word for word/.test(x.res.nextStep) && /Add no statement of your own/.test(x.res.nextStep) && /Return summary = the "## 1\. Summary" section/.test(x.prompts['report + cleanup + release']), 'the fix stage returns the report\'s summary and what to tell the user — fix-app has something to show word for word')

x = await sim('fix: "fix" typed after the command', 'fix')
check(x.res.stage === 'fix' && /audit check/.test(x.prompts.setup), 'the word fix selects the fix stage')

x = await sim('audit: Linux without KVM → no emulator boot is tried; the report says why', undefined, { setup: { ...SETUP, iosHost: false, hostOs: 'linux' }, devices: { ios: { standard: '', small: '', large: '' }, android: { standard: '' }, androidSkip: 'KVM requires a CPU that supports vmx or svm', ...mem(3) } })
show(x); check(/emulator" -accel-check/.test(x.prompts.devices) && !x.calls.some((c) => /Android runner|senior QA Android|^explore \d/.test(c)) && /this computer cannot run one \(KVM requires a CPU that supports vmx or svm\)/.test(x.prompts['audit report + close']) && x.calls.includes('write b1') && x.res.done === true, 'the acceleration check runs first; without it nothing waits on a boot, the widget tests still run, and section 8 of the report gives the reason')

x = await sim('fix: no device → the fixes still run once, proven by widget tests', FIX, { setup: { ...FIX_SETUP, devicesClaimed: false } })
show(x); check(x.calls.includes('plan fixes r1') && !x.calls.some((c) => c.startsWith('test setup') || c.startsWith('android setup')) && x.logs.some((l) => /no device for the fix stage/.test(l)) && /"fixSkipped":\["Devices: the shared simulators/.test(x.prompts['report + cleanup + release']) && x.res.done === false, 'fixers run, device re-runs are skipped and recorded; not done')
check(x.prompts.setup.indexOf('devices claim') < x.prompts.setup.indexOf('Build the app now') && /make-room --root \. --gradle-only` — it stops this run's Gradle and Kotlin daemons now/.test(x.prompts.setup), 'fix setup: the device lock first, so its build\'s daemons are stopped as it ends')
check(/set aside before the fix stage/.test(x.prompts.setup) && !/or there are uncommitted changes/.test(x.prompts.setup), 'the fix stage sets uncommitted work aside before its audit check, instead of refusing')

x = await sim('fix: the code changed since the audit → refused', FIX, { setup: { ...FIX_SETUP, ready: false, reason: 'the code changed since the audit — run the audit again' } })
show(x); check(x.calls.join() === 'setup' && x.res.aborted && x.res.stage === 'fix', 'nothing runs when audit check refuses')

const lanes = { lanes: [{ lane: 'lane1', files: ['lib/a.dart'], findings: ['X1'] }, { lane: 'lane2', files: ['lib/b.dart', 'lib/c.dart'], findings: ['X2', 'X3'] }], laneSlots: 3, ...st(3) }
x = await sim('fix: two lanes in parallel → round 2 re-runs only the affected tests', FIX, {
  'plan fixes r1': lanes,
  'fix r1 lane1': { fixed: ['X1'], pendingDevice: [], outsideLane: [], ...st(2) },
  'fix r1 lane2': { fixed: ['X2'], pendingDevice: ['X3'], outsideLane: [], ...st(1) },
  'merge fixes r1': { merged: [], rejected: [], ...st(1) },
  'merge r1': { merged: [], rejected: [], ...st(1) }, // X3's flow test still fails
  'merge r2': { merged: [], rejected: [], ...st(0) },
})
show(x)
check(together(x, 'fix r1 lane1', 'fix r1 lane2'), 'the two lanes are fixed at the same time')
check(/Your worktree: remove a leftover one[^\n]*worktrees\/fix-lane1[^\n]*-b fix-r1-lane1/.test(x.prompts['fix r1 lane1']) && /compare "\/p\/app\.worktrees\/before-r1\.json" "<your scratchpad>\/after-lane1\.json" --before-root "\/p\/app"/.test(x.prompts['fix r1 lane1']), 'each lane fixes in its own worktree and proves no regression against the round\'s one "before" report')
check(/--file-reporter json:"\/p\/app\.worktrees\/before-r1\.json" --no-pub` in \/p\/app/.test(x.prompts['plan fixes r1']) && /never run it again/.test(x.prompts['fix r1 lane1']) && /never run it again/.test(x.prompts['fix r1 lane2']), 'the widget suite before a round runs once, in the planner, not once per lane')
{ const pl = x.prompts['plan fixes r1'], i = pl.indexOf('make-room --root "/p/app"`'), j = pl.indexOf('capacity writer --max 3')
  check(i >= 0 && j > i && !/--gradle-only/.test(pl.slice(i - 40, i + 40)) && /shut down \(memory only, nothing deleted\) while the lanes run/.test(pl), 'the planner shuts the devices down before the lanes, then sizes them — no emulator holding memory and 3 cores while no device is used') }
check(/finding fixed <Xn> --cause "<file:line — what was wrong, in words>" --change/.test(x.prompts['fix r1 lane1']) && /never resolve it yourself/.test(x.prompts['fix r1 lane1']) && /by hand: on <ios-se\|ios-17\|ios-pro-max\|android>\[ at <content size or font scale>\]/.test(x.prompts['fix r1 lane1']), 'fixers record the cause and fix, never resolve: each fix waits for its check on a simulator')
check(/section 5 step 8, the gaps around your fix/.test(x.prompts['fix r1 lane1']) && /found while fixing <Xn>:/.test(x.prompts['fix r1 lane1']) && /critical, major and minor alike/.test(x.prompts['fix r1 lane1']), 'each fixer looks for the same problem next to its fix and files and fixes what a test shows')
check(/fix-r1-lane2 \(allowed: lib\/b\.dart lib\/c\.dart test\/app_auditor_and_tester\/fix_X2_test\.dart test\/app_auditor_and_tester\/fix_X3_test\.dart\)/.test(x.prompts['merge fixes r1']) && /finding reopen <Xn>/.test(x.prompts['merge fixes r1']), 'the lanes are merged each against its own files; an unmerged lane\'s findings are reopened')
check(/finding reopen <Xn> "<test name> still fails/.test(x.prompts['test r1 iOS runner 1']), 'a fix whose test still fails on the device is reopened')
check(x.calls.includes('plan fixes r2') && /affected B/.test(x.prompts['test setup r2']) && !x.calls.some((c, i) => /Android/.test(c) && i < x.calls.indexOf('plan fixes r2')), 'round 2 fixes again and runs only the affected tests; no Android before the iOS phase ends')

x = await sim('fix: fixes waiting for their device check → re-checked on the device each names', FIX, { 'merge r1': { merged: [], rejected: [], ...st(1, 1) } })
show(x)
{ const rc = ['recheck r1 ios-17', 'recheck r1 ios-se', 'recheck r1 ios-pro-max'], at = rc.map((l) => x.calls.indexOf(l))
  check(at[0] === x.calls.indexOf('merge r1') + 1 && at[1] === at[0] + 1 && at[2] === at[1] + 1 && !together(x, rc[0], rc[1]) && !x.calls.includes('plan fixes r2'), 'after the merge, one iPhone at a time; resolved → no extra round')
  check(/starts with "by hand: on ios-se"/.test(x.prompts[rc[1]]) && !/each whose check is a flow test name/.test(x.prompts[rc[1]]) && /each whose check is a flow test name \(no runner ran it\)/.test(x.prompts[rc[0]]) && /content_size <size>/.test(x.prompts[rc[1]]) && /finding resolve <Xn> --on ios-se /.test(x.prompts[rc[1]]) && /None → return empty lists at once, without building/.test(x.prompts[rc[1]]), 'each re-check does the checks naming its own device at the text size named, the iPhone 17 also any flow test no runner ran') }

x = await sim('fix: round 2 changes nothing → stops, not done', FIX, {
  'merge r1': { merged: [], rejected: [], ...st(2) }, 'plan fixes r2': { lanes: [], ...st(2) },
  'test setup r2': { base: 'B2', shards: [], name: null, runTests: false },
  'final audit + fix': { verdict: 'fail', passing: [], fixed: [], consistency: '', ...st(2) },
})
show(x); check(x.res.done === false && x.logs.some((l) => /nothing to re-run/.test(l)) && x.calls.includes('android setup A1'), 'no re-run without a change; Android still runs; not done')

x = await sim('fix: an Android-only defect → fixed, then re-checked on iOS', FIX, {
  'test A1 Android runner': { testsRun: 5, passed: 4, failed: 1, testsFixed: [], filed: ['X9'], blocked: [], resolved: [], ...st(1) },
  'plan fixes rA1': { lanes: [{ lane: 'lane1', files: ['lib/home.dart'], findings: ['X9'] }], ...st(1) },
  'fix rA1 lane1': { fixed: ['X9'], pendingDevice: ['X9'], outsideLane: [], ...st(1) },
  'merge fixes rA1': { merged: [], rejected: [], ...st(1) },
  'test A2 Android runner': { testsRun: 1, passed: 1, failed: 0, testsFixed: [], filed: [], blocked: [], resolved: ['X9'], ...st(0) },
  'iOS cross-check setup': { base: 'XB', shards: [], name: '\\b(N1)\\b', runTests: true },
})
show(x)
check(/affected A1/.test(x.prompts['android setup A2']) && /--name '\\b\(N1\)\\b'/.test(x.prompts['test A2 Android runner']), 'Android round 2 runs only the tests of the changed nodes')
check(/emu kill/.test(x.prompts['iOS cross-check setup']) && /affected A1/.test(x.prompts['iOS cross-check setup']) && /-d S1 /.test(x.prompts['test iOS cross-check']) && /broken by an Android fix/.test(x.prompts['test iOS cross-check']), 'the emulator stopped; the iPhone 17 runs only what the Android fixes touched')
check(/affected XB/.test(x.prompts['final audit + fix']) && x.res.done === true, 'the final audit compares iOS with the cross-check; done')
check(/on S1 \(iOS simulator S1: `xcrun simctl boot S1`/.test(x.prompts['final audit + fix']), 'the final audit boots its iPhone first — the lanes before it ran with every device shut down')

x = await sim('fix: the Android lanes cannot fix the rest → no endless Android rounds', FIX, {
  'test A1 Android runner': { testsRun: 5, passed: 4, failed: 1, testsFixed: [], filed: ['X9'], blocked: [], resolved: [], ...st(1) },
  'final audit + fix': { verdict: 'fail', passing: [], fixed: [], consistency: '', ...st(1) },
})
show(x); check(x.calls.filter((c) => /^android setup/.test(c)).length === 1 && x.res.done === false, 'nothing a lane can fix → one Android round, not done')

x = await sim('fix: consistency setup fails → not done; the final audit is told', FIX, { 'consistency setup': null })
show(x); check(!x.calls.some((c) => /^consistency ios/.test(c)) && /The consistency check did not run/.test(x.prompts['final audit + fix']) && x.res.done === false && x.logs.some((l) => /consistency check ran on 0 of 3/.test(l)), 'without the consistency check the fix stage is not done')

x = await sim('fix: the audit took no baselines → not done', FIX, { setup: { ...FIX_SETUP, baselineDevices: [] } })
show(x); check(!x.calls.includes('consistency setup') && x.res.done === false && x.logs.some((l) => /no baseline screenshots/.test(l)), 'nothing proves the fixed screens look as before → not done')

x = await sim('fix: a weak final check → not done', FIX, { 'final checks': { coverageOk: true, strayOk: true, ownTestsOk: false, analyzeOk: true, widgetOk: true, output: 'own tests: 1 newly failing' } })
show(x); check(x.res.done === false && x.logs.some((l) => /app's own tests WORSE/.test(l)) && !/--done/.test(x.prompts['report + cleanup + release']), 'not done when the app\'s own tests got worse; the runner branches stay')

x = await sim('fix: no Android emulator → not done', FIX, { devices: { ios: { standard: 'S1', small: 'S2', large: 'S3' }, android: { standard: '' }, ...mem(3) } })
show(x); check(x.res.done === false && !x.calls.some((c) => /Android/.test(c)) && x.logs.some((l) => /Android test pass did not run/.test(l)), 'an app with Android is not done without its Android pass')

// ───────────────────────────── platforms: only what the app has; a setup limit is never a problem ─────────────────────────────
x = await sim('audit: an Android-only app on a Mac → no iOS step, iOS not applicable, no iOS problem', undefined, { setup: { ...SETUP, iosProject: false, bundleId: '', iosApp: '' }, devices: { ios: { standard: '', small: '', large: '' }, android: { standard: 'af-standard' }, ...mem(3) } })
show(x); ci = close0(x.prompts['audit report + close'])
check(!x.calls.some((c) => /iOS runner|^senior QA \d/.test(c)) && x.calls.includes('test-quality probes') && x.calls.includes('test A1 Android runner') && /the Android emulator/.test(x.prompts['explore 1']), 'an app with no ios/ project runs everything on Android')
check(ci.platforms.ios.inApp === false && ci.platforms.ios.tested === false && ci.platforms.ios.note === '' && !ci.skipped.some((s) => /^iOS/.test(s)), 'iOS is recorded as not part of the app — not as untested, and never as a problem')
check(x.logs.some((l) => /iOS: the app has no iOS project/.test(l)) && !x.logs.some((l) => /did not build for iOS/.test(l)), 'the run says why iOS is absent; no build failure is invented for it')
check(/only when iosProject and iosHost/.test(x.prompts.setup) && /never one the app has no project for/.test(x.prompts.setup) && /host --root \. --sdk "/.test(x.prompts.setup), 'setup builds a platform only when the app has it and this computer can build it, decided by the script')

x = await sim('fix: an iOS-only app → no Android step, and done without one', FIX, { setup: { ...FIX_SETUP, android: false, applicationId: '' }, devices: { ios: { standard: 'S1', small: 'S2', large: 'S3' }, android: { standard: '' }, ...mem(3) } })
show(x); check(!x.calls.some((c) => /Android/.test(c)) && x.res.done === true && !x.logs.some((l) => /Android test pass did not run/.test(l)), 'an app with no android/ project is done without an Android pass')

x = await sim('audit: the app has iOS but this computer has no Xcode → iOS not tested, said plainly, not a problem', undefined, { setup: { ...SETUP, iosHost: false }, devices: { ios: { standard: '', small: '', large: '' }, android: { standard: 'af-standard' }, ...mem(3) } })
show(x); ci = close0(x.prompts['audit report + close'])
check(ci.skipped.some((s) => /^iOS: not tested on this computer — iOS apps are built only on macOS with Xcode, and Xcode is not installed here; this is a limit of the test setup, not a problem in the app$/.test(s)) && ci.platforms.ios.inApp === true && ci.platforms.ios.tested === false && /cannot build iOS/.test(ci.platforms.ios.note), 'a missing Xcode is "not tested here" with the reason, in the report — never a finding')

x = await sim('audit: the app has Android but this computer has no Android SDK → Android not tested, not a problem', undefined, { setup: { ...SETUP, androidSdk: false }, devices: { ios: { standard: 'S1', small: 'S2', large: 'S3' }, android: { standard: '' }, ...mem(3) } })
show(x); ci = close0(x.prompts['audit report + close'])
check(!x.calls.some((c) => /Android/.test(c)) && ci.skipped.some((s) => /^Android: not tested on this computer — it has no Android SDK; this is a limit of the test setup, not a problem in the app$/.test(s)) && /no Android SDK/.test(ci.platforms.android.note), 'a missing Android SDK is "not tested here", never a build failure')

// an 8 GB Mac with no reserve: one iPhone and its tests fit (2400 MB of 2853) only without the probes beside — they run after
x = await sim('audit: one iPhone fits only without the probes beside → the probes run after its tests', undefined, { devices: { ios: { standard: 'S1', small: 'S2', large: 'S3' }, android: { standard: '' }, freeMemoryMB: 2853, reserveMB: 0, iosSlots: 1, iosEachMB: 2400, iosBasis: 'the simulator 1200 MB + its test run 1200 MB', besideMB: 0, writerSlots: 1 } })
{ const runner = x.calls.indexOf('test r1 iOS runner 1'), probe = x.calls.indexOf('test-quality probes'), qa = x.calls.findIndex((c) => /^senior QA \d$/.test(c)), sus = x.calls.indexOf('layout suspects')
  check(runner >= 0 && probe > runner && !together(x, 'test r1 iOS runner 1', 'test-quality probes') && qa >= 0 && sus > qa && !together(x, 'senior QA 1', 'layout suspects') && /run it once more without --beside/.test(x.prompts.devices), 'no room beside the iPhone: the probes run after its tests and the suspects after senior QA, never beside') }
// the audited 8 GB Mac: the app does not build for iOS and the emulator does not fit — said when exploring finds no device
x = await sim('audit: no device fits for exploring → said then, with why', undefined, { setup: { ...SETUP, iosBuilt: false, iosBuildIssue: 'code' }, devices: { ios: { standard: '', small: '', large: '' }, android: { standard: 'af-standard' }, ...mem(3) },
  'explore setup': { writerSlots: 1, serials: [], why: 'NOT ENOUGH MEMORY: available 2504 MB, 3584 MB needed' } })
ci = close0(x.prompts['audit report + close'])
check(ci.skipped.some((l) => /^No device could run the app for exploring — iOS: the app does not build for iOS \(section 3\); Android: no emulator started — NOT ENOUGH MEMORY: available 2504 MB, 3584 MB needed/.test(l)) && x.logs.some((l) => /^No device could run the app for exploring/.test(l)) && x.logs.findIndex((l) => /^No device could run/.test(l)) < x.logs.findIndex((l) => /^tests /.test(l)), 'no device for exploring: said before the test writers finish, in the log and section 8, with why')
check(x.calls.includes('test-quality probes') && x.calls.includes('layout suspects'), 'and the checks that need no device still run')
x = await sim('audit: the shared devices are busy → the exploring line says so, never "memory"', undefined, { setup: { ...SETUP, devicesClaimed: false } })
ci = close0(x.prompts['audit report + close'])
check(ci.skipped.some((l) => /^No device could run the app for exploring — the shared simulators and emulator were in use by another project's run\./.test(l)) && !ci.skipped.some((l) => /fitted in memory|did not fit/.test(l)), 'busy devices: the reason the run recorded')
x = await sim('audit: the iOS test round could not be prepared → the probes still run', undefined, { 'test setup r1': null })
check(x.calls.includes('test-quality probes') && x.calls.includes('merge r1') && /Base: the "app-auditor-and-tester: probes start" commit/.test(x.prompts['merge r1']), 'the probes need no device: they run and merge from their own start commit')
x = await sim('fix: refused at the start → its message is returned', FIX, { setup: { ...FIX_SETUP, ready: false, reason: 'the code changed since the audit — run the audit again' } })
check(x.res.aborted === true && x.res.message === 'the code changed since the audit — run the audit again', 'fix-app shows the refusal as the run gives it')
x = await sim('audit: findings carry their platform; setup limits are recorded as not tested', undefined)
check(Object.values(x.prompts).filter((p) => /Project directory:/.test(p)).every((p) => /--os <ios\|android\|both>/.test(p) && /is never a finding — record it with `[^`]*untested <ios\|android\|both>/.test(p)), 'every agent files a finding with its platform, and records a setup limit with untested')
check(['android setup A1', 'senior QA Android setup'].every((k) => /untested android "<its message>"` and return serials \[\] — a limit of this computer, never a problem in the app/.test(x.prompts[k])) && !Object.values(x.prompts).some((p) => /critical finding "Android emulator/.test(p)), 'too little memory, too little disk, or a failed boot is "not tested", never a problem in the app')
check(/--kind crash --os <ios\|android> --impact "the app cannot be built/.test(x.prompts.setup), 'a real build failure names its platform')
check(/not a defect: file nothing, only list it in dismissed/.test(x.prompts['layout suspects']), 'a layout suspect its tests disprove is not filed as a problem')
x = await sim('fix: the app has Android, this computer has no Android SDK → the fix stage can still finish', FIX, { setup: { ...FIX_SETUP, androidSdk: false }, devices: { ios: { standard: 'S1', small: 'S2', large: 'S3' }, android: { standard: '' }, ...mem(3) } })
show(x); check(x.res.done === true && !x.calls.some((c) => /Android/.test(c)) && !x.logs.some((l) => /Android test pass did not run/.test(l)), 'an Android pass this computer cannot run never blocks done — the report says Android was not tested here')

x = await sim('audit: the Android runner ran no test → Android is not recorded as covered', undefined, { 'test A1 Android runner': { testsRun: 0, passed: 0, failed: 0, testsFixed: [], filed: [], blocked: [], resolved: [], ...st() } })
ci = close0(x.prompts['audit report + close'])
check(ci.androidBase === null && ci.iosBase === 'B' && ci.platforms.android.note === 'the flow tests did not run (section 8)' && ci.skipped.some((l) => /^Android: the flow tests did not run — runner: 0 tests run/.test(l)), 'a device phase that ran nothing leaves no base: the fix stage then runs every Android flow test; the report says the flow tests did not run')
x = await sim('fix: the audit left no Android base → every Android flow test runs', FIX, { setup: { ...FIX_SETUP, androidBase: null } })
check(/name = "" \(every flow test\)/.test(x.prompts['android setup A1']) && !/affected/.test(x.prompts['android setup A1']), 'no earlier Android run to compare with: the first Android round runs all of them')

x = await sim('audit: a build tool cannot be installed → iOS not tested here, not an app bug', undefined, { setup: { ...SETUP, iosBuilt: false, iosBuildIssue: 'tool' } })
ci = close0(x.prompts['audit report + close'])
check(ci.skipped.some((s) => /^iOS: not tested on this computer — a build tool could not be installed/.test(s)) && !ci.skipped.some((s) => /critical problem/.test(s)) && /could not be installed/.test(ci.platforms.ios.note), 'a tool that would not install is a setup limit in the report, not "the critical problem in section 3"')
x = await sim('fix: the final audit stops its Android build\'s Gradle daemons', FIX)
check(/when done, `[^`]*make-room --root "\/p\/app" --gradle-only`/.test(x.prompts['final audit + fix']) && /device-reset itself fails[^`]*`[^`]*untested ios/.test(x.prompts['final audit + fix']), 'the final audit stops its daemons; a device that will not come back after a reset is "not tested", not an app hang')
x = await sim('fix: a consistency regression names the platform of its device', FIX)
check(/--kind layout --os ios --impact/.test(x.prompts['consistency ios-17']) && /--kind layout --os ios --impact/.test(x.prompts['consistency ios-se']), 'each consistency checker files on the platform of its own device')

// memory: one rule — 1 GB kept free, the rest used; the counts come from `pipeline.mjs capacity`, never a threshold here
x = await sim('audit: not even one iPhone fits with the reserve kept free → iOS not tested here, with the figures', undefined, { devices: { ios: { standard: 'S1', small: 'S2', large: 'S3' }, android: { standard: 'af-standard' }, ...mem(0, 1) } })
show(x); ci = close0(x.prompts['audit report + close'])
check(!x.calls.some((c) => /iOS runner|^senior QA \d/.test(c)) && x.calls.includes('test-quality probes') && x.calls.includes('test A1 Android runner') && /the Android emulator/.test(x.prompts['explore 1']), 'no iPhone simulator is booted into the reserve; Android still runs')
{ const m0 = mem(0, 1); check(ci.skipped.some((s) => s.startsWith(`iOS: not tested — this computer did not have the memory for one iPhone simulator and its test run: ${m0.freeMemoryMB} MB available, ${m0.iosEachMB + m0.besideMB + m0.reserveMB} MB needed (${m0.iosBasis} + ${m0.besideMB} MB for what runs beside it${m0.reserveMB ? ` + ${m0.reserveMB} MB always kept free` : ''})`)) && /\(estimated\)/.test(m0.iosBasis) && ci.platforms.ios.tested === false, 'the report gives the figures capacity reported, each part named, an estimate called one — a limit of this computer, not a problem in the app') }
check(/capacity ios-runner --max <how many iPhone udids you return that are not ""> --beside writer`/.test(x.prompts.devices) && /iosSlots = its "count", iosEachMB = its "eachMB", iosBasis = its "basis", besideMB = its "besideMB", reserveMB = its "reserveMB", freeMemoryMB = its "availableMB"/.test(x.prompts.devices) && /capacity writer` → writerSlots = its "count"/.test(x.prompts.devices), 'the device setup asks the script, field by field: the iPhones sized for their flow tests with the probes beside them, and the writers')
x = await sim('fix: no probes in the fix stage → the iPhones are sized without one beside', FIX)
check(/capacity ios-runner --max <how many iPhone udids you return that are not "">`/.test(x.prompts.devices) && !/--beside/.test(x.prompts.devices), 'the fix stage charges only what it runs')
x = await sim('fix: the audit used 3 iPhones, only 2 fit now → the consistency check runs in two batches', FIX, { devices: { ios: { standard: 'S1', small: 'S2', large: 'S3' }, android: { standard: 'af-standard' }, ...mem(2) } })
check(x.calls.includes('consistency setup') && x.calls.includes('consistency setup 2') && together(x, 'consistency ios-17', 'consistency ios-se') && !together(x, 'consistency ios-17', 'consistency ios-pro-max') && x.calls.indexOf('consistency setup 2') > x.calls.indexOf('consistency ios-se'), 'never more simulators at once than fit: the third baseline device is checked in a second batch')
check(/shut down the previous batch's simulators \(`xcrun simctl shutdown <udid>` for S1, S2\)/.test(x.prompts['consistency setup 2']) && /already built/.test(x.prompts['consistency setup 2']) && !/build ios --simulator/.test(x.prompts['consistency setup 2']) && /build ios --simulator/.test(x.prompts['consistency setup']) && x.res.done === true, 'the next batch frees the previous one first and does not build again; all three are compared, done')

x = await sim('fix: one iPhone fits → the consistency check, one device at a time', FIX, { devices: { ios: { standard: 'S1', small: 'S2', large: 'S3' }, android: { standard: 'af-standard' }, ...mem(1) } })
check(['consistency setup', 'consistency setup 2', 'consistency setup 3'].every((l) => x.calls.includes(l)) && !x.overlaps.some((o) => (o.match(/consistency ios/g) || []).length > 1), 'with one iPhone fitting, never two compared at once')

// fix lanes: the planner asks the script; as many lanes at once as it allows (the planner makes up to 3, by design)
const lanes3 = { lanes: [1, 2, 3].map((i) => ({ lane: `lane${i}`, files: [`lib/f${i}.dart`], findings: [`X${i}`] })), ...st(3) }
x = await sim('fix: three lanes, memory for two → two at a time', FIX, { 'plan fixes r1': { ...lanes3, laneSlots: 2 } })
check(/`[^`]*capacity writer --max 3` → laneSlots = its "count"/.test(x.prompts['plan fixes r1']) && together(x, 'fix r1 lane1', 'fix r1 lane2') && !together(x, 'fix r1 lane1', 'fix r1 lane3') && !together(x, 'fix r1 lane2', 'fix r1 lane3') && x.calls.includes('fix r1 lane3'), 'the planner measures; two lanes run together, the third after them')
x = await sim('fix: three lanes, memory for three → all at once', FIX, { 'plan fixes r1': { ...lanes3, laneSlots: 3 } })
check(together(x, 'fix r1 lane1', 'fix r1 lane3') && together(x, 'fix r1 lane2', 'fix r1 lane3'), 'all three lanes run together when they fit')

// what the user types: leading words, a JSON object, the note — and tablets only when asked for
x = await sim('audit: the setup agent reports the project declares tablets → still phones only', undefined, { setup: { ...SETUP, tablets: true } })
check(!/\+ tabletCases/.test(x.prompts['write b1']) && /no tablet\/iPad sizes: they are tested only when asked for at the start/.test(x.prompts['write b1']) && /never tablets: this run only tests tablet\/iPad sizes when/.test(x.prompts.setup) && x.logs.some((l) => /^tablet\/iPad sizes: not tested — not asked for at the start/.test(l)), 'nothing the project or the setup agent reports turns tablets on; every agent is told the run is phones only')
for (const [typed, stage, tab, note] of [['tablets', 'audit', true, null], ['fix tablets', 'fix', false, null], ['{"tablets":true} focus on checkout', 'audit', true, 'focus on checkout'], ['tablets focus on checkout', 'audit', true, 'focus on checkout'], ['this app supports iPad', 'audit', false, 'this app supports iPad'], ['{"tablets":"true"}', 'audit', true, null]]) {
  x = await sim(`typed: ${typed}`, typed)
  const w = x.prompts['write b1'] || x.prompts['final audit + fix'] || ''
  check(x.res.stage === stage && /\+ tabletCases/.test(w) === tab && (note ? new RegExp(`The user's note for this run: "${note}"`).test(x.prompts.map || x.prompts.setup) : !/The user's note for this run/.test(x.prompts.setup)), `"${typed}" → ${stage}, tablet sizes ${tab ? 'on' : 'off'}${note ? `, note "${note}"` : ''}`)
}
x = await sim('typed: this app supports iPad', 'this app supports iPad')
check(x.logs.some((l) => /your note mentions iPad or tablet, but tablet sizes are tested only when the audit is started with the word tablets/.test(l)), 'a note that mentions iPad never turns tablets on, and the run says so')
x = await sim('fix: the audit tested tablet sizes → the fix stage keeps them, whatever it is started with', FIX, { setup: { ...FIX_SETUP, tablets: true } })
check(/Screen sizes in this run: phoneCases \+ tabletCases/.test(x.prompts['fix r1 lane1'] || x.prompts['final audit + fix']) && x.logs.some((l) => /^tablet\/iPad sizes: tested — as the audit decided/.test(l)), 'every fix-stage agent knows the audit tested tablet sizes')
x = await sim('fix: started with tablets after a phones-only audit → the audit decides', 'fix tablets')
check(/Screen sizes in this run: phoneCases only/.test(x.prompts['final audit + fix']) && x.logs.some((l) => /the fix stage keeps the audit's choice \(phones only\)/.test(l)), 'the fix stage never tests a scope the audit did not')

// every command the prompts tell an agent to run passes the plugin's own guard — a refused command would stall a step
{
  const cmds = new Set()
  for (const run of [await sim('guard sweep: audit', undefined), await sim('guard sweep: fix', FIX), await sim('guard sweep: Linux', undefined, { setup: { ...SETUP, iosHost: false, hostOs: 'linux' }, devices: { ios: { standard: '', small: '', large: '' }, android: { standard: 'af-standard' }, ...mem(3) } })])
    for (const p of Object.values(run.prompts)) for (const m of p.matchAll(/`([^`\n]{3,})`/g)) cmds.add(m[1])
  const refused = [...cmds].filter((c) => guardCheck(c)).map((c) => `${guardCheck(c)}: ${c.slice(0, 120)}`)
  check(cmds.size > 100 && !refused.length, `all ${cmds.size} commands in the prompts pass the guard${refused.length ? ` — refused: ${refused.join(' | ')}` : ''}`)
}

// tablets/iPad: never inferred from the project, only from an explicit {"tablets":true} at the start
x = await sim('audit: an app that declares TARGETED_DEVICE_FAMILY 2 is still phones only by default', undefined)
check(!/\+ tabletCases/.test(x.prompts['write b1']) && !/tablet sizes/.test(x.prompts['audit report + close']), 'no {"tablets":true}: tablet sizes are never tested, whatever the project declares')
x = await sim('audit: {"tablets":true} turns tablet sizes on', { tablets: true })
check(/\+ tabletCases/.test(x.prompts['write b1']) && /tablet sizes \(744, 800 and 1376 points wide\)/.test(x.prompts['audit report + close']), 'an explicit {"tablets":true} is the only way tablet sizes run')

// a real Android phone: used by default when one is connected (the emulator when none is); its settings saved and put back; the build's memory checked
{
  const PH = 'ZD2228DZJ5', phoneDev = (serial, real = true) => ({ ios: { standard: 'S1', small: 'S2', large: 'S3' }, android: { standard: serial, ...(real ? { real: true } : {}) }, ...mem(3) })
  const onPhone = (serial) => ({ devices: phoneDev(serial), 'android setup A1': { base: 'A1', serials: [serial], shards: [['integration_test/app_auditor_and_tester/b1_flow_test.dart']], name: '', runTests: true }, 'senior QA Android setup': { serials: [serial] } })
  const all = (r) => Object.values(r.prompts).join('\n')
  x = await sim('audit: plain test-app, a phone connected → the phone, not the emulator', undefined, onPhone(PH))
  show(x)
  const dp = x.prompts.devices, ap = x.prompts['android setup A1'], qa = x.prompts['senior QA Android']
  check(/devices real --sdk/.test(dp) && /A phone listed → take the first one/.test(dp) && /phone save <that serial>/.test(dp) && /never create, boot or use the emulator in this run/.test(dp) && /None listed .* the plugin's emulator instead, android\.real = false: Android: run `export JAVA_HOME/.test(dp) && dp.indexOf('devices real') < dp.indexOf('avdmanager'), 'the device step looks for a phone first (saving its settings), and makes the emulator only when none is listed')
  check(!/pipeline\.mjs"? emulator |emu kill/.test(all(x)), 'no prompt starts or kills an emulator')
  check(/get-state/.test(ap) && /make-room --root "\/p\/app" --for android-build/.test(ap) && /untested android "the phone ZD2228DZJ5 is not connected/.test(ap), 'before the build: the phone is still connected, and the build has the memory it needs — else not tested, with why')
  check(/the phone is never reset/.test(qa) && !/device-reset (ZD2228DZJ5|<serial>) --platform android/.test(all(x)), 'a stuck app on the phone: reinstall, never device-reset')
  check(!/scenario 10 is not run/.test(qa), 'a cabled phone runs the no-connection scenario')
  check(close0(x.prompts['audit report + close']).androidPhone === PH && x.res.done === true, 'the audit records which phone it used, for the fix stage')
  check(/Android phone ZD2228DZJ5/.test(x.prompts['audit report + close']) && !/Android emulator ZD2228DZJ5/.test(all(x)), 'the report names the phone, never as an emulator')
  check(x.logs.some((l) => /^Android device: a connected Android phone if there is one, else the plugin's emulator — on a phone the app is uninstalled and reinstalled/.test(l)) && x.logs.some((l) => /^Android device: the phone ZD2228DZJ5$/.test(l)), 'the run says up front what it does to a phone, then which device it took')
  check(!bad(x).length, 'no undefined/NaN in any prompt (phone)')
  x = await sim('audit: plain test-app, no phone connected → the emulator', undefined)
  check(/devices real/.test(x.prompts.devices) && /avdmanager/.test(x.prompts.devices) && x.logs.some((l) => /^Android device: the plugin's emulator \S+ — no phone was connected$/.test(l)), 'no phone → the emulator, and the log says why')
  x = await sim('audit: the word phone is the default, not a different run', 'phone', onPhone(PH))
  check(close0(x.prompts['audit report + close']).androidPhone === PH && /A phone listed → take the first one/.test(x.prompts.devices), 'test-app phone = test-app')
  x = await sim('audit: {"phone":false} → the emulator only, even with a phone plugged in', '{"phone":false}')
  check(!/devices real/.test(x.prompts.devices) && /avdmanager/.test(x.prompts.devices) && x.logs.some((l) => /the plugin's emulator only/.test(l)), 'a phone plugged in only to charge can be left alone')
  x = await sim('audit: one named phone not connected → Android not tested, the emulator not used instead', '{"phone":"ZD2228DZJ5"}', { devices: { ...phoneDev(''), androidSkip: 'the phone ZD2228DZJ5 is not connected (devices real listed: [])' } })
  check(/Take only the one whose serial is ZD2228DZJ5/.test(x.prompts.devices) && /Android phone: the phone ZD2228DZJ5 is not connected .* the emulator is not used instead/.test(x.prompts['audit report + close']) && x.logs.some((l) => /no Android phone ZD2228DZJ5 was connected — the Android pass cannot run/.test(l)) && !/pipeline\.mjs"? emulator /.test(all(x)), 'a missing named phone is said plainly in the report and the log; nothing falls back to the emulator')
  x = await sim('audit: phone on Wi-Fi debugging → the no-connection scenario is not run', 'phone', onPhone('192.168.1.5:5555'))
  check(/scenario 10 is not run: the phone is connected over Wi-Fi debugging/.test(x.prompts['senior QA Android']), 'turning Wi-Fi off never cuts the test\'s own connection')
  x = await sim('fix: the audit used a phone → the fix stage uses that phone only', FIX, { setup: { ...FIX_SETUP, androidPhone: PH }, ...onPhone(PH) })
  check(/Take only the one whose serial is ZD2228DZJ5/.test(x.prompts.devices) && !/avdmanager/.test(x.prompts.devices), 'the fix stage compares on the device the audit photographed')
  x = await sim('fix: the audit used the emulator → no phone, even if asked', 'fix phone')
  check(!/devices real/.test(x.prompts.devices) && x.logs.some((l) => /phone in the fix stage's command is not used/.test(l)), 'the fix stage never switches device')
  const cmds = new Set()
  for (const r of [await sim('guard sweep: phone', 'phone', onPhone(PH)), await sim('guard sweep: fix on phone', FIX, { setup: { ...FIX_SETUP, androidPhone: PH }, ...onPhone(PH) })])
    for (const p of Object.values(r.prompts)) for (const m of p.matchAll(/`([^`\n]{3,})`/g)) cmds.add(m[1])
  const refused = [...cmds].filter((c) => guardCheck(c)).map((c) => `${guardCheck(c)}: ${c.slice(0, 120)}`)
  check(!refused.length, `all ${cmds.size} commands in the phone prompts pass the guard${refused.length ? ` — refused: ${refused.join(' | ')}` : ''}`)
}

let threw = false
try { await sim('an unknown stage', { stage: 'deploy' }) } catch (e) { threw = /unknown stage "deploy"/.test(e.message) }
check(threw, 'an unknown stage is refused')
fs.rmSync(process.env.APP_FACTORY_HOME, { recursive: true, force: true })
