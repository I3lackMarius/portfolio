# P10D - Health Analytics and Overview

This is a local checkpoint for Product Owner review, not production
acceptance. P10 has not been merged or deployed.

## Analytics and dashboard

The Health overview and Analytics section use the authenticated
`GET /api/life/v1/health/analytics?tenantId=...&from=YYYY-MM-DD&to=YYYY-MM-DD`
endpoint. It supports the last 7 or 30 days, current week, current or
previous month and a custom inclusive range of at most 366 days. The
backend scopes queries by tenant and user; it requires membership and the
Health entitlement and returns `Cache-Control: no-store`. The Express
route and Vercel adapter share the same implementation.

The dashboard reports the latest recorded weight (not restricted to the
selected period), period-average weight and change between the first and
last measurements in the period, completed workout count, duration,
per-exercise volume and maximum loads, meal counts, nutrient averages,
shared lifestyle averages and active goal count. Weight and volume trends
are descriptive, not medical advice. Session volume is the sum of
completed sets' repetitions multiplied by weight in kg. Exercise progression
is listed by date and session; values from different exercises are not
combined.

Means divide by the count of recorded observations, never by unrecorded
days. Nutrient means include recorded daily totals, identify partial days,
and do not treat unknown nutrients as zero. Session durations and shared
Journal activity are displayed separately and are never added together.
For example, the synthetic test records 8 and 6 hours of sleep on two
days for an average of 7; 60 and 45 session minutes total 105 even when
Journal already contains 60 minutes.

## Life Overview

`GET /api/life/v1/health/overview` returns only the fields needed by
Health Today, Workout Progress and Nutrition Summary. It does not expose
health notes or Journal reflections. The registry renders these widgets
only with Health entitlement; data is cleared while changing workspace and
reloaded when the Overview is reopened. Dates use the personal Health
timezone. Health-only users can access shared metrics without receiving
Journal reflections. The endpoints have the same authentication,
tenant/user isolation and no-store policy as other Health endpoints.

## Verification

- Full serial Node 26.13.1 regression: 312 passed, 0 failed, 0 skipped,
  compared with the 288-test P09 baseline.
- Separate targeted HTTP and Nutrition tests: 9 passed, including the
  1,160 kg workout volume, 24 repetitions, 300 kcal / 15 g protein /
  30 g carbohydrate / 12 g fat scenario and cross-user meal isolation.
- Synthetic Playwright flows P10A, P10B and P10C passed, including profile,
  measurements, goals, workout plan, sets, cardio, reconciliation, food,
  recipe, meals and Journal/Health water updates.
- P10D checks analytics, invalid custom range, explicit error/retry,
  Overview refresh, workspace isolation, Health-only and Journal-only
  access, cross-user access, login and logout. Its eight views, ten
  viewport sizes and two verified themes passed 160 horizontal-overflow
  checks. The P10A/B/C runners also passed 100/80/100 overflow checks;
  these sets overlap and are not 440 distinct P10 views.
- The P10D browser check exercises keyboard tab/focus on the Analytics
  period fields and checks the Analytics heading contrast in both themes.
  These checks and screenshots are not a full accessibility, visual,
  usability, touch-target or security audit. Manual owner validation is
  still needed, particularly on a real phone and assistive technology.
- Targeted ESLint passed. A production Vite build using the repository
  configuration with environment-file loading disabled succeeded. It
  generated a separate Health chunk; the main JS bundle was 1,621.51 kB
  (459.78 kB gzip). Checked JS markers for Design Lab, Overview Preview,
  harness and synthetic fixture content were absent; residual Design Lab
  CSS selectors remain. The existing outdated Browserslist, third-party
  `eval` and large-chunk warnings remain.

All tests and screenshots use synthetic data. See
[`screenshots/`](./screenshots/) for the preserved P10A-C screenshots and
the new P10D analytics, Overview, trend and mobile-dark captures. No local
model or cloud model delegation was used.

The P10D changes are concentrated in `backend/life/health/` (analytics,
routes and integration tests), `api/life/v1/health/` (Vercel adapters),
`src/life/health/` and `src/life/overview/` (dashboard, registry and
widgets), and `backend/scripts/` (synthetic browser checks). Related
screenshots and reports are under `docs/life2/`.

The full serial regression was run from the repository root with Node
26.13.1 and a cleared process environment:

```powershell
$node = 'C:\Users\l3lackMarius\AppData\Local\npm-cache\_npx\1ae00c5d9f6974d6\node_modules\node\bin\node.exe'
$test = [System.Diagnostics.ProcessStartInfo]::new()
$test.FileName = $node
$test.WorkingDirectory = (Get-Location).Path
$test.UseShellExecute = $false
foreach ($arg in @('--import','./backend/testEnv.js','--test','--test-concurrency=1')) {
  $test.ArgumentList.Add($arg)
}
$test.Environment.Clear()
foreach ($name in @('SystemRoot','TEMP','TMP','LOCALAPPDATA','USERPROFILE','ProgramData')) {
  $value = [Environment]::GetEnvironmentVariable($name)
  if ($value) { $test.Environment[$name] = $value }
}
$test.Environment['PATH'] = "$env:SystemRoot\System32"
$test.Environment['NODE_ENV'] = 'test'
$test.Environment['MONGODB_URI'] = 'mongodb://127.0.0.1:27017/portfolio_test'
$test.Environment['LOGIN_RATE_LIMIT_SECRET'] = 'synthetic-only-testing-secret'
$process = [System.Diagnostics.Process]::Start($test)
$process.WaitForExit()
$process.ExitCode
```

The synthetic browser runners are
`backend/scripts/testLifeP10ABrowser.js`, `testLifeP10BBrowser.js`,
`testLifeP10CBrowser.js` and `testLifeP10DBrowser.js`. They require the
isolated `playwright-core` directory in `P05B_PLAYWRIGHT_CORE_DIR`, a
temporary synthetic `P10_TEST_PASSWORD` and free ports 5001/5173. Run
them sequentially with the same cleared-environment approach as above.

## Operational limits

- Analytics and Nutrition reject excessive result sets rather than
  silently truncating them; each period query is bounded at 5,000 records.
  The Overview daily nutrition projection is bounded at 500 meals.
- The body trend chart shows the currently loaded history page. The export
  is paginated, includes retained soft-deleted measurements and is not a
  transactional snapshot.
- Journal shared-metric event/idempotency arrays and profile height history
  grow inside MongoDB documents and need a future bounded-storage migration
  before reaching MongoDB document limits.
- Workout reconciliation and subsequent derived-value updates require
  MongoDB transactions on a replica set. No production connectivity,
  deployment or migration was verified.
