# P05B — Finance ledger

## Status and scope

P05B is implemented on `life2/p05b-finance-ledger` and is ready for Product
Owner validation. This milestone activates Finance for entitled workspaces and
adds tenant-protected account, category, transaction, transfer, and summary
flows. It does not connect to banks, import statements, create provider links,
or deploy the application.

The implementation builds on the P05A domain rules. Every ledger amount is an
integer number of currency minor units; decimal inputs are parsed exactly.
Currencies are never combined into a single total. No balance is inferred when
an account has no explicit opening balance.

## Backend

Finance persistence and services live under `backend/life/finance/`. Mongoose
models and repositories scope resources by the tenant resolved by Platform
Core. Services validate account, category, currency, role, and ledger
relationships before writing. Audit records are tenant-scoped.

The protected API is mounted at `/api/life/v1/finance`:

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET / POST | `/accounts` | List or create accounts |
| GET / PATCH | `/accounts/:accountId` | Read or update/archive an account |
| GET / POST | `/categories` | List or create categories |
| PATCH | `/categories/:categoryId` | Update/archive a category |
| GET / POST | `/transactions` | List or record manual ledger entries |
| POST | `/transactions/:transactionId/reverse` | Add a linked reversal |
| POST | `/transactions/:transactionId/correct` | Reverse and replace an entry |
| GET / POST | `/transfers` | List or create a paired transfer |
| POST | `/transfers/:transferId/reverse` | Reverse a transfer and its legs |
| GET | `/summary` | Return per-currency balances and cashflow |

Requests use the existing authenticated session and `tenantId` workspace
selector. Membership and Finance entitlement are checked server-side; the body
cannot choose a tenant. Owners may write; valid workspace members are
read-only. A global administrator without membership receives no Finance
access. Mutations use `Idempotency-Key`; transfers, corrections, reversals,
ledger legs, and audit writes use MongoDB transactions.

Same-currency transfers must reconcile exactly. Cross-currency transfers keep
the user-entered debit and credit in their respective currencies without
inventing an exchange rate. A separate fee is a negative expense in the source
currency. Corrections and reversals preserve the original ledger event and add
linked records.

The runtime API reports balances as unavailable until an opening balance is
explicitly entered. Summary balances and cashflow remain separated by
currency. No bank provider or statement import is implemented; the Review and
Import views state this limitation.

## React Finance and Overview

`src/life/finance/FinancePage.jsx` provides Finance overview, movements,
accounts, review, and import views. Owners can create/archive/restore accounts
and categories, record income and expenses, create transfers, correct entries,
and reverse entries. Member controls are read-only. Forms generate secure
idempotency keys and show API errors rather than sample values.

The Overview Finance widgets load the current workspace summary from the live
API. Stale workspace requests are discarded. Each balance and movement
preserves its currency; unavailable and error states do not fall back to
demonstration data.

The Design Lab remains authenticated and available in development. Its route
is removed from the production build.

## Browser and responsive validation

The browser harness runs the real Express app against a temporary MongoDB
replica set and seeds only synthetic users, workspaces, and public locale
content. It clears database and credential environment variables before
starting Express, and starts Vite with an empty environment directory. The
E2E runner launches installed Chrome through isolated Playwright Core contexts;
it does not reuse the personal browser profile. The test runner shuts down
Vite, Express, MongoDB, and Chrome after success or failure.

Fourteen browser checkpoints passed, including public-portfolio styles,
authenticated Finance access, account creation/archive/restore, category and
movement creation, live Overview data, transfers, correction, reversal,
read-only membership, denied entitlement/workspace access, theme persistence,
logout revocation, and the development-only Design Lab.

The responsive matrix was measured in Chrome in both themes. Every viewport
had `documentElement.scrollWidth === window.innerWidth`; the shell occupied
the viewport width. Navigation used a drawer through 430 px, a 76 px compact
sidebar at 768–1024 px, and a 220 px desktop sidebar from 1280 px.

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

The same values and navigation modes were observed in Light and Dark. Resizing
an open session from mobile to desktop recalculated navigation correctly.
There were no uncaught browser JavaScript errors, failed network requests, or
unexpected HTTP errors. Navigation interrupted some pending public-image and
workspace-context requests (`net::ERR_ABORTED`); unauthenticated session checks
returned expected 401 responses.

Captured screenshots:

- `docs/life2/screenshots/p05b-finance-1920-light.png`
- `docs/life2/screenshots/p05b-finance-1280-dark.png`
- `docs/life2/screenshots/p05b-finance-820-light.png`
- `docs/life2/screenshots/p05b-finance-390-light.png`
- `docs/life2/screenshots/p05b-finance-390-dark-drawer.png`
- `docs/life2/screenshots/p05b-finance-1920-user-menu.png`

The screenshots were visually compared with the approved
`docs/design/reference/life2-v04-1920-light.png` and
`life2-v04-1280-dark.png`. The private shell retains the approved full-width
layout and violet/teal theme character, and both themes render correctly. The
Finance ledger intentionally has different content and composition from the
Overview prototype: it uses Finance-specific tabs, balances, cashflow, and
ledger lists rather than the prototype's calendar, habits, and demo card. The
balance card uses the Finance module accent. These screenshots are not claimed
to be pixel-perfect copies of the Overview mockup.

## Verification

- Full Node test suite: **164 passed, 0 failed, 0 skipped**.
- Finance integration, formatting, and Overview targeted tests: **11 passed**.
- Isolated Chrome E2E: **14 checkpoints passed**; **20 responsive measurements**
  (10 viewports × 2 themes).
- Targeted ESLint over Finance, Overview, and browser harness changes: passed.
- All 10 explicit Finance Vercel adapters imported successfully.
- Production build: passed with Node.js 26.13.1 and an empty Vite env directory.
- `.env` is ignored and not tracked; `git diff --check` passed.
- The production bundle excludes the Design Lab component and route.

The build emitted non-fatal warnings for stale `caniuse-lite` data, an `eval`
use in `three-stdlib/libs/lottie.js`, and a minified JavaScript chunk above
Vite's 500 kB advisory threshold. These warnings were not addressed in P05B.

No Ollama/OpenCode delegation was needed; the implementation and test
corrections were validated directly in the repository.

## Reproducible local browser setup

Use an ephemeral synthetic password of at least 12 characters. Do not use a
production password or real financial information.

To run the E2E suite and regenerate the screenshots in PowerShell:

```powershell
$env:P05B_TEST_PASSWORD = '<temporary-synthetic-password>'
$env:P05B_PLAYWRIGHT_CORE_DIR = Join-Path $env:TEMP 'life2-p03-tools'
npm run test:p05b-browser
Remove-Item Env:P05B_TEST_PASSWORD
Remove-Item Env:P05B_PLAYWRIGHT_CORE_DIR
```

To open the app manually, run:

```powershell
$env:P05B_TEST_PASSWORD = '<temporary-synthetic-password>'
npm run dev:p05b-browser
```

Open `http://127.0.0.1:5173` and sign in with
`finance-owner@example.test` (Finance owner),
`finance-member@example.test` (read-only member), or
`admin-no-workspace@example.test` (administrator without membership), all using
the temporary password chosen above. The app uses an ephemeral MongoDB replica
set and synthetic data; stop the harness with Ctrl+C. It does not read the
repository `.env` file.

## Remaining boundaries

Bank connections, statement imports, recurring transactions, budgets, exchange
rate records, provider synchronization, and production deployment are outside
P05B. Cross-currency transfers preserve entered amounts but do not calculate
conversion rates. The implementation is local to this milestone branch and
awaits Product Owner validation before integration into `develop/life2`.
