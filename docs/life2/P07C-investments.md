# P07C — Investments

## Status

P07C is implemented on `life2/p07-finance-advanced`. It adds tenant-scoped
investment portfolios, append-only operations, dated user-entered security
valuations, a Finance Investments tab, and investment cash/securities in net
worth. It does not retrieve market prices, provide investment advice, calculate
tax lots, or convert currencies.

## Domain and persistence

Investment quantities are stored as integer atoms at a fixed scale of
`10^8`; no floating-point arithmetic is used for quantity accumulation. Unit
prices, fees, gross trade values, cash movements, and contribution totals are
integer currency minor units. Trade gross is rounded half-up to the nearest
minor unit. The domain prevents negative cash and short positions, including
when a new/backdated operation is inserted into the existing operation
timeline.

Operations and valuations are immutable. Repeated create requests use
idempotency keys, and portfolio revision updates serialize concurrent writes
inside MongoDB transactions. Audit entries are written in the same transaction.
All records are tenant-scoped. Workspace members can read; only workspace
owners can write. A global administrator without an active Finance workspace
membership does not gain access.

The latest valuation is used only when it is on or after the latest trade date.
If open positions have no current valuation, their value is reported as
unavailable and the net-worth currency subtotal is marked `partial`. A
portfolio with no open positions has zero securities value; its cash remains
available. Currencies are never combined or converted.

## API

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET / POST | `/api/life/v1/finance/investments` | List portfolio summaries or create a portfolio |
| PATCH | `/api/life/v1/finance/investments/:portfolioId` | Rename, archive, or restore a portfolio |
| GET / POST | `/api/life/v1/finance/investments/:portfolioId/operations` | Read a cursor-paginated operation history or append an operation |
| POST | `/api/life/v1/finance/investments/:portfolioId/valuations` | Add a dated total securities valuation |

Supported cash operations are contribution, withdrawal, dividend, and fee.
Trades support buy and sell with symbol, instrument name, quantity, unit price,
and optional fees. Future operation dates and valuations are rejected. Only one
valuation per portfolio and date is accepted. A valuation after a trade is
required before open securities are treated as valued again.

The net-worth endpoint includes investment cash and valued securities as
separate fields, without duplicating investment balances in bank accounts.

## React UI

The Finance `Investments` tab provides live portfolio selection, portfolio
creation, owner-only archive/restore, operation entry, manual security
valuation, current cash/value summaries, open positions, and operation history.
The UI shows explicit empty, loading, and error states and does not display
sample financial data. The `Net worth` tab now shows investment cash and
securities separately by currency.

## Verification

- Full Node.js 26.13.1 test suite: **235 passed, 0 failed, 0 skipped**.
- Finance Express/MongoDB integration: **12 passed, 0 failed**. The P07C
  scenario covers exact quantity and trade arithmetic, idempotency, overspend
  and uncovered-sale rejection, pagination, stale valuations, owner/member
  permissions, tenant isolation, duplicate valuation dates, audit entries, and
  net-worth integration.
- Investment domain and Finance formatting tests: **6 passed, 0 failed**.
- Isolated Chrome E2E against Express and ephemeral MongoDB: **18 checkpoints
  passed**. It creates a portfolio, records a contribution and trade, adds a
  valuation, checks totals and positions, and confirms that portfolio cash and
  securities appear in net worth. The owner, member, no-membership, public
  portfolio, logout, and Design Lab regression checks also passed.
- Responsive matrix: **20 measurements** (10 viewports × 2 themes), plus the
  shell's dynamic resize and drawer checks. Document width matched viewport
  width at all measured sizes; no horizontal overflow, failed browser requests,
  unexpected HTTP errors, or unhandled JavaScript errors were reported.
  The Investments panel was also checked at 320, 390, 768, and 1280 px.
  Two image/navigation requests were cancelled during normal route changes, and
  console 401 messages came from intentional unauthenticated probes.
- Targeted ESLint passed for the new investment UI, APIs, backend, integration
  tests, and browser runner. `FinancePage.jsx` still reports its pre-existing
  PropTypes errors (53 errors) and four Hook dependency warnings in legacy
  sections; no new diagnostic was reported in the investment component.
- Production build passed with Node.js 26.13.1 and Vite 4.5.9, using an
  isolated config with environment-file loading disabled and a temporary
  output directory. `Design Lab`, `DesignLab`, and `design-lab` markers were
  absent from production JavaScript.
- Existing non-fatal build warnings remain: stale Browserslist data, `eval` in
  `three-stdlib/libs/lottie.js`, and a JavaScript chunk above Vite's 500 kB
  advisory threshold.
- `.env` remains ignored and untracked. Tests and build used synthetic data and
  an ephemeral MongoDB replica set; no production credentials or database were
  used.

The browser regression reused `backend/scripts/testLifeP05BBrowser.js`.
Screenshots from the existing responsive regression set were written to a
temporary directory and were not committed; they are not investment-tab
screenshots.

## Reproducing the browser test

From the repository root in PowerShell, use a temporary synthetic password and
the already-installed isolated Playwright Core and Node.js 26 runtime:

```powershell
$env:P05B_TEST_PASSWORD = 'Synthetic-P07C-Finance-2026'
$env:P05B_PLAYWRIGHT_CORE_DIR = "$env:TEMP\life2-p06c-playwright"
$env:P05B_SCREENSHOT_DIR = "$env:TEMP\life2-p07c-screenshots"
& "$env:TEMP\life2-node-v26.13.1\node-v26.13.1-win-x64\node.exe" backend/scripts/testLifeP05BBrowser.js
```

The script starts and cleans up its own synthetic Express server, ephemeral
MongoDB replica set, Vite server, isolated Chrome context, and temporary
environment directory. It prints the actual app URL (`http://127.0.0.1:5173`)
and API URL (`http://127.0.0.1:5001`); the harness stops both servers when the
test finishes.

## Limitations

Prices and valuations are manually entered, not verified market data.
Multi-currency aggregation, external brokerage integration, realized/unrealized
cost basis, tax-lot accounting, and automatic price refresh are out of scope.
P07D financial analytics and its remaining limitations are documented in
[P07D-financial-intelligence.md](./P07D-financial-intelligence.md).
