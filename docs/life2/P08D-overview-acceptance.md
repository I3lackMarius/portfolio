# P08D — Journal Overview integration and acceptance

## Status

P08D is implemented on `life2/p08-journal`. The P08A–P08D work remains local
to this branch and has not been merged, pushed, or deployed.

## Overview data contract

`GET /api/life/v1/journal/overview?tenantId=...&asOf=YYYY-MM-DD` returns the
authenticated user's active habits and numeric wellbeing measurements for
one Journal date. The existing session, workspace membership, Journal
entitlement, tenant/user scoping, and `Cache-Control: no-store` protections
apply. An omitted date resolves in the profile's IANA timezone; the response
includes that timezone so the Overview refreshes on the user's local day.

The projection contains only habit IDs/names/completion flags and numeric
sleep, water, steps, and movement values with their configured targets. It
does not return reflections, stories, mood, health notes, or additional notes.
Reads do not create profiles or entries. Overview aborts obsolete requests,
keys results by workspace and local date, and maps only allow-listed fields
into the existing Journal-entitled widgets.

## Corrections found by browser verification

- Moved the Journal search-result projection below its state initialization;
  mounting the page previously accessed `searchResults` in its temporal dead
  zone and left the route blank.
- Journal entry writes now send only writable domain fields, not server-owned
  IDs, status, timestamps, or date metadata rejected by API validation.
- Decimal sleep/water inputs use `step="any"` to remain editable when values
  accepted by the API do not align with the previous HTML step increments.
- The Overview widget adapter strips unknown/private fields and rejects
  malformed timezones and metric shapes.

## Browser and responsive verification

The test reuses the synthetic P05B harness, adds a Journal-only user/workspace,
and creates its profile/entry in the in-memory replica set. Vite loads the real
`vite.config.js` with an empty temporary `envDir`. No real `.env`, MongoDB,
banking, or identity credentials are read or used.

The browser flow verifies habit creation and daily check-in, saving and
completing an entry, statistics, reload persistence, Overview habit/goal data,
and removal of Journal data after switching to a workspace without Journal.
There are **40 measured responsive combinations**: 10 viewports in both themes
for Journal and 10 viewports in both themes for Overview. The matrix checks
320×568, 390×844, 430×932, 768×1024, 820×1180, 1024×768, 1280×720, 1440×900,
1920×1080, and 2560×1440, with dynamic resizing in both directions. All
checks passed with no horizontal document/section overflow or browser
JavaScript, network, or unexpected HTTP errors.

## Full-suite, lint, and production build results

- `npm test`: **264 passed, 0 failed, 0 skipped**.
- Focused Journal API and Overview adapter tests: **11 passed**.
- ESLint passed for the changed implementation and test files.
- The production build passed using the actual imported `vite.config.js`,
  including its configured plugins and options, with only `envDir` pointed at
  an empty temporary directory and output written to a temporary directory.
  The build emitted 67 files: JavaScript **1,608,604 bytes**, CSS
  **94,498 bytes**, combined **1,703,102 bytes**.
- Non-fatal build warnings reported outdated Browserslist data, `eval` in
  `three-stdlib`, and a JavaScript chunk larger than 500 kB.
- Validation ran with Node **24.5.0**. The project declares Node **26.x**;
  a Node 26 runtime was not installed in this environment, so this run does
  not certify the declared runtime.

Representative screenshots are stored without overwriting historical P05/P06
images:

- [Journal editor](./screenshots/p08a-journal.png)
- [Habit management](./screenshots/p08b-habits.png)
- [Wellbeing statistics](./screenshots/p08c-statistics.png)
- [Overview integration](./screenshots/p08d-overview.png)

## Verification commands

Focused API and adapter tests:

```powershell
$env:NODE_ENV = 'test'
node --test backend/life/journal/journal.integration.test.js src/life/overview/data/widgetData.test.js
```

Manual browser verification uses only a temporary synthetic password and
Playwright installation. If Playwright is not already available:

```powershell
$browserDeps = Join-Path $env:TEMP 'life2-p08-playwright'
npm install --prefix $browserDeps --no-audit --no-fund playwright-core
$env:P05B_PLAYWRIGHT_CORE_DIR = $browserDeps
$env:P08_TEST_PASSWORD = 'temporary synthetic password of at least 12 characters'
npm run test:p08-browser
```

Chrome defaults to
`C:\Program Files\Google\Chrome\Application\chrome.exe`; set
`P05B_CHROME_PATH` only if Chrome is installed elsewhere. The runner starts and
shuts down the synthetic API, database, and Vite harness itself.

## Checkpoints

- P08A — `ac0a9fa`
- P08B — `4ce760a`
- P08C — `d9835c1`
- P08D — this acceptance report and its accompanying implementation/test
  changes are delivered together in the final local commit.
