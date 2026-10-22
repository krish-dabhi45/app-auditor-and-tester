# app-auditor-and-tester

Tests an **existing** Flutter app (iOS + Android) with no input — no PRD, no contract, no questions. A separate plugin from app-factory; installing or running it changes nothing there.

## What a run does — audit (test-app), then fix (fix-app)

**Stage 1 — audit.** `/app-auditor-and-tester:test-app` in the app's folder. Changes nothing in the app's own code — only this plugin's test files, on a new branch `app-auditor-and-tester` — and ends with **`.pipeline/AUDIT_REPORT.md`**.

1. **Setup** — resumes a crashed run if the code is unchanged and no audit finished; otherwise clears it and starts clean (always logged, never silent). Stashes uncommitted changes (restore command in the report), builds the app (one retry; a platform that still fails is skipped, not a problem), records the baseline, takes the device lock.
2. **Map** — reads routes, navigation, dialogs, tabs, coded states into a tree (`N1, N2, …`) with each node's `file:line` → `.pipeline/TREE.md`. A node needing something the run lacks (login, purchase, server key) is marked blocked, never tested.
3. **Explore + write** — app installed on up to 3 iPhone sizes at once, as many as fit with the reserve kept free (1 GB; none on macOS). Explorers walk the tree, screenshot each node, check logs, catch missed nodes. Writers build a size-matrix test (5 phone sizes × text ×1/×2, and ×3 on the iPhone sizes; keyboard open) and a flow test per branch.
4. **iOS** — every flow test on up to 3 iPhones at once; quality probes break one layout line per branch to prove the tests catch it. Then senior QA by hand: first use, 20 records, relaunch, back nav, largest text size, background/resume, permissions, dark mode.
5. **Android** — one emulator: every flow test, then back button/gesture, edge-to-edge, 200% font, no connection, permissions, dark mode, background/back.
6. **Report** — one file, built from the run's records (nothing typed by hand), for a project manager: verdict and severity summary, a platform table, top fixes, every problem by category (UI, navigation, data/backend, stability, platform/permissions) with its platform, coverage, full test results, what wasn't tested and why, run notes kept apart from app problems — and, after the fix stage, how each was fixed.

**Stage 2 — fix.** `/app-auditor-and-tester:fix-app`. Refused if the code changed since the audit. It fixes **every problem the report lists — critical, major and minor** (a small tap target by enlarging what is tapped, never what is drawn); only a `PROPOSAL`, a product decision, is left to you. Each fixer also searches next to its fix — the same cause elsewhere in `lib/`, the other sizes and screens its files touch — and files and fixes what a test shows there ("found while fixing"). A fix counts only once a **simulator or emulator of its platform confirms it** (`finding resolve --on <device>` — the script refuses one without): its flow test passing there, or its steps redone by hand on the iPhone of the failing size, at the failing text size.

1. **iOS rounds** — every listed problem fixed in up to 3 file lanes (no file in two lanes), with every device shut down while they run (no fixer uses one; an idle emulator held 4.7–4.9 GB and its 3 cores left one lane at a time); each fixer in its own worktree, proven against the round's one "before" widget suite (run once by the planner) and its own "after", then marked waiting for its device check. Only affected flow tests re-run, each runner confirming the fixes its tests check; then each by-hand check on the iPhone it names, one at a time. Up to 3 rounds.
2. **Android** — only what changed, Android-only fixes, then iPhone 17 re-checks what those touched.
3. **Final** — whatever is still open (including what was found while fixing), every fix still waiting confirmed on its device, a visual-consistency check against every baseline screenshot (an unexplained difference is a regression, fixed), verdict (pass only with nothing left open or unconfirmed), a second agent re-runs the checks. The report's summary says how many are fixed and confirmed on a device, fixed but not yet confirmed, open, and found while fixing. Fixes land as commits on `app-auditor-and-tester` for you to review and merge.

**Only the platforms the app has.** No `ios/`/`android/` project → not built, not tested, not a problem — "not applicable". Can't build here (no Xcode/SDK) → "not tested here", with the reason. A missing *tool* (SDK package, license, CocoaPods) is installed on the spot, never waited on — the one exception is Xcode, which needs the App Store and a signed-in human. See [INSTALL.md](INSTALL.md) for setup.

**`.pipeline/TESTCASES.md`** — every test case (kind, nodes, result per device, findings) and every finding (cause, fix, proof), each with a `file:line`; a finding missing one is refused.

## The responsive audit

