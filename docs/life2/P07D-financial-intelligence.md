# P07D — Financial Intelligence and Reports

## Status and scope

P07D adds tenant-scoped Finance analytics, deterministic insights, explicit
forecast/scenario calculations, reports, and CSV export on
`life2/p07-finance-advanced`. The existing Finance ledger remains the source of
recorded activity. Forecasts and scenarios are hypothetical and do not write to
Finance records.

The UI is available from the authenticated Finance `Analysis` tab. No market
prices, exchange rates, essential-expense assumptions, or other demonstration
financial data are generated.

## Architecture and API

- `backend/life/finance/analytics/domain/analytics.js` defines DateOnly periods,
  comparison windows, bounded projections, KPI metadata, and CSV serialization.
- `backend/life/finance/analytics/financeAnalyticsService.js` composes existing
  tenant-scoped Finance services and repositories. Ledger transactions are
  consumed through a MongoDB cursor and monthly accumulators rather than copied
  into a second ledger or retained as one in-memory transaction array.
- `backend/life/finance/domain/cashflow.js` exposes the accumulator used by
  both existing cash-flow behavior and analytics.
- `backend/life/finance/domain/budgetPlanning.js` shares the P07A budget usage
  formula with analytics totals.
- `src/life/finance/FinanceAnalyticsPanel.jsx` implements the React experience;
  `src/life/finance/financeApi.js` calls the Express API.
- Routes use the existing authentication, Finance entitlement, active
  workspace membership, and tenant context middleware. Workspace ownership
  rules are unchanged; global administrator status does not bypass membership.
