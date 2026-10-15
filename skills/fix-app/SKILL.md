---
name: fix-app
description: Runs the fix stage of app-auditor-and-tester — fixes every problem the last audit (/app-auditor-and-tester:test-app) found, on the branch app-auditor-and-tester, re-tests what the fixes touch, checks every changed screen still looks as at the audit, and updates the same .pipeline/AUDIT_REPORT.md. Use only when the user types /app-auditor-and-tester:fix-app or asks to fix the problems the audit found.
---

Start the fix stage. Do exactly these steps, and nothing else.

**1. Start it:** call the Workflow tool with name `app-auditor-and-tester:test-app` and args `{"stage":"fix"}`. Anything the user typed after the command goes in the same object: a JSON object they typed is merged in (`stage` stays `"fix"`), any other words become `"note"`. The fix stage keeps the audit's choice of tablet sizes, so `tablets` is never added.

**2. Tell the user** only that the fix stage started and that it updates `.pipeline/AUDIT_REPORT.md` — never what it will fix or test; the run decides that.

**3. When it ends,** show the summary it returns word for word, then do what its `nextStep` says. Add no statement of your own about the run.

If it refuses at the start — no audit finished in this project, or the code changed since the audit — show its message as it is: the audit has to run first, with `/app-auditor-and-tester:test-app`.
