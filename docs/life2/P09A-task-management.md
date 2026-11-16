# P09A — Task management

## Status

P09A is a local, incremental task-management checkpoint on
`life2/p09-productivity`. It does not complete P09. Project-linked filters,
recurring occurrences in the planner, projects, goals, planning, time entries,
analytics and Overview integration remain for P09B–P09D.

## Data and authorization

- Tasks and materialized occurrence completions are scoped by the selected
  tenant and authenticated user. Workspace owners cannot read another
  member's tasks. Authentication, active membership, the Productivity
  entitlement and CSRF protection apply. Responses are `no-store`.
- A task has an Inbox/to-do/in-progress/blocked/completed/cancelled status,
  explicit priority, independent planned and due calendar dates, optional
  due time and IANA timezone, optional estimate, tags, notes and manual order.
  A timed due date requires both a date and timezone.
- Quick capture requires only a title. Task creation uses an idempotency key;
  reusing a key with different input is rejected. Updates and archive/restore
  use explicit versions. Completion sets `completedAt`; reopening clears the
  current timestamp while retaining a status event history. Archiving does
  not erase history.
- One subtask level is supported. A subtask cannot itself have subtasks or its
  own recurrence. Completing a parent does not complete its subtasks.
  Subtasks of recurring templates have their own status, independent of each
  dated occurrence.
- Lists are paginated and support status, priority, tag, text search, planned
  or due date ranges, date presence and manual/priority/planned/due/creation
  sorting. A single grouped query returns subtask progress for each page.

## Recurrence

Daily, weekly, monthly, quarterly and yearly rules use date-only keys. They
are generated only for a requested period of at most 367 days. A monthly day
past the end of a month is clamped to its last day without drifting later
occurrences; leap years and daylight-saving transitions do not shift dates.
An occurrence has the stable identity `taskId:date`; only explicit occurrence
changes are stored. Completion or reopening affects that date alone.
Repeating an identical immediately preceding versioned occurrence change is
idempotent; competing or stale changes return a conflict. The schedule itself
is immutable after creation; its active flag can be changed.

## API

All paths start with `/api/life/v1/productivity` and require `tenantId` in the
query string. The backend derives the user from the authenticated session.

| Method | Path | Purpose |
| --- | --- | --- |
| GET / POST | `/tasks` | Paginated list / idempotent creation |
| GET / PATCH | `/tasks/:taskId` | Read / versioned update |
| POST | `/tasks/:taskId/archive` | Versioned archive or restore |
| GET | `/tasks/:taskId/occurrences?from=...&to=...` | Generate bounded dated occurrences |
| PUT | `/tasks/:taskId/occurrences/:date` | Versioned completion/reopening |

Creation requires `Idempotency-Key`. Updates require the current `version`.
HTTP error responses intentionally do not echo private content.

## Validation and local inspection

The P08 baseline passed **264/264** on Node 24.5.0 with a sanitized process
environment. The P09A full suite passed **273/273** on Node 26.13.1 (zero
failed or skipped), including nine new domain/API tests. These cover private
users, tenant and entitlement isolation, CSRF, simultaneous updates,
idempotency, recurrence dates and an explicit Vercel adapter. Changed P09A
files passed targeted ESLint. Browser smoke testing used only an ephemeral
database and synthetic user: login, quick capture, edit, independent
dates/priority, subtask completion, recurrence completion and persistence
after reload were exercised. This smoke test is not the final P09 E2E matrix.

An isolated production build on Node 26.13.1 loaded the real `vite.config.js`
with an empty environment directory. It emitted 69 files: JavaScript
1,628,133 bytes and CSS 95,470 bytes. Productivity is a separate lazy-loaded
JavaScript chunk. Existing Browserslist, `three-stdlib` eval and large-chunk
warnings remain. Narrow checks for Design Lab and Overview Preview content
markers found none in the JavaScript; the full P09 bundle audit remains
pending.

The P09 harness reuses the P05B harness and adds synthetic Productivity users:

```powershell
$secret = Read-Host 'Temporary synthetic password, at least 12 characters' -AsSecureString
$env:P09_TEST_PASSWORD = [System.Net.NetworkCredential]::new('', $secret).Password
Remove-Variable secret
node .\backend\scripts\startLifeP09BrowserHarness.js
```

With the harness running, visit `http://127.0.0.1:5173/login` and sign in as
`productivity-only@example.test` using the temporary password entered above.
`productivity-owner@example.test` and `productivity-member@example.test`
share a synthetic workspace; the owner also has a workspace without the
entitlement. `productivity-other@example.test` has a separate workspace.
All data is discarded when the harness stops. This is not a production login.

Full P09 browser coverage, the 140-view responsive matrix, final production
build analysis and the integrated P09 scenario have not yet been performed.
