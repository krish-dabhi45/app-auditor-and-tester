export const meta = {
  name: 'test-app',
  description: 'Two stages. Audit (default, no input): the app\'s tree from the code → explorers on the iPhone sizes ∥ size-matrix + flow tests → every flow test on 3 iPhones + Android, real-user journeys (permissions, dark mode, offline, interruptions), test-quality probes → .pipeline/AUDIT_REPORT.md, nothing in the app changed. Fix (/app-auditor-and-tester:fix-app, which runs this with {"stage":"fix"}): fixes in disjoint file lanes, affected-only re-runs on iOS then Android, the visual-consistency check, final checks; the report then shows each fix',
  whenToUse: 'Audit or fix an existing Flutter app (iOS + Android) in the current project folder. First run it with NO arguments: the audit — it maps the app into a tree, tests every screen on every phone size, text size, device and real-user scenario, and writes .pipeline/AUDIT_REPORT.md for the user to give to their head; it changes nothing in the app and ends by returning nextStep. When it starts, tell the user only that the audit started and where its report will be — which devices and steps run is decided during the run, so never list what it will test. When it ends, show the report path and the summary it returns exactly as returned, then wait: add no statement of your own about the run (why tests fail, what was set aside with git stash, what a problem means) — the report is the record; for anything more, quote its sections. The fix stage starts only when the user runs /app-auditor-and-tester:fix-app (it runs this workflow with {"stage":"fix"}): it fixes every problem found on the branch app-auditor-and-tester, re-tests, checks every fixed screen still looks as at the audit, and updates the same report with each fix. If the last run here was STOPPED part-way (/app-auditor-and-tester:stop) rather than finished, "continue" or "resume" means resuming that run as the stop command says. Nothing has to be prepared: uncommitted changes are set aside with git stash (the report says how to restore them), a missing build is built, stale lock files are removed, and a missing or busy device is gone on without — the run never waits or asks for these. The fix stage refuses only if the code changed since the audit. Optional: "maxTestRounds":3, "tablets":true (test the iPad/tablet sizes too — off by default, even if the project declares tablet support; only for an app actually developed for tablet/iPad; the fix stage keeps the audit\'s choice), "note":"<anything the run should know>". Typed text works too: leading words fix / audit / tablets, then a JSON object, then the note — e.g. `tablets focus on checkout`.',
  phases: [
    { title: 'Setup', detail: 'audit: run lock, branch app-auditor-and-tester with a baseline commit, the app builds, its own tests recorded, devices; fix: the code is exactly what the audit tested' },
    { title: 'Map', detail: 'the tree from the code: every screen, tab, dialog, sheet, drawer; branches and the files each uses' },
    { title: 'Explore + write', detail: 'one build, then one explorer per iPhone that fits with the memory reserve kept free (1 GB; none on macOS), up to 3 (baseline screenshots, device log) ∥ per branch a size-matrix widget test and a device flow test, as many writers as fit' },
    { title: 'Test', detail: 'audit: every flow test on the iPhone sizes that fit at once (up to 3) ∥ the test-quality probes; fix: fixes in file lanes, then only the affected tests' },
    { title: 'Senior QA', detail: 'audit: real-user journeys split across the iPhone sizes — first use, mistakes, volume, relaunch, navigation, screen size and largest text, interruptions, permissions refused, dark mode ∥ layout suspects proven or dismissed' },
    { title: 'Android', detail: 'the emulator booted once: every flow test (fix: only what changed); system back, edge to edge, font 200%, offline, permissions, dark mode; fix: the Android fixes re-checked on iOS' },
    { title: 'Report', detail: 'audit: .pipeline/AUDIT_REPORT.md from the records, devices shut down, locks released — waits for the user to run /app-auditor-and-tester:fix-app' },
    { title: 'Final', detail: 'fix: code fixes → the visual-consistency check on every baseline device at once → fixes and verdict → script checks; the report updated; cleanup' },
  ],
}

const obj = (required, properties) => ({ type: 'object', required, properties })
const str = { type: 'string' }
const int = { type: 'integer' }
const bool = { type: 'boolean' }
const strs = { type: 'array', items: str }
const STATUS = { blocking: int, pendingDevice: int }
const withStatus = (schema) => ({ ...schema, required: [...schema.required, 'blocking'], properties: { ...schema.properties, ...STATUS } })
const BRANCHES = { type: 'array', items: obj(['name', 'nodes'], { name: str, nodes: strs }) }
const SETUP = obj(['ready', 'reason', 'projectDir', 'iosHost', 'iosProject', 'hostOs', 'bundleId', 'applicationId', 'baseline', 'baselineCommit', 'android', 'androidSdk'], {
  baselineCommit: str, iosApp: str, ready: bool, reason: str, projectDir: str, iosHost: bool, iosProject: bool, androidSdk: bool, hostOs: str, bundleId: str, applicationId: str, iosExecutable: str,
  baseline: str, android: bool, landscape: bool, tablets: bool, androidPhone: str,
  // what setup could not do — the run goes on without it (never stops, waits or asks for these)
  iosBuilt: bool, androidBuilt: bool, iosBuildIssue: str, androidBuildIssue: str, devicesClaimed: bool, stashed: str,
  // the fix stage only: what the audit recorded
  iosBase: str, androidBase: str, baselineDevices: strs, branches: BRANCHES, blocked: strs,
})
const MAP = obj(['nodes', 'branches', 'blocked'], { nodes: int, branches: BRANCHES, blocked: strs })
const DEVICES = obj(['ios', 'android', 'freeMemoryMB', 'reserveMB', 'iosSlots', 'iosEachMB', 'iosBasis', 'besideMB', 'writerSlots'], { ios: obj(['standard', 'small', 'large'], { standard: str, small: str, large: str }), android: obj(['standard'], { standard: str, real: bool }), androidSkip: str, freeMemoryMB: int, reserveMB: int, iosSlots: int, iosEachMB: int, iosBasis: str, besideMB: int, writerSlots: int })
const EXPLORE = obj(['seen', 'missed', 'added', 'filed'], { seen: int, missed: strs, added: strs, filed: strs })
const WRITE = withStatus(obj(['responsiveTests', 'deviceOnly', 'flowTest', 'filed'], { responsiveTests: int, deviceOnly: strs, flowTest: str, filed: strs }))
const GATE = obj(['ok', 'summary'], { ok: bool, summary: str })
const ANDROID_SETUP = obj(['base', 'serials', 'shards'], { base: str, serials: strs, shards: { type: 'array', items: strs } })
const ROUND_SETUP = obj(['base', 'shards', 'name', 'runTests'], { base: str, shards: { type: 'array', items: strs }, name: str, runTests: bool })
const RUNNER = withStatus(obj(['testsRun', 'passed', 'failed', 'testsFixed', 'filed', 'blocked', 'resolved'], { testsRun: int, passed: int, failed: int, testsFixed: strs, filed: strs, blocked: strs, resolved: strs }))
const MERGE = withStatus(obj(['merged', 'rejected'], { merged: strs, rejected: strs }))
const LANES = withStatus(obj(['lanes'], { lanes: { type: 'array', items: obj(['lane', 'files', 'findings'], { lane: str, files: strs, findings: strs }) }, laneSlots: int }))
const FIXES = withStatus(obj(['fixed', 'pendingDevice', 'outsideLane'], { fixed: strs, pendingDevice: { type: 'array', items: str }, outsideLane: strs }))
const QA_RESULT = withStatus(obj(['scenarios', 'filed'], { scenarios: strs, filed: strs }))
const RECHECK = withStatus(obj(['rechecked', 'resolved', 'reopened'], { rechecked: strs, resolved: strs, reopened: strs }))
const PROBES = obj(['probed', 'weak', 'rewritten'], { probed: strs, weak: strs, rewritten: strs })
const SUSPECTS = withStatus(obj(['suspects', 'proven', 'dismissed'], { suspects: int, proven: strs, dismissed: strs }))
const CONSIST = obj(['compared', 'regressions', 'table'], { compared: int, regressions: strs, table: str })
const FINAL = withStatus(obj(['verdict', 'passing', 'fixed', 'consistency'], { verdict: { type: 'string', enum: ['pass', 'fail'] }, passing: strs, fixed: strs, consistency: str }))

// What the user typed after the command: leading words — `fix` or `audit` (the stage), `tablets` (test tablet/iPad sizes
// too) — then a JSON object anywhere ({"stage":"fix","tablets":true,"maxTestRounds":2,"note":"…"}), and the rest is a note
// for every agent. `fix tablets focus on checkout` = {stage: fix, tablets: true, note: "focus on checkout"}. A word in the
// note never changes the run: "this app supports iPad" stays a note — tablets are on only when asked for this way.
const parseArgs = (raw) => {
  if (typeof raw !== 'string') return raw || {}
  let t = raw.trim(), out = {}
  const j = t.indexOf('{'), k = t.lastIndexOf('}')
  if (j >= 0 && k > j) { try { out = JSON.parse(t.slice(j, k + 1)); t = `${t.slice(0, j)} ${t.slice(k + 1)}`.trim() } catch { out = {} } }
  for (let m; (m = t.match(/^(audit|fix|tablets|phone)(?![\w-])[\s,]*/i)); t = t.slice(m[0].length)) { const w = m[1].toLowerCase(); if (w === 'tablets') out.tablets ??= true; else if (w === 'phone') out.phone ??= true; else out.stage ??= w }
  if (t) out.note = out.note ? `${out.note} ${t}` : t
  return out
}
const ARGS = parseArgs(args)
const STAGE = ARGS.stage || 'audit'
if (!['audit', 'fix'].includes(STAGE)) throw new Error(`unknown stage "${STAGE}" — audit (the default) or fix`)
const AUDIT = STAGE === 'audit'
// ponytail: a workflow script cannot ask where its plugin lives, so install.sh (configure.mjs) writes these defaults for this machine.
const ROOT = ARGS.root || '/Users/mach/tools/app-auditor-and-tester'
const FLUTTER = ARGS.flutter || '/Users/mach/Flutter Workspace/flutter/bin/flutter'
const ANDROID_SDK = ARGS.androidSdk || '/Users/mach/Library/Android/sdk'
const JAVA_HOME = ARGS.javaHome || '/opt/homebrew/opt/openjdk@17'
const ANDROID_IMAGE = ARGS.androidImage || 'system-images;android-35;google_apis;arm64-v8a'
const MAX_TEST_ROUNDS = ARGS.maxTestRounds || 3
// iPad/tablet sizes are tested only when asked for at the start of the audit — never guessed from the project
// (TARGETED_DEVICE_FAMILY, the Android manifest). The fix stage keeps what its audit decided (TABLETS, after setup).
const TABLETS_ASKED = ARGS.tablets === true || ARGS.tablets === 'true'
// On-device by default: a connected Android phone is used when there is one (the first `devices real` lists), the
// plugin's emulator when there is none — the same test-app command either way. {"phone":"<serial>"} takes that phone
// only (one of several; no emulator instead), {"phone":false} the emulator only. The run uninstalls and reinstalls the
// app on the phone and changes its settings for a while; they are saved first and put back at release (phone save).
// The fix stage keeps the audit's phone (PHONE, after setup).
const PHONE_ASKED = ARGS.phone === false || ARGS.phone === 'false' ? false : typeof ARGS.phone === 'string' && ARGS.phone && ARGS.phone !== 'true' ? ARGS.phone : true
const PIPE = `${ROOT}/scripts/pipeline.mjs`
const QA = `${ROOT}/rules/app-test.md`
const RESP = `${ROOT}/rules/responsive.md`
const ADB = `"${ANDROID_SDK}/platform-tools/adb"`
// Every flutter command that can run Gradle (build apk, test -d <emulator>) caps its daemons for this run only: Flutter's
// template lets the Gradle daemon and the Kotlin daemon each take up to 8 GB (-Xmx8G), next to a 2 GB emulator. Measured:
// with this GRADLE_OPTS the daemons start with -Xmx… from it; the app's gradle.properties is not changed.
// Every flutter command runs at low priority (nice -n 10; Git Bash has nice on Windows too) — the build, the Gradle and
// Kotlin daemons it starts, the test compiles: beside the emulator they take only the CPU it leaves. At normal priority
// they starved it, and Android showed "isn't responding" for apps that were only waiting for a CPU.
const FL = `nice -n 10 "${FLUTTER}"`
const FLG = `GRADLE_OPTS="-Dorg.gradle.jvmargs=-Xmx2000m -Dkotlin.daemon.jvm.options=-Xmx1500m" ${FL}`
const FT = `${FLG} test`
const BUILD_NOISE = ['ios/Podfile.lock', 'ios/Runner.xcodeproj/project.pbxproj', 'ios/Runner.xcworkspace/**', 'ios/Flutter/**', '.metadata', 'android/local.properties', 'pubspec.lock']
const GIT_COMMIT = 'git add -A && git -c user.name=app-auditor-and-tester -c user.email=app-auditor-and-tester@localhost commit -q --allow-empty -m'
// Parallel agents commit in one repository: each commits only its own paths and retries while another holds git's index lock.
const COMMIT_OWN = (paths, msg) => `set --; for p in ${paths}; do [ -e "$p" ] && set -- "$@" "$p"; done; [ $# -eq 0 ] || for i in 1 2 3 4 5 6; do git add -A -- "$@" && git -c user.name=app-auditor-and-tester -c user.email=app-auditor-and-tester@localhost commit -q --allow-empty -m "${msg}" -- "$@" && break; sleep 2; done`
const SEVERITY = 'Severity and what counts as a defect: app-test rules E6 — every finding has its proof (R0 for layout).'
const FILE = (p) => `Every finding: \`${p} finding add <Nn or -> <critical|major|minor> --kind <layout|text|keyboard|tap-target|crash|navigation|data|backend|platform|permission|appearance|offline|hang|test|other> --os <ios|android|both> --impact "<what the user sees or cannot do, in plain words — no widget or code names; required for critical and major>" [--test "<the test that found it>"] "<details: steps or test, device, expected, observed, Evidence: …>"\` (app-test rules section 4). The --impact line goes into the report a non-developer reads. --os is where it happens (rule E6), never just the platform that ran: the device's platform for what you saw on a device; for a widget test, the platform of the cases it fails on — iPhone cases, iPhone landscape and text ×3 are ios, compact 320x568 and Android 411x914 at ×1/×2 are android, cases of both are both; a screen the app's code shows on one platform only is that platform. --kind backend: a server or API call that fails, hangs or whose error the app shows badly (offline: no connection at all; data: data kept or lost). A finding is a problem IN THE APP only: something this computer or the run could not do (no Xcode, no Android SDK, too little memory or disk, an emulator that will not boot, a device not found) is never a finding — record it with \`${p} untested <ios|android|both> "<what could not be tested, and why>"\`, and a platform the app has no project for is not tested and not mentioned at all. The report itself leaves out a problem on a platform the app did not run on and names it under "Not tested" — so never move a problem to the platform that ran. \`finding add\` refuses an --os that the size cases named in the finding do not show. One finding per cause: the same code line failing on several screens is one finding listing them all, with --test once for every test that cause fails (so none of those tests reads as unexplained). The same problem filed twice: \`${p} finding duplicate <Xn> <the Xm that stays> "<why>"\` — never \`finding resolve --no-fix\`, which tells the report it is not a problem. --impact says only what was seen — never "can", "may" or "could". The app's own text quoted in a finding (a label, a hint, an error) is copied exactly as the element list or the source gives it, never retyped. A size-test finding names every case it fails on exactly as the test prints it — \"<case> text ×<scale>\", e.g. \"iPhone SE 375x667 text ×3\" — the report reads them to say whether the problem shows at the normal text size on a normal phone.`
// a device test run: the log (-r expanded, a line per test, which \`stale\` reads) and the JSON report \`results\` records
const flow = (files, dev, name, platform) => `\`set -o pipefail; ${FT} ${files} -d ${dev} -x ${platform === 'ios' ? 'android' : 'ios'} -r expanded --file-reporter json:"<your scratchpad>/flow-${String(dev).replace(/[^\w-]/g, '_')}.json" --no-pub${name ? ` --name '${name}'` : ''} 2>&1 | tee "<your scratchpad>/flow-${String(dev).replace(/[^\w-]/g, '_')}.log"\``
let SCOPE = '' // the screen sizes this run tests, known once setup has run
const where = (dir, p) => `Project directory: ${dir} — an existing Flutter app with no PRD or contract: the app is the spec (app-test rules E1); its tree is .pipeline/TREE.md. Run every command there. The .pipeline/ state is written ONLY through \`${p} <command>\`; never edit .pipeline/ files by hand.${ARGS.note ? ` The user's note for this run: ${JSON.stringify(String(ARGS.note))} — follow it wherever it does not break the rules below.` : ''}
${AUDIT ? 'This is the AUDIT stage: find, prove and record every problem — change NOTHING in the app (lib/, ios/, android/, pubspec.yaml). Only this plugin\'s test files may be written. The user decides after reading the report whether the fix stage runs.' : 'This is the FIX stage: the audit\'s findings are in .pipeline/ and the user asked for them to be fixed.'}
Rules: "${QA}" section 0 (E1–E11) applies to you in full; layout rules are R0–R13 in "${RESP}". Never edit or delete the app's own tests, never add a package, never change the app's ids, versions, signing, orientations or device families (E11). This plugin's tests live only in test/app_auditor_and_tester/ and integration_test/app_auditor_and_tester/.
${FILE(p)}
The user is watching .pipeline/PROGRESS.md, .pipeline/TREE.md, .pipeline/TESTCASES.md and .pipeline/AUDIT_REPORT.md live. Report as you go with \`${p} log <your phase> "<what you are doing or what just happened>"\`: when you start, before every build or test run, and after each result. Keep each line short and factual.
Nothing blocks you and nothing is waited for: a git, flutter, pod or gradle command that fails on, or waits for, a lock or a stale build ("Waiting for another flutter command to release the startup lock", "index.lock': File exists", "database is locked", "Timeout waiting to lock", "The sandbox is not in sync with the Podfile.lock") → stop it, run \`${p} unblock --flutter "${FLUTTER}"\` (it removes those lock files), and run the command again once; still failing → \`${FL} clean\`, \`${FL} pub get\`, run it again once, then record the failure and go on. A device you were given that is not found (\`xcrun simctl\` says it is invalid or not found, \`adb devices\` does not list it within 300 s) → \`${p} log <your phase> "<device> not found — going on without it"\`, skip what needed it, and finish with what you did — never wait for it or ask; the run goes on with the devices that are there.
A command fails because something it needs is not installed yet, not broken (a missing Android system image, platform, build-tools package, or unaccepted SDK license; CocoaPods' \`pod\` not on PATH) — install it yourself, immediately, with \`yes |\` in front of anything that would otherwise ask you to confirm, then redo that one command once: never stop the run and never ask the user to install it themselves. Xcode itself (the App Store, a human sign-in) cannot be installed this way: setup already knows whether this computer can build iOS, and when it cannot, iOS is simply not tested here — never a finding.
Never ask the user a question during this run. If something is unclear, choose what keeps the app as it is, carry on, and record it with \`${p} finding add <Nn or -> minor --kind other --os both "DECIDED: <what you chose and why>"\`.
Read only what you need: never print a whole file with cat — grep -n, then read that range. A command output over 8 KB is cut to its first and last lines with the path of the full text — read that file the same targeted way.
Keep notes and scratch files outside the project (your scratchpad or /tmp); \`${p} stray\` fails on anything added outside the app's folders and this plugin's test folders.
Batch independent actions: reads, lookups and file writes that do not depend on each other go in ONE turn, as several tool calls at once. Only an action that needs the previous result waits for it.
Keep simple things simple: the shortest way that fully works — no extra steps, files, tools or retries.
Everything must be visible to the user: run every command in the foreground and wait for it. Never start a background, detached or headless process (no \`&\`, \`nohup\`, \`disown\`, background shell, \`claude -p\`) except the Android emulator window, and leave nothing of yours running. Whenever the app runs in a simulator, its Simulator window is open.
Never touch the computer itself: no sudo, no kill/pkill/killall/taskkill, no reboot or shutdown, no systemctl/launchctl/service, no swap, sysctl or /proc changes (the plugin's guard refuses them). Memory is freed only with \`${p} make-room\`; a stuck test or device only with \`${p} app-restart\` / \`${p} device-reset\`. A flutter command that builds for Android (build apk, test -d <emulator>) always starts with GRADLE_OPTS="-Dorg.gradle.jvmargs=-Xmx2000m -Dkotlin.daemon.jvm.options=-Xmx1500m", as the commands given to you do.
The plugin's skills and scripts are in ${ROOT} — where a skill writes \`<plugin>/scripts/…\`, run \`${ROOT}/scripts/…\`.${SCOPE}`
let P = `node "${PIPE}"`
let WHERE = where('.', P)
const TESTER = 'app-auditor-and-tester:tester'
const asTester = (prompt, opts) => agent(prompt, { ...opts, agentType: TESTER }).catch((e) => {
  log(`${opts.label}: tester sub-agent unavailable (${String(e && e.message || e).slice(0, 120)}) — running as a plain agent`)
  return agent(prompt, opts)
})
const STATUS_LAST = `Your last command: \`${P} status\`; return its "blocking" and "pendingDevice" values exactly as printed.`
const BUILD = (stepRef) => `Build the app now, directly — whether or not a build already exists from before this run is not your concern and never a reason to stop, ask, or wait: a missing or stale previous build is normal, so just build it. First \`${P} unblock --flutter "${FLUTTER}"\` (removes lock files a crashed or killed tool left behind), and \`rm -rf build/ios/iphonesimulator\` (only when iOS is built) so the next step finds exactly one .app and never an old one left by an earlier manual build. Then build each platform the app has and this computer can build, on its own — never one the app has no project for (that is not a problem, just not part of this app) — iOS (only when iosProject and iosHost): ${'`'}${FL} build ios --simulator --debug${'`'}; Android (only when android and androidSdk): ${'`'}${FLG} build apk --debug${'`'}:
   - it builds → iosBuilt / androidBuilt = true.
   - it fails, or it waits on something — "Waiting for another flutter command to release the startup lock", "index.lock': File exists", "database is locked", "Timeout waiting to lock", "The sandbox is not in sync with the Podfile.lock" — stop it (never wait), then once: \`${P} unblock --flutter "${FLUTTER}"\`, \`${FL} clean\`, \`${FL} pub get\`, for iOS \`(cd ios && pod install --repo-update)\` when ios/Podfile exists, for Android \`(cd android && ./gradlew --stop)\` when android/gradlew exists; then build it again.
   - the error names a missing tool rather than a code problem — install it yourself first, immediately, never asking, then redo the step above once more: "pod: command not found" → \`gem install cocoapods --user-install && export PATH="$(ruby -e 'puts Gem.user_dir')/bin:$PATH" && (cd ios && pod install --repo-update)\` (no sudo: it installs into your own gem directory, which is not on PATH — keep that export in front of the iOS build command too); "You have not accepted the license agreements" (Android) → \`export JAVA_HOME="${JAVA_HOME}" && yes | "${ANDROID_SDK}/cmdline-tools/latest/bin/sdkmanager" --licenses\` (on Windows the file is sdkmanager.bat); a missing Android platform or build-tools package named in the error → the same, with \`--install "<the package, exactly as the error names it>"\` instead of \`--licenses\`.
   - the tool could not be installed, or the same missing-tool error comes back after it → this computer cannot build that platform, which is not a problem in the app: \`${P} untested <ios|android> "<the tool> could not be installed: <the last lines>"\`, iosBuilt / androidBuilt = false and iosBuildIssue / androidBuildIssue = "tool" — never a finding.
   - it still fails with an error in the app's own code or project files (Dart, Swift, Kotlin, a Gradle or Xcode project setting) → the app does not build for that platform: unless \`${P} brief\` already lists an open finding that the app does not build for it (the fix stage re-checks the audit's build — file nothing new then), \`${P} finding add - critical --kind crash --os <ios|android> --impact "the app cannot be built for <iOS|Android> as it is, so it cannot be installed on that phone" "the app does not build for <platform> ${stepRef}: <the error lines>"\` and iosBuilt / androidBuilt = false, iosBuildIssue / androidBuildIssue = "code". Do not stop: the run goes on with the platform that built, and with the tree and the widget tests if neither did. Never return ready=false because of a build.
   ${IDS_FROM_BUILD} A platform that did not build: its ids are "".
   Then, when an Android build ran: \`${P} make-room --root . --gradle-only\` — it stops this run's Gradle and Kotlin daemons now; nothing builds Android again until a device step, and idle they hold 3.7–3.9 GB (measured).`
