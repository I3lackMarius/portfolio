# P07B — Net worth, assets and liabilities

## Status

P07B is implemented on `life2/p07-finance-advanced`. It adds tenant-scoped
assets and liabilities, dated user-entered valuations, historical lookups, and
per-currency net-worth totals. It does not fetch market prices, connect to
financial providers, or convert currencies.

## Data and API

The Finance API stores asset/liability descriptions separately from immutable
valuation history. Asset values and liability balances are integer minor units;
decimal input is parsed with the existing currency precision rules. Duplicate
valuations for the same item and date are rejected, future-dated valuations are
not accepted, and writes require an entitled workspace owner. Reads remain
available to workspace members. All records and audit entries are tenant
scoped, and create/valuation operations use idempotency keys and MongoDB
transactions.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET / POST | `/api/life/v1/finance/assets` | List assets with history or create an asset and its initial value |
| PATCH | `/api/life/v1/finance/assets/:assetId` | Rename, archive, or restore an asset |
| POST | `/api/life/v1/finance/assets/:assetId/valuations` | Add a dated asset valuation |
| GET / POST | `/api/life/v1/finance/liabilities` | List liabilities with history or create a liability and its initial balance |
| PATCH | `/api/life/v1/finance/liabilities/:liabilityId` | Rename, archive, or restore a liability |
| POST | `/api/life/v1/finance/liabilities/:liabilityId/valuations` | Add a dated liability balance |
| GET | `/api/life/v1/finance/net-worth?asOf=YYYY-MM-DD` | Aggregate account balances, assets, and liabilities |

`GET /assets` and `GET /liabilities` accept optional `asOf` and
`includeArchived=true`. Each item reports the latest valuation on or before
`asOf` and its available history. Net worth also accounts for archive dates:
archived items are included in snapshots before they were archived. Account
balances come from the ledger and use the same snapshot date.

The net-worth response has one row per currency and never combines currencies.
`knownNetWorthMinor` is the known subtotal. A row is marked `partial` when one
or more account balances cannot be calculated (for example, an account has no
opening balance); the unavailable amount is not silently treated as a known
zero. Assets and liabilities created with a first valuation after the requested
snapshot date do not contribute to that historical snapshot.

## React UI

The Finance `Net worth` tab is available to Finance members. Owners can add
assets and liabilities, add later valuations, review valuation history, and
archive or restore records. The view supports a selected snapshot date and
shows each currency independently. It uses live API data and has explicit
loading/error states; no demonstration values are used.

The balance-sheet layout was exercised in Chrome at 320, 390, 768, and 1280 px
widths with no horizontal document overflow. The existing Finance responsive
matrix also passed at ten viewport sizes in both Light and Dark themes.

## Verification

- Full Node test suite under Node.js 26.13.1: **230 passed, 0 failed, 0 skipped**.
- Finance Express/MongoDB integration suite: **11 passed, 0 failed**. The P07B
  scenario covers exact per-currency totals, historical valuations, archived
  accounts and assets, partial balances, member read access, owner-only writes,
  entitlement/membership denial, idempotent creation, duplicate dates, and
  future-date rejection.
- Isolated Chrome E2E against Express and ephemeral MongoDB: **16 checkpoints
  passed**. It creates an asset and liability in the UI, adds a dated valuation,
  checks the valuation history, and exercises the existing Finance flows.
- Responsive shell checks: **20 measurements** (10 viewports × 2 themes), plus
  Net Worth checks at 320, 390, 768, and 1280 px. No horizontal overflow,
  browser JavaScript errors, failed requests, or unexpected HTTP errors were
  reported. Expected unauthenticated 401 probes and browser-cancelled
  navigation/image requests were observed.
- Targeted ESLint passed for the new UI, API client, services, models,
  repositories, routes, controller, integration tests, and browser runner.
  `FinancePage.jsx` still has its pre-existing PropTypes diagnostics.
- Production build passed with Node.js 26.13.1 using an empty temporary Vite
  environment directory and a temporary output directory. The production JS
  bundle did not include the Design Lab. Existing non-fatal warnings remain:
  stale Browserslist data, `eval` in `three-stdlib/libs/lottie.js`, and a JS
  bundle over Vite's 500 kB advisory threshold.
- Browser screenshots produced by the reused regression harness were directed
  to a temporary directory and are not committed as P07B screenshots.

## Reproducing the browser test

The harness seeds only synthetic users, workspaces, public content, and an
ephemeral MongoDB replica set. It clears database and credential environment
variables before starting Express, uses installed Chrome with isolated
Playwright contexts, and shuts down the API, Vite, MongoDB, and browser in its
`finally` cleanup.

In PowerShell, from the repository root, set a disposable synthetic password
and point Playwright Core at the existing isolated package:

```powershell
$env:P05B_TEST_PASSWORD = 'Synthetic-Finance-Test-Password-2026'
$env:P05B_PLAYWRIGHT_CORE_DIR = "$env:TEMP\life2-p06c-playwright"
$env:P05B_SCREENSHOT_DIR = "$env:TEMP\life2-p07b-screenshots"
& "$env:TEMP\life2-node-v26.13.1\node-v26.13.1-win-x64\node.exe" backend/scripts/testLifeP05BBrowser.js
```

No production credentials, `.env` values, or production database were used.

## Limitations

Valuations are entered by the user and are not independently verified. There is
no market-data feed, appraisal workflow, exchange-rate conversion, or automatic
valuation schedule. Investment portfolios and operations belong to P07C.
