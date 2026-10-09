#!/usr/bin/env node
// Known API-key formats, replaced with ‹label› in tool output before an agent sees it (firewall.mjs). An existing app may
// have keys in its code; this run never stores one, it only keeps them out of the agents' context.
//   node redact.mjs selftest
import path from 'node:path'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'

// Key formats published by their providers. [label, regex]; the value is the regex's group 1 when it has one, else the whole match.
export const PATTERNS = [
  ['Google API key', /AIza[0-9A-Za-z_-]{35}/g],
  ['OpenAI/Anthropic key', /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{20,}/g],
  ['Stripe secret key', /\b[sr]k_live_[0-9A-Za-z]{16,}/g],
  ['AWS access key id', /\bAKIA[0-9A-Z]{16}\b/g],
  ['GitHub token', /\bgh[pousr]_[A-Za-z0-9]{36,}/g],
  ['Slack token', /\bxox[abpr]-[A-Za-z0-9-]{10,}/g],
  ['Mapbox token', /\b[ps]k\.eyJ[A-Za-z0-9._-]{20,}/g],
  // ponytail: generic "key: value" form — a value of 20+ letters/digits with at least one digit; an unusual key in prose without these words is not found
  ['key assignment', /\b(?:api[ _-]?key|secret(?:[ _-]?key)?|access[ _-]?token|token)\b\**["'`]?\s*(?:[:=]|is)\s*["'`]?((?=[A-Za-z0-9_-]*\d)[A-Za-z0-9_-]{20,})/gi],
]

// The project a directory belongs to: a test worktree <project>.worktrees/<key>[/…] maps to <project>.
export function projectOf(cwd = process.cwd()) {
  const m = cwd.match(/^(.*)\.worktrees[\\/][^\\/]+([\\/].*)?$/) // either separator: Windows paths use \\
  return m ? m[1] : cwd
}

export function redact(text) {
  let t = text
  for (const [n, rx] of PATTERNS) t = t.replace(rx, (m, g) => (typeof g === 'string' ? m.replace(g, `‹${n}›`) : `‹${n}›`)) // no group: g is the offset
  return t
}

function selftest() {
  assert.equal(redact('key=AIzaSyD-test0123456789abcdefghijklmnopq&x sk-ant-abcdefghijklmnopqrstuvwxyz'), 'key=‹Google API key›&x ‹OpenAI/Anthropic key›')
  assert.equal(redact('const apiKey = "ab12cd34ef56gh78ij90kl";'), 'const apiKey = "‹key assignment›";')
  assert.equal(redact('token: short1'), 'token: short1', 'too short to be a key')
  assert.equal(redact('nothing here'), 'nothing here')
  assert.equal(projectOf('/p/app.worktrees/r2/lib'), '/p/app')
  assert.equal(projectOf('C:\\p\\app.worktrees\\r1'), 'C:\\p\\app')
  assert.equal(projectOf('/p/app'), '/p/app')
  return 'selftest ok'
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url) && process.argv[2] === 'selftest') console.log(selftest())