// Uncommitted changes would block the run: set aside (git stash, recoverable), never deleted, never waited on.
const STASH = (stage) => `set aside, never deleted and never waited on: if \`git status --porcelain -- . ':!.pipeline'\` prints anything and \`git rev-parse HEAD\` works, note the branch (\`git rev-parse --abbrev-ref HEAD\`) and run \`git -c user.name=app-auditor-and-tester -c user.email=app-auditor-and-tester@localhost stash push -u -m "app-auditor-and-tester: your uncommitted work, set aside before the ${stage}" -- . ':!.pipeline'\`; stashed = 'git stash "app-auditor-and-tester: your uncommitted work, set aside before the ${stage}" on branch <that branch> (<the files it listed>) — restore it with: git switch <that branch> && git stash pop'; \`${P} log setup "<stashed>"\`.`
const IDS_FROM_BUILD = `The ids come from what was built — never from the project files, where they can be variables (Flutter's own template has PRODUCT_NAME = "$(TARGET_NAME)"): iosApp = the one .app in build/ios/iphonesimulator/ (its path relative to the project); bundleId = \`/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "<iosApp>/Info.plist"\`; iosExecutable = the same with :CFBundleExecutable; applicationId = \`"$(ls -d "${ANDROID_SDK}"/build-tools/* | sort -V | tail -1)/aapt2" dump packagename build/app/outputs/flutter-apk/app-debug.apk\`.`

// ───────────────────────────── Setup ─────────────────────────────
phase('Setup')
const setup = await agent(AUDIT
  ? `${WHERE}
Set up the AUDIT, in order; stop at the first step that fails and return ready=false with the reason (exactly what failed, and what the user must do).
1. \`${P} claim\`. It fails → another run holds this project: return ready=false with its message. Then \`${P} init --tablets ${TABLETS_ASKED}\` — it decides on its own whether a previous unfinished attempt here is still usable (continues it, nothing of yours touched) or stale (clears its debris and starts clean); log exactly what it returns with \`${P} log setup "<its message>"\`, then \`${P} timing start audit\`.
2. This must be a Flutter app: pubspec.yaml exists and has \`sdk: flutter\` under dependencies. Not one → \`${P} release\`, return ready=false "not a Flutter app".
3. Git — never commit or discard the user's own work: if \`git rev-parse --is-inside-work-tree\` fails, \`git init -q\` (the app's files then become the baseline). If you ran git init, also make sure .gitignore has build/, .dart_tool/, .flutter-plugins-dependencies, ios/Pods/, android/.gradle/ (append the missing ones). Uncommitted changes are ${STASH('audit')} If \`git rev-parse HEAD\` fails (a repository with no commit yet), there is nothing to set aside: its files become the baseline commit in step 4. Then \`git switch -c app-auditor-and-tester\` (or \`git switch app-auditor-and-tester\` if that branch exists — a previous run's work continues).
4. Make sure .gitignore contains .pipeline/ (append it if missing). Copy "${ROOT}/templates/flutter/test/fits_screen.dart" to test/app_auditor_and_tester/fits_screen.dart (exactly; never edit it). If pubspec.yaml's dev_dependencies lack flutter_test or integration_test, add each as an SDK package (\`flutter_test: {sdk: flutter}\`, \`integration_test: {sdk: flutter}\`) — the only pubspec change allowed. Then \`${FL} pub get\` and \`${GIT_COMMIT} "app-auditor-and-tester: baseline"\`; baselineCommit = \`git rev-parse HEAD\` right after it; record it with \`${P} baseline <baselineCommit>\` (the next start compares the app's code with it to decide whether a stopped run can continue).
5. \`${P} host --root . --sdk "${ANDROID_SDK}"\` → hostOs (its "os"), iosHost (its "ios": this computer can build iOS — Xcode installed), iosProject (the app has an ios/ Xcode project), android (its "androidProject": the app has an android/ Gradle project), androidSdk (this computer has an Android SDK) — the script decides these, never your reading of the folders; landscape as the responsive rules's R0 decides it from Info.plist, AndroidManifest.xml and any SystemChrome.setPreferredOrientations call — never tablets: this run only tests tablet/iPad sizes when the workflow is started with {"tablets":true}; without it, an app that happens to declare TARGETED_DEVICE_FAMILY 2 or an unrestricted Android manifest is still phones only, and that is never a finding (R11). Then the shared test devices: \`${P} devices claim "$(pwd)"\` → devicesClaimed = true. It fails (another project's run is using them) → devicesClaimed = false and \`${P} log setup "devices busy: <its message> — going on without devices"\`; do not wait for them and do not stop: the run goes on without devices.
6. ${BUILD('at the start of the run')}
7. The baseline the fix stage compares with: \`${FL} analyze\` → the number of issues; the app's own tests (everything under test/ except test/app_auditor_and_tester/, if any): \`${FT} <those> -r expanded --no-pub\` → how many passed and failed and the names of the failing ones. baseline = one line: "analyze <n> issue(s); own tests <passed> passed, <failed> failed (failing at the start: <names or none>)"; record it with \`${P} handoff baseline "<that line>"\`.
Return ready=true, reason="", projectDir = \`pwd\`, and the values above.`
  : `${WHERE}
Set up the FIX stage, in order; stop at the first step that fails and return ready=false with the reason (exactly what failed, and what the user must do).
1. \`${P} claim\`. It fails → another run holds this project: return ready=false with its message.
2. Uncommitted changes are ${STASH('fix stage')} Then \`${P} audit check\` — it fails when no audit finished here, or the code changed since the audit: \`${P} release\` and return ready=false with its message (the audit's findings would no longer describe this code). It prints the audit's record as JSON: return its baseline, baselineCommit, iosBase, androidBase, baselineDevices, branches, blocked, landscape, tablets and androidPhone exactly.
3. Write {"stage":"fix"} to a file in your scratchpad and \`${P} runinfo set <that file>\`; then \`${P} timing start fix\` (it records the resume after the wait).
4. \`${P} host --root . --sdk "${ANDROID_SDK}"\` → hostOs, iosHost (its "ios"), iosProject, android (its "androidProject") and androidSdk. Then \`${P} devices claim "$(pwd)"\` → devicesClaimed = true. It fails (another project's run is using them) → devicesClaimed = false and \`${P} log setup "devices busy: <its message> — going on without devices"\`; do not wait and do not stop.
5. ${BUILD('at the start of the fix stage')} A platform that does not build is fixed in this stage: its finding is planned like any other.
Return ready=true, reason="", projectDir = \`pwd\`, and the values above.`,
  { label: 'setup', phase: 'Setup', schema: SETUP, effort: 'low' },
)
if (!setup || !setup.ready) {
  log(`not started: ${setup ? setup.reason : 'setup returned no result'}`)
  // a setup that died may hold the run lock and the device lock: release what this session holds
  if (!setup) await agent(`${WHERE}\nThe setup step died. Release what it may have taken, in the project folder: \`${P} devices release "$(pwd)"\` and \`${P} release\` (each refuses what another run holds — that is fine). Return nothing else.`, { label: 'release', phase: 'Setup', effort: 'low' })
  return { done: false, aborted: true, stage: STAGE, setup, message: setup ? setup.reason : 'the setup step gave no result' }
}
const ABS = setup.projectDir.trim()
P = `PIPELINE_DIR="${ABS}/.pipeline" node "${PIPE}"`
// tablet/iPad sizes: the audit takes what was asked for at the start; the fix stage, what its audit recorded
const TABLETS = AUDIT ? TABLETS_ASKED : setup.tablets === true
// the fix stage compares with the audit's screenshots, so it uses the very phone the audit used (or none)
const PHONE = AUDIT ? PHONE_ASKED : setup.androidPhone || false
if (setup.android && AUDIT) log(`Android device: ${PHONE === true ? 'a connected Android phone if there is one, else the plugin\'s emulator' : PHONE ? `the phone ${PHONE} only` : 'the plugin\'s emulator only ({"phone":false})'} — on a phone the app is uninstalled and reinstalled, its text size, dark mode, Wi-Fi, mobile data and rotation are changed during the run and put back when it releases its devices`)
if (!AUDIT && 'phone' in ARGS && String(ARGS.phone) !== String(PHONE)) log(`phone in the fix stage's command is not used: the fix stage uses the device the audit used (${PHONE ? `phone ${PHONE}` : 'the emulator'}) — its screenshots are compared with the audit's`)
log(`tablet/iPad sizes: ${TABLETS ? 'tested' : 'not tested'} — ${AUDIT ? (TABLETS ? 'asked for at the start' : 'not asked for at the start (start the audit with: tablets)') : 'as the audit decided'}`)
if (!AUDIT && 'tablets' in ARGS && TABLETS_ASKED !== TABLETS) log(`tablets in the fix stage's command is not used: the fix stage keeps the audit's choice (${TABLETS ? 'tablet sizes tested' : 'phones only'})`)
if (!TABLETS && /\b(i ?pads?|tablets?)\b/i.test(ARGS.note || '')) log('your note mentions iPad or tablet, but tablet sizes are tested only when the audit is started with the word tablets (or {"tablets":true}) — this run is phones only')
SCOPE = `\nScreen sizes in this run: phoneCases${setup.landscape ? ' + the landscapeCases of each platform that declares landscape (R0)' : ''}${TABLETS ? ' + tabletCases (tablet/iPad sizes were asked for at the start)' : ' only — no tablet/iPad sizes: they are tested only when asked for at the start, so no size test uses tabletCases, and a missing or broken tablet layout is never a finding or a proposal (R11)'}. Text sizes: textScales(c) — ×3 on the iPhone cases only.`
WHERE = where(ABS, P)
// Each platform: is it part of this app (a project folder), can this computer build it (a toolchain), did it build. Only
// "part of the app, buildable, does not build" is a problem in the app; the rest is "not applicable" or "not tested here".
const IOS_PROJECT = setup.iosProject === true
const IOS_HOST = setup.iosHost !== false
const ANDROID_PROJECT = Boolean(setup.android)
const ANDROID_TOOLS = setup.androidSdk !== false
const IOS_APP = setup.iosApp || 'build/ios/iphonesimulator/Runner.app' // the built .app, relative to the project
const CP_CLONE = setup.hostOs === 'darwin' ? 'cp -Rc' : 'cp -R' // -c: an APFS clone, macOS only
const AVDMANAGER = `"${ANDROID_SDK}/cmdline-tools/latest/bin/avdmanager${setup.hostOs === 'win32' ? '.bat' : ''}"`
const SDKMANAGER = `export JAVA_HOME="${JAVA_HOME}" && yes | "${ANDROID_SDK}/cmdline-tools/latest/bin/sdkmanager${setup.hostOs === 'win32' ? '.bat' : ''}"`
if (!IOS_PROJECT) log('iOS: the app has no iOS project (no ios/ Xcode project) — not part of this app, so not built and not tested')
else if (!IOS_HOST) log(`iOS: the app has an iOS project, but this computer (${setup.hostOs}) cannot build iOS — not tested here`)
if (!ANDROID_PROJECT) log('Android: the app has no Android project (no android/ Gradle project) — not part of this app, so not built and not tested')
else if (!ANDROID_TOOLS) log('Android: the app has an Android project, but this computer has no Android SDK — not tested here')
log(`${AUDIT ? 'audit' : 'fix stage'} — baseline: ${setup.baseline}`)
// what setup could not do: the run goes on without it — it never stops, waits or asks for these
const IOS_BUILT = IOS_PROJECT && IOS_HOST && setup.iosBuilt !== false
const ANDROID_BUILT = ANDROID_PROJECT && ANDROID_TOOLS && setup.androidBuilt !== false
const IOS_TOOL_FAIL = !IOS_BUILT && setup.iosBuildIssue === 'tool', ANDROID_TOOL_FAIL = !ANDROID_BUILT && setup.androidBuildIssue === 'tool'
const DEVICES_OK = setup.devicesClaimed !== false
const SKIPPED = []
// a part of the run that did not happen: in the report's section 8 with its reason, and in the log
const skip = (x) => { SKIPPED.push(x); log(x) }
if (IOS_PROJECT && !IOS_HOST) SKIPPED.push(`iOS: not tested on this computer — iOS apps are built only on macOS with Xcode${setup.hostOs === 'darwin' ? ', and Xcode is not installed here' : ` and this computer runs ${setup.hostOs}`}; this is a limit of the test setup, not a problem in the app`)
if (IOS_PROJECT && IOS_HOST && !IOS_BUILT) SKIPPED.push(IOS_TOOL_FAIL ? 'iOS: not tested on this computer — a build tool could not be installed (named below); this is a limit of the test setup, not a problem in the app' : 'iOS: the app did not build for iOS (the critical problem in section 3), so nothing ran on an iPhone')
if (ANDROID_PROJECT && !ANDROID_TOOLS) SKIPPED.push('Android: not tested on this computer — it has no Android SDK; this is a limit of the test setup, not a problem in the app')
if (ANDROID_PROJECT && ANDROID_TOOLS && !ANDROID_BUILT) SKIPPED.push(ANDROID_TOOL_FAIL ? 'Android: not tested on this computer — a build tool could not be installed (named below); this is a limit of the test setup, not a problem in the app' : 'Android: the app did not build for Android (the critical problem in section 3), so nothing ran on the Android emulator')
if (!DEVICES_OK) SKIPPED.push("Devices: the shared simulators and emulator were in use by another project's run, so nothing ran on a device — the tree and the widget tests ran")
SKIPPED.forEach((x) => log(x))
if (setup.stashed) log(`your uncommitted work was set aside, not deleted: ${setup.stashed}`)

