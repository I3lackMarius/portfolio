# P05C — Generic Finance statement import

## Status and scope

P05C implements generic CSV and XLSX statement import on
`life2/p05c-bank-import`, building on the P05B ledger. It provides explicit
file-column mapping, preview, exact duplicate detection, candidate review, and
explicit confirmation into the Finance ledger. It does not connect to bank
providers, authenticate with financial institutions, or infer a bank-specific
format.

The original file is not retained. Parsed staging rows and batch metadata are
tenant-scoped and expire; the user reviews and confirms entries before ledger
creation. Ambiguous matches are presented for an explicit decision rather
than silently merged or discarded.

## Import flow

The protected API is mounted at `/api/life/v1/finance/imports`. The React
Import view supports file upload, worksheet selection where applicable,
explicit date/amount/description/account/category mapping, preview, candidate
decisions, and confirmation. Review shows batches and rows awaiting a
decision.

CSV parsing supports UTF-8/BOM and comma, semicolon, or tab delimiters, with
bounded file, row, column, cell, and quoting validation. XLSX parsing checks
the ZIP archive, CRC, decompression limits, formulas, and macros before
processing a selected worksheet. Normalization requires explicit date and
amount interpretations; amounts use integer minor units, not floating-point
arithmetic.

Exact source-row fingerprints prevent repeated imports from creating duplicate
ledger events. Similar transactions are candidates only; the user must decide
whether to import or skip them. Confirmation writes at most 100 ledger entries
per request in a MongoDB transaction. A failed write rolls back the ledger,
account revision, and audit changes together. Requests and persisted imports
are scoped to the server-resolved tenant.

## Browser and responsive validation

The isolated Chrome run used the existing P05B browser harness, real Express,
an ephemeral MongoDB replica set, and synthetic accounts/workspaces. It
started Chrome with Playwright Core and a separate browser context per
scenario, not the user's Chrome profile. The harness shut down after the run.

All **15 E2E checkpoints passed**, including public portfolio rendering,
Finance authorization, account and transaction regression flows, CSV upload
and mapping, preview, confirmation, candidate review, theme persistence,
nested-route refresh, workspace changes, responsive resizing, mobile
navigation, logout revocation, and development-only Design Lab access.

Chrome measured 10 viewports in both Light and Dark themes. In all **20
measurements**, the document and shell widths matched `window.innerWidth`;
there was no horizontal overflow. Navigation used a drawer at 320–430 px, a
76 px compact sidebar at 768–1024 px, and a 220 px desktop sidebar at 1280 px
and wider. Dynamic resizing changed navigation mode correctly. No uncaught
page errors, failed requests, or unexpected HTTP errors were recorded.
Unauthenticated session checks returned expected 401 responses, and a small
number of in-flight image/context requests were cancelled during navigation.

| Viewport | Shell | Sidebar | Content | Navigation |
| --- | ---: | ---: | ---: | --- |
| 320 × 568 | 320 | 0 | 320 | Drawer |
| 390 × 844 | 390 | 0 | 390 | Drawer |
| 430 × 932 | 430 | 0 | 430 | Drawer |
| 768 × 1024 | 768 | 76 | 692 | Compact |
| 820 × 1180 | 820 | 76 | 744 | Compact |
| 1024 × 768 | 1024 | 76 | 948 | Compact |
| 1280 × 720 | 1280 | 220 | 1060 | Desktop |
| 1440 × 900 | 1440 | 220 | 1220 | Desktop |
| 1920 × 1080 | 1920 | 220 | 1700 | Desktop |
| 2560 × 1440 | 2560 | 220 | 2340 | Desktop |

The values and navigation modes were identical in both themes. Browser
diagnostics included expected unauthenticated 401 console messages; these were
not application exceptions or unexpected HTTP errors.

The import-flow screenshot is
`docs/life2/screenshots/p05c-finance-import-preview.png`. The browser rerun
also refreshed the six P05B Finance screenshots in the same directory. The
screens show the implemented Finance UI and import wizard, not the
Overview-centric approved Life2.0 prototype. The Finance-specific content and
layout therefore differ from that reference; pixel-perfect parity is not
claimed.

## Verification

- Full Node test suite on Node.js 26.13.1: **176 passed, 0 failed, 0 skipped**.
  This includes CSV/XLSX parser and normalizer cases, import staging and
  confirmation integration tests, duplicate/candidate handling, rollback,
  tenant authorization, and prior Finance regressions.
- All five explicit Finance import Vercel adapters loaded successfully.
- Isolated Chrome E2E: **15 checkpoints passed**; **20 responsive
  measurements** (10 viewports × 2 themes).
- Production Vite build on Node.js 26.13.1: passed using an empty Vite
  environment directory.
- Targeted ESLint on changed and new P05C files: **0 errors** when the
  repository's pre-existing `react/prop-types` findings in
  `FinancePage.jsx` are excluded. Four existing React hook dependency warnings
  remain in that file; they are outside the changed lines.
- `.env` is ignored and not tracked; `git diff --check` passed.
- The production bundle was checked for the development-only Design Lab route
  and component.

The production build emitted the existing advisory warnings for old
`caniuse-lite` data, `eval` in `three-stdlib/libs/lottie.js`, and a JavaScript
chunk larger than 500 kB. They were not changed as part of P05C.

No OpenCode/Ollama delegation was used: the browser selector and navigation
issues were corrected and validated directly without delegating repository
access.

## Reproducible browser validation

Use Node.js 26, installed Chrome, and a temporary synthetic password of at
least 12 characters. Install Playwright Core outside the repository if it is
not already available in the temporary tools directory:

```powershell
$tools = Join-Path $env:TEMP 'life2-p05c-tools'
npm install --prefix $tools playwright-core
$env:P05B_PLAYWRIGHT_CORE_DIR = $tools
$env:P05B_TEST_PASSWORD = '<temporary-synthetic-password>'
npm run test:p05c-browser
Remove-Item Env:P05B_TEST_PASSWORD
Remove-Item Env:P05B_PLAYWRIGHT_CORE_DIR
```

The suite launches and cleans up its own synthetic harness. To open the
development app manually instead, run `npm run dev:p05b-browser` with
`P05B_TEST_PASSWORD` set, then visit `http://127.0.0.1:5173`. Sign in as
`finance-owner@example.test` (owner),
`finance-member@example.test` (read-only member), or
`admin-no-workspace@example.test` (no membership), using only the synthetic
password. The API is at `http://127.0.0.1:5001`; it uses ephemeral data and
does not read the repository `.env`.

## Boundaries

P05C does not connect to a bank, automatically match provider-specific
identifiers, or retain original statement files. Similarity matches require
manual review, and imports can be confirmed in batches of at most 100 rows.
MongoDB transactions require a replica set, provided by the ephemeral browser
harness for local verification. This milestone is local to
`life2/p05c-bank-import`; it is not pushed, merged, or deployed.
