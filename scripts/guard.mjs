#!/usr/bin/env node
// PreToolUse hook (Bash, PowerShell): refuses OS-level commands that can crash, hang or power off the computer, or hit
// processes and devices that are not this run's — on macOS, Linux and Windows. The plugin's own scripts free memory
// (`pipeline.mjs make-room`) and stop stuck tests (`app-restart`, `device-reset`) for its own devices only, so no agent
// needs any of these. Each command segment is read word by word: leading VAR=value assignments and wrappers with their
// options (env -i, nice -n 10, timeout -s KILL 5, xargs -r, nohup, time -p, …) are skipped and the real command word is
// checked. Text is not a command: quoted strings and heredoc bodies are skipped ("kill the app while saving" in a finding
// passes), but what runs inside `sh -c '…'`, `bash -lc "…"`, `powershell -Command …`, `cmd /c …`, `eval …`, `$(…)` and
// backticks is checked like a command.
//   node guard.mjs            (reads the hook JSON on stdin)
//   node guard.mjs selftest
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

const UNIX = { // command names, exactly as typed (case matters on macOS and Linux)
  'privilege escalation (sudo, doas, su, pkexec)': ['sudo', 'doas', 'su', 'pkexec'],
  'killing processes by pid or name (kill, pkill, killall)': ['kill', 'pkill', 'killall', 'xkill', 'skill'],
  'power off, reboot or halt': ['reboot', 'shutdown', 'poweroff', 'halt', 'telinit'],
  'system services (systemctl, service, launchctl)': ['systemctl', 'service', 'launchctl'],
  'swap and kernel memory (swapoff, swapon, purge, memory_pressure — which allocates memory until the system is low)': ['swapoff', 'swapon', 'purge', 'memory_pressure'],
  'process priorities and scheduling (renice, chrt, ionice)': ['renice', 'chrt', 'ionice'],
  'kernel modules and power settings': ['modprobe', 'rmmod', 'insmod', 'kextunload', 'kextload', 'pmset'],
  'formatting or partitioning a disk': ['fdisk', 'mkfs', 'mke2fs', 'parted', 'wipefs'],
}
const WINDOWS = { // Windows commands and PowerShell cmdlets: case does not matter there
  'killing processes (taskkill, Stop-Process)': ['taskkill', 'tskill', 'stop-process', 'spps', 'wmic'],
  'power off or reboot (Restart-Computer, Stop-Computer)': ['restart-computer', 'stop-computer'],
  'Windows services and boot settings': ['stop-service', 'restart-service', 'set-service', 'sc', 'bcdedit'],
  'privilege escalation (runas)': ['runas'],
  'formatting a disk': ['format-volume', 'clear-disk', 'diskpart'],
}
const NAME = new Map([...Object.entries(UNIX).flatMap(([r, ns]) => ns.map((n) => [n, r])), ...Object.entries(WINDOWS).flatMap(([r, ns]) => ns.map((n) => [`win:${n}`, r]))])
// words that run the next word as a command; each may be followed by its options (-n 10, -s KILL, -i, a number)
const WRAPPERS = new Set(['env', 'nohup', 'exec', 'xargs', 'time', 'nice', 'command', 'builtin', 'timeout', 'stdbuf', 'setsid', 'caffeinate', 'unbuffer', 'watch', 'nocorrect', 'noglob'])
const KEYWORDS = new Set(['do', 'then', 'else', 'elif', 'if', 'while', 'until', '!', '{'])
// not a crash, a waste: a fixed pause waits the whole time on a fast device and not long enough on a slow one — a Linux
// audit spent 27 min in 368 of them (`timeout 22 tail -f /dev/null` stood in for sleep)
const PAUSE = 'a fixed pause of 5 s or more (sleep, tail -f /dev/null)'
const TEXT_RULES = [ // on the command with quoted text and heredoc bodies blanked
  ['changing the init level', /(?:^|[;&|(){}\n])\s*(?:\S*\/)?init\s+[0-6sS](?=\s|$|[;&|)])/],
  ['kernel settings (sysctl -w)', /(?:^|[;&|(){}\n])\s*(?:\S*\/)?sysctl\s+(?:[^;&|\n]*\s)?(?:-w|--write|\S+=)/],
  ['erasing or partitioning a disk (diskutil)', /\bdiskutil\s+(?:erase\w*|partition\w*|zeroDisk|randomDisk|secureErase)\b/],
  ['writing to /proc or /sys (drop_caches, sysrq, power)', /(?:>{1,2}|\btee\s+(?:-a\s+)?)\s*\/(?:proc|sys)\//],
  ['writing to a raw device (dd of=/dev/…)', /\bdd\s[^;&|\n]*\bof=\/dev\//],
  ['every simulator at once (simctl … all) — only the plugin\'s own app-factory-* ones may be touched', /\bsimctl\s+(?:shutdown|erase|delete)\s+(?:all|unavailable)\b/],
  ['formatting a disk', /(?:^|[;&|(){}\n])\s*(?:\S*\/)?mkfs\.\w+/],
  [PAUSE, /(?:^|[;&|(){}\n]|\b(?:do|then|else)\s)\s*(?:\S*\/)?sleep\s+(?:(?:[5-9]|\d{2,})(?:\.\d+)?s?|\d+(?:\.\d+)?[mhd])(?=\s|$|[;&|)])|\btail\s+-f\s+\/dev\/null\b/],
]
const RAW_RULES = [ // on the command as typed — these hide in quotes or punctuation
  ['deleting the whole disk or home folder', /\brm\s+(?:-\S+\s+)+(?:"?\$\{?HOME\}?"?|~|\/)(?:\/\*?)?["']?(?=\s|$|[;&|])/],
  ['a fork bomb', /:\s*\(\)\s*\{|(\b\w+)\s*\(\)\s*\{[^}]*\b\1\s*\|\s*\1\b/],
  ['killing a process from PowerShell (.Kill())', /\.Kill\s*\(/i],
  ['running as administrator (-Verb RunAs)', /-Verb\s+RunAs\b/i],
  ['an encoded PowerShell command (it cannot be checked)', /\s-(?:EncodedCommand|enc|ec)\s+[A-Za-z0-9+/=]{8,}/i],
  ['power off, restart or log out through AppleScript', /\bosascript\b[^\n]*\b(?:shut down|restart|log out)\b/i],
]

const HEREDOC = /<<-?[ \t]*(['"]?)(\w+)\1[^\n]*\n([\s\S]*?)\n[ \t]*\2(?=\n|$)/g
const noSingle = (t) => t.replace(/'[^']*'/g, "''") // bash runs nothing inside single quotes
const blank = (t) => noSingle(t).replace(/"(?:\\.|[^"\\])*"/g, '""')
// what runs inside the command: shells with -c (also -lc, -xc), PowerShell -Command, cmd /c, eval, $(…), backticks
function inner(t) {
  const out = []
  for (const m of t.matchAll(HEREDOC)) if (!m[1]) for (const s of m[3].matchAll(/\$\(([^()]*)\)|`([^`]*)`/g)) out.push(s[1] ?? s[2]) // an unquoted heredoc expands $(…)
  const u = t.replace(HEREDOC, '<<HEREDOC')
  for (const m of u.matchAll(/\b(?:sh|bash|zsh|dash|ksh)(?:\.exe)?\s+(?:-\w+\s+)*?-\w*c\w*\s+(["'])((?:\\.|(?!\1)[^\\])*)\1/g)) out.push(m[2])
  for (const m of u.matchAll(/\b(?:powershell|pwsh)(?:\.exe)?\s+(?:-\S+\s+)*?-(?:c|Command)\s+(?:(["'])((?:\\.|(?!\1)[^\\])*)\1|([^\n]+))/gi)) out.push(m[2] ?? m[3])
  for (const m of u.matchAll(/\bcmd(?:\.exe)?\s+\/[ck]\s+(?:"([^"]*)"|([^\n]+))/gi)) out.push(m[1] ?? m[2])
  for (const m of u.matchAll(/(?:^|[;&|(){}\n]|\b(?:do|then|else)\s)\s*eval\s+(?:"([^"]*)"|'([^']*)'|([^;&|\n]+))/g)) out.push(m[1] ?? m[2] ?? m[3])
  for (const m of noSingle(u).matchAll(/\$\(([^()]*)\)|`([^`]*)`/g)) out.push(m[1] ?? m[2])
  return out.filter(Boolean)
}
const base = (w) => w.replace(/^.*[\\/]/, '').replace(/\.exe$/i, '')
// the command word of each segment, past keywords, VAR=value and wrappers with their options
function commandWords(plain) {
  const words = []
  for (const seg of plain.split(/[;&|(){}\n`]/)) {
    const w = seg.trim().split(/\s+/).filter(Boolean)
    for (let i = 0; i < w.length; ) {
      if (KEYWORDS.has(w[i]) || /^\w+=/.test(w[i])) { i++; continue }
      const b = base(w[i])
      if (WRAPPERS.has(b)) {
        if (b === 'command' && /^-[vV]$/.test(w[i + 1] || '')) break // `command -v x` looks x up, runs nothing
        i++
        while (i < w.length && (/^-/.test(w[i]) || /^\d/.test(w[i]) || /^[A-Z]+$/.test(w[i]) || /^\w+=/.test(w[i]))) i++
        continue
      }
      words.push(b); break
    }
  }
  return words
}
// Returns the rule a command breaks, or null.
export function check(command) {
  const seen = new Set(), todo = [String(command || '')]
  while (todo.length) {
    const t = todo.pop()
    if (seen.has(t)) continue
    seen.add(t)
    todo.push(...inner(t))
    for (const [name, re] of RAW_RULES) if (re.test(t.replace(HEREDOC, '<<HEREDOC'))) return name
    const plain = blank(t.replace(HEREDOC, '<<HEREDOC'))
    for (const w of commandWords(plain)) { const r = NAME.get(w) || NAME.get(`win:${w.toLowerCase()}`) || (/^mkfs\./.test(w) ? 'formatting a disk' : null); if (r) return r }
    for (const [name, re] of TEXT_RULES) if (re.test(plain)) return name
  }
  return null
}

export function decide(input) {
  if (!input || !['Bash', 'PowerShell'].includes(input.tool_name)) return ''
  const broke = check(input.tool_input && input.tool_input.command)
  if (!broke) return ''
  if (broke === PAUSE) return JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny',
    permissionDecisionReason: `app-auditor-and-tester guard: blocked — ${PAUSE}. Wait for what you need instead: after launching the app \`node "<plugin>/scripts/pipeline.mjs" wait-app <udid|serial> --platform ios|android --app <id>\` (returns as soon as it is up); after a tap that should change the screen \`pipeline.mjs probe\`; a device test run with \`pipeline.mjs stale <log>\`. A pause under 5 s (sleep 2) is allowed.` } })
  return JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny',
    permissionDecisionReason: `app-auditor-and-tester guard: blocked — ${broke}. This can crash, hang or power off the computer, or hit processes and devices that are not this run's. Free memory only with \`node "<plugin>/scripts/pipeline.mjs" make-room\`; a stuck test or device only with \`pipeline.mjs app-restart\` / \`pipeline.mjs device-reset\`. If that word was text (a finding, a commit message), put the text in quotes. If the command is truly needed, record it (a finding or a log line) and leave it for the user to run.` } })
}

function selftest() {
  const deny = [
    'sudo apt-get install foo', 'kill -9 1234', 'kill 4321', '/bin/kill -KILL 12', 'pkill -f java', 'killall qemu-system-x86_64',
    'taskkill /F /IM java.exe', 'TASKKILL /F /IM java.exe', 'Stop-Process -Name java -Force', 'stop-process -name java', 'reboot', 'sudo shutdown -h now', 'shutdown /s /t 0', 'systemctl stop gdm',
    'echo 3 > /proc/sys/vm/drop_caches', 'sync; echo 1 | tee /proc/sys/vm/compact_memory', 'echo b > /proc/sysrq-trigger', 'swapoff -a', 'purge',
    'memory_pressure -l critical', 'memory_pressure', 'sysctl -w vm.overcommit_memory=1', 'sysctl vm.swappiness=0', 'renice -n -20 -p 1', 'Restart-Computer -Force',
    'flutter test x && pkill dart', 'cd android; killall java', 'bash -c "pkill java"', "sh -c 'echo 3 > /proc/sys/vm/drop_caches'",
    'powershell -NoProfile -Command "Stop-Process -Name qemu"', 'echo $(killall adb)', 'xcrun simctl shutdown all', 'xcrun simctl erase all',
    'dd if=/dev/zero of=/dev/sda', 'rm -rf /', 'rm -rf ~', 'rm -rf $HOME/', ':(){ :|:& };:', 'env FOO=1 nohup pkill x', 'timeout 5 kill 1',
    'init 0', 'launchctl unload x', 'wmic process where name="java.exe" delete', 'mkfs.ext4 /dev/sdb1',
    // found by the audit: assignments, wrappers with options, keywords, combined shell flags, unquoted cmd /c, PowerShell, AppleScript, $HOME forms
    'FOO=1 pkill java', 'JAVA_HOME=/x killall java', 'env -i pkill java', "bash -lc 'pkill java'", 'sh -xc "killall java"', 'echo 1 | xargs -n1 kill', 'echo 1 | xargs -r kill',
    'nice -n 10 pkill java', 'time -p pkill java', 'timeout -s KILL 5 kill 1', 'for p in 1 2; do kill $p; done', 'if true; then pkill java; fi', 'eval pkill java',
    'cmd.exe /c taskkill /IM java.exe /F', 'powershell -Command (Get-Process java).Kill()', 'Get-Process java | % { $_.Kill() }', 'Start-Process cmd -Verb RunAs',
    'osascript -e \'tell app "System Events" to shut down\'', 'rm -rf "$HOME"', 'rm -rf ${HOME}', 'rm -rf ~/*', 'f(){ f|f& };f', 'powershell -enc SQBFAFgAIAAoAE4AZQB3AA==',
    'git status; sudo -u root ls', "echo \"$(pkill java)\"", 'cat <<EOF\n$(pkill java)\nEOF',
    // fixed pauses (seen in a Linux audit): wait-app / probe instead
    'sleep 20', 'timeout 22 tail -f /dev/null', 'adb shell input tap 1 2; sleep 5', 'sleep 1m', 'for i in 1 2; do adb devices; sleep 10; done', "bash -c 'sleep 30'", 'tail -f /dev/null',
  ]
  const allow = [
    '"/sdk/platform-tools/adb" -s emulator-5554 emu kill', 'adb kill-server', 'xcrun simctl shutdown 1A2B-3C4D', 'xcrun simctl erase 1A2B',
    'node pipeline.mjs app-restart emulator-5554 --platform android --app com.x', 'node pipeline.mjs make-room --root /p/app --need 4096',
    'node pipeline.mjs finding add N3 major --kind data --os android --impact "the saved list is lost" "steps: open; kill the app while saving → list gone"',
    'cd android && ./gradlew --stop', 'flutter test integration_test -d emulator-5554 --name \'kill switch\'', 'sysctl -n hw.memsize',
    'cat /proc/meminfo', 'rm -rf build/ios/iphonesimulator', 'rm -rf /tmp/x', 'rm -rf ~/Library/Caches/x', 'git log --oneline -3', 'echo "shutdown the app"',
    'adb -s emulator-5554 shell am force-stop com.x', 'skill_check.sh', 'grep -n "sudo" README.md', 'ls ~/Library/Android/sdk',
    // found by the audit: text that is not a command
    "git commit -m \"$(cat <<'EOF'\nFix the Shutdown dialog\n\nkill switch no longer clipped; reboot prompt fixed\nEOF\n)\"",
    "node pipeline.mjs finding add N2 major --kind layout --os both --impact 'tap `Stop`; `kill` switch does nothing' 'x'",
    'command -v pkill', 'GRADLE_OPTS="-Dorg.gradle.jvmargs=-Xmx2000m" "/f/flutter" build apk --debug', 'yes | "/sdk/cmdline-tools/latest/bin/sdkmanager" --licenses',
    'export PATH="$(ruby -e \'puts Gem.user_dir\')/bin:$PATH" && pod install', 'set -o pipefail; "/f/flutter" test x -d emulator-5554 2>&1 | tee "/tmp/a.log"',
    'git worktree remove --force "/p/app.worktrees/r1"', 'git branch -D qa-r1-1', 'sleep 2', 'sleep 0.5', 'sleep 4.9', 'git commit -m "wait: sleep 30 no more"', 'tail -f app.log | grep -m1 ready', 'node pipeline.mjs wait-app emulator-5554 --platform android --app com.x', 'echo no | "/sdk/avdmanager" create avd -n "af-standard" -k "system-images;android-35"',
  ]
  for (const c of deny) assert.ok(check(c), `should block: ${c}`)
  for (const c of allow) assert.equal(check(c), null, `should allow: ${c}`)
  const d = JSON.parse(decide({ tool_name: 'Bash', tool_input: { command: 'pkill java' } })).hookSpecificOutput
  assert.equal(d.permissionDecision, 'deny'); assert.match(d.permissionDecisionReason, /make-room/)
  assert.match(JSON.parse(decide({ tool_name: 'Bash', tool_input: { command: 'timeout 22 tail -f /dev/null' } })).hookSpecificOutput.permissionDecisionReason, /fixed pause[^]*wait-app[^]*probe/, 'a pause is told what to wait with, not about crashes')
  assert.equal(decide({ tool_name: 'Read', tool_input: { file_path: '/etc/sudoers' } }), '', 'only shell tools')
  assert.ok(decide({ tool_name: 'PowerShell', tool_input: { command: 'Stop-Computer' } }), 'Windows PowerShell tool too')
  return `selftest ok — ${deny.length} blocked, ${allow.length} allowed`
}

const direct = process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)
if (direct && process.argv[2] === 'selftest') console.log(selftest())
else if (direct) {
  let raw = ''
  process.stdin.on('data', (d) => (raw += d))
  process.stdin.on('end', () => {
    try { const out = decide(JSON.parse(raw)); if (out) process.stdout.write(out) } catch { /* unreadable input: never break a tool call */ }
  })
}