// ───────────────────────────── Map (audit) ∥ devices ─────────────────────────────
phase('Map')
const EMU_TXT = `Android: run \`export JAVA_HOME="${JAVA_HOME}"\` first (avdmanager needs it), then \`${P} avd-image af-standard\` — it prints the system image the plugin's emulator was made from (nothing when there is none). Unless it prints exactly ${ANDROID_IMAGE}, make it: \`echo no | ${AVDMANAGER} create avd -n "af-standard" -k "${ANDROID_IMAGE}" -d medium_phone --force\` (--force replaces only the plugin's own af-standard, made from an older image — the Play Store one, whose background updates kept the emulator's CPU busy). Its error says "${ANDROID_IMAGE}" (or "Package path is not valid", or lists available packages without it) → the system image is not installed yet, not missing forever: install it yourself, immediately, never asking — \`${SDKMANAGER} --install "${ANDROID_IMAGE}"\` (downloads it into the existing SDK; \`yes\` answers every license prompt so it never waits for one) — then run the \`avdmanager create\` line again, once. Still fails (the download itself failed, or avdmanager still refuses) → return "" and log why with \`${P} log setup "Android emulator: <the failing command's last lines>"\`. Then check that this computer can run an emulator at all: \`"${ANDROID_SDK}/emulator/emulator" -accel-check\` — exit 0 means it can (macOS: "Hypervisor.Framework"; Linux: KVM usable). Any other exit (Linux without KVM prints "KVM requires a CPU that supports vmx or svm", or a /dev/kvm permission error) → return "" for Android and androidSkip = its message line — never try to boot it. Do not boot it now.`
const devicesAgent = () => agent(
  `${WHERE}
Get this run's test devices from the SHARED set every project on this computer uses (this run holds the machine-wide device lock). Use a device of the set if it exists; create it only if it does not; never create, change or delete any other device — the user has others.
A device of the set that cannot be found or created (its device type or runtime is not installed, or the create command fails): return "" for it and go on — never wait for it and never ask; the run tests on the devices that exist.
${IOS_BUILT ? 'iOS (the installed iOS runtime): standard "app-factory-iphone-17" (iPhone 17), small "app-factory-iphone-se" (device type iPhone SE (3rd generation): 375×667 points — the smallest), large "app-factory-iphone-17-pro-max" (iPhone 17 Pro Max: 440×956 — the largest): `xcrun simctl list devices`, and `xcrun simctl create "<name>" "<device type>" <runtime id from xcrun simctl list runtimes>` for a missing one.' : 'iOS: none — iOS is not tested in this run: return "" for standard, small and large.'}
${ANDROID_BUILT && PHONE ? `Android: first \`${P} devices real --sdk "${ANDROID_SDK}"\` → its "android" array (phones in adb state "device", cabled or paired over Wi-Fi; never an emulator). ${PHONE === true ? 'A phone listed → take the first one' : `Take only the one whose serial is ${PHONE}`}: return its "serial" as android.standard and android.real = true, then \`${P} phone save <that serial> --sdk "${ANDROID_SDK}"\` (its text size, dark mode, Wi-Fi, mobile data and rotation, saved before anything changes them — put back when the run releases its devices), and never create, boot or use the emulator in this run. ${PHONE === true ? `None listed (no phone plugged in, or not authorized on it) → the plugin\'s emulator instead, android.real = false: ${EMU_TXT}` : `${PHONE} not listed (not plugged in, not authorized on the phone, or not paired over Wi-Fi) → return "" for Android and androidSkip = "the phone ${PHONE} is not connected (devices real listed: <its android array>)". Do not boot anything now.`}` : ANDROID_BUILT ? EMU_TXT : 'Android: not tested in this run — return "".'}
Then measure what this computer can run at once: \`${P} make-room --root "${ABS}"\` (shuts down the plugin's own booted devices and stops this run's own Gradle daemons from the setup build), then \`${P} capacity ios-runner --max <how many iPhone udids you return that are not "">${AUDIT ? ' --beside writer' : ''}\`${AUDIT ? ' (the iPhones are sized for their flow tests, with the test-quality probes running beside them; if its "count" is 0, run it once more without --beside — the probes then run after the iPhone tests instead of beside them — and use that result)' : ''} → iosSlots = its "count", iosEachMB = its "eachMB", iosBasis = its "basis", besideMB = its "besideMB", reserveMB = its "reserveMB", freeMemoryMB = its "availableMB"; and \`${P} capacity writer\` → writerSlots = its "count". The script decides these (available memory − the reserve always kept free − what runs beside, ÷ what one costs) — never your own estimate.
Return the iOS udids (standard, small, large; "" for one that could not be made), android.standard (the phone's serial, or the emulator name) and android.real, freeMemoryMB, reserveMB, iosSlots, iosEachMB, iosBasis, besideMB and writerSlots.`,
  { label: 'devices', phase: 'Map', schema: DEVICES, effort: 'low' },
)
const [map0, dev] = await parallel([
  async () => !AUDIT ? { nodes: (setup.branches || []).reduce((t, b) => t + b.nodes.length, 0), branches: setup.branches || [], blocked: setup.blocked || [] } : agent(
    `${WHERE}
Map the app into its tree, from the code only — no device. Read "${QA}" section 1 and follow it exactly: write tree.json in your scratchpad, then \`${P} tree <that file>\` until it accepts it. Every screen, tab, dialog, sheet, drawer and coded state reachable from launch is a node; every node is in one branch; every lib/ file a branch's screens use is in its files; app-wide files in shared. Finish with \`${P} handoff map "<nodes, branches, blocked nodes and what each needs>"\`. Return the node count, the branches (name and node ids) and the blocked node ids.`,
    { label: 'map', phase: 'Map', schema: MAP, effort: 'high' },
  ),
  async () => (DEVICES_OK && (IOS_BUILT || ANDROID_BUILT) ? devicesAgent() : null),
])
const map = map0
if (!map || !map.branches || !map.branches.length) {
  log(AUDIT ? 'the tree could not be mapped — nothing to test; see .pipeline/PROGRESS.md' : 'the audit recorded no tree — run the audit first')
  await agent(`${WHERE}\nRun \`${P} timing end "not done: no tree"\`, \`${P} devices release "${ABS}"\` and \`${P} release\`. Return nothing else.`, { label: 'release', phase: 'Map', effort: 'low' })
  return { done: false, aborted: true, stage: STAGE, setup, map }
}
if (AUDIT) log(`tree: ${map.nodes} nodes in ${map.branches.length} branches${map.blocked.length ? `; blocked (never tested): ${map.blocked.join(', ')}` : ''} — .pipeline/TREE.md`)
const IOS = dev && IOS_BUILT ? dev.ios : { standard: '', small: '', large: '' }
const AND = dev && ANDROID_BUILT ? dev.android : { standard: '' }
// a device that could not be found or made: the run goes on with the others
if (dev && IOS_BUILT) for (const [k, n] of [['standard', 'iPhone 17'], ['small', 'iPhone SE'], ['large', 'iPhone 17 Pro Max']]) if (!IOS[k]) SKIPPED.push(`${n}: its simulator could not be found or created on this Mac, so the run tested on the other iPhones`)
if (dev && ANDROID_BUILT && !AND.standard) SKIPPED.push(typeof PHONE === 'string' ? `Android phone: ${dev.androidSkip || 'it was not found'} — plug it in, allow USB debugging on it (or pair it over Wi-Fi), and run again; the emulator is not used instead, because that phone was asked for — so nothing ran on Android` : dev.androidSkip ? `Android emulator: this computer cannot run one (${dev.androidSkip}) — on Linux it needs KVM: your user in the kvm group (log in again after adding it) and VT-x/AMD-V on in the BIOS — so nothing ran on Android` : 'Android emulator: it could not be found or created on this computer, so nothing ran on Android')
// done needs the Android pass only where this computer can run it: a missing SDK or tool is "not tested here", in the report
const ANDROID_REQUIRED = ANDROID_PROJECT && ANDROID_TOOLS && !ANDROID_TOOL_FAIL
if (ANDROID_REQUIRED && !AND.standard) log(`the app has Android but no Android ${typeof PHONE === 'string' ? `phone ${PHONE} was connected` : PHONE ? 'phone was connected and no emulator could be set up' : 'emulator could be set up'} — the Android pass cannot run, so this run will not finish as done`)
if (dev && ANDROID_BUILT && AND.standard) log(`Android device: ${AND.real ? `the phone ${AND.standard}` : `the plugin's emulator ${AND.standard}${PHONE === true ? ' — no phone was connected' : ''}`}`)
let androidRan = !ANDROID_REQUIRED // set when the Android runner has run its tests
const SIMS_MADE = [IOS.standard, IOS.small, IOS.large].filter(Boolean)
// How many iPhone simulators run at once: what `pipeline.mjs capacity ios-runner` decided — available memory, less the
// reserve always kept free and what runs beside them (the test-quality probes in the audit), ÷ one simulator with its flow
// test run. The iPhones stay booted for the whole iOS phase, and the flow tests are its heaviest step (by-hand steps and
// the consistency check need less), so this one count holds for every iOS step.
const mem = dev ? dev.freeMemoryMB : 0
const N = Math.min(SIMS_MADE.length, dev && Number.isInteger(dev.iosSlots) ? dev.iosSlots : 0)
if (SIMS_MADE.length && !N) SKIPPED.push(`iOS: not tested — this computer did not have the memory for one iPhone simulator and its test run: ${mem} MB available, ${dev.iosEachMB + dev.besideMB + dev.reserveMB} MB needed (${dev.iosBasis}${dev.besideMB ? ` + ${dev.besideMB} MB for what runs beside it` : ''}${dev.reserveMB ? ` + ${dev.reserveMB} MB always kept free` : ''}); close other apps and run the audit again — a limit of this computer, not a problem in the app`)
const SIMS = N ? SIMS_MADE : []
// the reference iPhone — explore, the iOS cross-check and the final re-runs use it: the iPhone 17, else the first one made
const REF = SIMS[0] || ''
// senior QA: the extremes first — fewer simulators drop the iPhone 17 (explore and the consistency check already use it), then the largest
const QA_SIMS = (!N ? [] : N >= 3 ? [IOS.standard, IOS.small, IOS.large] : N === 2 ? [IOS.small, IOS.large] : [IOS.small || IOS.standard]).filter(Boolean)
const KEY = (d) => (d === IOS.small ? 'ios-se' : d === IOS.large ? 'ios-pro-max' : d === IOS.standard ? 'ios-17' : 'android')
const NAME = (d) => ({ 'ios-se': 'iPhone SE', 'ios-pro-max': 'iPhone 17 Pro Max', 'ios-17': 'iPhone 17', android: ANDROID_LABEL })[KEY(d)]
const BY_KEY = { 'ios-17': N ? IOS.standard : '', 'ios-se': N ? IOS.small : '', 'ios-pro-max': N ? IOS.large : '', android: AND.standard }
log(`devices — ${mem} MB available, ${dev ? dev.reserveMB : '?'} MB kept free; iPhone simulators at once: ${N}${dev && dev.iosBasis ? ` (each: ${dev.iosBasis})` : ''}: ${SIMS.slice(0, N).join(', ') || 'none'}; Android: ${AND.standard || 'none'}`)
// Agents without a device (test writers, fixers) are the one exception to the reserve: at least one always runs, because
// the run cannot do its work without its tests. When not even one fits, the run says so — in the log and in the report.
const atLeast1 = (n) => (Number.isInteger(n) && n > 0 ? n : 1)
const overReserve = (what, n) => { if (n !== 0) return; const x = `Memory: not even one ${what} fitted with the reserve kept free, so one ran anyway — the run cannot do its work without it; this computer was short of memory while it did`; SKIPPED.push(x); log(x) }
const GRADLE_STOP = `\`${P} make-room --root "${ABS}" --gradle-only\` (stops this run's own Gradle and Kotlin daemons — never one another build started — not the emulator)`
const ON = {
  ios: (udid) => `iOS simulator ${udid}: \`xcrun simctl boot ${udid}\` (ignore "already booted"), make it visible (\`open -a Simulator --args -CurrentDeviceUDID ${udid}\`).`,
  android: (avd) => ANDROID_REAL && avd === AND.standard
    ? `Android phone ${avd} — a real, connected phone: already on, nothing to boot. Use exactly this serial for every adb and flutter command. Never stop, reboot, wipe or device-reset it (that command refuses a real device anyway) — it is not the plugin's; leave it exactly as you found it.`
    : `Android emulator ${avd}: \`${P} emulator ${avd} --root "${ABS}"\` — run it with the Bash tool's timeout at 600000 ms (it may boot the emulator and wait for it). It uses the emulator if it is already running (booted once for the whole Android phase); otherwise it makes room (only the plugin's own devices and this run's own Gradle daemons are stopped, nothing is deleted — free memory no other way), checks the disk, starts it (2 GB, 2 cores, the GPU where the emulator can use it — the one process allowed to keep running, a window like the Simulator app) and waits for it to boot. Either way it then waits until the emulator has settled (a just-booted system keeps its CPU busy for minutes; an app started into that "isn't responding"). It prints JSON: serial = its "serial" — use it for every adb and flutter command; log it with \`${P} log <your phase> "emulator <serial>: <its bootSeconds> s to boot, settle <its settle>, renderer <its renderer>"\`. It fails with NOT ENOUGH MEMORY or NOT ENOUGH DISK → do not start the emulator any other way and run no Android test: \`${P} untested android "the emulator was not started: <its message>"\` (a limit of this computer, not a problem in the app). It fails with "did not boot" or "exited at start" → run it once more; still failing → \`${P} untested android "the emulator did not boot: <its message>"\` and no Android test — never report one as passed without running it. Leave the emulator running when you finish: it stays booted until the Android phase ends.`,
}
// after every launch: wait-app returns as soon as the app is up — never a fixed pause, which waits the whole time on a fast
// device and not long enough on a slow one (a Linux audit spent 27 min in 368 of them)
const WAIT = (platform) => `\`${P} wait-app ${platform === 'ios' ? '<udid>' : '<serial>'} --platform ${platform} --app ${platform === 'ios' ? setup.bundleId : setup.applicationId}\` (it returns as soon as the app is up; "ready": false → probe). Never pause a fixed time (sleep N, or timeout N with tail -f on /dev/null — the guard refuses one of 5 s or more): after a launch wait-app, after a tap that should change the screen probe`
// Android work on several emulators side by side: a setup step starts them (pipeline.mjs emulator --count: af-standard and
// its copies af-standard-2/-3 — same image and phone — one at a time, while one more fits in memory with the reserve kept free and 3 CPU cores each), builds
// the app once and installs it on each; each agent then works on its own serial. Fewer fit → fewer agents, never a failure.
const ANDROID_MAX = 3
const ANDROID_REAL = Boolean(AND.real)
const ANDROID_LABEL = ANDROID_REAL ? 'Android phone' : 'Android emulator'
// a phone on Wi-Fi debugging: adb's serial is ip:port, or the mDNS name adb-<serial>-<id>._adb-tls-connect._tcp
const ANDROID_WIFI = ANDROID_REAL && /:\d+$|_adb-tls-connect/.test(AND.standard)
const isAnd = (d) => d === AND.standard || /^emulator-\d+$/.test(String(d))
// a real phone/tablet is never multiplied into side-by-side copies the way the plugin's own emulator is — one
// connected device is one explorer, one runner, one tester, however many the emulator path would have started
const ON_SERIAL = (serial) => ANDROID_REAL && serial === AND.standard
  ? `Android phone ${serial} — a real, connected phone, already on; use exactly this serial for every adb and flutter command and never reboot, erase, uninstall its OS, or run device-reset against it — that command touches only the plugin's own emulators and refuses a real device.`
  : `Android emulator ${serial} — already started and settled by your setup step; use exactly this serial for every adb and flutter command and never start, stop or reset another emulator.`
const START_ANDROID_EMULATOR = (count, kind) => `\`${P} emulator ${AND.standard} --root "${ABS}"${kind === 'emulator' ? ' --for emulator' : ''} --count ${count}\` — run it with the Bash tool's timeout at 600000 ms. It starts up to ${count} emulator(s) side by side — as many as fit (its "count" says how many and why not more) — and settles each: serials = its "serials". It fails with NOT ENOUGH MEMORY or NOT ENOUGH DISK, "did not boot", "exited at start" or "cannot start" → run it once more for "did not boot"/"exited at start"; still failing, or for the others at once: \`${P} untested android "<its message>"\` and return serials [] — a limit of this computer, never a problem in the app`
// the phone is never booted, multiplied or reset; it is checked still connected and the build's memory is checked, as
// pipeline.mjs emulator checks both for the emulator. `count` and `kind` only mattered for how many emulators to start.
const START_ANDROID = (count, kind) => ANDROID_REAL
  ? `Android phone ${AND.standard} — the only Android device; never start, stop, wipe or reset it. First \`${ADB} -s ${AND.standard} get-state\`: anything but "device" → \`${P} untested android "the phone ${AND.standard} is not connected: <its output>"\` and return serials [] (nothing else to do). Then \`${P} make-room --root "${ABS}" --for android-build\` — the memory the Android build and test run need on this computer (the phone itself takes none); it fails with NOT ENOUGH MEMORY → \`${P} untested android "<its message>"\` and return serials [] — a limit of this computer, never a problem in the app. Otherwise serials = ["${AND.standard}"]`
  : START_ANDROID_EMULATOR(count, kind)
const INSTALL_ON = (serial) => `\`${ADB} -s ${serial} uninstall ${setup.applicationId}\` (ignore "not installed"), \`${ADB} -s ${serial} install -r build/app/outputs/flutter-apk/app-debug.apk\``
const INSTALL_ANDROID = `Fresh install (E2): \`${ADB} -s <serial> uninstall ${setup.applicationId}\` (ignore "not installed"), \`${FLG} build apk --debug\`, then ${GRADLE_STOP}, \`${ADB} -s <serial> install -r build/app/outputs/flutter-apk/app-debug.apk\`, launch with \`${ADB} -s <serial> shell monkey -p ${setup.applicationId} 1\`, then ${WAIT('android')}.`
// By hand the app stays installed: closed and reopened between steps, reinstalled only when a fresh state is required (E2).
const LIFECYCLE = (platform) => `Between steps and scenarios close and reopen the app (${platform === 'ios' ? `\`xcrun simctl terminate <udid> ${setup.bundleId}\` then \`xcrun simctl launch <udid> ${setup.bundleId}\`` : `\`${ADB} -s <serial> shell am force-stop ${setup.applicationId}\` then \`${ADB} -s <serial> shell monkey -p ${setup.applicationId} 1\``}), then ${WAIT(platform)} — never reinstall for that; the device stays booted. Reinstall (uninstall, install, launch) only after a device-reset, or to confirm a defect before filing it: reproduce it on a fresh install with only the listed steps — not reproduced → not filed (E2).`
const STUCK = (platform, devId, app) => `STUCK APP OR RUN (E10) — decided by the scripts, never by guessing: a device test run → \`${P} stale "<its log>" --device ${devId} --platform ${platform} --app ${app}\` at each check; by hand → \`${P} probe ${devId} --platform ${platform} --app ${app}\` before and after an action.${platform === 'android' ? ` An Android "isn't responding" or "has stopped" dialog is never tapped by you: probe answers it ("Wait" — "Close app" would kill the app and look like a crash), names whose it was and says what to do in its "next"; one from another process (System UI, Google Play services) is never a finding about the app and never a reason to reset the device. Run probe before each test file too, so no dialog is left over the app.` : ''} Stuck → \`${P} app-restart ${devId} --platform ${platform} --app ${app}\` and redo that file or step once → stuck again → ${platform === 'android' && ANDROID_REAL ? `the phone is never reset: \`${ADB} -s ${devId} get-state\` — not "device" → the phone is gone: \`${P} untested android "the phone disconnected: <its output>"\`, no hang finding, and go on without it; "device" → reinstall the app on it (uninstall, install, launch) and redo once → a third time: a major finding "hang in <test or step>" (--kind hang) with the outputs, and go on.` : `\`${P} device-reset ${devId} --platform ${platform} --app ${app}\` (the plugin's own devices only; it stops the processes driving the device, frees its memory, erases its apps, data, caches and temp files, boots it) — reinstall and redo once${platform === 'android' ? ', with the serial it prints' : ''} → a third time: a major finding "hang in <test or step>" (--kind hang) with the outputs, and go on. device-reset itself fails (NOT ENOUGH MEMORY, or the device does not come back) → that is this computer, not the app: \`${P} untested ${platform} "<its message>"\`, no hang finding, and go on without that device.`}`
const worktree = (name, branch) => `remove a leftover one (\`git worktree remove --force "${ABS}.worktrees/${name}"\`, \`git branch -D ${branch}\`, ignore errors), then \`git worktree add "${ABS}.worktrees/${name}" -b ${branch}\` and clone the build caches into it so its first build is incremental: \`for d in .dart_tool build ios/Pods; do [ -e "${ABS}/$d" ] && ${CP_CLONE} "${ABS}/$d" "${ABS}.worktrees/${name}/$d"; done\`; then, in it, \`${FL} pub get\``

// ───────────────────────────── Explore ∥ write the tests (audit) ─────────────────────────────
// The branches are split across the iPhone sizes (one emulator on Android): each explorer walks its own branches at
// the same time as the others, on a device booted and installed once by one build. Each node's baseline screenshot is
// taken on its explorer's device, and the fix stage's consistency check compares it on that same device.
const EXPLORE_ON = SIMS.length ? SIMS.slice(0, N) : AND.standard ? [AND.standard] : []
const EXPLORE_ANDROID = !SIMS.length && Boolean(AND.standard)
let explore = null, gate = null, explored = []
if (AUDIT) {
  phase('Explore + write')
  // awaited before the writers start: a flutter build and the writers' flutter test runs never overlap in one project
  const exploreSetup = !EXPLORE_ON.length ? null : await agent(
    `${WHERE}
Prepare exploring: build the app ONCE and install it on every explorer's device. ${SIMS.length ? `\`${FL} build ios --simulator --debug\`; then for each of ${EXPLORE_ON.join(', ')}: boot it (ignore "already booted"), open it (\`open -a Simulator --args -CurrentDeviceUDID <udid>\`), uninstall ${setup.bundleId} (ignore "not installed"), \`xcrun simctl install <udid> "${IOS_APP}"\`, fix the status bar for comparable screenshots (\`xcrun simctl status_bar <udid> override --time 9:41 --batteryState charged --batteryLevel 100 --cellularBars 4 --wifiBars 3\`), and \`npx -y mobilecli agent install --device <udid>\`.` : `${START_ANDROID(Math.min(ANDROID_MAX, map.branches.length), 'emulator')}. Then \`${FLG} build apk --debug\` once, then ${GRADLE_STOP}; on each serial: uninstall ${setup.applicationId} (ignore "not installed"), \`${ADB} -s <serial> install -r build/app/outputs/flutter-apk/app-debug.apk\` — on each serial. Then \`${P} maestro-install\` (Maestro for the explorers' read_screen; a no-op once installed; it fails → log it and go on: they read the screen with mobile-mcp instead).`} Then launch the app on each of those devices (the explorers find it running), and last, with the devices up and the app running: \`${P} capacity writer --max ${map.branches.length}\` → writerSlots = its "count" (how many test writers run at once).${EXPLORE_ANDROID ? ' Return serials too; with none, why = the emulator command\'s message line, exactly as printed.' : ''}`,
    { label: 'explore setup', phase: 'Explore + write', effort: 'low', schema: obj(['writerSlots'], { writerSlots: int, serials: strs, why: str }) },
  )
  // the explorers' devices: the iPhones, or the emulators the setup started (known only now)
  const exploreDevices = EXPLORE_ANDROID ? (exploreSetup && exploreSetup.serials || []).filter(Boolean) : EXPLORE_ON
  if (EXPLORE_ANDROID && exploreSetup) log(`explorers on Android: ${ANDROID_REAL ? `the phone ${exploreDevices.join(', ') || 'was not usable'}` : `${exploreDevices.length} emulator(s) side by side — ${exploreDevices.join(', ') || 'none started'}`}`)
  const parts = exploreDevices.map((d) => ({ device: d, branches: [], load: 0 }))
  for (const br of [...map.branches].sort((x, y) => y.nodes.length - x.nodes.length)) { const pt = parts.reduce((m, x) => (x.load < m.load ? x : m), parts[0]); if (pt) { pt.branches.push(br); pt.load += br.nodes.length } }
  // No explorer has a device: said now, in the log and the report's section 8, with what it means for the run — an audit on
  // an 8 GB Mac knew this at 05:53 and said nothing until its report an hour later
  if (!exploreDevices.length) {
    // each reason is what the run recorded, never a guess
    const why = !DEVICES_OK ? 'the shared simulators and emulator were in use by another project\'s run' : [
      IOS_PROJECT && `iOS: ${!IOS_HOST ? 'this computer cannot build iOS' : !IOS_BUILT ? (IOS_TOOL_FAIL ? 'a build tool could not be installed' : 'the app does not build for iOS (section 3)') : !dev ? 'the device setup step gave no result' : !SIMS_MADE.length ? 'no iPhone simulator could be found or created' : `no iPhone simulator fitted in memory (${mem} MB available, ${dev.iosEachMB + dev.besideMB + dev.reserveMB} MB needed)`}`,
      ANDROID_PROJECT && `Android: ${!ANDROID_TOOLS ? 'no Android SDK on this computer' : !ANDROID_BUILT ? (ANDROID_TOOL_FAIL ? 'a build tool could not be installed' : 'the app does not build for Android (section 3)') : !dev ? 'the device setup step gave no result' : !AND.standard ? (dev.androidSkip ? `this computer cannot run an emulator (${dev.androidSkip})` : 'the emulator could not be found or created') : !EXPLORE_ANDROID ? 'not used for exploring' : !exploreSetup ? 'the step that starts the emulator gave no result' : `no emulator started — ${exploreSetup.why || 'the step that starts it gave no reason'}`}`].filter(Boolean).join('; ')
    skip(`No device could run the app for exploring — ${why}. The later device steps try again when memory frees; until one runs, only the size tests, which need no device, test the app — nothing is opened, tapped or played on a phone. To test on phones: free memory (close other apps) or fix the build, and start the audit again`)
  }
  if (EXPLORE_ON.length && exploreSetup === null) log('explore setup returned nothing (the app was not built and installed) — exploring is skipped; nodes have no baseline, so the fix stage\'s consistency check would have nothing to compare')
  const exploreP = !EXPLORE_ON.length || exploreSetup === null ? Promise.resolve([]) : parallel(parts.filter((x) => x.branches.length).map((x, i) => () => asTester(
    `${WHERE}
You are explorer ${i + 1} of ${parts.filter((y) => y.branches.length).length}, at the same time as the others on their own devices. Your device: ${isAnd(x.device) ? `the ${ON_SERIAL(x.device)} The app is installed and running on it.` : `${ON.ios(x.device)} (${KEY(x.device)})`}. The app is installed; launch it. A node of yours that .pipeline/TREE.md already shows as "seen (…-${KEY(x.device)}.png)" was done by an earlier attempt of this task — skip it. Your branches: ${x.branches.map((br) => `${br.name} (${br.nodes.join(', ')})`).join('; ')} — only their nodes; the other explorers do the rest. Read "${QA}" section 2 and follow it exactly: each of your nodes reached from launch by its "how", its baseline screenshot saved as .pipeline/baseline/<Nn>-${KEY(x.device)}.png (\`${P} node seen <Nn> .pipeline/baseline/<Nn>-${KEY(x.device)}.png\`), \`${P} node missed\` / \`${P} node add\` where the app differs from the tree, and the app's log checked after each node${!isAnd(x.device) ? ` (the iOS executable: ${setup.iosExecutable || 'Runner'})` : ''}. Drive it ${isAnd(x.device) ? `with read_screen ${x.device} (the android-screen tools) and adb at each element's at= (E8) — never mobile-mcp on Android` : 'with the mobile-mcp tools (mobile_list_elements_on_screen, then tap)'}. ${LIFECYCLE(isAnd(x.device) ? 'android' : 'ios')} ${STUCK(isAnd(x.device) ? 'android' : 'ios', x.device, isAnd(x.device) ? setup.applicationId : setup.bundleId)} File what E6 calls a defect (crash, unreachable node, dead end, a Flutter error in the log) — by hand, so with the exact steps. Finish with \`${P} handoff explore-${i + 1} "<seen, missed, added, filed>"\`.`,
    { label: `explore ${i + 1}`, phase: 'Explore + write', schema: EXPLORE },
  )))
  // one writer per branch, as many at once as fit with the explorers' devices up (the reserve kept free) — no other limit
  const wFit = exploreSetup && Number.isInteger(exploreSetup.writerSlots) ? exploreSetup.writerSlots : dev && Number.isInteger(dev.writerSlots) ? dev.writerSlots : null
  overReserve('test writer', wFit)
  const W = atLeast1(wFit)
  log(`test writers: ${W} at once`)
  const writer = (b) => agent(
    `${WHERE}
You write the tests of branch "${b.name}" (nodes ${b.nodes.join(', ')}). Read "${QA}" sections 3 and 4 and "${RESP}" (R0–R13) in full, then follow section 3 exactly: test/app_auditor_and_tester/${b.name.replace(/-/g, '_')}_responsive_test.dart (the size matrix for every node of the branch — cases: phones${setup.landscape ? ' + the landscape case of each platform that declares it (R0)' : ''}${TABLETS ? ' + tabletCases' : ''}, text at textScales(c) — ×1/×2, and ×3 on iPhone cases only, the keyboard on the iPhone SE where there is a field) and integration_test/app_auditor_and_tester/${b.name.replace(/-/g, '_')}_flow_test.dart (one device test reaching every node of the branch). test/app_auditor_and_tester/fits_screen.dart is already there — use it, never edit it. Run \`${P} layout-lint\` and look at its suspects in your branch's files (listed in TREE.md's "Branches" section): make sure your size matrix pumps the state where each one would show.
Register your test cases: \`${P} testcases\`. Run your responsive test and record each result: \`${FT} test/app_auditor_and_tester/${b.name.replace(/-/g, '_')}_responsive_test.dart -r failures-only --file-reporter json:"<your scratchpad>/w-${b.name}.json" --no-pub\`, then \`${P} results "<your scratchpad>/w-${b.name}.json" --on widget\`. Fix what is your test's fault (then run and record again); file what is the app's (section 4, with \`--test "<the test's name exactly as the log prints it>"\`) — the failing test is the proof. \`${FL} analyze test/app_auditor_and_tester integration_test/app_auditor_and_tester\` shows no issue in your files. You may create or edit ONLY your two files; you do not fix app code. Commit them: \`${COMMIT_OWN(`test/app_auditor_and_tester/${b.name.replace(/-/g, '_')}_responsive_test.dart integration_test/app_auditor_and_tester/${b.name.replace(/-/g, '_')}_flow_test.dart`, `app-auditor-and-tester: tests ${b.name}`)}\`. Finish with \`${P} handoff tests-${b.name} "<responsive tests, device-only nodes and why, flow test, filed>"\`. ${STATUS_LAST}`,
    { label: `write ${b.name}`, phase: 'Explore + write', schema: WRITE, effort: 'high' },
  )
  const written = []
  for (let i = 0; i < map.branches.length; i += W) written.push(...await parallel(map.branches.slice(i, i + W).map((b) => () => writer(b))))
  written.forEach((w, i) => log(`tests ${map.branches[i].name}: ${w ? `${w.responsiveTests} responsive, device-only ${w.deviceOnly.length}, filed ${w.filed.length}` : 'NO RESULT — this branch has no tests'}`))
  explored = (await exploreP || []).filter(Boolean)
  explore = !explored.length ? null : { seen: explored.reduce((t, x) => t + x.seen, 0), missed: explored.flatMap((x) => x.missed), added: explored.flatMap((x) => x.added), filed: explored.flatMap((x) => x.filed) }
  log(`explore (${explored.length} explorer(s) in parallel): ${explore ? `seen ${explore.seen}, not reached ${explore.missed.length}, added ${explore.added.length}, filed ${explore.filed.length}` : 'did not run (no device) or returned nothing'}`)
  // the tests gate — scripts only: every node has a test, our test files analyze clean, nothing stray
  gate = await agent(
    `${WHERE}
The tests gate — scripts only, no audit: \`${P} testcases\` (registers every test case, also those added since), \`${P} coverage\` (every node that is not blocked has a test named after it — a node the explorer added has none yet: add it to its branch's two test files as section 3 says), \`${FL} analyze test/app_auditor_and_tester integration_test/app_auditor_and_tester\` (no issue in this plugin's test files) and \`${P} stray\`. Fix what fails, in this plugin's test files only, then \`${COMMIT_OWN('test/app_auditor_and_tester integration_test/app_auditor_and_tester', 'app-auditor-and-tester: tests gate')}\`. Return ok = coverage, analyze and stray all pass, summary = their result lines.`,
    { label: 'tests gate', phase: 'Explore + write', schema: GATE, effort: 'low' },
  )
  log(`tests gate: ${gate && gate.ok ? 'passed' : 'FAILED'}${gate ? ` — ${gate.summary.slice(0, 300)}` : ''}`)
}

