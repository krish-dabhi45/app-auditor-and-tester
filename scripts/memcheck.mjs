#!/usr/bin/env node
// Live check, on the computer it runs on, of the memory figures pipeline.mjs decides from. Run by
// .github/workflows/memory.yml on Linux, Windows and macOS, and on Linux once more inside a container with a memory limit.
//   node scripts/memcheck.mjs [--limit-mb <N>] [--out <file.json>]
// Exits 1 when any check fails; every result, with its figures, is printed and written to --out.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import { freeMB, processRows, processMemMB, treeMB, runFootprint } from './pipeline.mjs'

const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null }
const limitMB = arg('--limit-mb') ? Number(arg('--limit-mb')) : null, out = arg('--out')
const results = []
const check = (name, ok, detail) => { results.push({ name, ok: Boolean(ok), detail }); console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} — ${JSON.stringify(detail)}`) }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const near = (got, want, abs, rel) => Math.abs(got - want) <= Math.max(abs, want * rel)

// A child that holds `mb` MB of random bytes (macOS compresses repeated ones, so they would not count) until killed;
// with `child`, it starts one more that holds that many MB and ends with it. Resolves once all of it is held.
function hold(mb, { exe = process.execPath, args = [], child = 0 } = {}) {
  const fill = (n) => `const b=Buffer.allocUnsafe(${n}*1048576);require('crypto').randomFillSync(b);setInterval(()=>b[0]++,500);`
  const grand = `${fill(child)}const p=process.ppid;setInterval(()=>{try{process.kill(p,0)}catch{process.exit()}},300);console.log('ready')`
  const code = `${fill(mb)}${child ? `require('child_process').spawn(process.execPath,['-e',${JSON.stringify(grand)}],{stdio:['ignore','inherit','inherit']});` : ''}console.log('ready')`
  return new Promise((resolve, reject) => {
    const p = spawn(exe, ['-e', code, '--', ...args], { stdio: ['ignore', 'pipe', 'inherit'] })
    let n = 0, want = child ? 2 : 1
    p.stdout.on('data', (d) => { n += String(d).split('ready').length - 1; if (n >= want) resolve(p) })
    p.on('error', reject); p.on('exit', (c) => { if (n < want) reject(new Error(`holder exited ${c}`)) })
  })
}
const stop = async (p) => { p.kill(); await new Promise((r) => (p.exitCode !== null ? r() : p.on('exit', r))); await sleep(3000) }

// 1. the available figure is what the OS itself reports — or, inside a container, never more than its limit
const avail = freeMB()
if (limitMB) {
  check('in a container: never more than its memory limit', avail <= limitMB + 50 && avail >= 100, { availableMB: avail, limitMB })
} else if (process.platform === 'linux') {
  const free = execFileSync('free', ['-m'], { encoding: 'utf8' }), m = free.match(/^Mem:\s+(\d+)\s+\d+\s+\d+\s+\d+\s+\d+\s+(\d+)/m)
  check('Linux: the figure is what `free` calls available', m && near(avail, +m[2], 200, 0.05), { availableMB: avail, freeAvailableMB: m && +m[2], totalMB: m && +m[1] })
} else if (process.platform === 'win32') {
  const ps = (c) => +execFileSync('powershell', ['-NoProfile', '-Command', c], { encoding: 'utf8' }).trim()
  const physMB = ps("(Get-Counter '\\Memory\\Available MBytes').CounterSamples[0].CookedValue")
  const commitMB = (ps("(Get-Counter '\\Memory\\Commit Limit').CounterSamples[0].CookedValue") - ps("(Get-Counter '\\Memory\\Committed Bytes').CounterSamples[0].CookedValue")) / 1048576
  check('Windows: the figure is the smaller of available RAM and available commit (performance counters)', near(avail, Math.min(physMB, commitMB), 200, 0.05), { availableMB: avail, countersAvailableMB: physMB, countersCommitAvailableMB: Math.round(commitMB) })
} else if (process.platform === 'darwin') {
  const v = execFileSync('vm_stat', { encoding: 'utf8' }), pg = +v.match(/page size of (\d+)/)[1], n = (k) => +(v.match(new RegExp(`${k}:\\s+(\\d+)`)) || [, 0])[1]
  const total = +execFileSync('sysctl', ['-n', 'hw.memsize'], { encoding: 'utf8' }) / 1048576
  const inUse = (n('Pages active') + n('Pages inactive') + n('Pages wired down')) * pg / 1048576
  check('macOS: the figure is free + file-backed + purgeable pages, never memory in use', near(avail, (n('Pages free') + n('File-backed pages') + n('Pages purgeable')) * pg / 1048576, 200, 0.05) && avail < total, { availableMB: avail, totalMB: Math.round(total), activeInactiveWiredMB: Math.round(inUse) })
}

// 2. the figure follows memory really being used: it drops by what a process takes, and comes back when it ends
const N = limitMB ? Math.min(400, Math.floor(limitMB / 3)) : 1024
{
  const before = freeMB(), p = await hold(N); await sleep(2000)
  const during = freeMB(); await stop(p); const after = freeMB()
  check(`the figure drops by about ${N} MB while a process holds ${N} MB, and comes back after`, before - during >= N * 0.6 && before - during <= N * 1.6 && after - during >= N * 0.6, { beforeMB: before, duringMB: during, afterMB: after, heldMB: N })
}

if (!limitMB) {
  // 3. a process's own memory, and a process tree's: each process counted once, its children included
  {
    const p = await hold(400), rows = processRows(), mb = treeMB(rows, processMemMB(rows.map((r) => r.pid)), (r) => r.pid === p.pid); await stop(p)
    check('one process holding 400 MB measures about 400 MB', mb >= 320 && mb <= 560, { measuredMB: mb })
  }
  {
    const p = await hold(400, { child: 200 }), rows = processRows(), mb = treeMB(rows, processMemMB(rows.map((r) => r.pid)), (r) => r.pid === p.pid); await stop(p)
    check('a process holding 400 MB with a child holding 200 MB measures about 600 MB as a tree', mb >= 480 && mb <= 840, { measuredMB: mb })
  }
  // 4. a device test run's footprint: a `dart` process whose command names the device (the flutter tool driving it)
  {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'memcheck-')), dart = path.join(dir, process.platform === 'win32' ? 'dart.exe' : 'dart')
    fs.copyFileSync(process.execPath, dart); fs.chmodSync(dart, 0o755)
    const p = await hold(300, { exe: dart, args: ['test', '-d', 'FAKE-DEVICE-1'] }), rows = processRows()
    const mem = processMemMB(rows.map((r) => r.pid)), mb = runFootprint(rows, mem, 'FAKE-DEVICE-1', 'ios'), other = runFootprint(rows, mem, 'FAKE-DEVICE-2', 'ios'); await stop(p)
    fs.rmSync(dir, { recursive: true, force: true })
    check('a test run for one device: its flutter tool measured (about 300 MB), another device\'s run 0', mb >= 240 && mb <= 450 && other === 0, { measuredMB: mb, otherDeviceMB: other })
  }
}

const report = { os: process.platform, arch: process.arch, node: process.version, totalMB: Math.round(os.totalmem() / 1048576), limitMB, results, ok: results.every((r) => r.ok) }
if (out) fs.writeFileSync(out, JSON.stringify(report, null, 2))
console.log(report.ok ? `all ${results.length} checks passed` : `${results.filter((r) => !r.ok).length} of ${results.length} checks FAILED`)
process.exit(report.ok ? 0 : 1)
