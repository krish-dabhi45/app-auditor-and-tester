# Installing app-auditor-and-tester

A Claude Code plugin that audits an existing Flutter app on iOS and Android, writes a report, and fixes what it found when you say `continue`.

## Prerequisites

You already have these, because you already have a Flutter app to audit:
- Flutter, with `flutter doctor` showing a working toolchain
- Xcode (to test iOS — macOS only) and/or the Android SDK (to test Android)
- git, Node.js 20+, and Claude Code (`claude --version` or the VS Code extension)

Don't have one of these yet? Install it from its own source, not from this plugin:
- Flutter: https://docs.flutter.dev/get-started/install
- Claude Code: https://claude.ai/install.sh (macOS/Linux) or https://claude.ai/install.ps1 (Windows PowerShell)
- Android SDK command-line tools: https://developer.android.com/studio#command-tools

You do **not** need to pre-install a specific Android system image, platform or build-tools package, accept the SDK licenses, or have CocoaPods already working — the run installs those itself when it hits a build or emulator step that needs one (see "What the run handles by itself" below). The one thing it genuinely cannot install for you is Xcode: Apple ships it only through the App Store, with a human signed in.

## Setup — from GitHub, no clone (VS Code)

The repo `krish-dabhi45/app-auditor-and-tester` is **private**, so the machine needs git access to it first: an SSH key that authenticates to github.com, or `gh auth login` for HTTPS. On a brand-new machine, run `ssh -T git@github.com` once so github.com's host key is trusted. No terminal and no `claude` command are needed after that — the VS Code extension carries its own copy of Claude Code.

Once per machine, with your app's folder open in VS Code:

1. Open the Claude Code panel and type `/plugins`. The **Manage plugins** dialog opens.
2. **Marketplaces** tab → enter `krish-dabhi45/app-auditor-and-tester` → add it. It registers as `app-auditor-and-tester-dev` (the name in `.claude-plugin/marketplace.json`).
3. **Plugins** tab → `app-auditor-and-tester` → **Install** → **Install for this project**.
4. Start a new chat.

Or, instead of steps 1–3, paste this into a browser's address bar and press Return; the browser asks to open VS Code, and the same dialog opens on the plugin, asking first to add the marketplace and then for the scope (pick **Install for this project**):

```text
vscode://anthropic.claude-code/install-plugin?plugin=app-auditor-and-tester&marketplace=krish-dabhi45/app-auditor-and-tester
```