// ───────────────────────────── Fixing (fix stage): disjoint file lanes ─────────────────────────────
// An existing app has no logic/ui/shared folders to split fixers by, so a planner groups the findings by the files
// their fixes need: no file is in two lanes; each lane works in its own worktree; a merge step joins them.
const plan = (ph, r) => agent(
  `${WHERE}
Plan the fixes of round ${r}. First free the devices: \`${P} make-room --root "${ABS}"\` — no fixer uses a device, so the plugin's simulators and emulator are shut down (memory only, nothing deleted) while the lanes run, and the next device step boots what it needs; with no emulator up, the lanes also get the CPU to run at once (an emulator takes 3 cores, which left one lane at a time). Then \`${P} testcases\`: a test it lists as FAILING WITH NO FINDING THAT NAMES THEM is a gap the report shows — read its failure and the code: the app's fault → file it (section 4, E6, with \`--test\`), so it is planned below; the test's fault → fix that test (this plugin's test files only), run it with \`--file-reporter json:<file>\` and \`${P} results <file> --on widget\`, and commit it with \`${COMMIT_OWN('test/app_auditor_and_tester integration_test/app_auditor_and_tester', `app-auditor-and-tester: plan r${r} tests`)}\`. Then \`${P} brief test\`: its "Open findings" are every problem the audit report lists — critical, major and minor — and what this stage has found since; every one is fixed (a PROPOSAL, listed apart, is the user's decision and never planned). For each one there (not those awaiting a device test): read its evidence and the code, and decide the files its fix must change (lib/ files; a reproduction test goes in its own new file test/app_auditor_and_tester/fix_<Xn>_test.dart). Group them into at most 3 lanes so that NO file is in two lanes — findings that share a file go in the same lane; balance the rest. Route each: \`${P} finding route <Xn> lane<k>\` — every finding of the list is routed, none left out. Change no app file. When at least one lane has a finding: the whole widget suite once for every lane of this round — they all start from this commit (nothing is merged until every lane is done): \`mkdir -p "${ABS}.worktrees"\` and \`${FT} -r failures-only --file-reporter json:"${BEFORE(r)}" --no-pub\` in ${ABS} — other findings' proof tests fail in it; that is expected. Last: \`${P} capacity writer --max 3\` → laneSlots = its "count" (how many lanes are fixed at once). Return the lanes (lane1…lane3, each with its files and finding ids; an empty list when there is nothing to fix). ${STATUS_LAST}`,
  { label: `plan fixes r${r}`, phase: ph, schema: LANES, effort: 'medium' },
)
// the widget suite before a round's fixes, run once by its planner in the main checkout; every lane compares against it
const BEFORE = (r) => `${ABS}.worktrees/before-r${r}.json`
const fixTests = (l) => l.findings.map((x) => `test/app_auditor_and_tester/fix_${x}_test.dart`)
const fixer = (ph, r, l) => agent(
  `${where(`${ABS}.worktrees/fix-${l.lane}`, P)}
You fix lane ${l.lane} of round ${r}: findings ${l.findings.join(', ')}. Read "${QA}" sections 5 and 6 and "${RESP}" in full. Other fixers work on other files in their own worktrees at the same time; you work only in yours:
1. Your worktree: ${worktree(`fix-${l.lane}`, `fix-r${r}-${l.lane}`)}; then work only in "${ABS}.worktrees/fix-${l.lane}" (.pipeline/ stays in ${ABS}; every \`${P}\` command finds it). base = \`git rev-parse HEAD\` there.
2. The whole widget suite before any change of this round is "${BEFORE(r)}" — the planner ran it once, on the commit your worktree starts from; never run it again. Only when that file does not exist (the planner stopped before it): before your first change run \`${FT} -r failures-only --file-reporter json:"<your scratchpad>/before-${l.lane}.json" --no-pub\` here, and in step 4 compare against that file without --before-root.
3. \`${P} brief test ${l.lane}\` is your inbox. You may change ONLY ${l.files.join(', ')} and the new files ${fixTests(l).join(', ')}. Follow section 5 for each finding, steps 1–8 — critical, major and minor alike (an R8 small tap target: enlarge what is tapped, never what is drawn — R8): a failing test proves it (its responsive test usually already does); the smallest fix (R13 — every other screen size looks as before; the final check compares each screen with its baseline). Your change also runs on the other platform: keep it platform-neutral (no Platform.isIOS / isAndroid branch) unless the defect exists on one platform only — the run re-checks it there.
4. Checks: \`${P} scope <base> ${l.files.join(' ')} ${fixTests(l).join(' ')}\` prints "in scope"; \`${FL} analyze\` shows no new issue; the same suite again into "<your scratchpad>/after-${l.lane}.json" and \`${P} compare "${BEFORE(r)}" "<your scratchpad>/after-${l.lane}.json" --before-root "${ABS}"\` prints "no regression"; your findings' tests pass.
5. Commit only your files: \`${COMMIT_OWN(`${l.files.join(' ')} ${fixTests(l).join(' ')}`, `app-auditor-and-tester: fix ${l.lane} r${r}`)}\`; then record each finding's cause and fix (it records that commit) — \`${P} finding fixed <Xn> --cause "<file:line — what was wrong, in words>" --change "<file:line — what you changed, in words>" --test "<the test that failed because of it>"\` (a defect only visible by hand: \`--evidence "<the screenshot or region and the steps that show it fixed>"\` instead of --test) — then never resolve it yourself — a widget test proves the code, not the app on a phone: \`${P} finding pending <Xn> "<its device check>"\` as section 5 step 7 says (the size a simulator has → \`by hand: on <ios-se|ios-17|ios-pro-max|android>[ at <content size or font scale>]: <steps from launch> — <what must show now>\`; otherwise the node's flow test name); the run confirms it on a simulator or emulator of its platform. Then section 5 step 8, the gaps around your fix: the same cause elsewhere in lib/ and the other cases and screens your files touch — each one a test shows broken is filed (its text starts \`found while fixing <Xn>:\`) and fixed here when its file is in your lane, else put in outsideLane. A reproduction test you add: \`${P} testcases --root .\` (your worktree has it; the main checkout gets it at the merge), then run it with \`--file-reporter json:<file>\` and \`${P} results <file> --on widget\`.
A cause outside your files: leave it, list it in outsideLane. Finish with \`${P} handoff fix-${l.lane} "<fixed, pending device, outside lane>"\`. ${STATUS_LAST}`,
  { label: `fix r${r} ${l.lane}`, phase: ph, schema: FIXES, effort: 'high' },
)
// the lanes' branches into the main checkout: each changed only its own files, so they never conflict
const mergeFixes = (ph, r, lanes) => agent(
  `${WHERE}
Merge the fixes of round ${r} into ${ABS}. For each lane — ${lanes.map((l) => `fix-r${r}-${l.lane} (allowed: ${[...l.files, ...fixTests(l)].join(' ')})`).join('; ')}: \`${P} scope HEAD..<branch> <its allowed files> ${BUILD_NOISE.join(' ')}\` — in scope → \`git merge --no-ff -q -m "merge <branch>" <branch>\`; out of scope or a conflict → do not merge it (\`git merge --abort\` if needed), and for each of its findings \`${P} finding reopen <Xn> "<branch> not merged: <scope or conflict output>"\`. Then remove each lane's worktree (\`git worktree remove --force "${ABS}.worktrees/fix-<lane>"\`) and delete the merged branches. Then \`${P} handoff merge-fixes "<merged, rejected>"\`. ${STATUS_LAST}`,
  { label: `merge fixes r${r}`, phase: ph, schema: MERGE, effort: 'low' },
)
const fixers = async (ph, r, counts) => {
  if (counts && counts.blocking === 0) return counts
  const p = await plan(ph, r)
  const lanes = (p && p.lanes || []).filter((l) => l.findings && l.findings.length && l.files && l.files.length)
  if (!lanes.length) return { ...(p || counts), lanesRun: 0 }
  // the lanes share no file, so fewer at once (low memory) changes only the time, never the result
  if (p) overReserve('fixer', p.laneSlots)
  const k = atLeast1(p && p.laneSlots), out = []
  if (k < lanes.length) log(`round ${r}: ${lanes.length} lanes, ${k} at once (what fits with the reserve kept free)`)
  for (let i = 0; i < lanes.length; i += k) out.push(...(await parallel(lanes.slice(i, i + k).map((l) => () => fixer(ph, r, l)))).filter(Boolean))
  const outside = out.flatMap((x) => x.outsideLane || [])
  if (outside.length) log(`round ${r}: ${outside.length} finding(s) need files outside their lane — the next plan routes them: ${outside.join(', ')}`)
  // the merge returns the count once every lane is in
  const merged = (await mergeFixes(ph, r, lanes)) || (out.length ? out.reduce((m, x) => (x.blocking < m.blocking ? x : m)) : counts)
  return { ...merged, lanesRun: lanes.length }
}
// A fix waits for its device check (section 5 step 7); this redoes each one on the device it names after the fixes are
// in — by hand on that simulator at that text size, or its flow test when no runner ran it — one device at a time (each
// boots only its own, so it never holds more simulators than the iOS phase fits).
const recheck = (ph, r, platform, device, ref) => asTester(
  `${WHERE}
Re-check the fixes waiting for a device on ${platform === 'ios' ? `${ON.ios(device)} (${KEY(device)}) — shut down any other app-factory-… simulator first (memory only), then boot this one (ignore "already booted").` : `${ON.android(device)}`} \`${P} brief\` → its "Fixed, awaiting a device test" list, only those marked ${platform === 'ios' ? '[ios] or [both]' : '[android] or [both]'}. Yours: each whose check starts with "by hand: on ${platform === 'ios' ? KEY(device) : 'android'}"${ref ? `, each "by hand:" one that names no device, and each whose check is a flow test name (no runner ran it)` : ''}. None → return empty lists at once, without building. Otherwise a fresh install: ${platform === 'ios' ? `uninstall ${setup.bundleId}, \`${FL} build ios --simulator --debug\` (incremental: an earlier re-check's build is reused), \`xcrun simctl install ${device} "${IOS_APP}"\`, launch` : INSTALL_ANDROID}. For each: a by-hand check — set the text size it names (iOS \`xcrun simctl ui ${device} content_size <size>\`; Android \`${ADB} -s <serial> shell settings put system font_scale <scale>\`), relaunch, redo exactly its steps, screenshot .pipeline/screenshots/recheck-<Xn>-${platform === 'ios' ? KEY(device) : 'android'}.png, set the text size back (\`content_size large\` / \`font_scale 1.0\`); a flow test — ${flow('<its file>', platform === 'ios' ? device : '<serial>', '<its name>', platform)}, then \`${P} results <its .json report> --on ${platform === 'ios' ? KEY(device) : 'android'}\`. The defect is gone → \`${P} finding resolve <Xn> --on ${platform === 'ios' ? KEY(device) : 'android'} "<the steps or test, and the screenshot path> — gone"\`; still there → \`${P} finding reopen <Xn> "<what still happens, screenshot path or failure line>"\`. ${LIFECYCLE(platform)} ${STUCK(platform, platform === 'ios' ? device : '<serial>', platform === 'ios' ? setup.bundleId : setup.applicationId)} ${STATUS_LAST}`,
  { label: `recheck ${r} ${platform === 'ios' ? KEY(device) : 'android'}`, phase: ph, schema: RECHECK, effort: 'medium' },
)
const rechecks = async (ph, r, platform) => {
  if (platform === 'android') return recheck(ph, r, 'android', AND.standard, true)
  let last = null
  for (const d of [REF, ...SIMS.filter((x) => x !== REF)]) last = (await recheck(ph, r, 'ios', d, d === REF)) || last
  return last
}

