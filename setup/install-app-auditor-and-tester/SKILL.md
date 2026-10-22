---
name: install-app-auditor-and-tester
description: Installs or updates the app-auditor-and-tester plugin into the project folder that is open in this window, to whatever is latest on its marketplace (a local dev folder or the GitHub repo — same command either way, no git clone needed). Use only when the user types /install-app-auditor-and-tester or asks to install or update app-auditor-and-tester in this project.
---

Install or update the app-auditor-and-tester plugin into the current project, from the marketplace it is already registered under (`app-auditor-and-tester-dev`, unless the user names another). Do exactly this and nothing else.

`claude` is usually not on PATH when Claude Code is used through the VS Code extension; the extension carries its own copy. Every command below finds it the same way `install.sh` does — PATH first, else the newest one inside the VS Code extension — and runs under `bash` (the shell here may be zsh, which errors on an unmatched glob). Run each command exactly as written, with the Bash tool, from the current working directory.

1. Find the marketplace name:

   ```sh
   bash -c 'C=$(command -v claude || ls -d "$HOME"/.vscode/extensions/anthropic.claude-code-*/resources/native-binary/claude* 2>/dev/null | sort -V | tail -1); [ -n "$C" ] || { echo "error: no Claude Code binary on PATH or in ~/.vscode/extensions"; exit 1; }; "$C" plugin marketplace list'
   ```

   If it lists `app-auditor-and-tester-dev` (or a marketplace the user named), use that name below. (It is used only for an app that does not have the plugin yet: an app that already has it is updated from the marketplace its `.claude/settings.json` names, so it never gets a second copy from another marketplace.) If it lists no app-auditor-and-tester marketplace, this machine has never had the plugin — stop and tell the user: "app-auditor-and-tester isn't on this machine yet. Do the one-time install (https://github.com/krish-dabhi45/app-auditor-and-tester/blob/main/INSTALL.md, \"Setup — from GitHub, no clone\"): type /plugins → Marketplaces tab → add `krish-dabhi45/app-auditor-and-tester` → Plugins tab → app-auditor-and-tester → Install → Install for this project. After that, /install-app-auditor-and-tester updates it." Do not add a marketplace yourself.

2. Install or update it (replace `<marketplace name>` with the name from step 1):

   ```sh
   bash -c 'C=$(command -v claude || ls -d "$HOME"/.vscode/extensions/anthropic.claude-code-*/resources/native-binary/claude* 2>/dev/null | sort -V | tail -1); M=$(sed -n "s/.*\"app-auditor-and-tester@\([^\"]*\)\": *true.*/\1/p" .claude/settings.json 2>/dev/null | head -1); if [ -n "$M" ]; then echo "updating from $M"; "$C" plugin marketplace update "$M" && "$C" plugin update "app-auditor-and-tester@$M" --scope project; else M=<marketplace name>; echo "installing from $M"; "$C" plugin marketplace update "$M" && "$C" plugin install "app-auditor-and-tester@$M" --scope project; fi'
   ```

   (`plugin install` does not upgrade a plugin that is already installed — it only says "already installed" — so an app that already has it in `.claude/settings.json` gets `plugin update` from that same marketplace, which does. `already at the latest version` is a success, not an error.)

3. Show the user the command output.
   - If it succeeded, tell the user: "Reload this window (Cmd+Shift+P → Developer: Reload Window), start a new chat, then type /app-auditor-and-tester:test-app."
   - If it failed, show the exact error line and stop. Do not try to fix it, and do not run any other install command.

Do not edit any file, and do not run the audit.
