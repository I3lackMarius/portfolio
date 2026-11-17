# P10A — Health foundation

P10A provides the foundation described below. P10 as a whole is **not
complete or accepted**. Do not deploy or merge this work into
`develop/life2`.

## Current implementation

Health records are scoped to the authenticated user and selected tenant.
The Health routes require an active session, tenant membership and Health
entitlement, and responses are `no-store`. The profile, body measurements
and personal goals use optimistic versions. Measurements accept multiple
records on a date, explicit timestamps, optional fields, controlled soft
deletion and idempotent creation. Personal goals exclude Journal's shared
water, sleep, steps and activity targets.

Body values are stored in kg, cm, percent and beats per minute. Numeric
inputs must have at most two decimal places, except resting heart rate,
which must be an integer. Allowed ranges are documented in
[`health.js`](../../backend/life/health/domain/health.js). BMI is
`weightKg / (heightCm / 100)^2`, rounded to two decimals, and is returned
for an individual measurement only when it contains both values. The latest
weight summary can additionally use the most recent profile height recorded
at or before that measurement. BMI is descriptive, not a diagnosis. Profile
height changes retain an explicit timestamped history; a later profile height
is not applied retroactively to older measurements.

## Shared Journal and Health values

The existing Journal entry remains the one authoritative daily record for
sleep, water, steps, activity minutes, energy and mood. Health accesses a
field-limited projection; it never receives Journal reflections, stories or
notes. The two modules have independent entitlements. Journal and Health
updates use the same entry version, so stale writes fail rather than
overwriting one another.

The additive `sharedMetricProvenance` and `sharedMetricEvents` fields record
new Journal/Health changes. Older populated metrics without metadata are
identified as `legacy`, not attributed to an invented source. A Health
write that changes a Journal or legacy value requires explicit
`confirmReplace: true`; the interface asks for confirmation. Journal likewise
requires `confirmReplaceSharedMetrics: true` to replace a nonempty value
last recorded in Health, and its interface asks for confirmation. Health
requests use a hashed idempotency key scoped to tenant, user and date.
Reusing a key with a different request returns a conflict. An exact replay
does not create another update and returns the current projection, which
may include later edits.

Creating daily Health values creates a Journal **draft**, not a completed
entry. No existing reflection is replaced. Shared goals use the existing
Journal settings and version, not a second copy. No workout-derived total
is implemented yet, and no activity minutes are added automatically.

## API

The endpoints below are under `/api/life/v1/health`, use the existing
`tenantId` query parameter and require an active Health entitlement.

| Method | Path | Purpose |
| --- | --- | --- |
| GET / PATCH / DELETE | `/profile` | Read, versioned update or explicitly confirmed profile deletion |
| GET / POST | `/measurements` | Page/filter or idempotently create measurements |
| GET / PATCH / DELETE | `/measurements/:id` | Read, versioned update or soft deletion |
| GET | `/body-summary` | Latest values and changes, optionally filtered by period |
| GET / POST | `/goals` | Page or idempotently create personal goals |
| PATCH | `/goals/:id` | Versioned personal goal update |
| GET / PATCH | `/metrics/:date` | Field-limited shared daily metrics and idempotent update |
| GET / PATCH | `/targets` | Read or update the shared Journal targets |
| GET | `/export?section=profile\|measurements\|goals\|metrics` | Export a personal section, paginated where applicable |

Express and the explicit Vercel adapters use the same routes. State-changing
requests require the existing CSRF protection. Create and shared-metric
updates require `Idempotency-Key`. Profile deletion requires the current
version and `confirm: "delete-profile"`.

## Current limitations

- Metric and imperial body inputs use explicit kg/lb and cm/in conversion
  factors, with canonical storage in kg/cm and two-decimal conversion
  precision. Unchanged displayed values retain their original canonical
  value. Daily water remains in liters.
- The body chart covers the currently loaded history page. A full history
  chart, full accessibility review and complete P10A browser matrix remain.
- Export is paginated by section and includes retained soft-deleted
  measurements. It is not a transactional point-in-time snapshot. Profile
  deletion is separately confirmed and does not delete measurements or goals.
- Shared-metric event and idempotency arrays and profile height history grow
  inside their owning MongoDB documents. Extremely frequent updates can
  eventually reach MongoDB's document-size limit; durable bounded storage
  needs a future additive migration before that limit is approached.
- Health-only and Journal-only API entitlement checks and basic same-tenant
  privacy were tested with synthetic identities, but the complete P10
  privacy, concurrency, export and browser acceptance matrix remains.
- At the P10A checkpoint, workout-frequency goals had no calculated progress.
  The subsequent P10B work adds this calculation; see
  [`P10B-fitness-workouts.md`](./P10B-fitness-workouts.md).
- At the P10A checkpoint, Fitness sessions, exercise libraries, nutrition,
  recipes, Health Overview widgets, workout reconciliation and P10D
  analytics had not been implemented.

## Synthetic validation

The P09 baseline was 288/288 passing tests on Node 26.13.1. The P10A full
synthetic regression suite passed 298/298. Focused tests also exercise
shared metrics, API authorization, CSRF, same-tenant user isolation,
cross-tenant isolation, optimistic concurrency, idempotency, numeric
validation, BMI, exports and Vercel dispatch. Tests use synthetic records and
MongoDB Memory Replica Set; no production database or real environment files
are used. Targeted ESLint completed with no errors and one pre-existing Fast
Refresh warning in the shell. The isolated production build succeeded with
the repository Vite configuration and the existing Browserslist,
third-party `eval` and bundle-size warnings.

The synthetic browser runner exercises login, profile and body creation,
goals, shared Journal/Health water, preservation of a Journal reflection,
metric/imperial conversion and workspace switching. It checks document
horizontal overflow on five P10A views at ten sizes in both themes (100
combinations). This is not a comprehensive functional, accessibility or
visual audit of every state.

The optional browser harness requires a temporary synthetic password of at
least 12 characters. It creates ephemeral accounts
`health-owner@example.test` and `health-member@example.test`; their records
are discarded when the harness stops. Run it only with free local ports
5001 and 5173 and with an isolated, sanitized environment. It is not a
production account and must not be used with a real password.

From the repository root in PowerShell, one way to start it is:

```powershell
$secret = Read-Host 'Temporary synthetic password, at least 12 characters' -AsSecureString
$start = [System.Diagnostics.ProcessStartInfo]::new()
$start.FileName = (Get-Command node).Source
$start.WorkingDirectory = (Get-Location).Path
$start.UseShellExecute = $false
$start.ArgumentList.Add('backend\scripts\startLifeP10BrowserHarness.js')
$start.Environment.Clear()
foreach ($name in @('SystemRoot','TEMP','TMP','LOCALAPPDATA','USERPROFILE','ProgramData')) {
  $value = [Environment]::GetEnvironmentVariable($name)
  if ($value) { $start.Environment[$name] = $value }
}
$start.Environment['PATH'] = "$env:SystemRoot\System32"
$start.Environment['P10_TEST_PASSWORD'] = [System.Net.NetworkCredential]::new('', $secret).Password
Remove-Variable secret
$process = [System.Diagnostics.Process]::Start($start)
$process.WaitForExit()
```

Use Node 26.13.1. Open `http://127.0.0.1:5173/login`, sign in with a
synthetic account and the temporary password entered above, and select
`Health shared workspace`. The other synthetic workspaces exercise
Health-only, Journal-only and missing-entitlement states. Stop the harness
with Ctrl+C; it uses an ephemeral database and does not provide permanent
credentials.