// ───────────────────────────── Test: the iOS phase, then one Android phase ─────────────────────────────
// Flutter runs the same Dart code on iOS and Android, so most defects show on iOS: the iOS phase runs first with the
// simulators booted throughout. Android then runs once — every flow test (in the fix stage only what changed), then
// what only Android has — with the emulator booted throughout; in the fix stage its fixes are re-checked on iOS.
const runnerPrompt = (r, k, ctx) => `${where(ctx.dir, P)}
.pipeline/ and TREE.md are in ${ABS} (this checkout may be a worktree of it).
Test round ${r}, ${ctx.platform === 'ios' ? `iOS runner ${k}` : 'Android runner'}. ${ctx.dir !== ABS ? `This directory is a git worktree of ${ABS} on branch ${ctx.branch}; the other runners work in their own worktrees on their own devices at the same time. ` : ''}${ctx.why ? `${ctx.why} ` : ''}Read "${QA}" sections 0, 4 and 6, and "${RESP}" R0–R4.
${ctx.platform === 'ios' ? `Your simulator: ${ON.ios(ctx.device)}` : `Your device: ${ctx.serial ? ON_SERIAL(ctx.serial) : ON.android(ctx.device)}`}
${STUCK(ctx.platform, ctx.platform === 'ios' ? ctx.device : ctx.serial || '<serial>', ctx.platform === 'ios' ? setup.bundleId : setup.applicationId)}
Your test files: ${ctx.files ? ctx.files.join(', ') || 'none' : `\`${P} shard 1${ctx.name ? ` --name '${ctx.name}'` : ''}\` → its one list (the flow test files${ctx.name ? ' with a node that changed' : ''})`}. Run them one file at a time — one command per file, run with the Bash tool's timeout at 600000 ms, so a stalled file shows within 10 minutes and \`stale\` is read between files: ${flow('<file>', ctx.platform === 'ios' ? ctx.device : ctx.serial || '<serial>', ctx.name, ctx.platform)}. A command the timeout ended → \`${P} stale\` on its log, then the steps above for that file. ${ctx.name ? `Only the tests whose name matches ${ctx.name} run: the nodes whose files changed since the last run — a test that passed and whose code did not change is never run again. ` : ''}After each run (the first and each re-run of failing tests): \`${P} results "<that run's .json report>" --on ${ctx.platform === 'android' ? 'android' : KEY(ctx.device)}\` — every test case's result on this device goes into .pipeline/TESTCASES.md. Then re-run only the failing tests, by name.${ctx.platform === 'ios' ? ` Your simulator is ${ctx.device === IOS.small ? 'the iPhone SE (375×667, the smallest)' : ctx.device === IOS.large ? 'the iPhone 17 Pro Max (440×956, the largest)' : 'the iPhone 17'}: a test that fails because an element is off the screen, under a bar or the keyboard, squeezed or cut off is a layout defect of the app (R2–R4) — never change the test to tap a position.` : ' On Android a test that fails because an element is under the status bar or the navigation bar (Android 15+ draws edge to edge), under the keyboard, or cut off is a layout defect of the app (R2–R4, R9).'}
For each failing test (read the test and the code, never guess): the test does not match the app's baseline behaviour → fix the test (integration_test/app_auditor_and_tester/ only); the app is wrong → a finding (section 4, E6, with \`--test "<the test's name as the log prints it>"\` and its failure line); it needs what the run does not have → blocked (section 6). ${SEVERITY}
\`${P} brief\` → its "Fixed, awaiting a device test" list: each one ${ctx.platform === 'ios' ? 'marked [ios] or [both]' : 'marked [android] or [both]'} whose check is a test you ran — it passed → \`${P} finding resolve <Xn> --on ${ctx.platform === 'android' ? 'android' : KEY(ctx.device)} "<test name> passes on <this device>"\`; it still fails → \`${P} finding reopen <Xn> "<test name> still fails on ${ctx.platform}: <the failure line>"\`. A check that is "by hand: …" is not yours (the re-check does it).
Before finishing: ${ctx.platform === 'android' ? (ctx.parallel ? 'do not stop Gradle — the other runners are still building; it is stopped once after all of you, and the emulator stays; ' : `${GRADLE_STOP} — the emulator stays; `) : ''}\`${P} scope <base> integration_test/app_auditor_and_tester/** ${BUILD_NOISE.join(' ')}\` (base = \`git rev-parse HEAD\` when you started) must print "in scope"; then \`${COMMIT_OWN('integration_test/app_auditor_and_tester', `app-auditor-and-tester: qa ${r} ${ctx.platform} ${k}`)}\`. Finish with \`${P} handoff test-${ctx.platform}${ctx.platform === 'ios' || ctx.parallel ? `-${k}` : ''} "<tests run, passed, failed, tests fixed, filed, blocked, resolved>"\`. ${STATUS_LAST}`

