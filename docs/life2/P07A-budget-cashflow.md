# P07A — Budget and Cash Flow

## Status and scope

P07A adds ledger-backed monthly budgets, recurring plans, cash-flow forecasts,
and virtual savings goals to the Finance workspace. The canonical Finance
transaction ledger remains authoritative for recorded activity. Forecasts and
savings-goal contributions do not create or alter ledger transactions.

The work is on `life2/p07-finance-advanced`, based on the integrated P06C
checkpoint. No push, merge, or deployment was performed.

## Implementation

- `backend/life/finance/domain/budgetPlanning.js` handles month boundaries,
  anchored recurring dates, and budget usage in integer minor units.
- `backend/life/finance/domain/cashflow.js` aggregates actual and forecast
  values by currency. Transfers remain separate from consumption; transfer
  fees remain expenses; reversals reduce the corresponding cash-flow totals.
- Tenant-scoped Mongoose models persist budgets, recurring plans and occurrence
  decisions, savings goals, and virtual contributions. Unique indexes protect
  active monthly budgets, occurrence identity, transaction links, and
  idempotency keys.
- Finance services validate owner writes, tenant-owned accounts and categories,
  request idempotency, and audit changes. Occurrence updates and audit entries
  are committed in the same MongoDB transaction.
- Express routes and explicit Vercel adapters expose:
  - `GET/POST /api/life/v1/finance/budgets`
  - `PATCH /api/life/v1/finance/budgets/:budgetId`
  - `POST /api/life/v1/finance/budgets/:budgetId/copy`
  - `GET /api/life/v1/finance/cashflow`
  - `GET/POST /api/life/v1/finance/recurring`
  - `PATCH /api/life/v1/finance/recurring/:planId`
  - `POST /api/life/v1/finance/recurring/:planId/occurrences/:date/record`
  - `POST /api/life/v1/finance/recurring/:planId/occurrences/:date/skip`
  - `GET/POST /api/life/v1/finance/savings-goals`
  - `PATCH /api/life/v1/finance/savings-goals/:goalId`
  - `POST /api/life/v1/finance/savings-goals/:goalId/contributions`
- The authenticated Finance page has a responsive Planning tab for budgets,
  actual/forecast cash flow, recurring occurrences, and savings goals. It
  renders data returned by the API and shows explicit loading and error states;
  it does not display demonstration financial data.
- Workspace members can read planning data. Mutations remain owner-only and
  continue to require the existing Finance entitlement and active membership.
  Administrator status does not bypass membership.

Budget consumption includes booked and reversed classified expenses for the
selected period and currency, including signed reversals; pending entries,
unclassified movements, and transfer principal are not counted as spending.
Recurring entries are forecasts until linked to a matching, already-booked
ledger movement or explicitly skipped. Savings contributions are virtual,
must not be future-dated, and cannot complete a goal before the recorded
contributions reach its target.

## Verification

Validation used Node.js **26.13.1**:

- Full `npm test`: **229 passed, 0 failed, 0 skipped**. This includes the
  Express/MongoDB replica-set Finance integration tests and P07 API coverage for
  tenant access, owner/member authorization, idempotency, budget consumption,
  occurrence linking, cash-flow totals, and virtual contributions.
- Production build with an empty temporary Vite environment directory:
  passed. The generated output was directed to a temporary directory.
- ESLint on all new P07 modules, adapters, tests, and `FinancePlanningPanel.jsx`:
  passed.
- Direct ESLint on `FinancePage.jsx` continues to report its pre-existing
  inline-component issues: 53 `react/prop-types` errors and 4
  `react-hooks/exhaustive-deps` warnings. The same findings were verified on
  the committed baseline; this milestone adds no new findings there.
- `git diff --check`: passed.
- `.env` is ignored and not tracked.

The build continues to report pre-existing dependency warnings: stale
`caniuse-lite` data, `eval` usage in `three-stdlib/libs/lottie.js`, and a
minified JavaScript chunk above 500 kB (1,494.69 kB; 429.22 kB gzip).

At the P07A checkpoint, no P07 browser E2E run or screenshots had been
produced. P07D later exercised the integrated Finance area in Chrome; the
Planning tab itself was not a dedicated target of that P07D walkthrough.

## Reproduction

From the repository root with Node.js 26 and dependencies installed:

```powershell
node --import ./backend/testEnv.js --test
```

For a build that cannot read the repository's `.env`, use an empty temporary
environment directory and a temporary output directory:

```powershell
$env:P07_ENV_DIR = Join-Path $env:TEMP "life2-p07a-empty-env"
$env:P07_OUT_DIR = Join-Path $env:TEMP "life2-p07a-build"
New-Item -ItemType Directory -Path $env:P07_ENV_DIR -Force | Out-Null
node --input-type=module -e "import react from '@vitejs/plugin-react'; import { build } from 'vite'; await build({ configFile: false, root: process.cwd(), plugins: [react()], envDir: process.env.P07_ENV_DIR, build: { outDir: process.env.P07_OUT_DIR } });"
```

The verification used a portable Node.js 26.13.1 runtime in the system
temporary directory because that version was not installed in the existing
Node version manager. No runtime or dependency change was added to the
repository.

## Limitations

- The Planning tab was not separately walked through in the P07D browser test;
  its P07A API and UI verification remains as recorded above.
- Budgets and recurring plans are available only in the selected workspace and
  currency; there is no cross-currency conversion.
- Recurring occurrences link to existing ledger entries; this milestone does
  not automatically create ledger transactions.
- P07D financial analytics are documented in
  [P07D-financial-intelligence.md](./P07D-financial-intelligence.md).
