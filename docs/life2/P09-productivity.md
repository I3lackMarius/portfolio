# P09 — Productivity

## Scope and checkpoints

P09 extends the existing application under `backend/life/productivity`,
`api/life/v1/productivity` and `src/life/productivity`; it does not change
the public portfolio. The local branch is `life2/p09-productivity`, based on
accepted P08 checkpoint `287baed`. P09A `c449697` implements tasks,
subtasks, filtering, recurrence and occurrences; P09B `4aba9e6` adds
projects, milestones and goals; P09C `c713cf6` adds planning, manual time,
timezones, DST and capacity. P09D adds descriptive analytics, deterministic
insights and private Overview widgets. The P09D commit is the final local
branch commit; no push, merge or deployment is included.

Detailed schemas, states, APIs, formulas, authorization and limitations are
in [P09A](./P09A-task-management.md), [P09B](./P09B-projects-goals.md),
[P09C](./P09C-planning-time.md) and
[P09D](./P09D-productivity-insights.md).

## Local synthetic inspection

Use Node 26 and an available local MongoDB Memory Server binary. From the
repository root in PowerShell:

```powershell
node --version
$secret = Read-Host 'Temporary synthetic password, at least 12 characters' -AsSecureString
$start = [System.Diagnostics.ProcessStartInfo]::new()
$start.FileName = (Get-Command node).Source
$start.WorkingDirectory = (Get-Location).Path
$start.UseShellExecute = $false
$start.ArgumentList.Add('backend\scripts\startLifeP09BrowserHarness.js')
$start.Environment.Clear()
foreach ($name in @('SystemRoot','TEMP','TMP','LOCALAPPDATA','USERPROFILE','ProgramData')) {
  $value = [Environment]::GetEnvironmentVariable($name)
  if ($value) { $start.Environment[$name] = $value }
}
$start.Environment['PATH'] = "$env:SystemRoot\System32"
$start.Environment['P09_TEST_PASSWORD'] = [System.Net.NetworkCredential]::new('', $secret).Password
Remove-Variable secret
$process = [System.Diagnostics.Process]::Start($start)
$process.WaitForExit()
```

Open `http://127.0.0.1:5173/login` while that terminal remains open. Use the
temporary synthetic password entered above with one of:

- `productivity-owner@example.test`: shared Productivity workspace and a
  workspace without the entitlement.
- `productivity-member@example.test`: another member of the shared workspace,
  with separate private records.
- `productivity-only@example.test`: Productivity-only personal workspace.
- `productivity-other@example.test`: separate personal workspace.

Select the desired workspace, create a task, set dates and priority, add a
subtask, create a project and goal, and use Planning to add a block and manual
time. Open Statistics and then Overview; check the two widgets. Switch to the
workspace without Productivity and sign in as the member to check isolation.
Stop the terminal with Ctrl+C. The database is ephemeral: these accounts,
credentials and records are not production access and do not persist.
Never use a real password or production data in this harness. Start only when
ports 5001 and 5173 are free; do not stop another user's process to free them.

The optional automated browser runner is `npm run test:p09-browser`. It
requires `P09_TEST_PASSWORD`, Chrome and a local `playwright-core` installation
identified by `P05B_PLAYWRIGHT_CORE_DIR`. It starts and stops the isolated
harness. Use a sanitized process environment and unoccupied local ports 5001
and 5173.

## Verification and outstanding limits

The actual P08 baseline was 264 passing tests under Node 24.5.0; P09A–C
subsequently passed 273, 279 and 284 tests under Node 26.13.1. The P09D
full suite passed **288/288**, with no failures, cancellations or skips, on
Node 26.13.1. Its numerical scenario and authorization checks use application
APIs and synthetic records. Targeted ESLint and an isolated Vite production
build passed. The build contained 69 files, including 1,677,108 JavaScript
bytes and 95,667 CSS bytes; Productivity remains a separate lazy chunk.
Targeted searches found no Design Lab, P09 preview fixture or synthetic
account markers in the JavaScript. The generated P09 screenshots are
synthetic and are stored under `screenshots/` with the `p09-` prefix.

The browser matrix covers the seven requested views at ten sizes in both
themes using automated horizontal-overflow measurements. It is not a
comprehensive manual accessibility audit or proof that every form, modal and
mutation has been visually exercised at every size. The earlier smoke checks
also did not verify restoration of cancelled planning records in the browser;
API tests cover cancellation and restoration. Recurrence, project, planning,
analytics and privacy tests do not introduce automated links to Journal,
Health or Finance. Warnings about Browserslist data, third-party `eval` and a
large pre-existing JavaScript chunk remain.

Local Ollama delegation was not used. No real environment file, production
database, secret, external service configuration or real account was used.
A prior terminal transcript exposed a password and a fragment of a database
connection credential; the owner must assess and rotate them through the
appropriate services. No rotation or revocation has been performed here.

P09 remains on its milestone branch for Product Owner review; P10 and
integration into `develop/life2` are not started.