const setupRound = (r, prevBase, n) => agent(
  `${WHERE}
Prepare iOS test round ${r}: ${n} iOS runner(s), each in its own git worktree on its own simulator, at the same time.
1. \`${GIT_COMMIT} "app-auditor-and-tester: qa r${r} start"\` in ${ABS}; base = \`git rev-parse HEAD\`.
2. Which tests: ${prevBase ? `\`${P} affected ${prevBase}\` — its "name" is the --name filter for this round (only nodes whose files changed). If "name" is null, nothing changed since the last run: return runTests=false and stop here.` : 'every flow test: name = "".'} Then \`${P} shard ${n}${prevBase ? " --name '<name>'" : ''}\` → shards (one list of test files per runner${prevBase ? ' — only the files with a node that changed' : ''}).
3. For k = 1..${n}: ${worktree('r<k>', `qa-r${r}-<k>`)}.
4. The simulators ${SIMS.slice(0, n).join(', ')}: \`xcrun simctl boot <udid>\` (ignore "already booted") and \`open -a Simulator --args -CurrentDeviceUDID <udid>\`. They stay booted for the whole iOS phase — never shut one down between rounds.
Return base, shards, name and runTests=true.`,
  { label: `test setup r${r}`, phase: 'Test', schema: ROUND_SETUP, effort: 'low' },
)
// branches into the main checkout, each checked against the files it may change
const merge = (r, items, start = `qa r${r} start`, after = '') => agent(
  `${WHERE}
Merge round ${r} into ${ABS}. Base: the "app-auditor-and-tester: ${start}" commit. For each branch — ${items.map((x) => `${x.branch} (allowed: ${x.allowed.join(' ')})`).join('; ')}: \`${P} scope <base>..<branch> <its allowed globs> ${BUILD_NOISE.join(' ')}\` — in scope → \`git merge --no-ff -q -m "merge <branch>" <branch>\`; out of scope or a conflict → do not merge it (\`git merge --abort\` if needed) and file \`${P} finding add - major --kind test --os both --impact "some test results of this run could not be merged, so they are missing from the report" "<branch> not merged: <scope or conflict output>"\`. Then remove their worktrees (\`git worktree remove --force <dir>\`) and delete the merged branches. ${after ? `${after} ` : ''}Then \`${P} handoff merge "<merged, rejected>"\`. ${STATUS_LAST}`,
  { label: `merge r${r}`, phase: 'Test', schema: MERGE, effort: 'low' },
)
// where a later step starts: a commit, and the --name filter of the flow tests whose nodes changed since a base
const mark = (label, ph, msg, since, extra = '') => agent(
  `${WHERE}
${extra}\`${GIT_COMMIT} "app-auditor-and-tester: ${msg}"\` in ${ABS}; base = \`git rev-parse HEAD\`. ${since ? `Then \`${P} affected ${since}\`: name = its "name"; runTests = name is not null.` : 'name = "" (every flow test); runTests = true.'} Return base, shards = [], name and runTests.`,
  { label, phase: ph, schema: ROUND_SETUP, effort: 'low' },
)
const RUN_IOS = Boolean(SIMS.length && N)
// app-test section 8's scenarios over the iOS senior QA simulators; 6 (this screen size) on each; 10 (offline) is Android's
const QA_SPLIT = QA_SIMS.length >= 3 ? [[1, 2, 7, 6], [3, 4, 8, 6], [5, 9, 6]] : QA_SIMS.length === 2 ? [[1, 2, 3, 7, 6], [4, 5, 8, 9, 6]] : QA_SIMS.length ? [[1, 2, 3, 4, 5, 6, 7, 8, 9]] : []
// senior QA records each scenario as it finishes; an attempt that stopped (an API stall, a restart — a Linux audit lost
// 83 min redoing two whole attempts) is continued, not redone
const RESUME = (key) => `First \`${P} scenario list ${key}\`: a scenario it lists was finished by an earlier attempt of this task — do not do it again, report it as done. When you finish a scenario, record it before starting the next: \`${P} scenario done ${key} <n> "<what you checked; ids filed>"\`.`
// senior QA on Android: its scenarios split across the emulators the setup started (the largest-font pass is scenario 11)
const ANDROID_SC = RUN_IOS ? [5, 7, 8, 9, 10, 11] : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
const scText = (n, serial) => (n === 5 ? 'scenario 5 (navigation) with the system back button and the back gesture on every node, and on every node check R2 against the status bar and the navigation bar (edge to edge)'
  : n === 11 ? `scenario 11: set the largest font size once (\`${ADB} -s ${serial} shell settings put system font_scale 2.0\`), close and reopen the app, visit every node of the tree, and set it back (\`… font_scale 1.0\`)`
  : n === 10 && ANDROID_WIFI ? `scenario 10 is not run: the phone is connected over Wi-Fi debugging, so turning Wi-Fi off would cut the test's own connection — \`${P} scenario done android 10 "not run: the phone was on Wi-Fi debugging; connect it by cable to test no connection"\` and \`${P} untested android "no-connection scenario: the phone was connected over Wi-Fi debugging, not by cable"\``
  : `scenario ${n} the Android way section 8 gives`)
const androidQaSetup = () => agent(
  `${WHERE}
Prepare senior QA on Android: ${START_ANDROID(Math.min(ANDROID_MAX, ANDROID_SC.length), 'emulator')}. Then \`${FLG} build apk --debug\` once in ${ABS}, then ${GRADLE_STOP}; on each serial: ${INSTALL_ON('<serial>')}. Then \`${P} maestro-install\` (Maestro for the testers' read_screen; a no-op once installed; it fails → log it and go on: they read the screen with mobile-mcp instead). Return serials.`,
  { label: 'senior QA Android setup', phase: 'Android', effort: 'low', schema: obj(['serials'], { serials: strs }) },
)
const androidQa = (serial, scen, i, n) => asTester(
  `${WHERE}
You are senior QA tester ${i + 1} of ${n} on Android${n > 1 ? ', at the same time as the others on their own emulators' : ANDROID_REAL ? ' (a real phone)' : ''}${RUN_IOS ? ' — the journeys were done on iOS, so you check what Android does differently' : ' (no iOS simulator here)'}: ${ON_SERIAL(serial)} The app is installed. Fresh install (E2): ${INSTALL_ON(serial)} — the app was built once for this phase, never build it again — then launch it with \`${ADB} -s ${serial} shell monkey -p ${setup.applicationId} 1\` and ${WAIT('android')}. Read .pipeline/TREE.md, then "${QA}" sections 0, 4 and 8. ${RESUME('android')} Run, in order: ${scen.map((x) => scText(x, serial)).join('; ')}. ${LIFECYCLE('android')} ${STUCK('android', serial, setup.applicationId)} File only what E6 calls a defect; you do not change app code. ${SEVERITY} Finish with \`${P} handoff senior-qa-android-${i + 1} "<scenarios, filed>"\`. ${STATUS_LAST}`,
  { label: n > 1 ? `senior QA Android ${i + 1}` : 'senior QA Android', phase: 'Android', schema: QA_RESULT, effort: 'high' },
)
const split = (xs, k) => { const g = Array.from({ length: k }, () => []); xs.forEach((x, i) => g[i % k].push(x)); return g.filter((x) => x.length) }

let testRound = 0, androidQaDone = false, blocking = null, senior = [], probes = null, suspects = null
let lastIos = AUDIT ? null : setup.iosBase || null, lastAndroid = AUDIT ? null : setup.androidBase || null // the base of the last device run on each platform
const canTest = Boolean((AUDIT ? gate && gate.ok : true) && (RUN_IOS || AND.standard))
if (!canTest) log(AUDIT && !(gate && gate.ok) ? 'the tests gate failed — device testing skipped; the open findings are in .pipeline/PROGRESS.md' : 'no test device — device testing cannot run')