- Vercel adapters are provided for the analytics and reports action routes.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/api/life/v1/finance/analytics/summary` | KPI cards, trends, budgets, goals, definitions, and deterministic insights |
| GET | `/api/life/v1/finance/analytics/cashflow` | Current and comparison-period cash-flow totals |
| GET | `/api/life/v1/finance/analytics/expenses` | Category spending, monthly totals, budgets, and limitations |
| GET | `/api/life/v1/finance/analytics/trends` | Period trends and prior-period comparisons |
| GET | `/api/life/v1/finance/analytics/net-worth` | Existing net-worth service output for the selected date |
| GET | `/api/life/v1/finance/analytics/investments` | Existing investment portfolio summaries |
| GET | `/api/life/v1/finance/analytics/insights` | Rule-based insight records and limitations |
| POST | `/api/life/v1/finance/analytics/forecast` | One explicit user-supplied projection |
| POST | `/api/life/v1/finance/analytics/scenarios` | One to three independent projections |
| GET | `/api/life/v1/finance/analytics/reports` | Monthly, annual, net-worth, or investment report |
| GET | `/api/life/v1/finance/analytics/reports/export` | CSV export with spreadsheet-formula neutralization |

Supported analytics periods are current month to date, previous month, last 3,
6, or 12 months, year to date, and a bounded custom API period. The current
month is compared through the same calendar day of the preceding month. Other
periods compare to the immediately preceding range with the same day count.
Dates use DateOnly UTC because the workspace has no configured time zone.

## Financial definitions and safeguards

- Income, expenses, transfers, operating surplus, and net cash flow follow
  canonical ledger classifications. Transfer principal is not consumption;
  transfer fees and linked reversals retain the existing P07A classifications.
- Amounts remain integer currency minor units and are never combined across
  currencies. Currency conversion is not implemented.
- KPI values include income, expenses, consumption spending, net cash flow,
  operating surplus, savings rate, budget totals, known account liquidity,
  known assets/liabilities/net worth, investment contributions and valuations,
  recurring expense forecasts, savings-goal progress, and financial runway.
- KPI records distinguish available, zero, partial, and unavailable values.
  Missing values remain `null`, not a fabricated zero. The UI shows statuses
  and warnings with the KPI cards.
- Financial runway is explicitly unavailable until essential expense
  categories are configured. Fixed/variable expense classification is also
  unavailable in the current domain.
- Insights are deterministic rules for budget overruns, compared-period
  spending increases, and unclassified bank-synchronized movements. They do
  not make purchase/sale recommendations, perform reconciliation, or infer
  bank-data age.
- Forecast assumptions are supplied by the user. Horizons are 1–120 months;
  contributions occur at month end; annual effective rates are converted to
  equivalent monthly rates. Integer minor-unit money values are used. The
  calculation does not persist data or infer a return for the `base`, `prudent`,
  or `custom` scenario labels.
- Monthly and annual reports include recorded category spending. Net-worth
  reports use current dated values; historical net-worth series are not
  backfilled. Investment reports show contributions, cash, and valuations but
  do not claim realized, annualized, or tax-lot performance.
- CSV fields are quoted and text cells beginning with formula-triggering
  characters are prefixed to mitigate spreadsheet formula injection. Responses
  use the existing no-store export behavior.

## React UI

The Finance `Analysis` tab includes:

- KPI cards with the status and caveats supplied by the API.
- Monthly cash-flow trends and categorized expense comparisons.
- Explicit-input forecast and independent scenario forms.
- Rule-based insights and stated limitations.
- Monthly, annual, net-worth, and investment reports, including category
  breakdowns where available, and CSV download.

The trend is presented as a data table rather than a time-series chart. The
existing shell and finance navigation are retained. The labels in the new
analysis panel are currently English even when the surrounding Finance page is
localized in Italian.

## Verification

Validation used Node.js **26.13.1**, Express, ephemeral MongoDB, synthetic
accounts, and isolated Chrome/Playwright:

- Full Node test suite: **241 passed, 0 failed, 0 skipped**.
- Targeted analytics/domain/Finance integration run: **18 passed, 0 failed**.
  Integration coverage includes owner/member/outsider access, ledger and budget
  totals, unavailable runway, report categories, CSV export, forecast and
  scenario validation, and non-mutation of Finance balances.
- Isolated browser E2E: **19 checkpoints passed**. It covers the public
  portfolio, login and workspace selection, Finance data, forecast, scenario,
  category report and CSV export, investment/net-worth flows, member read-only
  access, global administrator without membership, theme persistence,
  workspace entitlement changes, logout revocation, and Design Lab development
  access.
- Responsive matrix: **20 measurements** across ten actual browser viewports
  and both themes. No horizontal overflow or JavaScript page errors were
  reported. Dynamic resizing, drawer opening/closing, and the user menu were
  also checked. The raw measurements and diagnostics are in
  [p07d-responsive-measurements.json](./screenshots/p07d-responsive-measurements.json).
- Targeted ESLint on new P07D code and the changed backend/API files passed.
  Including the legacy `FinancePage.jsx` reports its existing **53
  `react/prop-types` errors and 4 `react-hooks/exhaustive-deps` warnings**;
  these occur in pre-existing inline components and are documented in P07A–C.
- No standalone React component-unit test framework was present; UI behaviors
  were exercised in the isolated Chrome E2E instead.
- Production build passed with Node.js 26.13.1 and an empty temporary Vite
  environment directory. The Design Lab React route/component is excluded from
  production JavaScript; global CSS still contains shared `.life-design-lab`
  selectors because the application stylesheet is bundled globally.
- Existing non-fatal build warnings remain: stale Browserslist data,
  `eval` in `three-stdlib/libs/lottie.js`, and a JavaScript chunk over Vite's
  500 kB advisory threshold.
- `git diff --check` passed. `.env` remains ignored and untracked. No
  production database or credentials were used.

The measured shell dimensions were identical in Light and Dark:

| Viewport | Document | Shell | Sidebar | Content | Navigation | Overflow |
| --- | ---: | ---: | ---: | ---: | --- | --- |
| 320 × 568 | 320 px | 320 px | 0 px | 320 px | Drawer | None |
| 390 × 844 | 390 px | 390 px | 0 px | 390 px | Drawer | None |
| 430 × 932 | 430 px | 430 px | 0 px | 430 px | Drawer | None |
| 768 × 1024 | 768 px | 768 px | 76 px | 692 px | Compact | None |
| 820 × 1180 | 820 px | 820 px | 76 px | 744 px | Compact | None |
| 1024 × 768 | 1024 px | 1024 px | 76 px | 948 px | Compact | None |
| 1280 × 720 | 1280 px | 1280 px | 220 px | 1060 px | Desktop | None |
| 1440 × 900 | 1440 px | 1440 px | 220 px | 1220 px | Desktop | None |
| 1920 × 1080 | 1920 px | 1920 px | 220 px | 1700 px | Desktop | None |
| 2560 × 1440 | 2560 px | 2560 px | 220 px | 2340 px | Desktop | None |

The browser run initially exposed a scenario payload mismatch: the client sent
currency both at the scenario-request level and inside each assumption object,
while the domain projection accepts no currency field. The client now omits the
nested currency, and the API contract has an integration regression test.

## Screenshots and reference comparison

These are full React screenshots captured at actual browser viewport sizes by
`page.screenshot()`; none were cropped or rescaled:

- [Desktop 1920 × 1080, Light](./screenshots/p07d-finance-analysis-1920-light.png)
- [Laptop 1280 × 720, Dark](./screenshots/p07d-finance-analysis-1280-dark.png)
- [Tablet 820 × 1180, Light](./screenshots/p07d-finance-analysis-820-light.png)
- [Mobile 390 × 844, Light](./screenshots/p07d-finance-analysis-390-light.png)
- [Mobile 390 × 844, Dark, drawer open](./screenshots/p07d-finance-analysis-390-dark-drawer.png)
- [Desktop 1920 × 1080, user menu open](./screenshots/p07d-finance-analysis-1920-user-menu.png)

The comparison used the approved v0.4 reference at
`docs/design/reference/life2-v04-1920-light.png`. The Finance screen uses the
same full-width workspace shell, light surfaces, rounded cards, purple accent,
and module navigation language, but it is not pixel-identical: v0.4 depicts a
demonstration Overview with a curved purple sidebar and task/habit widgets;
P07D shows the authenticated Finance shell with a simpler neutral sidebar,
horizontal Finance tabs, KPI cards, and real synthetic test-ledger analytics.
The analysis workbench is intentionally a different page from the Overview
mockup, and no demo widgets or fabricated portfolio values were copied into
application data.

## Reproducing the browser run

From the repository root in PowerShell, with the isolated Playwright Core and
Chrome installation already available:

```powershell
$env:P05B_TEST_PASSWORD = 'Synthetic-P07D-Finance-2026'
$env:P05B_PLAYWRIGHT_CORE_DIR = "$env:TEMP\life2-p06c-playwright"
$env:P05B_SCREENSHOT_DIR = (Join-Path (Get-Location) 'docs\life2\screenshots')
$env:P05B_CHROME_PATH = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
& "$env:TEMP\life2-node-v26.13.1\node-v26.13.1-win-x64\node.exe" backend\scripts\testLifeP05BBrowser.js
Remove-Item Env:\P05B_TEST_PASSWORD,Env:\P05B_PLAYWRIGHT_CORE_DIR,Env:\P05B_SCREENSHOT_DIR,Env:\P05B_CHROME_PATH -ErrorAction SilentlyContinue
```

The test runner starts and cleans up its own synthetic Express server, Vite,
ephemeral MongoDB replica set, and isolated Chrome context. It prints the
synthetic app/API URLs. For manual review, run
`backend/scripts/startLifeP05BBrowserHarness.js` with a disposable
`P05B_TEST_PASSWORD`, open `http://127.0.0.1:5173/`, and log in as
`finance-owner@example.test` with that same synthetic password. Select
`Finance workspace`, open Finance, and choose `Analysis`. The harness uses
`http://127.0.0.1:5001` for the synthetic API and must be stopped with Ctrl+C.

No OpenCode or Ollama delegation was used; no additional code-generation
delegation was needed.

## Remaining limitations

- Financial runway and its essential-expense configuration are not implemented.
- No FX conversion, bank reconciliation, automated bank-age insights, or
  purchase/sale recommendations.
- Investments use user-entered valuations; no realized/annualized performance,
  cost basis, tax lots, or historical asset-value series are inferred.
- Forecasts/scenarios are not saved and use only explicit inputs; no default
  investment return is assumed.
- Custom periods are API-supported but the React selector exposes only the
  standard predefined periods.
- The new Analysis panel needs Italian localization. The existing Finance page
  lint findings and global design-lab CSS selectors remain as described above.
