# Installing app-auditor-and-tester

This plugin for Claude Code audits an existing Flutter app (iOS and Android) and writes a report. After you say *continue*, it fixes the problems it found. This guide sets it up on a computer and runs it on one app.

---

## 1. What the computer needs

The installer (step 3) checks for these and names anything missing. It installs none of them. Run the commands below in **Terminal** on a Mac with Apple silicon (M1 or later).

Every command here was checked on the Mac this plugin was built on (macOS with Xcode 26.1.1, Flutter 3.38.5, Node 26.7.0, Java 17.0.20.1, Android SDK command-line tools 19.0). Homebrew package names and command flags were checked with `brew info` and each tool's `--help`.

### 1a. Check what is already there

Paste this block. Each line prints a version or a path. A line that prints `not found`, or an error, is what you install in 1b.

```sh
# each line runs the real command first (into a variable, so it fully finishes) and only then
# prints its first line or greps it — piping a live command straight into head/grep is unreliable:
# head can close the pipe before the command is done writing, which then looks like "not found"
# even when the tool is right there (seen while writing this guide, with `xcodebuild -version | head -1`)
v=$(brew --version 2>&1)        && echo "$v" | head -1 || echo "brew: not found"
node -v                                                 || echo "node: not found"
npx -v                                                  || echo "npx: not found"
git --version                                           || echo "git: not found"
v=$(flutter --version 2>&1)     && echo "$v" | head -1 || echo "flutter: not found"
v=$(xcodebuild -version 2>&1)   && echo "$v" | head -1 || echo "Xcode: not found"
v=$(xcrun simctl list runtimes 2>&1) && echo "$v" | grep iOS || echo "iOS simulator runtime: not found"
v=$(xcrun simctl list devicetypes 2>&1) && echo "$v" | grep -E "iPhone 17 \(|iPhone 17 Pro Max|iPhone SE \(3rd" || echo "iPhone 17 / SE device types: not found (needs Xcode 26 or later)"
pod --version                                           || echo "CocoaPods: not found"
v=$(/opt/homebrew/opt/openjdk@17/bin/java -version 2>&1) && echo "$v" | head -1 || echo "Java 17: not found"
ls ~/Library/Android/sdk/cmdline-tools/latest/bin/sdkmanager || echo "Android SDK command-line tools: not found"
ls ~/Library/Android/sdk/platform-tools/adb                  || echo "adb: not found"
ls ~/Library/Android/sdk/emulator/emulator                   || echo "emulator: not found"
ls -d ~/Library/Android/sdk/system-images/android-35/google_apis_playstore/arm64-v8a || echo "Android 35 system image: not found"
ls -d "/Applications/Visual Studio Code.app" || echo "VS Code: not found"
v=$("/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code" --list-extensions 2>&1) && echo "$v" | grep anthropic.claude-code || echo "Claude Code extension: not found"
```

### 1b. Install what is missing

Run only the parts you need.

**Homebrew** (the installer for everything below). This is the official command from brew.sh:
```sh
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
eval "$(/opt/homebrew/bin/brew shellenv)"
```