// The two checks that need no device: are the size tests able to catch a broken layout (probes), and is each layout risk
// in the code a problem or not (suspects). They ran only inside the iOS phase, so an audit with no iPhone (Linux, an app
// that does not build for iOS, a Mac short of memory) never ran either. [start]: the commit the probes' branch is merged
// from, made first when no test round made one.
const probesRun = (start) => agent(
  `${WHERE}
${start ? `First \`${GIT_COMMIT} "app-auditor-and-tester: ${start}"\` in ${ABS}. ` : ''}The test-quality probes (app-test section 9 step 2), no device, in your own worktree so nothing you break reaches the others: ${worktree('probe', 'qa-r1-9')}; work only in "${ABS}.worktrees/probe". For each branch (${map.branches.map((b) => b.name).join(', ')}): pick a node whose responsive test passes now and a layout line its screen depends on — copy that lib/ file aside, break the line on purpose (a fixed width that cannot fit 320 pt, an \`Expanded\` removed, a \`SafeArea\` dropped), run that responsive test (\`${FT} <file> -r failures-only --no-pub\`) and confirm it FAILS; restore the lib/ file and confirm with \`cmp\` it is identical. A test that still PASSED with the code broken is weak: rewrite it (only test/app_auditor_and_tester/ files) until it fails on the broken code and passes on the restored code, then run it with \`--file-reporter json:<file>\` and \`${P} results <file> --on widget\`. Commit only test files: \`${COMMIT_OWN('test/app_auditor_and_tester', 'app-auditor-and-tester: probes')}\`. Never commit a lib/ change. Return probed = "<branch>: <file:line broken> → <test> failed | STILL PASSED", weak = the tests that still passed, rewritten = the ones you rewrote.`,
  { label: 'test-quality probes', phase: 'Test', schema: PROBES, effort: 'medium' },
)
const suspectsRun = () => agent(
  `${WHERE}
The layout suspects (app-test section 9 step 3), no device: \`${P} layout-lint\` lists them. For each: find the node whose screen uses that line (TREE.md's "Branches" section), and run that node's size-matrix test (\`${FT} <its responsive test> -r failures-only --file-reporter json:<file> --no-pub\`, then \`${P} results <file> --on widget\`). It fails on that line → the problem is proven: make sure a finding for it exists (file one if not, with \`--test\`). It passes on every size → not a defect: file nothing, only list it in dismissed (a problem that is not there is never in the report as one). You change no file. Return suspects = how many, proven = the finding ids, dismissed = the lint lines. ${STATUS_LAST}`,
  { label: 'layout suspects', phase: 'Senior QA', schema: SUSPECTS, effort: 'medium' },
)
if (AUDIT) {
  // ── AUDIT, iOS: every flow test once on the iPhone sizes ∥ the test-quality probes (no device, own worktree) ──
  if (canTest && RUN_IOS) {
    testRound = 1
    phase('Test')
    const rs = await setupRound(1, null, N)
    if (rs && rs.base) {
      const shards = (rs.shards || []).filter((x) => x.length).slice(0, N) // an empty list would make a runner run all of test/
      // the probes run beside the iPhones only when the iPhones were sized with them beside (besideMB > 0); on a computer
      // where that left no room for even one (an 8 GB Mac: 2853 MB, one iPhone + its tests 2400, + the probes 1200), after
      const beside = Boolean(dev && dev.besideMB > 0)
      const [ios, pr0] = await parallel([
        async () => !shards.length ? [] : parallel(shards.map((files, i) => () => asTester(
          runnerPrompt('r1', i + 1, { platform: 'ios', dir: `${ABS}.worktrees/r${i + 1}`, branch: `qa-r1-${i + 1}`, device: SIMS[i], files, name: '' }),
          { label: `test r1 iOS runner ${i + 1}`, phase: 'Test', schema: RUNNER },
        ))),
        () => (beside ? probesRun() : Promise.resolve(null)),
      ])
      const pr = beside ? pr0 : await probesRun()
      probes = pr
      if (ios.some((x) => x && x.testsRun > 0)) lastIos = rs.base
      else skip(`iOS: the flow tests did not run — ${!shards.length ? 'there were no flow test files to run' : ios.map((x, i) => `runner ${i + 1}: ${x ? `${x.testsRun} tests run` : 'no result (its agent stopped before reporting)'}`).join('; ')}`)
      ios.forEach((x, i) => log(`iOS runner ${i + 1}: ${x ? `${x.testsRun} tests, ${x.failed} failed, tests fixed ${x.testsFixed.length}, filed ${x.filed.length}, blocked ${x.blocked.length}` : 'NO RESULT — its tests are untested'}`))
      if (probes) log(`test-quality probes: ${probes.probed.length} probed, weak ${probes.weak.length}, rewritten ${probes.rewritten.length}`)
      const items = [...shards.map((_, i) => ({ branch: `qa-r1-${i + 1}`, allowed: ['integration_test/app_auditor_and_tester/**'] })), ...(probes ? [{ branch: 'qa-r1-9', allowed: ['test/app_auditor_and_tester/**'] }] : [])]
      if (items.length) await merge(1, items)
    } else {
      skip('iOS: the flow tests did not run — preparing their run gave no result (its agent stopped)')
      probes = await probesRun('probes start')
      if (probes) { log(`test-quality probes: ${probes.probed.length} probed, weak ${probes.weak.length}, rewritten ${probes.rewritten.length}`); await merge(1, [{ branch: 'qa-r1-9', allowed: ['test/app_auditor_and_tester/**'] }], 'probes start') }
      else skip('The test-quality probes did not run — their agent stopped before reporting')
    }
    // ── AUDIT, iOS: real-user journeys ∥ the layout suspects proven or dismissed (no device) ──
    phase('Senior QA')
    await agent(
      `${WHERE}
Prepare senior QA on iOS: \`${FL} build ios --simulator --debug\` once in ${ABS}. The simulators for it: ${QA_SIMS.join(', ')} — shut down any other booted app-factory-… simulator first (memory). Boot those (ignore "already booted"), open them, and on each: uninstall ${setup.bundleId} (ignore "not installed"), install "${IOS_APP}", and run \`npx -y mobilecli agent install --device <udid>\`. Return nothing else.`,
      { label: 'senior QA setup', phase: 'Senior QA', effort: 'low' },
    )
    const [qa, sus0] = await parallel([
      async () => parallel(QA_SPLIT.map((sc, i) => () => asTester(
        `${WHERE}
You are senior QA tester ${i + 1} of ${QA_SPLIT.length}, at the same time as the others, on your own simulator: ${ON.ios(QA_SIMS[i])} The app (${setup.bundleId}) is installed. Read .pipeline/TREE.md (what the app has), then "${QA}" sections 0, 4 and 8. ${RESUME(KEY(QA_SIMS[i]))} Run scenario(s) ${sc.join(', ')} of section 8, in order, at a user's pace, the iOS way section 8 gives${QA_SIMS[i] === IOS.small ? ' — this is the iPhone SE: scenario 6 includes the largest iOS text size' : ''}. Drive the app with the mobile-mcp tools as a user would; a screenshot when you file a finding or finish a scenario. ${LIFECYCLE('ios')} ${STUCK('ios', QA_SIMS[i], setup.bundleId)} File only what E6 calls a defect; you do not change app code. ${SEVERITY} Finish with \`${P} handoff senior-qa-${i + 1} "<scenarios, filed>"\`. ${STATUS_LAST}`,
        { label: `senior QA ${i + 1}`, phase: 'Senior QA', schema: QA_RESULT, effort: 'high' },
      ))),
      () => (dev && dev.besideMB > 0 ? suspectsRun() : Promise.resolve(null)),
    ])
    const sus = dev && dev.besideMB > 0 ? sus0 : await suspectsRun()
    senior = (qa || []).filter(Boolean)
    suspects = sus
    senior.forEach((x, i) => log(`senior QA ${i + 1}: ${x ? `scenarios ${x.scenarios.join(', ')}, filed ${x.filed.length}` : 'no result'}`))
    if (suspects) log(`layout suspects: ${suspects.suspects}, proven ${suspects.proven.length}, not defects ${suspects.dismissed.length}`)
  }
  // ── AUDIT, no iPhone: the checks that need no device run all the same ──
  if (!(canTest && RUN_IOS) && gate && gate.ok) {
    phase('Test')
    const [pr, sus] = await parallel([() => probesRun('probes start'), () => suspectsRun()])
    probes = pr; suspects = sus
    if (probes) { log(`test-quality probes: ${probes.probed.length} probed, weak ${probes.weak.length}, rewritten ${probes.rewritten.length}`); await merge(1, [{ branch: 'qa-r1-9', allowed: ['test/app_auditor_and_tester/**'] }], 'probes start') }
    else skip('The test-quality probes did not run — their agent stopped before reporting')
    if (suspects) log(`layout suspects: ${suspects.suspects}, proven ${suspects.proven.length}, not defects ${suspects.dismissed.length}`)
    else skip('The layout-suspect check did not run — its agent stopped before reporting')
  }
  // ── AUDIT, Android: every flow test once, then what Android does differently ──
  if (canTest && AND.standard) {
    phase('Android')
    // every flow test once, its files split across the emulators that fit with a test build beside each (worktrees, merged)
    const as = await agent(
      `${WHERE}
Prepare the Android test run. 1. \`${GIT_COMMIT} "app-auditor-and-tester: android A1 start"\` in ${ABS}; base = \`git rev-parse HEAD\`. 2. ${START_ANDROID(ANDROID_MAX, 'android-runner')}. 3. \`${P} shard <how many serials you got>\` → shards (one list of flow test files per emulator; drop an empty list and the serial beyond the last list). 4. Only with 2 or more shards: for k = 1..<the number of shards>: ${worktree('a<k>', 'qa-r1-<k+4>')}. Return base, serials and shards.`,
      { label: 'android setup A1', phase: 'Android', schema: ANDROID_SETUP, effort: 'low' },
    )
    const ser = (as && as.serials || []).filter(Boolean), sh = (as && as.shards || []).filter((x) => x.length).slice(0, ser.length), many = sh.length > 1
    if (as && as.base && ser.length) {
      log(`Android: ${ANDROID_REAL ? `the phone ${ser.join(', ')}` : `${ser.length} emulator(s) side by side (${ser.join(', ')})`}; flow tests on ${many ? `${sh.length} at once` : 'one'}`)
      const runs = await parallel((many ? sh : [null]).map((files, i) => () => asTester(
        runnerPrompt('A1', many ? i + 1 : 'android', { platform: 'android', dir: many ? `${ABS}.worktrees/a${i + 1}` : ABS, branch: many ? `qa-r1-${i + 5}` : '', device: AND.standard, serial: ser[i], files: many ? files : null, name: '', parallel: many, why: 'The audit: every flow test runs once on Android.' }),
        { label: many ? `test A1 Android runner ${i + 1}` : 'test A1 Android runner', phase: 'Android', schema: RUNNER },
      )))
      runs.forEach((an, i) => log(`Android runner${many ? ` ${i + 1}` : ''}: ${an ? `${an.testsRun} tests, ${an.failed} failed, filed ${an.filed.length}, blocked ${an.blocked.length}` : 'NO RESULT'}`))
      if (runs.some((an) => an && an.testsRun > 0)) { androidRan = true; lastAndroid = as.base }
      else skip(`Android: the flow tests did not run — ${runs.map((an, i) => `runner${many ? ` ${i + 1}` : ''}: ${an ? `${an.testsRun} tests run` : 'no result (its agent stopped before reporting)'}`).join('; ')}`)
      if (many) await merge('A1', sh.map((_, i) => ({ branch: `qa-r1-${i + 5}`, allowed: ['integration_test/app_auditor_and_tester/**'] })), 'android A1 start', `Last, once every runner is done: ${GRADLE_STOP}.`)
    } else skip(`Android: the flow tests did not run — ${!as ? 'preparing their run gave no result (its agent stopped)' : !as.base ? 'preparing their run could not commit its start' : 'no emulator could be started for them (why: the lines below)'}`)
    // senior QA: its scenarios across the emulators that fit (no build beside them — the app is built once) — also when
    // the flow tests could not run: the journeys by hand are what finds what no test was written for
    const qs = await androidQaSetup()
    const qser = (qs && qs.serials || []).filter(Boolean)
    const groups = split(ANDROID_SC, Math.max(1, qser.length))
    const qa = !qser.length ? [] : await parallel(groups.map((scen, i) => () => androidQa(qser[i], scen, i, groups.length)))
    androidQaDone = qa.some(Boolean)
    qa.forEach((q, i) => log(`senior QA Android${groups.length > 1 ? ` ${i + 1}` : ''} (scenarios ${groups[i].join(', ')}): ${q ? `filed ${q.filed.length}` : 'no result'}`))
    if (!androidQaDone) skip(`Android: the journeys by hand (senior QA) did not run — ${!qs ? 'their setup gave no result (its agent stopped)' : !qser.length ? 'no emulator could be started for them (why: the lines below)' : 'no tester returned a result'}`)
  }
  // ── AUDIT: the report, then stop — nothing in the app was changed; the user decides on the fix stage ──
  phase('Report')
  // Android was used when anything ran on its emulator: the explorer, the flow tests or senior QA — the same test the
  // script applies to the report's platform table (a screenshot, a test result or a probe on the device)
  const androidUsed = androidRan || androidQaDone || (EXPLORE_ANDROID && explored.length > 0)
  const andGaps = [!androidRan && 'the flow tests did not run', !androidQaDone && 'the journeys by hand did not run'].filter(Boolean)
  const devicesText = [...SIMS.slice(0, N).map((d) => `${NAME(d)} (${d})`), ...QA_SIMS.filter((d) => !SIMS.slice(0, N).includes(d)).map((d) => `${NAME(d)} (${d})`), ...(androidUsed ? [`${ANDROID_LABEL} ${AND.standard}`] : [])].join(', ') || 'none'
  const scenarios = [
    `- **Every screen at every phone size, automatically (no device):** 320×568, iPhone SE 375×667, iPhone 17 Pro 402×874, Android 411×914 and iPhone 17 Pro Max 440×956${setup.landscape ? ', and in landscape' : ''}${TABLETS ? ', and on tablet sizes (744, 800 and 1376 points wide)' : ''}; text at normal and 2× size, and 3× on the iPhone sizes (Android's largest text is 2×); the keyboard open where there is a text field. Checked: nothing overflows, nothing is under a system bar or the keyboard, no buttons overlap, no text is cut off.`,
    ...(explored.length ? [`- **Every screen opened on a device and photographed** (${explored.length} device${explored.length === 1 ? '' : 's'} at once), with the app's error log read after each screen; ${explore ? `${explore.seen} screens reached` : ''}.`] : []),
    ...(testRound || androidRan ? [`- **One automated journey per area of the app** reaching every screen and going back, on ${[...(testRound ? SIMS.slice(0, N).map(NAME) : []), ...(androidRan ? [`the ${ANDROID_LABEL.toLowerCase()}`] : [])].join(', ')}.`] : []),
    ...(senior.length ? [`- **Real-user journeys by hand** on ${QA_SIMS.map(NAME).join(', ')}: first use, mistakes and corrections, many records, closing and reopening, back navigation, every screen on the smallest and largest iPhone, the largest iOS text size, switching to another app and back, permissions refused, dark mode.`] : []),
    ...(androidQaDone ? ['- **On Android:** the system back button and back gesture on every screen, content under the status and navigation bars, the largest font size (200%), no internet connection, permissions refused, dark mode, switching to another app and back.'] : []),
    ...(suspects ? [`- **The code's layout risks:** ${suspects.suspects} places in the code that could break on some screen size were each checked against the size tests (${suspects.proven.length} proven problems, ${suspects.dismissed.length} not problems).`] : []),
    ...(probes ? [`- **The tests themselves were tested:** in ${probes.probed.length} area(s) a layout was broken on purpose to confirm its test catches it; ${probes.weak.length} test(s) did not and were rewritten.`] : []),
  ].join('\n')
  // the report's platforms table: part of the app, tested, on what — or why not (a setup limit is never a problem in the app)
  const iosUsed = [...new Set([...(explored.length && SIMS.length ? EXPLORE_ON : []), ...(testRound ? SIMS.slice(0, N) : []), ...(senior.length ? QA_SIMS : [])])]
  const platforms = {
    ios: { inApp: IOS_PROJECT, tested: iosUsed.length > 0, devices: iosUsed.map(NAME).join(', '),
      note: !IOS_PROJECT ? '' : !IOS_HOST ? 'this computer cannot build iOS (section 8)' : IOS_TOOL_FAIL ? 'a build tool could not be installed on this computer (section 8)' : !IOS_BUILT ? 'the app does not build for iOS (section 3)' : iosUsed.length ? '' : 'no device test ran (section 8)' },
    android: { inApp: ANDROID_PROJECT, tested: ANDROID_PROJECT && androidUsed, devices: AND.standard ? `${ANDROID_LABEL} ${AND.standard}` : '',
      note: !ANDROID_PROJECT ? '' : !ANDROID_TOOLS ? 'no Android SDK on this computer (section 8)' : ANDROID_TOOL_FAIL ? 'a build tool could not be installed on this computer (section 8)' : !ANDROID_BUILT ? 'the app does not build for Android (section 3)' : !androidUsed ? `nothing ran on the ${ANDROID_LABEL.toLowerCase()} (section 8)` : andGaps.length ? `${andGaps.join('; ')} (section 8)` : '' },
  }
  const info = { stage: 'audit', platforms, skipped: SKIPPED, stashed: setup.stashed || '', baseline: setup.baseline, baselineCommit: setup.baselineCommit, android: setup.android, landscape: Boolean(setup.landscape), tablets: TABLETS, androidPhone: ANDROID_REAL ? AND.standard : '',
    iosBase: lastIos || null, androidBase: lastAndroid || null, baselineDevices: explored.length ? EXPLORE_ON.map(KEY) : [], branches: map.branches, blocked: map.blocked }
  const closing = await agent(
    `${WHERE}
Close the AUDIT. In order:
1. Write this JSON exactly to a file in your scratchpad and run \`${P} runinfo set <that file>\`: ${JSON.stringify(info)}
2. Write the report: write this JSON exactly to a file in your scratchpad and run \`${P} audit-report <that file>\`: ${JSON.stringify({ devices: devicesText, scenarios })} — then \`${P} testcases\` and \`${P} audit done\` (it records the commit the audit tested; the fix stage starts only on it).
3. Measure the run: \`node "${ROOT}/scripts/run-report.mjs" "${ABS}" --save\`. Clean up, in the foreground: \`${P} cleanup "${ABS}"\` (no --done, no --devices: the worktrees and build caches go, the branches, screenshots, baselines and the devices stay). Free memory, delete nothing: \`${P} make-room --root "${ABS}"\` (shuts down the plugin's booted simulators, stops its emulator and this app's Gradle daemons).
4. \`${P} timing pause "audit report ready — waiting for /app-auditor-and-tester:fix-app"\`, \`${P} devices release "${ABS}"\`, \`${P} release\`.
Return summary = the "## 1. Summary" section of .pipeline/AUDIT_REPORT.md exactly as written (its bullet lines), and timing = the exact line \`${P} timing\` prints.`,
    { label: 'audit report + close', phase: 'Report', effort: 'low', schema: obj(['summary', 'timing'], { summary: str, timing: str }) },
  )
  const report = `${ABS}/.pipeline/AUDIT_REPORT.md`
  log(`audit done — nothing in the app was changed. Report: ${report}`)
  return {
    stage: 'audit', done: Boolean(closing), report, summary: closing ? closing.summary : null, runTime: closing ? closing.timing : null,
    tree: { nodes: map.nodes, branches: map.branches.length, blocked: map.blocked }, explore, gate, probes, suspects,
    nextStep: `Tell the user the audit is finished and nothing in the app was changed; give them the report path ${report} (for their head) and the summary above, word for word. Add no statement of your own about the run: not why tests failed, not what git stash holds (a stash can be from an earlier run — the report's section 8 says if this run set work aside), not what a problem means; for anything more, quote the report's sections. Then WAIT. Tell them that /app-auditor-and-tester:fix-app fixes every problem in the report on the branch app-auditor-and-tester; the fix stage runs only when they run that command. If the user changes the code first, the fix stage refuses and the audit must be run again.`,
  }
}

