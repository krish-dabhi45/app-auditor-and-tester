#!/usr/bin/env node
// MCP server (stdio) with one tool, read_screen <serial>: the elements on an Android device's screen, read through
// Maestro's on-device driver, as one line each with the centre to tap at with `adb shell input tap`.
//   node android-screen.mjs            — the server (.mcp.json starts it)
//   node android-screen.mjs selftest
// Why not mobile-mcp or `maestro mcp` itself (measured 2026-10-19 on a Moto e22s, Android 12, a Flutter debug build):
// mobile-mcp's element list took 8.5–9.0 s per screen, Maestro's 0.29–0.32 s; but `maestro mcp` keeps a dead
// driver's session for good (McpMaestroSessionManager: computeIfAbsent, cleared only at exit — every later call fails
// "Device server died … UNAVAILABLE"), and its driver dies whenever anything else takes Android's single UiAutomation
// connection (probe's `uiautomator dump`, mobilecli's DeviceServer: "UiAutomationService … already registered").
// So this server runs `maestro mcp` as a child, and on a dead driver stops whatever holds UiAutomation on that
// device, starts a new child and asks once more. Only inspect_screen is used: Maestro's launchApp would also grant
// every permission and its cheat_sheet calls Maestro's server; launching and taps stay adb's.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { find, onPath } from './configure.mjs'

export const MAESTRO_VERSION = '2.11.0'
// the plugin's own copy (pipeline.mjs maestro-install), so a user's own Maestro of another version is never touched
export const maestroDir = (home = os.homedir()) => path.join(process.env.APP_FACTORY_HOME || path.join(home, '.app-factory'), `maestro-${MAESTRO_VERSION}`)
export function maestroBin(platform = process.platform) {
  const own = path.join(maestroDir(), 'bin', platform === 'win32' ? 'maestro.bat' : 'maestro')
  return fs.existsSync(own) ? own : onPath('maestro')
}

// Maestro's compact JSON (ui_schema + elements, children under "c") → one line per element that has something to
// read or tap; plain containers are left out. Bounds are device pixels, the same as `adb shell input tap` takes.
export function flatten(text, serial) {
  let j
  try { j = JSON.parse(text) } catch { return text }
  const lines = []
  const walk = (n) => {
    const b = /\[(\d+),(\d+)\]\[(\d+),(\d+)\]/.exec(n.b || '')
    const said = [['text', n.txt], ['label', n.a11y], ['hint', n.hint], ['value', n.val], ['id', n.rid]].filter(([, v]) => v).map(([k, v]) => `${k}=${JSON.stringify(v)}`)
    const flags = ['clickable', 'checked', 'selected', 'focused', 'scroll'].filter((k) => n[k]).concat(n.enabled === false ? ['disabled'] : [])
    const [x1, y1, x2, y2] = b ? b.slice(1).map(Number) : []
    // System UI's own containers (status bar, navigation bar) carry nothing to read: left out unless they say something
    const chrome = /^com\.android\.systemui:id\//.test(n.rid || '') && !n.txt && !n.a11y
    if (b && x2 > x1 && y2 > y1 && !chrome && (said.length || flags.length)) {
      lines.push(`${(n.cls || '').split('.').pop() || 'View'} ${said.join(' ')} at=${Math.round((x1 + x2) / 2)},${Math.round((y1 + y2) / 2)} size=${x2 - x1}x${y2 - y1}${flags.map((f) => ` [${f}]`).join('')}`.replace(/ {2,}/g, ' '))
    }
    for (const c of n.c || []) walk(c)
  }
  for (const e of j.elements || []) walk(e)
  return [`${lines.length} elements on ${serial}. Tap one at its "at": adb -s ${serial} shell input tap <x> <y>`, ...lines].join('\n')
}
// Maestro's driver is gone or another process holds UiAutomation: worth one restart and one more try
export const deadDriver = (t) => /Device server died|did not start up in time|UNAVAILABLE|instrumentation could not be initialized|already registered|Connection refused/i.test(String(t))

