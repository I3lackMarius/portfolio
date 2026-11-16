# P07 — Finance Advanced

## Milestone status

P07A–P07D are implemented on `life2/p07-finance-advanced`. The work extends
the existing tenant-scoped Finance ledger; it does not introduce a second
transaction source. Recorded totals remain separate by currency, unavailable
values remain explicit, and hypothetical data does not mutate ledger records.

This is a local milestone only. No push, merge, deployment, or P08 work was
performed.

## Phase reports

- [P07A — Budget and Cash Flow](./P07A-budget-cashflow.md): budgets, recurring
  plans, occurrence decisions, cash-flow views, and virtual savings goals.
- [P07B — Net Worth, Assets and Liabilities](./P07B-net-worth.md): dated
  valuations, historical lookups, and per-currency net-worth totals.
- [P07C — Investments](./P07C-investments.md): investment portfolios,
  append-only operations, manual valuations, and net-worth integration.
- [P07D — Financial Intelligence and Reports](./P07D-financial-intelligence.md):
  analytics, KPIs, deterministic insights, explicit-input forecasts/scenarios,
  reports, and safe CSV export.

## Consolidated verification

Final validation used the Node.js 26.13.1 runtime and synthetic data:

- Full Node test suite: **241 passed, 0 failed, 0 skipped**.
- Express/MongoDB Finance integration tests run with an ephemeral replica set;
  no production database or credentials were used.
- Isolated browser E2E: **19 checkpoints passed**, including public portfolio,
  authentication, workspace/member access, Finance, forecasts/scenarios,
  report/export, logout revocation, and development-only Design Lab access.
- Responsive validation: **10 actual browser sizes × 2 themes = 20
  measurements**, with no horizontal overflow. Dynamic resizing, mobile drawer,
  and desktop user menu were exercised. Measurement output is stored in
  [p07d-responsive-measurements.json](./screenshots/p07d-responsive-measurements.json).
- Production build passed with a temporary empty Vite `envDir` and temporary
  output. The Design Lab route/component is excluded from production JavaScript;
  shared global CSS selectors remain.
- ESLint passed on new P07D code and changed backend/API modules. The existing
  direct lint of `FinancePage.jsx` still reports 53 PropTypes errors and 4 Hook
  dependency warnings in legacy inline components; see the phase reports.
- Existing non-fatal build warnings: stale `caniuse-lite` data, `eval` in
  `three-stdlib/libs/lottie.js`, and a chunk above Vite's 500 kB advisory
  threshold.
- `.env` is ignored and not tracked. No OpenCode/Ollama delegation was used.

P07D's screenshots and visual comparison are documented in its phase report.
The Analysis panel still requires Italian localization; financial runway,
currency conversion, investment performance/tax-lot calculations, and
historical net-worth trend generation remain unavailable rather than being
estimated.

## Local verification workflow

The test and browser harness use synthetic accounts and a temporary MongoDB
replica set. For the browser workflow, see the reproducible commands in
[P07D-financial-intelligence.md](./P07D-financial-intelligence.md). The
synthetic app is exposed at `http://127.0.0.1:5173/`, with its Express API at
`http://127.0.0.1:5001`; the owner login is `finance-owner@example.test` and
uses only the disposable password assigned to the harness.
