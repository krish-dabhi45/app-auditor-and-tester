#!/bin/sh
# Installs the app-auditor-and-tester plugin into one project folder (the folder you open in VS Code).
# Usage: <plugin folder>/install.sh <project-folder>   (macOS, Linux, or Windows in Git Bash — Claude Code's shell there)
set -eu

PLUGIN_DIR=$(cd "$(dirname "$0")" && pwd)
[ $# -eq 1 ] || { echo "usage: $0 <project-folder>" >&2; exit 2; }
mkdir -p "$1"
PROJECT=$(cd "$1" && pwd)

# The Claude Code binary: on PATH; else where the native installer puts it (~/.local/bin, often not on PATH until a new
# shell); else the newest one inside the VS Code extension — local, or VS Code Remote's ~/.vscode-server on a Linux host.
CLAUDE=$(command -v claude || true)
[ -n "$CLAUDE" ] || { [ -x "$HOME/.local/bin/claude" ] && CLAUDE="$HOME/.local/bin/claude"; }
[ -n "$CLAUDE" ] || CLAUDE=$(ls -d "$HOME"/.vscode/extensions/anthropic.claude-code-*/resources/native-binary/claude "$HOME"/.vscode/extensions/anthropic.claude-code-*/resources/native-binary/claude.exe "$HOME"/.vscode-server/extensions/anthropic.claude-code-*/resources/native-binary/claude 2>/dev/null | sort -V | tail -1)
[ -x "$CLAUDE" ] || { echo "error: Claude Code not found — install the Claude Code extension in VS Code, or Claude Code itself (curl -fsSL https://claude.ai/install.sh | bash), first" >&2; exit 1; }

echo "plugin : $PLUGIN_DIR ($(sed -n 's/.*"version": *"\(.*\)".*/\1/p' "$PLUGIN_DIR/.claude-plugin/plugin.json"))"
echo "project: $PROJECT"
echo "claude : $CLAUDE"

# Tools the pipeline calls. Missing ones are reported, not installed.
for t in node npx git; do command -v "$t" >/dev/null || { echo "error: $t not found" >&2; exit 1; }; done
# The workflow's defaults (this folder, Flutter, Android SDK, Java, emulator image) for this machine — WARNING lines name what is missing.
node "$PLUGIN_DIR/scripts/configure.mjs" || { echo "error: could not configure workflows/test-app.js" >&2; exit 1; }
# Maestro for android-screen's read_screen (Android screen reads); a run installs it too, so a failure here is only a warning
# /install-app-auditor-and-tester, the personal command that updates the plugin from VS Code (the SessionStart hook also writes it)
mkdir -p "$HOME/.claude/skills/install-app-auditor-and-tester" &&
  cp "$PLUGIN_DIR/setup/install-app-auditor-and-tester/SKILL.md" "$HOME/.claude/skills/install-app-auditor-and-tester/SKILL.md"
node "$PLUGIN_DIR/scripts/pipeline.mjs" maestro-install || echo "warning: Maestro not installed now — the first Android run installs it" >&2
[ -f "$PROJECT/pubspec.yaml" ] || echo "warning: $PROJECT has no pubspec.yaml — the run needs an existing Flutter app there"
if [ "$(uname -s)" = Darwin ]; then
  command -v xcrun >/dev/null || echo "warning: xcrun not found — install Xcode for iOS builds and simulators; without it the run tests on Android only"
else
  echo "note: not macOS — iOS cannot be built or tested here (Apple's Xcode runs only on macOS); runs build and test the Android app"
fi

cd "$PROJECT"
if "$CLAUDE" plugin marketplace list 2>/dev/null | grep -q "app-auditor-and-tester-dev"; then
  "$CLAUDE" plugin marketplace update app-auditor-and-tester-dev >/dev/null
else
  "$CLAUDE" plugin marketplace add "$PLUGIN_DIR" >/dev/null
fi
# Claude Code runs a cached copy and does not refresh it while the version stays the same, so a re-install would keep
# the old copy (with the old paths configure.mjs just replaced): uninstall first, then install copies it fresh.
grep -q '"app-auditor-and-tester@app-auditor-and-tester-dev"' "$PROJECT/.claude/settings.json" 2>/dev/null &&
  "$CLAUDE" plugin uninstall app-auditor-and-tester@app-auditor-and-tester-dev --scope project >/dev/null
"$CLAUDE" plugin install app-auditor-and-tester@app-auditor-and-tester-dev --scope project >/dev/null

grep -q '"app-auditor-and-tester@app-auditor-and-tester-dev": *true' "$PROJECT/.claude/settings.json" ||
  { echo "error: plugin is not enabled in $PROJECT/.claude/settings.json" >&2; exit 1; }
VERSION=$(sed -n 's/.*"version": *"\(.*\)".*/\1/p' "$PLUGIN_DIR/.claude-plugin/plugin.json")
CACHED="${CLAUDE_CONFIG_DIR:-$HOME/.claude}/plugins/cache/app-auditor-and-tester-dev/app-auditor-and-tester/$VERSION/workflows/test-app.js"
if [ -f "$CACHED" ]; then
  cmp -s "$CACHED" "$PLUGIN_DIR/workflows/test-app.js" ||
    { echo "error: the installed workflow ($CACHED) differs from $PLUGIN_DIR/workflows/test-app.js — run install.sh again" >&2; exit 1; }
  echo "checked: the installed workflow is identical to this folder's"
else
  echo "warning: could not find the installed copy at $CACHED to check it"
fi

echo "installed. Next:"
echo "  1. open $PROJECT in VS Code, open the Claude Code panel in a NEW chat"
echo "  2. type /app-auditor-and-tester:test-app — the audit: changes nothing in the app, ends with $PROJECT/.pipeline/AUDIT_REPORT.md"
echo "  3. read the report; to fix what it found, run /app-auditor-and-tester:fix-app (the fix stage, on branch app-auditor-and-tester)"