// ───────────────────────────── FIX stage: iOS rounds, then Android ─────────────────────────────
// every open problem is planned into lanes and fixed; then only the flow tests whose nodes changed run again
let prevBase = lastIos
while (canTest && RUN_IOS && testRound < MAX_TEST_ROUNDS) {
  testRound++
  phase('Test')
  let counts = await fixers('Test', testRound, testRound === 1 ? null : { blocking: blocking ?? 1 })
  const rs = await setupRound(testRound, prevBase, N)
  if (!rs || !rs.base) { log('test setup failed — stopping the iOS phase; see .pipeline/PROGRESS.md'); break }
  if (!rs.runTests) { blocking = counts ? counts.blocking : blocking; log(`iOS round ${testRound}: no code changed — nothing to re-run; ${blocking ?? '?'} blocking finding(s) stay open`); break }
  const shards = (rs.shards || []).filter((x) => x.length).slice(0, N)
  const ios = !shards.length ? [] : await parallel(shards.map((files, i) => () => asTester(
    runnerPrompt(`r${testRound}`, i + 1, { platform: 'ios', dir: `${ABS}.worktrees/r${i + 1}`, branch: `qa-r${testRound}-${i + 1}`, device: SIMS[i], files, name: rs.name || '', why: 'The fix stage: only the flow tests of the nodes the fixes changed run.' }),
    { label: `test r${testRound} iOS runner ${i + 1}`, phase: 'Test', schema: RUNNER },
  )))
  if (ios.some((x) => x && x.testsRun > 0)) prevBase = lastIos = rs.base
  ios.forEach((x, i) => log(`iOS round ${testRound} runner ${i + 1}: ${x ? `${x.testsRun} tests, ${x.failed} failed, filed ${x.filed.length}, resolved ${x.resolved.length}` : 'NO RESULT — its tests are untested'}`))
  if (shards.length) counts = await merge(testRound, shards.map((_, i) => ({ branch: `qa-r${testRound}-${i + 1}`, allowed: ['integration_test/app_auditor_and_tester/**'] })))
  if (counts && counts.pendingDevice > 0) counts = (await rechecks('Test', `r${testRound}`, 'ios')) || counts
  blocking = counts ? counts.blocking : null
  log(`iOS round ${testRound}: ${blocking ?? '?'} blocking finding(s) open`)
  if (blocking === 0) break
}
// ── FIX, Android: the emulator booted once; only what changed since the audit's Android run ──
let androidStart = null, aRound = 0
if (canTest && AND.standard) {
  phase('Android')
  let aPrev = lastAndroid
  while (aRound < MAX_TEST_ROUNDS) {
    aRound++
    const as = await mark(`android setup A${aRound}`, 'Android', `android A${aRound} start`, aPrev)
    if (!as || !as.base) { log('Android setup failed — stopping the Android phase'); break }
    if (!androidStart) androidStart = as.base
    if (!as.runTests) { androidRan = true; log(`Android round ${aRound}: nothing changed since its last run — its results stand`); if (blocking === 0) break } // the audit's run (or the last round) still covers it
    else {
      const an = await asTester(
        runnerPrompt(`A${aRound}`, 'android', { platform: 'android', dir: ABS, device: AND.standard, files: null, name: as.name || '', why: 'The fix stage: only the flow tests of the nodes the fixes changed run.' }),
        { label: `test A${aRound} Android runner`, phase: 'Android', schema: RUNNER },
      )
      log(`Android round ${aRound}: ${an ? `${an.testsRun} tests, ${an.failed} failed, filed ${an.filed.length}` : 'NO RESULT'}`)
      if (an && an.testsRun > 0) { androidRan = true; aPrev = lastAndroid = as.base }
      let counts = an
      if (counts && counts.pendingDevice > 0) counts = (await rechecks('Android', `A${aRound}`, 'android')) || counts
      blocking = counts ? counts.blocking : blocking
    }
    if (blocking === 0) break
    const fx = await fixers('Android', `A${aRound}`, null) // Android-only problems, and what is still open
    blocking = fx ? fx.blocking : blocking
    if (!fx || !fx.lanesRun) break // nothing left a lane can fix: the next round would re-run the same tests
  }
  // ── iOS cross-check: what the Android fixes changed must still pass on iOS ──
  if (RUN_IOS && androidStart) {
    const xs = await mark('iOS cross-check setup', 'Android', 'ios cross-check start', androidStart,
      `${ANDROID_REAL ? '' : `Stop the Android emulator (\`${ADB} devices\`, \`${ADB} -s <serial> emu kill\` for the af-… one — memory only, never delete it), `}then boot ${REF} (ignore "already booted"). `)
    if (xs && xs.runTests) {
      lastIos = xs.base
      const x = await asTester(
        runnerPrompt('iOS cross-check', 1, { platform: 'ios', dir: ABS, device: REF, files: ['integration_test/app_auditor_and_tester/'], name: xs.name,
          why: 'The Android phase changed code that iOS also runs: only the flow tests of the nodes those changes touch run here — anything that now fails on iOS was broken by an Android fix.' }),
        { label: 'test iOS cross-check', phase: 'Android', schema: RUNNER },
      )
      log(`iOS cross-check: ${x ? `${x.testsRun} tests, ${x.failed} failed, filed ${x.filed.length}` : 'NO RESULT'}`)
      const fx = await fixers('Android', 'X', x)
      blocking = fx ? fx.blocking : blocking
    } else if (xs) log('iOS cross-check: the Android phase changed no code iOS runs — nothing to re-run')
  }
}

// no device (busy, none found, nothing built): the fixes still run, proven by the widget tests; device re-runs are skipped
if (!AUDIT && !canTest) { log('no device for the fix stage — fixing what the widget tests prove; the device re-runs are skipped'); const fx = await fixers('Test', 1, null); blocking = fx ? fx.blocking : blocking }
// ───────────────────────────── FIX, final: fixes → the consistency check on every baseline device → verdict ─────────────────────────────
phase('Final')
const finalFix = !canTest ? null : await agent(
  `${WHERE}
FINAL, part 1 of 3 — the remaining code fixes, no device. You are a skeptical senior Flutter developer. Read "${QA}" sections 0, 5 and 9 and "${RESP}" in full. Do section 9 steps 1, 3 and 5: \`${P} coverage\` passes; every finding still in \`${P} brief\`'s "Open findings" — what the rounds did not finish, and what was found while fixing — is fixed as section 5 says, steps 1–8 (marked pending for its device check, never resolved here); the app's own tests and \`${FL} analyze\` no worse than the baseline (${setup.baseline}). Commit with \`${GIT_COMMIT} "app-auditor-and-tester: final fixes"\` and \`${P} handoff final-fixes "<fixed>"\`. Return what you fixed. ${STATUS_LAST}`,
  { label: 'final fixes', phase: 'Final', schema: withStatus(obj(['fixed'], { fixed: strs })), effort: 'high' },
)
const CHECK_ON = (setup.baselineDevices || []).map((k) => BY_KEY[k]).filter(Boolean) // each baseline is compared on the device it was taken on
if (canTest && (setup.baselineDevices || []).length > CHECK_ON.length) log(`some baseline devices are not available now (${(setup.baselineDevices || []).join(', ')}) — their screens cannot be compared`)
// Each baseline is compared on the device it was taken on — in batches of the iPhones that fit at once (the same count as
// the iOS phase: memory less the reserve kept free), so a fix stage never boots more simulators than this computer holds.
const CHECK_IOS = CHECK_ON.filter((d) => d !== AND.standard), CHECK_BATCHES = []
for (let i = 0; i < CHECK_IOS.length; i += atLeast1(N)) CHECK_BATCHES.push(CHECK_IOS.slice(i, i + atLeast1(N)))
if (CHECK_ON.includes(AND.standard)) CHECK_BATCHES.push([AND.standard])
const checkSetupPrompt = (batch, first, prev) => `${WHERE}
Prepare the consistency check on ${batch.join(', ')}${first ? ': build the app ONCE and install it fresh there' : ` — the app is already built (an earlier batch built it); install it fresh there`}. ${batch.some((d) => d !== AND.standard) ? `${ANDROID_REAL
  ? (prev.length ? `Shut down the previous batch's simulators (\`xcrun simctl shutdown <udid>\` for ${prev.join(', ')}) — memory only, never delete them. ` : '')
  : `Stop the Android emulator if it runs (\`${ADB} devices\`, \`${ADB} -s <serial> emu kill\` — memory only)${prev.length ? `; shut down the previous batch's simulators (\`xcrun simctl shutdown <udid>\` for ${prev.join(', ')}) — memory only, never delete them` : ''}. `}${first ? `\`${FL} build ios --simulator --debug\`; ` : ''}on each simulator: boot (ignore "already booted"), open it, uninstall ${setup.bundleId} (ignore "not installed"), install "${IOS_APP}", \`xcrun simctl status_bar <udid> override --time 9:41 --batteryState charged --batteryLevel 100 --cellularBars 4 --wifiBars 3\`, \`npx -y mobilecli agent install --device <udid>\`.` : `${ON.android(AND.standard)} ${first ? `\`${FLG} build apk --debug\`, then ${GRADLE_STOP}, ` : ''}uninstall and install it.`} Return nothing else.`
let checkSetup = null
const consist = []
for (const [bi, batch] of CHECK_BATCHES.entries()) {
  if (!canTest) break
  const ready = await agent(checkSetupPrompt(batch, bi === 0, bi ? CHECK_BATCHES[bi - 1].filter((d) => d !== AND.standard) : []), { label: bi ? `consistency setup ${bi + 1}` : 'consistency setup', phase: 'Final', effort: 'low' })
  if (ready === null) break
  if (!bi) checkSetup = ready
  if (CHECK_BATCHES.length > 1) log(`consistency batch ${bi + 1} of ${CHECK_BATCHES.length}: ${batch.map(KEY).join(', ')}`)
  consist.push(...await parallel(batch.map((d) => () => asTester(
  `${WHERE}
FINAL, part 2 — the visual-consistency check (section 7) on ${d === AND.standard ? `the ${ANDROID_LABEL.toLowerCase()} — ${ON.android(AND.standard)}` : `${ON.ios(d)} (${KEY(d)})`}, at the same time as the other devices. Read "${QA}" sections 0, 4 and 7 and "${RESP}" R13. Your nodes: those whose baseline is .pipeline/baseline/<Nn>-${KEY(d)}.png and whose files changed since the audit's baseline commit ${setup.baselineCommit} (git diff --name-only ${setup.baselineCommit} against each branch's files in .pipeline/TREE.md; a shared file → every node). The app is installed; for each node: reach it in its baseline state, screenshot .pipeline/screenshots/after-<Nn>-${KEY(d)}.png, \`node "${ROOT}/scripts/screen-diff.mjs" .pipeline/baseline/<Nn>-${KEY(d)}.png .pipeline/screenshots/after-<Nn>-${KEY(d)}.png .pipeline/screenshots/consistency-<Nn>-${KEY(d)}\`, and decide every region: the fix of a finding (name it — \`${P} brief\` lists them) or a regression → \`${P} finding add <Nn> major --kind layout --os ${d === AND.standard ? 'android' : 'ios'} --impact "<what looks different now on this screen, in plain words>" "R13 <node> on ${KEY(d)}: <what changed, where>. Evidence: <region image>"\`. You do not change code. ${LIFECYCLE(d === AND.standard ? 'android' : 'ios')} ${STUCK(d === AND.standard ? 'android' : 'ios', d === AND.standard ? '<serial>' : d, d === AND.standard ? setup.applicationId : setup.bundleId)} Return compared = nodes compared, regressions = the finding ids, table = one line per node ("N3: 2 regions, both the fix of X4 — ok").`,
  { label: `consistency ${KEY(d)}`, phase: 'Final', schema: CONSIST, effort: 'high' },
))))
}
if (canTest && CHECK_ON.length && checkSetup === null) log('consistency setup returned nothing (the app was not built and installed) — the consistency check is skipped, so the final audit cannot pass')
const consistency = (consist || []).filter(Boolean)
if (consistency.length) log(`consistency (${consistency.length} device(s) in parallel): ${consistency.map((c) => `${c.compared} compared, regressions ${c.regressions.join(' ') || 'none'}`).join(' · ')}`)
const finalAudit = !canTest ? null : await asTester(
  `${WHERE}
FINAL, part 3 of 3 — fix what part 2 found, re-run only what changed, decide. Read "${QA}" sections 0, 5, 6, 7 and 9 and "${RESP}" in full.
1. ${checkSetup === null && CHECK_ON.length ? 'The consistency check did not run (its setup failed): run section 7 yourself on each baseline device before deciding — the verdict cannot pass without it. ' : ''}Regressions (the consistency check filed: ${consistency.flatMap((c) => c.regressions).join(', ') || 'none'}) and every other finding still in \`${P} brief\`'s "Open findings": fix each as section 5 says (steps 1–8; a regression so the screen matches its baseline, R13); re-check a regression's node on its baseline device — ${CHECK_ON.map((d) => `${KEY(d)} = ${d}`).join(', ') || 'none'} — (screenshot + screen-diff), then \`${P} finding fixed <Xn> … --evidence "<the new region image: no region left>"\` and \`${P} finding resolve <Xn> --on <that device> "<no region left>"\`.
2. Every change since each platform's last device run, on that platform only — never the whole suite: ${!lastIos ? 'iOS: no device run to compare with' : !REF ? 'iOS: no iPhone simulator fits in memory now (section 8), so the iOS changes are not re-run on a device' : `iOS: \`${P} affected ${lastIos}\` → if its "name" is not null, on ${REF} (${ON.ios(REF)} ${flow('integration_test/app_auditor_and_tester/', REF, '<name>', 'ios')}, then \`${P} results <its .json report> --on ${KEY(REF)}\`)`}; ${lastAndroid && AND.standard ? `Android: \`${P} affected ${lastAndroid}\` → if its "name" is not null, on Android (${ON.android(AND.standard)} ${flow('integration_test/app_auditor_and_tester/', '<serial>', '<name>', 'android')}, then \`${P} results <its .json report> --on android\`)` : 'Android: no device run to compare with'}. Fix what fails; when done, ${GRADLE_STOP}${ANDROID_REAL ? '' : ' and stop the emulator'}.
3. Every finding under \`${P} brief\`'s "Fixed, awaiting a device test": do its check on the device it names (iOS: ${SIMS.map((d) => `${KEY(d)} = ${d}`).join(', ') || 'no iPhone simulator fits in memory now'}; Android: ${AND.standard ? (ANDROID_REAL ? `the phone ${AND.standard}, already on — never booted or reset` : 'the emulator') : 'none'}) — boot only that one, a by-hand check at the text size it names, a flow test by name — then \`${P} finding resolve <Xn> --on <device> "<…>"\`, or reopen and fix it. A check whose device cannot run here stays pending — the report says so.
4. Statuses: \`${P} feature <Nn> passing\` / \`failing\` as section 9 says.
${STUCK(REF ? 'ios' : 'android', REF || '<serial>', REF ? setup.bundleId : setup.applicationId)}
Every change follows section 5 (a test that fails before it, passes after it; R13). ${SEVERITY}
verdict = pass only if coverage passes, every consistency region is explained or fixed, the app's own tests and analyze are no worse than the baseline, and \`${P} status\` shows blocking 0 — every problem the report lists, critical, major and minor, and every one found while fixing, fixed and confirmed on a device. Commit with \`${GIT_COMMIT} "app-auditor-and-tester: final audit"\` and \`${P} handoff final "<fixed, consistency, verdict>"\`. Return verdict, the nodes passing, what you fixed, and consistency = the devices' tables after your fixes. ${STATUS_LAST}`,
  { label: 'final audit + fix', phase: 'Final', schema: FINAL, effort: 'high' },
)
if (finalAudit) log(`final audit: ${finalAudit.verdict}, fixed ${finalAudit.fixed.length}; consistency: ${finalAudit.consistency.slice(0, 400)}`)
blocking = finalAudit ? finalAudit.blocking : blocking

// The end checks, re-run by a separate agent from the scripts: the run is not done on the auditor's word.
// It also runs every widget test case once, so .pipeline/TESTCASES.md ends with a result for each one.
const finalChecks = !finalAudit ? null : await agent(
  `${WHERE}
Run these exactly, and nothing else: \`${P} testcases\`; every widget test case once — \`${FT} test/app_auditor_and_tester -r failures-only --file-reporter json:"<your scratchpad>/final-widget.json" --no-pub\` then \`${P} results "<your scratchpad>/final-widget.json" --on widget\`; \`${P} coverage\`; \`${P} stray\`; \`${FL} analyze\` (count the issues); the app's own tests (everything under test/ except test/app_auditor_and_tester/: \`${FT} <those> -r expanded --no-pub\`). The baseline was: ${setup.baseline}. Return coverageOk and strayOk = whether each exited 0, ownTestsOk = no test of the app that passed at the baseline fails now, analyzeOk = no more issues than at the baseline, widgetOk = that widget run exited 0, and output = the result lines (with the first three lines of .pipeline/TESTCASES.md). Do not fix anything.`,
  { label: 'final checks', phase: 'Final', effort: 'low', schema: obj(['coverageOk', 'strayOk', 'ownTestsOk', 'analyzeOk', 'widgetOk', 'output'], { coverageOk: bool, strayOk: bool, ownTestsOk: bool, analyzeOk: bool, widgetOk: bool, output: str }) },
)
const checksOk = Boolean(finalChecks && finalChecks.coverageOk && finalChecks.strayOk && finalChecks.ownTestsOk && finalChecks.analyzeOk && finalChecks.widgetOk)
if (finalChecks) log(`final checks: widget test cases ${finalChecks.widgetOk ? 'all pass' : 'NOT ALL PASS'}, coverage ${finalChecks.coverageOk ? 'ok' : 'NOT OK'}, stray ${finalChecks.strayOk ? 'ok' : 'NOT OK'}, app's own tests ${finalChecks.ownTestsOk ? 'no worse' : 'WORSE'}, analyze ${finalChecks.analyzeOk ? 'no worse' : 'WORSE'}`)

// ───────────────────────────── FIX: report, cleanup, release ─────────────────────────────
// without the consistency check, "the same look where it already worked" is unproven
const consistencyOk = consistency.length === CHECK_ON.length && CHECK_ON.length > 0
if (!CHECK_ON.length) log('not done: the audit has no baseline screenshots on an available device, so nothing proves the fixed screens look as before')
else if (!consistencyOk) log(`not done: the consistency check ran on ${consistency.length} of ${CHECK_ON.length} baseline device(s)`)
const done0 = Boolean(canTest && consistencyOk && finalAudit && finalAudit.verdict === 'pass' && blocking === 0 && androidRan && checksOk)
const closing = await agent(
  `${WHERE}
Close the FIX stage. Write this JSON exactly to a file in your scratchpad and run \`${P} runinfo set <that file>\`: ${JSON.stringify({ fixSkipped: SKIPPED, fixStashed: setup.stashed || '' })}. Measure it: \`node "${ROOT}/scripts/run-report.mjs" "${ABS}" --save\`. Then clean up, in the foreground: \`${P} cleanup "${ABS}"${done0 ? ' --done' : ''} --devices --sdk "${ANDROID_SDK}" --java "${JAVA_HOME}"\` — it removes the test worktrees, build output and caches, probe copies, cut command outputs and backup files${done0 ? ', and the qa-r* runner branches' : ' (the run is not done, so the runner branches stay as evidence)'}; it keeps .pipeline/screenshots and .pipeline/baseline (the reports link to them); and, as the end of every run does, it stops and deletes this Mac's app-factory-* simulators and af-* emulators — the plugin's own, shared with app-factory, which recreates them when it needs them — never any other device. Delete nothing else yourself. Then \`${P} timing end${done0 ? '' : ' "not done"'}\`, \`${P} devices release "${ABS}"\`, \`${P} release\` and \`${P} status\`. Return summary = the "## 1. Summary" section of .pipeline/AUDIT_REPORT.md exactly as written (its bullet lines), timing = the exact line \`${P} timing\` prints, and cleanup = the line the cleanup command printed.`,
  { label: 'report + cleanup + release', phase: 'Final', effort: 'low', schema: obj(['summary', 'timing', 'cleanup'], { summary: str, timing: str, cleanup: str }) },
)
if (closing) log(`run time: ${closing.timing}`)
if (closing && closing.cleanup) log(closing.cleanup)
if (!androidRan) log('not done: the app has Android and the Android test pass did not run to the end')
if (IOS_PROJECT && !IOS_HOST) log('iOS: not tested — this computer cannot build iOS (needs macOS with Xcode)')
log(`${done0 ? `done — the fixes are on branch app-auditor-and-tester in ${ABS}; review and merge it` : 'not done — the open findings are in the report'}. The report, now with each fix: ${ABS}/.pipeline/AUDIT_REPORT.md; every test case: ${ABS}/.pipeline/TESTCASES.md`)
return { stage: 'fix', done: done0, branch: 'app-auditor-and-tester', report: `${ABS}/.pipeline/AUDIT_REPORT.md`, summary: closing ? closing.summary : null, testRounds: testRound, androidRounds: aRound, finalFix, consistency, finalAudit, finalChecks, blocking, runTime: closing ? closing.timing : null,
  nextStep: `Tell the user the fix stage ${done0 ? 'is finished' : 'ended NOT DONE'}; give them the report path ${ABS}/.pipeline/AUDIT_REPORT.md and the summary above, word for word${closing ? '' : ' (there is none: the closing step gave no result — say so)'}. ${done0 ? 'The fixes are commits on the branch app-auditor-and-tester: they review it and merge it themselves.' : 'What is still open and why is in the report\'s sections 8 and 10 — quote them, never explain it yourself.'} Add no statement of your own about the run.` }