Rules R0–R13: [rules/responsive.md](rules/responsive.md). Goal: every widget adapts to screen size via `LayoutBuilder`, `MediaQuery`, `Flexible`, `Expanded`, `AspectRatio`, `SafeArea` — no hardcoded sizes that overflow, clip or overlap.

| Instead of | The plugin does |
|---|---|
| Reading layout code and judging it | A size-matrix test per node: 5 phone sizes (+landscape when declared, +tablet only with `tablets`), 3 text scales, keyboard open. A defect is filed only when a test, device run, or log proves it (R0) |
| `MediaQuery.of(context).size` | `MediaQuery.sizeOf(context)` — rebuilds only on a size change (R12) |
| Switching layout by orientation/device | Switching by available space at 600/840 breakpoints (R1) |
| Flagging every hardcoded number | Only sizes that can't fit the smallest phone are defects; an icon of 24 or padding of 16 is fine (R3, R5) |
| Testing text at default size only | ×2 (Android's max), ×3 (stress margin), real max iOS size on the SE (R7) |
| Eyeballing tap target spacing | Overlap fails the test; targets under 48×48/44×44 are minor findings (R8) |
| Trusting "nothing else broke" | Compared against the baseline tests/analyze and a per-screen screenshot diff (R13) |

Not done on purpose: adding landscape the app lacks, enlarging small tap targets, changing orientation locks — those change the product, so they're proposals, not fixes (R10, R11). Tablet/iPad sizes are tested only when the run is started with `tablets`.

## Stuck app or device — decided by scripts, not guesswork

- A device test run logs one line per test; `pipeline.mjs stale <log>` reports running/finished/stalled.
- By hand: `pipeline.mjs probe <device>` — device up, app running, screen hash. Same hash after a tap that should change the screen = stuck.
- Ladder: `app-restart` → redo once → `device-reset` (plugin's own devices only — full erase and reboot, memory measured before/after) → redo once → a major "hang" finding, run continues.
- Locks record the Claude Code process that holds them — on macOS/Linux by walking the process tree to `…/claude`; on Windows, with no `ps`, from the same process list `capacity`/`make-room` already read, matched to `claude.exe`. A lock whose process exited is taken over and logged; a live one never is.

## Install

No clone, in VS Code (needs git access to this private repo): `/plugins` → Marketplaces tab → add `krish-dabhi45/app-auditor-and-tester` → Plugins tab → `app-auditor-and-tester` → Install → Install for this project. Updates afterwards: `/install-app-auditor-and-tester` in the chat.

From a local clone:

```sh
git clone https://github.com/krish-dabhi45/app-auditor-and-tester.git ~/app-auditor-and-tester
~/app-auditor-and-tester/install.sh ~/projects/my_app
```
Then, in a new Claude Code chat in that app: `/app-auditor-and-tester:test-app`. Errors, updating, removing: **[INSTALL.md](INSTALL.md)**.

## Files a run writes

`test/app_auditor_and_tester/` (size-matrix + reproduction tests), `integration_test/app_auditor_and_tester/` (flow tests), `.pipeline/` (git-ignored: report, tree, test cases, progress, screenshots), fixes in `lib/` during the fix stage, `.gitignore` gains `.pipeline/`. Only `pubspec.yaml` change: `integration_test`/`flutter_test` added if missing. Ids, versions, signing, orientations, device families are never touched.

## What is in this folder

| Path | What it is |
|---|---|
| `INSTALL.md` | Setup guide |
| `workflows/test-app.js` | The workflow: audit, or `{"stage":"fix"}` |
| `rules/app-test.md` | What a defect is, the stuck ladder, tree/explore/write/fix/consistency rules, the report |
| `rules/responsive.md` | R0–R13, with sources |
| `skills/stop/SKILL.md` | `/app-auditor-and-tester:stop` |
| `skills/fix-app/SKILL.md` | `/app-auditor-and-tester:fix-app` — the fix stage |
| `agents/tester.md` | The device sub-agent every device step runs as |
| `templates/flutter/test/fits_screen.dart` | The size-matrix test (no `AppKeys` needed) |
| `templates/flutter/test/template_check_test.dart` | 50-test proof it passes correct layouts and fails broken ones |
| `scripts/pipeline.mjs` | The only writer of `.pipeline/`: tree, findings, locks, memory measurement, the report |
| `scripts/simulate.mjs` | The workflow against fake agents: 169 checks |
| `scripts/screen-diff.mjs` (+`.swift`, `png.mjs`) | Before/after screenshot comparison |
| `scripts/firewall.mjs`, `redact.mjs` | Output-size and API-key-redaction hook |
| `scripts/guard.mjs` | Blocks commands that can crash, hang or power off the computer |
| `scripts/memcheck.mjs` | Checks the memory figures below against the OS's own numbers |
| `.github/workflows/memory.yml` | Runs `memcheck.mjs` + every self-test on real Linux/Windows/macOS runners |
| `scripts/emucheck.mjs` | Runs the Android emulator the plugin's way and counts "isn't responding" (ANR) events, before vs after |
| `.github/workflows/emulator.yml` | Runs `emucheck.mjs` on a Linux runner with KVM: v0.15's setup, this one, and this one on 1 CPU |
| `scripts/notify.mjs`, `hooks/hooks.json` | Desktop notification when Claude needs you |
| `scripts/run-report.mjs`, `scripts/configure.mjs` | Run measurement; this machine's paths |
| `scripts/self-configure.mjs` + `hooks/hooks.json` `SessionStart` | On every chat start: `configure.mjs`'s paths written into this install's own `workflows/test-app.js` (a clone or the GitHub install's cache copy), and `setup/install-app-auditor-and-tester/SKILL.md` copied to `~/.claude/skills/` if missing or changed. Never blocks a session. `node scripts/self-configure.mjs selftest` |
| `setup/install-app-auditor-and-tester/SKILL.md` | `/install-app-auditor-and-tester` — install or update the plugin in the open project from its marketplace |

## Memory: 1 GB always stays free on Linux and Windows (none on macOS), the rest is used

Before each parallel step, `pipeline.mjs capacity` divides what's free (minus the reserve — 1 GB, none on macOS — minus what already runs beside it) by what one more costs. *Available* means memory a new device can take without the system swapping anyone else out — on macOS free+cached+purgeable pages, on Linux `MemAvailable` (capped by the cgroup limit in a container/CI runner), on Windows available physical memory capped by available commit. Costs are measured on your machine and reused: a simulator/emulator's own processes (median of the last 5), a device test run at its peak (last 20). Until measured: simulator 1.2 GB, emulator 2.5 GB, a test run 1.2 GB, an Android build 3.9 GB, a writer/fixer 1.2 GB. If not even one device fits, that platform is "not tested here" — except one writer and one fixer, which always run. Full detail: [INSTALL.md](INSTALL.md#what-the-run-handles-by-itself).

**Checked live on real Linux, Windows and macOS (GitHub Actions, commit `2dac89d`), plus a 1 GB container:** the available figure matched the OS's own number (`free`, Windows' performance counters, `vm_stat`) within 5%; holding 1 GB dropped it by that much and it recovered after release; measured process/tree footprints landed within the expected range on every OS. Caught and fixed two Windows-only bugs: worktree cleanup never matched git's and Node's different spellings of the same path, and the lock's holder-PID lookup returned nothing (no `ps`) so a crashed session's lock could never be taken over. Results: branch `ci-memory-results`.

## What has and has not been proven

- **Checked:** `node scripts/simulate.mjs` (169 checks, 0 failures: Linux without KVM, uncommitted work stashed, a platform that won't build, busy devices, fix stage with no device, re-running only what changed, parallel explorers/fixers, a dead setup, runs that must not finish as "done"); `node scripts/pipeline.mjs selftest` (tree validation, lock races, JSON-report parsing, lint rules, the audit gate, the report's sections); the size-matrix template in a scratch Flutter app (50 tests, also on CI: correct layouts pass on every size/scale, 6 broken ones fail with the right reason); `claude plugin validate --strict`.
- **Linux (Ubuntu 24.04, container):** install script, Flutter/Node/Android-SDK setup, `flutter build apk`, all self-tests — fixed Java detection, a stale reinstall, Claude Code not found via its own installer or VS Code Remote, Node 18 being too old for mobile-mcp. Not tested: booting the emulator (no KVM in the container).
- **Not yet run on a real app or device:** 3 simulators driven at once through mobile-mcp; flow tests without `AppKeys` finding elements reliably in an arbitrary app; concurrent `flutter test` writers on one 8 GB Mac; on-device dark mode/airplane mode/permission-revoke commands (documented, not yet run here).
- **Found while forking app-factory 0.26.0 (fixed here, not there):** `device-reset`/`stale` running inside the 30-second write lock (now outside it); `affected <base>` without `--root` always failing; `cleanup --done` deleting any `qa-r*` branch including a user's; parallel counts taken from the wrong agent.
