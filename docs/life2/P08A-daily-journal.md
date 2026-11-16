# P08A — Daily Journal foundation

## Status

P08A is implemented on `life2/p08-journal`. Journal is available only in
workspaces with an active Journal entitlement. The module remains private to
the signed-in user inside that workspace; owners and members do not see one
another's entries.

This checkpoint does not complete P08B–P08D. Habit definitions and reporting
are intentionally left to those phases.

## Delivered

- Daily entries with explicit `draft` and `completed` states.
- Full editor and guided reflection modes, mood selection, wellbeing measures,
  story prompts, health notes, and free-form notes.
- Date-keyed calendar, recent history, and private text search.
- Per-user IANA timezone settings. The default is `Europe/Rome`; each saved
  entry retains the timezone used when it was written.
- Reads do not create an empty entry or profile. A new entry is created only
  by an explicit save.
- Optimistic version checks prevent stale edits from replacing newer content.
- Explicit complete/reopen actions also require the current version.

## Privacy and API

The Journal API is mounted at `/api/life/v1/journal`. Every handler first
checks the authenticated session, active tenant membership, and Journal
entitlement. Repositories constrain reads and writes by both `tenantId` and
the authenticated `userId`; neither identity can be supplied in the request
body. Responses use `Cache-Control: no-store`, request logs contain only the
path, and error responses do not include journal text.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/entries` | Paginated entry metadata |
| GET / PUT / PATCH | `/entries/:journalDate` | Read, create, or versioned update |
| POST | `/entries/:journalDate/complete` | Mark an entry completed |
| POST | `/entries/:journalDate/reopen` | Reopen a completed entry |
| GET | `/calendar?month=YYYY-MM` | Saved dates and completion state |
| GET | `/search?q=...` | Search the current user's own reflections |
| GET / PATCH | `/settings` | Read or version the user's timezone |

The database has a unique `(tenantId, userId, journalDate)` index. Journal
date keys are validated as actual calendar dates, independently of UTC, and
timezone values are checked by the IANA timezone database.

## Verification

Focused synthetic tests cover date and timezone boundaries, leap-month ranges,
input validation, empty reads, user isolation within one shared workspace,
optimistic conflicts, completion, search, calendar, CSRF, workspace membership,
and timezone versioning.

```powershell
node --test backend/life/journal/domain/journal.test.js backend/life/journal/journal.integration.test.js
```

The Life context integration test was also updated to verify that Journal is
implemented but remains unavailable without an entitlement. The production
bundle compiled with the repository's real `vite.config.js`, an explicitly
empty environment directory, and an isolated output directory.

## Follow-on work

- **P08B:** user-managed habit definitions, ordering, daily values, and
  completion UX.
- **P08C:** period statistics, wellbeing trends, and user-configurable goals.
- **P08D:** private Overview integration, complete responsive/browser
  verification, screenshots, and final acceptance report.