// ───────────────────────────── the child `maestro mcp` ─────────────────────────────
let child = null
function startChild() {
  const bin = maestroBin()
  if (!bin) throw new Error(`Maestro ${MAESTRO_VERSION} is not installed: run \`node "${path.join(path.dirname(fileURLToPath(import.meta.url)), 'pipeline.mjs')}" maestro-install\` (once per computer), then call read_screen again`)
  const t = find(), sep = path.delimiter
  const env = { ...process.env, MAESTRO_CLI_NO_ANALYTICS: '1', MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED: 'true' }
  if (t.javaHome) { env.JAVA_HOME = t.javaHome; env.PATH = path.join(t.javaHome, 'bin') + sep + env.PATH }
  if (t.androidSdk) env.PATH = path.join(t.androidSdk, 'platform-tools') + sep + env.PATH
  const p = spawn(bin, ['mcp', '--no-viewer'], { env, stdio: ['pipe', 'pipe', 'ignore'], shell: process.platform === 'win32' })
  const c = { p, buf: '', id: 0, waiting: new Map() }
  p.stdout.on('data', (d) => {
    c.buf += d
    let i
    while ((i = c.buf.indexOf('\n')) >= 0) {
      const line = c.buf.slice(0, i); c.buf = c.buf.slice(i + 1)
      let m; try { m = JSON.parse(line) } catch { continue }
      if (m.id != null && c.waiting.has(m.id)) { c.waiting.get(m.id)(m); c.waiting.delete(m.id) }
    }
  })
  const gone = () => { for (const r of c.waiting.values()) r({ error: { message: 'Device server died: the Maestro process exited' } }); c.waiting.clear(); if (child === c) child = null }
  p.on('exit', gone); p.on('error', gone)
  c.rpc = (method, params) => new Promise((res) => { const k = ++c.id; c.waiting.set(k, res); p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: k, method, params }) + '\n') })
  c.ready = c.rpc('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'app-auditor-and-tester', version: MAESTRO_VERSION } })
    .then(() => p.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n'))
  return c
}
// whatever holds UiAutomation on that device: Maestro's own driver and mobile-mcp's mobilecli DeviceServer
function freeUiAutomation(serial) {
  const sdk = find().androidSdk, adb = sdk ? path.join(sdk, 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb') : 'adb'
  for (const cmd of [['am', 'force-stop', 'dev.mobile.maestro'], ['pkill', '-f', 'com.mobilenext.mobilecli.DeviceServer']]) {
    try { execFileSync(adb, ['-s', serial, 'shell', ...cmd], { stdio: 'ignore', timeout: 15000 }) } catch { /* not running */ }
  }
}
const used = new Set()
async function readScreen(serial) {
  // first read on a device: clear whatever holds UiAutomation first — with mobilecli's DeviceServer up, Maestro spent
  // ~30 s failing to start before the restart below (a 44.8 s first read on the Moto)
  if (!used.has(serial)) { used.add(serial); freeUiAutomation(serial) }
  const once = async () => {
    child ??= startChild()
    await child.ready
    const r = await child.rpc('tools/call', { name: 'inspect_screen', arguments: { device_id: serial } })
    const text = r.error ? r.error.message : (r.result?.content || []).map((x) => x.text || '').join('\n')
    return { ok: !r.error && !r.result?.isError, text }
  }
  let r = await once()
  if (!r.ok && deadDriver(r.text)) {
    const s = Date.now()
    try { child?.p.kill() } catch { /* gone */ }
    child = null
    freeUiAutomation(serial)
    r = await once()
    if (r.ok) r.text = `(Maestro's driver had stopped — restarted in ${Math.round((Date.now() - s) / 1000)} s)\n` + flatten(r.text, serial)
    return r
  }
  return r.ok ? { ok: true, text: flatten(r.text, serial) } : r
}

// ───────────────────────────── this MCP server ─────────────────────────────
const TOOL = {
  name: 'read_screen',
  description: 'Android only (phone or emulator): every element on the screen now — its text, label, hint, value, id, flags — one per line, with the centre to tap at ("at=x,y", device pixels). Act with adb: `adb -s <serial> shell input tap <x> <y>`, `input keyevent KEYCODE_BACK`, `input swipe <x1> <y1> <x2> <y2> 300`, `input text <text, spaces as %s>`. About 0.3 s a read once its driver runs (the first read on a device starts it: 10–20 s). For iOS use mobile-mcp.',
  inputSchema: { type: 'object', properties: { serial: { type: 'string', description: 'the adb serial (adb devices)' } }, required: ['serial'] },
}
function serve() {
  let buf = ''
  const send = (m) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n')
  process.stdin.on('data', (d) => {
    buf += d
    let i
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1)
      let m; try { m = JSON.parse(line) } catch { continue }
      if (m.id == null) continue // a notification
      if (m.method === 'initialize') send({ id: m.id, result: { protocolVersion: m.params?.protocolVersion || '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'android-screen', version: MAESTRO_VERSION } } })
      else if (m.method === 'tools/list') send({ id: m.id, result: { tools: [TOOL] } })
      else if (m.method === 'tools/call' && m.params?.name === TOOL.name) {
        const serial = m.params.arguments?.serial
        if (!serial) { send({ id: m.id, result: { isError: true, content: [{ type: 'text', text: 'serial is required (adb devices)' }] } }); continue }
        readScreen(serial).then((r) => send({ id: m.id, result: { isError: !r.ok, content: [{ type: 'text', text: r.text }] } }),
          (e) => send({ id: m.id, result: { isError: true, content: [{ type: 'text', text: e.message }] } }))
      } else if (m.method === 'ping') send({ id: m.id, result: {} })
      else send({ id: m.id, error: { code: -32601, message: `no such method: ${m.method}` } })
    }
  })
  // the driver outlives `maestro mcp` on the device (seen on the Moto): stopped, so the device is left as it was found
  process.stdin.on('end', () => { try { child?.p.kill() } catch { /* gone */ } for (const s of used) freeUiAutomation(s); process.exit(0) })
}

function selftest() {
  // taken from inspect_screen on the Moto e22s (demo_app's home and its Login form, profile build)
  const home = JSON.stringify({ ui_schema: {}, elements: [{ b: '[0,0][720,1600]', c: [{ b: '[11,379][237,466]', cls: 'android.view.View', c: [{ b: '[11,379][237,466]', a11y: 'Form Test', cls: 'android.widget.Button', clickable: true }] }, { b: '[28,202][692,300]', hint: 'Email', cls: 'android.widget.EditText', clickable: true, focused: true }, { b: '[0,0][0,0]', txt: 'hidden' }, { b: '[5,5][9,9]', txt: 'Off', enabled: false }, { b: '[0,0][720,76]', rid: 'com.android.systemui:id/status_bar' }, { b: '[88,1516][223,1600]', rid: 'com.android.systemui:id/back', a11y: 'Back', clickable: true }] }] })
  const out = flatten(home, 'ZD2228DZJ5').split('\n')
  assert.match(out[0], /^4 elements on ZD2228DZJ5/)
  assert.equal(out[1], 'Button label="Form Test" at=124,423 size=226x87 [clickable]')
  assert.equal(out[2], 'EditText hint="Email" at=360,251 size=664x98 [clickable] [focused]', 'a field\'s hint is kept (mobile-mcp\'s list lost it on a profile build)')
  assert.equal(out[3], 'View text="Off" at=7,7 size=4x4 [disabled]')
  assert.ok(!out.join('\n').includes('hidden'), 'a zero-size element has no centre to tap')
  assert.ok(!out.join('\n').includes('status_bar'), 'System UI containers with nothing to say are left out')
  assert.equal(out[4], 'View label="Back" id="com.android.systemui:id/back" at=156,1558 size=135x84 [clickable]', 'the navigation bar\'s Back stays')
  assert.equal(flatten('Failed to inspect screen: boom', 's'), 'Failed to inspect screen: boom')
  for (const t of ["Failed to inspect screen: Device server died during 'deviceInfo' on ZD2228DZJ5 (248ms since last byte): StatusRuntimeException: UNAVAILABLE",
    'Failed to run flow: Maestro Android driver did not start up in time on emulator [ ZD2228DZJ5 ] (driver port 7001)',
    'java.lang.IllegalStateException: UiAutomationService android.accessibilityservice.IAccessibilityServiceClient$Stub$Proxy@e4b605ealready registered!']) assert.ok(deadDriver(t), t)
  assert.ok(!deadDriver('No device found with id emulator-5556'))
  assert.equal(maestroDir('/h').endsWith(`maestro-${MAESTRO_VERSION}`), true)
  return 'android-screen selftest ok'
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === 'selftest') console.log(selftest())
  else serve()
}
