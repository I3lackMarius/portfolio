# P10 - Life Health

P10 is implemented locally on `life2/p10-health` for Product Owner review.
It has not been accepted, merged or deployed. The P09 base was
`e4e616b101a58f168927e5ebd981a344e6b5777e`; local checkpoints are:

- P10A Foundation: `bcfd79638066ff71e2a1c1595d3ff4e71293aae7`.
- P10B Fitness: `9a6bc4c122633cb664093a5b90275a39a71687fb`.
- P10C Nutrition: `2295af0861240003cc41b555d2a291d7d5796e4d`.
- P10D Analytics and Integration: the commit containing this report.

For detailed models, routes, formulas, tests and limitations see
[P10A](./P10A-health-foundation.md),
[P10B](./P10B-fitness-workouts.md),
[P10C](./P10C-nutrition-lifestyle.md) and
[P10D](./P10D-health-analytics.md).

## Functionality and integration

P10A provides a personal Health profile, body measurements and history,
BMI, goals, settings and export. P10B adds exercises, workout plans,
sessions, sets, cardio and progression. P10C adds personal foods, recipes,
meals with immutable nutrient snapshots, targets and lifestyle metrics.
P10D adds period-based analytics and the three Health Overview widgets.

All Health records are scoped to tenant and user, including within a shared
workspace. Health and Journal entitlements remain independent. Journal's
daily entry is the single source for water, sleep, steps, activity, energy
and mood. Health accesses a restricted projection, never reflections.
Both writers share a version; conflicts and replacement of a value from a
different source require explicit handling. Health's idempotent updates
prevent duplicate writes. Workout minutes are published only by explicit
reconciliation against the expected session total and version. Subsequent
workout changes update that derived value transactionally; a later manual
override is not overwritten. Workouts never automatically complete a
Productivity task or modify Finance.

The synthetic integrated tests cover: 180 cm with 80/79 kg (BMI 24.69 and
24.38; change -1 kg); three strength sets with volumes 400, 400 and
360 kg (1,160 kg and 24 reps); 150 g of a 200 kcal/100 g food (300 kcal,
15 g protein, 30 g carbohydrates, 12 g fat); bidirectional Journal/Health
water updates preserving reflections; and personal/tenant privacy.

## Validation summary

- Baseline: 288/288 tests. Final isolated serial regression: 312 passed,
  zero failures or skips. Targeted HTTP/nutrition run: 9 passed.
- P10A-D browser runners passed with a synthetic MongoDB replica set and
  local Chrome. P10D checked 160 view/viewport/theme combinations for
  horizontal overflow; this is a structural check, not a usability audit.
  Keyboard focus and heading contrast received targeted checks, not a
  complete accessibility review.
- Targeted ESLint and an isolated Vite production build passed. Existing
  Browserslist, dependency `eval` and bundle-size warnings are documented
  in [P10D](./P10D-health-analytics.md).
- No local model delegation, push, production access, deployment or P10
  merge was performed. Earlier credential exposure must be treated as
  compromised; rotation has not been confirmed.

## Manual synthetic validation

From the repository root in PowerShell, with ports 5001 and 5173 free,
start the ephemeral harness in an isolated environment:

```powershell
$node = 'C:\Users\l3lackMarius\AppData\Local\npm-cache\_npx\1ae00c5d9f6974d6\node_modules\node\bin\node.exe'
$start = [System.Diagnostics.ProcessStartInfo]::new()
$start.FileName = $node
$start.WorkingDirectory = (Get-Location).Path
$start.UseShellExecute = $false
$start.ArgumentList.Add('backend\scripts\startLifeP10BrowserHarness.js')
$start.Environment.Clear()
foreach ($name in @('SystemRoot','TEMP','TMP','LOCALAPPDATA','USERPROFILE','ProgramData')) {
  $value = [Environment]::GetEnvironmentVariable($name)
  if ($value) { $start.Environment[$name] = $value }
}
$start.Environment['PATH'] = "$env:SystemRoot\System32"
$start.Environment['P10_TEST_PASSWORD'] = 'synthetic-only-test-passphrase'
$process = [System.Diagnostics.Process]::Start($start)
$process.WaitForExit()
```

Open `http://127.0.0.1:5173/login` (not `localhost`) and use
`health-owner@example.test` with the synthetic password shown in the
command. Select `Health shared workspace`. The test member is
`health-member@example.test`, with the same temporary synthetic password.
These accounts and all entered records disappear when the harness stops;
they are not production credentials. Stop the harness with Ctrl+C.

Suggested checks:

1. In Health Settings set height to 180 cm. In Body save weights of 80 kg
   and 79 kg with height 180 cm and ordered timestamps. Check the two BMI
   values and the -1 kg change.
2. Create an exercise and plan, start a session, record completed sets
   10 x 40 kg, 8 x 50 kg and 6 x 60 kg, and save it completed. Progress
   should show 1,160 kg of volume and 24 repetitions. Record cardio with
   5,000 m in 1,800 seconds: speed 10 km/h and pace 360 s/km.
3. Create a 100 g food with 200 kcal, 10 g protein, 20 g carbohydrates and
   8 g fat. Add 150 g to a meal and check 300 kcal, 15 g protein,
   30 g carbohydrates and 12 g fat. Create a recipe and verify its
   calculated portion totals.
4. The seeded Journal entry contains 2 L water, 8 hours sleep, 9,000
   steps and 60 activity minutes. Change water in Health and confirm
   replacement, then open Journal and verify the same value and preserved
   reflection. Save a Journal change and verify it in Health. Creating a
   60-minute workout does not automatically make activity 120 minutes.
5. Inspect Analytics and the Life Overview widgets; switch workspaces and
   sign in as the member to check that the owner's data is not displayed.
   Review light/dark, keyboard navigation and usability on real devices.

The harness is intentionally temporary and does not create permanent
administrator access. Production account setup, credential rotation and
security hardening remain separate owner-approved work.
