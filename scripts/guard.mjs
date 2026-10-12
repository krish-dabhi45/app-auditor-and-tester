#!/usr/bin/env node
// PreToolUse hook (Bash, PowerShell): refuses OS-level commands that can crash, hang or power off the computer, or hit
// processes and devices that are not this run's — on macOS, Linux and Windows. The plugin's own scripts free memory
// (`pipeline.mjs make-room`) and stop stuck tests (`app-restart`, `device-reset`) for its own devices only, so no agent
// needs any of these. Words inside quoted text are not commands ("kill the app while saving" in a finding passes);
// the inside of `sh -c '…'`, `powershell -Command "…"`, `$(…)` and backticks is checked like a command.
//   node guard.mjs            (reads the hook JSON on stdin)
//   node guard.mjs selftest
import assert from 'node:assert/strict'

// a command word only where a command starts: line start, after ; & | ( ) { } or a newline, or after a wrapper
const AT = String.raw`(?:^|[;&|(){}\n]|\b(?:sudo|doas|env|nohup|exec|xargs|time|nice|command|builtin|timeout\s+\S+)\s+)\s*(?:[^\s;&|()]*[\\/])?`
const END = String.raw`(?:\.exe)?(?=\s|$|[;&|()])`
const cmd = (names) => new RegExp(`${AT}(?:${names})${END}`, 'i')
const RULES = [
  ['privilege escalation (sudo, doas, su, pkexec, runas)', cmd('sudo|doas|su|pkexec|runas')],
  ['killing processes by pid or name (kill, pkill, killall, taskkill, Stop-Process)', cmd('kill|pkill|killall|xkill|skill|taskkill|tskill|Stop-Process|spps')],
  ['power off, reboot or halt', cmd('reboot|shutdown|poweroff|halt|telinit|Restart-Computer|Stop-Computer')],
  ['changing the init level', new RegExp(`${AT}init\\s+[0-6sS]${END}`)],
  ['system services (systemctl, service, launchctl, Stop-Service)', cmd('systemctl|service|launchctl|Stop-Service|Restart-Service|Set-Service|sc')],
  ['swap and kernel memory settings (swapoff, swapon, purge, memory_pressure)', cmd('swapoff|swapon|purge|memory_pressure')],
  ['kernel settings (sysctl -w)', new RegExp(`${AT}sysctl\\s+(?:[^;&|\\n]*\\s)?(?:-w|--write|\\S+=)`)],
  ['process priorities (renice)', cmd('renice|chrt|ionice')],
  ['kernel modules, boot and power settings', cmd('modprobe|rmmod|insmod|kextunload|kextload|bcdedit|pmset|wmic')],
  ['formatting a disk', new RegExp(`${AT}(?:mkfs(?:\\.\\w+)?|fdisk|diskutil\\s+(?:erase\\w*|partition\\w*)|Format-Volume|Clear-Disk)${END}`, 'i')],
  ['writing to /proc or /sys (drop_caches, sysrq, power)', /(?:>{1,2}|\btee\s+(?:-a\s+)?)\s*\/(?:proc|sys)\//],
  ['writing to a raw device (dd of=/dev/…)', /\bdd\s[^;&|\n]*\bof=\/dev\//],
  ['deleting the whole disk or home folder', /\brm\s+(?:-\S+\s+)+(?:\/|~|\$HOME|\/\*)(?:\/?\s|\/?$)/],
  ['a fork bomb', /:\(\)\s*\{/],
  ['every simulator at once (simctl … all) — only the plugin\'s own app-factory-* ones may be touched', /\bsimctl\s+(?:shutdown|erase|delete)\s+(?:all|unavailable)\b/],
]

// the inside of sh -c '…' / powershell -Command "…" / $(…) / `…` — these run as commands
function inner(text) {
  const out = []
  for (const m of text.matchAll(/\b(?:sh|bash|zsh|dash|ksh|powershell|pwsh|cmd)(?:\.exe)?\s+(?:-\S+\s+)*?(?:-c|-Command|\/c)\s+(["'])((?:\\.|(?!\1)[^\\])*)\1/gi)) out.push(m[2])
  for (const m of text.matchAll(/\$\(([^()]*)\)/g)) out.push(m[1])
  for (const m of text.matchAll(/`([^`]*)`/g)) out.push(m[1])
  return out
}
const unquote = (t) => t.replace(/'[^']*'/g, "''").replace(/"(?:\\.|[^"\\])*"/g, '""')

// Returns the rule a command breaks, or null.
export function check(command) {
  const seen = new Set(), todo = [String(command || '')]
  while (todo.length) {
    const t = todo.pop()
    if (seen.has(t)) continue
    seen.add(t)
    todo.push(...inner(t))
    if (/:\(\)\s*\{/.test(t)) return RULES.find(([n]) => n === 'a fork bomb')[0]
    const plain = unquote(t)
    for (const [name, re] of RULES) if (re.test(plain)) return name
  }
  return null
}

export function decide(input) {
  if (!input || !['Bash', 'PowerShell'].includes(input.tool_name)) return ''
  const broke = check(input.tool_input && input.tool_input.command)
  if (!broke) return ''
  return JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny',
    permissionDecisionReason: `app-auditor-and-tester guard: blocked — ${broke}. This can crash, hang or power off the computer, or hit processes and devices that are not this run's. Free memory only with \`node "<plugin>/scripts/pipeline.mjs" make-room\`; a stuck test or device only with \`pipeline.mjs app-restart\` / \`pipeline.mjs device-reset\`. If it is truly needed, record it (a finding or a log line) and leave it for the user to run.` } })
}

function selftest() {
  const deny = [
    'sudo apt-get install foo', 'kill -9 1234', 'kill 4321', '/bin/kill -KILL 12', 'pkill -f java', 'killall qemu-system-x86_64',
    'taskkill /F /IM java.exe', 'Stop-Process -Name java -Force', 'reboot', 'sudo shutdown -h now', 'shutdown /s /t 0', 'systemctl stop gdm',
    'echo 3 > /proc/sys/vm/drop_caches', 'sync; echo 1 | tee /proc/sys/vm/compact_memory', 'echo b > /proc/sysrq-trigger', 'swapoff -a', 'purge',
    'memory_pressure -l critical', 'sysctl -w vm.overcommit_memory=1', 'sysctl vm.swappiness=0', 'renice -n -20 -p 1', 'Restart-Computer -Force',
    'flutter test x && pkill dart', 'cd android; killall java', 'bash -c "pkill java"', "sh -c 'echo 3 > /proc/sys/vm/drop_caches'",
    'powershell -NoProfile -Command "Stop-Process -Name qemu"', 'echo $(killall adb)', 'xcrun simctl shutdown all', 'xcrun simctl erase all',
    'dd if=/dev/zero of=/dev/sda', 'rm -rf /', 'rm -rf ~', 'rm -rf $HOME/', ':(){ :|:& };:', 'env FOO=1 nohup pkill x', 'timeout 5 kill 1',
    'init 0', 'launchctl unload x', 'wmic process where name="java.exe" delete', 'mkfs.ext4 /dev/sdb1',
  ]
  const allow = [
    '"/sdk/platform-tools/adb" -s emulator-5554 emu kill', 'adb kill-server', 'xcrun simctl shutdown 1A2B-3C4D', 'xcrun simctl erase 1A2B',
    'node pipeline.mjs app-restart emulator-5554 --platform android --app com.x', 'node pipeline.mjs make-room --root /p/app --need 4096',
    'node pipeline.mjs finding add N3 major --kind data --impact "the saved list is lost" "steps: open; kill the app while saving → list gone"',
    'cd android && ./gradlew --stop', 'flutter test integration_test -d emulator-5554 --name \'kill switch\'', 'sysctl -n hw.memsize',
    'cat /proc/meminfo', 'rm -rf build/ios/iphonesimulator', 'rm -rf /tmp/x', 'git log --oneline -3', 'echo "shutdown the app"',
    'adb -s emulator-5554 shell am force-stop com.x', 'skill_check.sh', 'grep -n "sudo" README.md', 'ls ~/Library/Android/sdk',
  ]
  for (const c of deny) assert.ok(check(c), `should block: ${c}`)
  for (const c of allow) assert.equal(check(c), null, `should allow: ${c}`)
  const d = JSON.parse(decide({ tool_name: 'Bash', tool_input: { command: 'pkill java' } })).hookSpecificOutput
  assert.equal(d.permissionDecision, 'deny'); assert.match(d.permissionDecisionReason, /make-room/)
  assert.equal(decide({ tool_name: 'Read', tool_input: { file_path: '/etc/sudoers' } }), '', 'only shell tools')
  assert.ok(decide({ tool_name: 'PowerShell', tool_input: { command: 'Stop-Computer' } }), 'Windows PowerShell tool too')
  return `selftest ok — ${deny.length} blocked, ${allow.length} allowed`
}

if (process.argv[2] === 'selftest') console.log(selftest())
else {
  let raw = ''
  process.stdin.on('data', (d) => (raw += d))
  process.stdin.on('end', () => {
    try { const out = decide(JSON.parse(raw)); if (out) process.stdout.write(out) } catch { /* unreadable input: never break a tool call */ }
  })
}
