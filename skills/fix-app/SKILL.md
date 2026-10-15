---
name: fix-app
description: Runs the fix stage of app-auditor-and-tester after an audit (/app-auditor-and-tester:test-app) — fixes every problem the audit report lists (critical, major and minor; a PROPOSAL is the user's decision), finds and fixes the same problems next to each fix, confirms every fix on a simulator or emulator of its platform, checks every changed screen still looks as at the audit, and updates the same .pipeline/AUDIT_REPORT.md, on the branch app-auditor-and-tester. Use only when the user types /app-auditor-and-tester:fix-app or asks to fix the problems the audit found.
---

Start the fix stage. Do exactly these steps, and nothing else.

**1. Start it:** call the Workflow tool with name `app-auditor-and-tester:test-app` and args `{"stage":"fix"}`. Anything the user typed after the command goes in the same object: a JSON object they typed is merged in (`stage` stays `"fix"`), any other words become `"note"`. The fix stage keeps the audit's choice of tablet sizes, so `tablets` is never added.

**2. Tell the user** only that the fix stage started and that it updates `.pipeline/AUDIT_REPORT.md` — never what it will fix or test; the run decides that.

**3. When it ends,** do what its `nextStep` says: the report path and its `summary` word for word. Add no statement of your own about the run.

If it refuses at the start (it returns `aborted: true`) — no audit finished in this project, or the code changed since the audit — show its `message` as it is, and that the audit has to run first: `/app-auditor-and-tester:test-app`.