(GitHub strips `vscode://` links from Markdown, which is why it's in a code block and has to be pasted.)

The extension fetches the repo into its own plugin cache (`~/.claude/plugins/cache/app-auditor-and-tester-dev/app-auditor-and-tester/<version>/`); nothing is cloned into a folder you manage. On the first chat, the plugin's `SessionStart` hook (`scripts/self-configure.mjs`) does what `install.sh` does for a clone: writes this machine's Flutter, Android SDK, Java and emulator image into the cached `workflows/test-app.js`, and copies `setup/install-app-auditor-and-tester/SKILL.md` to `~/.claude/skills/install-app-auditor-and-tester/` so `/install-app-auditor-and-tester` exists from then on. It does not print `install.sh`'s WARNING lines and does not pre-install Maestro (the first Android run installs it).

**Another app on the same machine:** open that app's folder in VS Code and type `/install-app-auditor-and-tester` (or `/plugins` → Plugins tab → Install for this project). The plugin is enabled per app (`<app>/.claude/settings.json`). The command exists once a chat has started in an app with version 0.24.0 or later (the hook writes it), or once `install.sh` has run; see "Update the plugin" if it is not in the `/` list.

## Setup — from a local clone (3 commands)

```sh
git clone https://github.com/krish-dabhi45/app-auditor-and-tester.git ~/app-auditor-and-tester
~/app-auditor-and-tester/install.sh ~/projects/my_app   # replace with your app's folder
cd ~/projects/my_app && claude
```
On Windows, run these in **Git Bash** (Claude Code's shell there), not PowerShell.

`install.sh` prints a `WARNING` line for any tool it can't find (Flutter, Android SDK, or Java) — install that one tool and run the same `install.sh` line again. It ends with:
```
checked: the installed workflow is identical to this folder's
installed. Next:
```
The plugin is enabled for that one app only (`~/projects/my_app/.claude/settings.json`). Run `install.sh` once per app.

## Run it

In Claude Code, in a **new** chat for that app (a chat opened before `install.sh` ran doesn't see the plugin):

```
/app-auditor-and-tester:test-app
```

This is the **audit**: it builds the app, opens the simulator/emulator (leave it open), tests every screen, and writes `.pipeline/AUDIT_REPORT.md`. It changes nothing in your app's code — its own tests go on a new branch, `app-auditor-and-tester`.

Read the report, then run `/app-auditor-and-tester:fix-app` in the same project to start the **fix** stage. Fixes land as commits on that same branch; review and merge it yourself.

Watch it run: `.pipeline/PROGRESS.md` (current step), `.pipeline/TREE.md` (screens found), `.pipeline/TESTCASES.md` (every test and its result).

| To | Send |
|---|---|
| Stop a run, keeping all work | `/app-auditor-and-tester:stop` |
| Resume a stopped run | `resume the app-auditor-and-tester run` |
| Start the fix stage (after an audit) | `/app-auditor-and-tester:fix-app` |
| Change the number of fix rounds (default 3) | `/app-auditor-and-tester:test-app {"maxTestRounds":3}` |
| Test the tablet/iPad sizes too — **off by default**, even if the project could support one; turn it on only when the team actually builds for tablet/iPad. The fix stage keeps the audit's choice. Only the word `tablets` (or `{"tablets":true}`) turns it on — a sentence such as "this app supports iPad" stays a note, and the run says tablets are off | `/app-auditor-and-tester:test-app tablets` — with a note: `/app-auditor-and-tester:test-app tablets focus on checkout` |
| Give every agent a note | `/app-auditor-and-tester:test-app focus on the checkout screens` |

`continue` or `resume` in the chat resumes a stopped run; the fix stage starts only with `/app-auditor-and-tester:fix-app`.

## Update the plugin

In VS Code, with the app's folder open, type in the Claude Code panel:

```
/install-app-auditor-and-tester
```

It finds Claude Code's binary (PATH first, else the newest one under `~/.vscode/extensions/anthropic.claude-code-*/resources/native-binary/`, the same lookup `install.sh` uses) and runs, if the app's `.claude/settings.json` already has the plugin, `plugin marketplace update <that marketplace>` + `plugin update app-auditor-and-tester@<that marketplace> --scope project` (`plugin install` alone never upgrades an installed plugin); otherwise `plugin marketplace update app-auditor-and-tester-dev` + `plugin install app-auditor-and-tester@app-auditor-and-tester-dev --scope project`. The same command works whether the marketplace is the GitHub repo or a local clone; with a clone, update the clone first:

```sh
git -C ~/app-auditor-and-tester checkout -- workflows/test-app.js   # drops the machine paths install.sh wrote in, so the pull doesn't conflict
git -C ~/app-auditor-and-tester pull
```

A new version reaches other machines only once it is pushed to GitHub's `main` branch, with a higher `version` in `.claude-plugin/plugin.json` (Claude Code keeps the cached copy while the version stays the same). Then reload the window (Cmd+Shift+P → Developer: Reload Window) and start a new chat.

`/install-app-auditor-and-tester` is a personal command at `~/.claude/skills/install-app-auditor-and-tester/SKILL.md`, available in every VS Code window. It is written by the plugin's `SessionStart` hook (version 0.24.0 and later) when a chat starts in an app that has the plugin, and by `install.sh`. Apps installed before 0.24.0 have no hook, so on such a machine the command is not there until you put it in place once — from a clone:

```sh
mkdir -p ~/.claude/skills/install-app-auditor-and-tester && cp ~/app-auditor-and-tester/setup/install-app-auditor-and-tester/SKILL.md ~/.claude/skills/install-app-auditor-and-tester/
```

An install from GitHub is 0.24.0 or later, so its hook writes the command on the first chat. Then start a new chat to see it in the `/` list.

From a local clone, the terminal way still works:

```sh
git -C ~/app-auditor-and-tester checkout -- workflows/test-app.js   # drops the machine paths install.sh wrote in, so the pull below doesn't conflict
git -C ~/app-auditor-and-tester pull
~/app-auditor-and-tester/install.sh ~/projects/my_app
```
Then start a new Claude Code chat.

## Errors from install.sh

| Error | Fix |
|---|---|
| `Claude Code not found` | Install it (see Prerequisites), open a new terminal, run `install.sh` again. |
| `node not found` / `npx not found` / `git not found` | Install it, open a new terminal, run `install.sh` again. |
| `could not configure workflows/test-app.js` | The clone is read-only or incomplete — delete `~/app-auditor-and-tester` and re-clone. |
| `the installed workflow (…) differs from …` | Run `install.sh` again. |
| `plugin is not enabled in …/.claude/settings.json` | Run `install.sh` again; if it repeats, open the app in Claude Code and run `/plugin` to see why. |
| `warning: … has no pubspec.yaml` | Pass the folder that contains `pubspec.yaml`, not a parent or child folder. |
| `Permission denied` running `install.sh` | `chmod +x ~/app-auditor-and-tester/install.sh` |

**"Gradle build daemon disappeared unexpectedly"** during an Android build: the machine has less free memory than the 8 GB Flutter's template asks Gradle for. Lower it for your user only (your app is untouched):
```sh
mkdir -p ~/.gradle && echo "org.gradle.jvmargs=-Xmx2g -XX:MaxMetaspaceSize=512m" >> ~/.gradle/gradle.properties
```

**Android emulator won't boot / the report says "Android — in the app, not tested":** your CPU's virtualization (Intel VT-x / AMD-V) is off in the BIOS, or (Linux) your user isn't in the `kvm` group yet (`sudo usermod -aG kvm "$USER"`, then log out and back in). The run still maps the app and runs widget tests without it.

**Android emulator won't start — "cannot start: this computer lacks the system library …":** a Linux server or minimal install lacks libraries the emulator links against (seen: `libpulse.so.0`). On Ubuntu/Debian: `sudo apt install libpulse0 libnss3 libxcomposite1 libxcursor1 libxi6 libxtst6 libgl1`, then run the audit again.

**The emulator's graphics glitch or the desktop freezes while it runs:** the emulator uses your GPU when it can (`-gpu auto`; if it exits at start that way, the run starts it again with software rendering by itself). If your GPU driver misbehaves with it, force software rendering for your user: `export APP_FACTORY_EMULATOR_GPU=swiftshader_indirect` (in `~/.bashrc` / `~/.zshrc`) — slower, so expect more "isn't responding" dialogs, which the run answers itself.

## What the run handles by itself

- **Uncommitted changes** are set aside with `git stash` (not deleted, not committed). The report's appendix gives the command to get them back.
- **Not a git repository:** one is created with the app's files as the first commit.
- **No build yet:** the app is built at the start.
- **Stale lock files** (git, Flutter, CocoaPods, Gradle) are removed.
- **A failed build** is retried once after `flutter clean`, `flutter pub get`, `pod install --repo-update`, `./gradlew --stop`. If one platform still fails, the run continues on the other platform.
- **A missing tool, not a missing capability**, is installed on the spot and the step is retried once — never a reason to stop or wait for you to do it: `pod` not found → `gem install cocoapods --user-install` (no sudo); an unaccepted Android SDK license → `sdkmanager --licenses` with every prompt auto-answered; a missing system image, platform or build-tools package → `sdkmanager --install`.
- **Only the platforms the app has:** no `ios/` project → iOS is not built or tested and the report shows it as "not applicable"; the same for no `android/` project. Neither is ever reported as a problem.
- **No Xcode / not macOS:** iOS is not tested on this computer, and the report says so as a setup limit, not a problem in the app — Xcode itself needs the App Store and a human signed in, so it's the one tool this can't install for you. **No Android SDK at all** (the `android` folder/command-line tools aren't there to begin with): only iOS is tested — this plugin fills in missing *pieces* of an existing SDK, not a whole SDK from nothing.
- **Memory: 1 GB always stays free on Linux and Windows; none on macOS (it compresses and swaps instead), the rest is used.** Before each parallel step the run asks `pipeline.mjs capacity` how many fit: (available memory − the reserve − what already runs beside them) ÷ what one costs. *Available* is memory a new device can get without the system compressing or swapping anyone else's — and never more than the limit that really applies to the run: on macOS free + cached-file + purgeable pages (not the memory-free percentage, which also counts memory apps are using); on Linux `MemAvailable`, and inside a container or CI runner no more than its cgroup still allows (`memory.max` − `memory.current` — there `/proc/meminfo` shows the whole machine while the kernel kills inside the container at its limit); on Windows the available physical memory, and no more than the commit still available (a process that cannot commit fails however much RAM is free). Each step is charged what it runs: the iPhones for their flow tests (simulator + its test run), with the test-quality probes beside them in the audit; the emulator with a build beside it at the plugin's own Gradle and Kotlin caps; test writers and fixers one by one. What things cost is measured on your computer and used from then on: a simulator's or the emulator's own processes while it runs (read before the run shuts it down; the middle of the last 5), and a device test run at each of its progress checks — its flutter tool, xcodebuild, and on Android its own Gradle and Kotlin daemons (the highest of the last 20, so a run is charged its peak). Each process counts its own memory once (macOS: its footprint; Linux: PSS; Windows: private bytes). Until measured: simulator 1.2 GB, emulator 2.5 GB, a test run beside a simulator 1.2 GB, an Android build beside the emulator 3.9 GB (the Gradle and Kotlin caps — measured, a run is charged what it really took), and a test writer or fixer 1.2 GB (not measured yet). The report names each figure and says whether it is measured or estimated. A device is never started into the reserve: if not even one iPhone fits, iOS is "not tested here" with the figures; the same for Android. The one exception: at least one test writer and one fixer always run, because the audit cannot work without its tests — when even one does not fit, the log and the report say so. The fix planner makes up to 3 lanes (files never shared between lanes); as many of them run at once as fit. The emulator is limited to 2 GB and 2 cores (software rendering on Linux), Gradle and Kotlin to 2 GB and 1.5 GB for the run's builds.
- **A connected Android phone is tested on, with the same command.** `/app-auditor-and-tester:test-app` uses the first phone `adb devices` shows (USB debugging allowed, or paired over Wi-Fi) and the emulator only when none is connected. On the phone the app is uninstalled and reinstalled, and its text size, dark mode, Wi-Fi, mobile data and rotation are changed during the run — saved first and put back when the run ends. `{"phone":false}` keeps a plugged-in phone out of it; `{"phone":"<serial>"}` picks one of several. The phone is never reset or rebooted. Its screen is read through Maestro (`maestro-install` puts Maestro 2.11.0 in `~/.app-factory`, checked against its SHA-256).
- **Android work runs on several emulators at once when they fit.** Exploring, the flow tests and senior QA each split their work across up to 3 emulators — `af-standard` and its copies `af-standard-2` / `af-standard-3` (the same system image and phone, made when first needed, deleted with the plugin's other devices at cleanup) — started one at a time only while one more fits in memory with the reserve kept free (1 GB; none on macOS) and 3 CPU cores per emulator (flow tests also count a test build beside each). A smaller computer gets fewer, down to one; the result is the same, it only takes longer.
- **"isn't responding" on Android is handled, not reported blindly.** The emulator is made from the `google_apis` image (Google Play services, no Play Store updating in the background), started by one script that waits until it has settled after boot, and every `flutter` command runs at low priority (`nice -n 10`) — with fewer test writers at once while the emulator runs (cores − 3) — so the emulator gets the CPU first. A dialog that still shows is answered "Wait" by the plugin's own check (`pipeline.mjs probe`), never "Close app"; one from another process (System UI, Play services) is never a problem in your app, and the app's own counts only when it comes back on a settled emulator.
- **Commands that can crash the computer** — `sudo`, `kill`/`pkill`/`killall`/`taskkill`, `reboot`/`shutdown`, `systemctl`, `swapoff`, `sysctl -w`, `/proc` writes and the like — are refused by the plugin's guard hook in every Claude Code session of that app, on macOS, Linux and Windows.

## Devices it uses

Shared with the app-factory plugin under the same lock (`~/.app-factory/devices.lock`), so the two never run on them at once: `app-factory-iphone-17`, `app-factory-iphone-se`, `app-factory-iphone-17-pro-max` (macOS only), and `af-standard` (Android emulator). Missing ones are created; no other simulator or emulator is touched. Devices are shut down between phases, never deleted mid-run; the fix stage's last step deletes them and the next run creates them again.

## Remove it

```sh
claude plugin uninstall app-auditor-and-tester@app-auditor-and-tester-dev --scope project
claude plugin marketplace remove app-auditor-and-tester-dev   # only if no other app uses it
rm -r ~/.claude/skills/install-app-auditor-and-tester         # after the two lines above: while any app still has the plugin, its SessionStart hook writes this back
```
No `claude` on PATH (VS Code only): `/plugins` → Plugins tab → `app-auditor-and-tester` → Uninstall, then Marketplaces tab → remove `app-auditor-and-tester-dev`.
The run's own files stay until you delete them: `.pipeline/`, `test/app_auditor_and_tester/`, `integration_test/app_auditor_and_tester/`, and the branch `app-auditor-and-tester`.