**Node.js, git, Java 17, CocoaPods** (CocoaPods is what Flutter's iOS build uses for plugins):
```sh
brew install node git openjdk@17 cocoapods
```

**VS Code and the Claude Code extension:**
```sh
brew install --cask visual-studio-code
"/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code" --install-extension anthropic.claude-code
```
Then open VS Code, open the Claude Code panel, and sign in once.

**Flutter.** `brew install --cask flutter` installs the newest stable release. The plugin was checked with Flutter 3.38.5. Check the result with `flutter doctor`, which lists what Flutter itself still needs.
```sh
brew install --cask flutter
flutter --version
flutter doctor
```

**Xcode** (iOS). Xcode installs only from the App Store; search for "Xcode" there. Xcode 26 or later is needed, because the plugin uses the iPhone 17, iPhone 17 Pro Max and iPhone SE (3rd generation) simulators. After installing it, run:
```sh
sudo xcode-select -s /Applications/Xcode.app/Contents/Developer
sudo xcodebuild -license accept
sudo xcodebuild -runFirstLaunch
xcodebuild -downloadPlatform iOS
```
The last command downloads the iOS simulator runtime, which is several GB.

**Android SDK** (Android), from the command line only, without Android Studio. The SDK goes to `~/Library/Android/sdk`, the folder the plugin looks in:
```sh
brew install --cask android-commandlinetools
export JAVA_HOME=/opt/homebrew/opt/openjdk@17
SDK="$HOME/Library/Android/sdk"
yes | sdkmanager --sdk_root="$SDK" --licenses
sdkmanager --sdk_root="$SDK" "cmdline-tools;latest" "platform-tools" "emulator" "build-tools;35.0.0" "platforms;android-36" "system-images;android-35;google_apis_playstore;arm64-v8a"
flutter config --android-sdk "$SDK" --jdk-dir /opt/homebrew/opt/openjdk@17
flutter doctor --android-licenses
```
Notes on these package choices:
- `platforms;android-36` is there because Flutter 3.38.5 builds against Android 36: `compileSdkVersion` is 36 in `flutter_tools/gradle/src/main/kotlin/FlutterExtension.kt`. A newer Flutter may need a newer platform; `flutter doctor` names it if so.
- The system image is the exact one the plugin's emulator uses.
- On an Intel Mac, use `x86_64` instead of `arm64-v8a`, both here and in the 1a check.

**Make Java and the SDK permanent** for new terminals. The installer reads them when you run it:
```sh
echo 'export JAVA_HOME=/opt/homebrew/opt/openjdk@17' >> ~/.zshrc
echo 'export ANDROID_HOME=$HOME/Library/Android/sdk' >> ~/.zshrc
source ~/.zshrc
```

Run the 1a block again. Every line should now print a version or a path.

### 1c. What is skipped without some of these

- **No Xcode, or not a Mac:** only Android is tested.
- **No Android SDK:** only iOS is tested. The report's device list then has no Android, and if the app has an `android/` folder, the fix stage does not finish as done.
- **On Linux or Windows:** the `sdkmanager` lines above are the same, with `--sdk_root` set to `~/Android/Sdk` (Linux) or `%LOCALAPPDATA%\Android\Sdk` (Windows). On Windows, run `install.sh` in Git Bash. These platforms have not been run with this plugin.

### 1d. The app itself

The app must be a Flutter project: its `pubspec.yaml` has `sdk: flutter`. It must also be a git repository with nothing uncommitted, or not a git repository at all. Check in the app's folder:
```sh
grep -n "sdk: flutter" pubspec.yaml
git status --short          # must print nothing
```
If `git status --short` prints files, commit them first (`git add -A && git commit -m "before audit"`) or stash them (`git stash`). The plugin refuses to start otherwise. It never commits, stashes or discards your work itself.

---

## 2. Put the plugin folder on the computer

The plugin is not on GitHub. Copy the whole folder (the one with this file in it). Any location and any folder name work. For example:

```sh
# on the computer that has it: make one zip file
cd <folder that contains the plugin folder> && zip -r app-auditor-and-tester.zip <plugin folder name> -x "*/.DS_Store"
# copy it over the network (or use a USB drive / AirDrop)
scp app-auditor-and-tester.zip <user>@<other-mac>:~/
# on the other computer
mkdir -p ~/tools && unzip ~/app-auditor-and-tester.zip -d ~/tools
chmod +x ~/tools/<plugin folder name>/install.sh
```

Do not move or rename the folder after installing, because the installed plugin points to it. If you do move it, run step 3 again.

---

## 3. Install it into your app's folder

In a terminal:

```sh
<plugin folder>/install.sh <your Flutter app's folder>
```

Example: `~/tools/app-auditor-and-tester/install.sh ~/projects/my_app`

On Windows, run this in **Git Bash**.

What it prints, in order:

```
plugin : <plugin folder> (<version>)
project: <your app's folder>
claude : <the Claude Code program it found>
plugin  : <plugin folder>
flutter : <path>      ← or WARNING: not found on PATH …
android : <path>      ← or WARNING: no Android SDK …
java    : <path>      ← or WARNING: JAVA_HOME not set …
image   : system-images;android-35;google_apis_playstore;<arm64-v8a|x86_64>
ios     : macOS — iOS builds and simulators available when Xcode is installed
installed. Next:
  1. open <your app's folder> in VS Code, open the Claude Code panel in a NEW chat
  2. type /app-auditor-and-tester:test-app — the audit …
  3. read the report; to fix what it found, say continue in the same chat …
```

- A **WARNING** line means that tool was not found. Install it (section 1) and run `install.sh` again.
- The installer saves these paths into the plugin (`workflows/test-app.js`), registers the plugin folder with Claude Code as a local marketplace named `app-auditor-and-tester-dev`, and installs and enables the plugin **for that one app folder only**. The setting goes in `<app folder>/.claude/settings.json`.
- Run it once for each app you want to audit.

### If it stops with an error

| Error | What to do |
|---|---|
| `Claude Code not found — install the Claude Code extension in VS Code first` | install the extension, open its panel once, run `install.sh` again |
| `node not found` / `npx not found` / `git not found` | install it (section 1) and open a new terminal |
| `could not configure workflows/test-app.js` | the plugin folder is read-only or incomplete: copy it again to a folder you can write to |
| `plugin is not enabled in <app>/.claude/settings.json` | run `install.sh` again; if it repeats, open the app folder in VS Code and run `/plugin` in Claude Code to see why |
| `warning: … has no pubspec.yaml` | the folder you named is not the Flutter app's root: name the folder that contains `pubspec.yaml` |

---

## 4. Run it

1. Open your app's folder in VS Code and start a **new** Claude Code chat. A chat opened before the install does not see the plugin.
2. Type **`/app-auditor-and-tester:test-app`** and send it. This is **the audit**.
   - It changes nothing in your app. It writes only its own tests, on a new branch `app-auditor-and-tester`.
   - You do not need to build the app first. It builds it itself at the start (`flutter build ios --simulator --debug` and `flutter build apk --debug`), without asking. It stops only if the build itself fails with a compile error, and that error becomes the first problem in the report.
   - It opens the iOS Simulator and the Android emulator windows. Leave them open, and do not use the computer's simulators for anything else while it runs.
   - While it runs, you can watch `.pipeline/PROGRESS.md` (what it is doing), `.pipeline/TREE.md` (every screen it found) and `.pipeline/TESTCASES.md` (every test and its result).
   - It ends with **`.pipeline/AUDIT_REPORT.md`**, the report for your head. The report covers: a summary, every serious problem in plain words with its evidence, what was tested on which devices, and what could not be tested and why.
3. To fix the problems, say **`continue`** in the same chat. Typing `/app-auditor-and-tester:test-app fix` does the same. This is **the fix stage**.
   - It refuses to start if the code changed after the audit, because the report would no longer match the code. In that case, run the audit again.
   - The fixes go on the branch `app-auditor-and-tester`. The same `AUDIT_REPORT.md` gets a section saying how each problem was fixed. Review the branch and merge it yourself.

**Options:**
- `/app-auditor-and-tester:test-app {"maxTestRounds":3}` sets how many fix-and-retest rounds the fix stage runs. The default is 3.
- Any other text after the command is passed to every agent as a note, for example `/app-auditor-and-tester:test-app focus on the checkout screens`.

**Stop a run in the middle:** `/app-auditor-and-tester:stop`. This keeps all the work. To pick it up later, say **"resume the app-auditor-and-tester run"** in the same chat. Do not say "continue" for this, because "continue" starts the fix stage.

---

## 5. After changing anything in the plugin folder

Raise `"version"` in `.claude-plugin/plugin.json`, then run `install.sh` again for each app folder. Claude Code runs an installed copy of the workflow, stored in `~/.claude/plugins/cache/app-auditor-and-tester-dev/…`, but reads the scripts and skills from the plugin folder. Re-installing keeps the two the same.

---

## 6. Remove it

Run these in the app's folder. `claude` is either on your `PATH` or inside the VS Code extension at `~/.vscode/extensions/anthropic.claude-code-*/resources/native-binary/claude`.

```sh
claude plugin uninstall app-auditor-and-tester@app-auditor-and-tester-dev --scope project
claude plugin marketplace remove app-auditor-and-tester-dev    # only when no other app uses it
```

The run's own files stay in your app until you delete them:
- `.pipeline/` (git-ignored)
- `test/app_auditor_and_tester/`
- `integration_test/app_auditor_and_tester/`
- the branch `app-auditor-and-tester`

---

## 7. Devices it uses

The plugin uses the same simulators and emulator as the app-factory plugin, and the same lock, so the two plugins never run on them at the same time:
- `app-factory-iphone-17`
- `app-factory-iphone-se`
- `app-factory-iphone-17-pro-max`
- `af-standard`

It creates any of these that are missing, and it never touches any other simulator or emulator on the computer. During a run, devices are shut down to free memory but never deleted. The fix stage's last step deletes the plugin's own devices; they are created again on the next run.
