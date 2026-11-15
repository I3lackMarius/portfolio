# P06C — Banking UI

## Status and scope

P06C implements the authenticated React banking experience on
`life2/p06c-banking-ui`, on top of the P06A AIS foundation and P06B
synchronization services. The UI supports bank connection and consent
management, explicit account mapping, owner-initiated synchronization, sync
history, bank-balance comparisons, and explicit review decisions.

The browser harness uses only synthetic users, workspaces, accounts,
transactions, and provider responses. It starts an ephemeral MongoDB replica
set and intercepts all Enable Banking API calls. No `.env` file, real provider
credentials, real bank, or Production data is used. It does not demonstrate
that a live institution is available or that Production onboarding is
approved.

## Implementation

- `src/life/finance/banking/` contains the connection, consent, account mapping,
  synchronization, balance, and review screens.
- `src/life/finance/FinancePage.jsx` adds Banking and Review navigation to the
  authenticated Finance area. The selected tab is brought into view after
  viewport changes on mobile.
- `src/App.jsx` registers the authenticated bank callback route. The callback
  parameters are removed from browser history and submitted to the backend for
  one-time verification.
- Finance workspace members can read banking history, review candidates, and
  balances. Connection management, synchronization, mapping changes, and
  review decisions remain owner-only. Global administrator status does not
  bypass workspace membership.
- Imported bank data is not treated as an authoritative ledger balance.
  Balance differences are comparison-only; reviewable or ambiguous entries
  require an explicit decision.

The P06A and P06B reports describe the provider boundary, persistence,
authorization, synchronization limits, and ledger-safety rules:
[P06A-banking-provider.md](./P06A-banking-provider.md) and
[P06B-bank-synchronization.md](./P06B-bank-synchronization.md).

## Browser and authorization verification

The isolated Chrome run used Express, Vite, and MongoDB replica-set test
fixtures. Provider HTTP requests were intercepted by the harness. The run
completed **17 browser checkpoints**:

- Public portfolio load, login, Finance access, and workspace selection.
- Finance entitlement denial in a workspace without Finance access.
- Read-only bank consent, authenticated callback, connection creation, and
  explicit account mapping.
- Initial synchronization, history, balance snapshot, ledger preservation,
  review candidate decisions, consent refresh/renewal, and revocation.
- Finance member read-only controls.
- Administrator and regular user without membership denied access.
- Logout revocation, return to the public portfolio, and denial of a subsequent
  private-route request.
- Mobile navigation drawer opening and closing; active Finance tab remains
  visible after resizing.

Browser diagnostics reported zero unexpected page errors, console errors, or
failed HTTP requests. Expected diagnostics include unauthenticated `/api/auth/me`
responses with status 401, cancelled requests during navigation, and requests
to external fonts/flags blocked by the harness. They are classified
separately and do not count as application failures. External font and flag
assets are therefore not evidence of their appearance when network access is
available.

## Responsive measurements

Chrome measured each viewport at its actual size in both Light and Dark themes:

| Viewport | Navigation | Sidebar | Content | Document width | Overflow |
| --- | --- | ---: | ---: | ---: | --- |
| 320 × 568 | Drawer | 0 px | 320 px | 320 px | None |
| 390 × 844 | Drawer | 0 px | 390 px | 390 px | None |
| 430 × 932 | Drawer | 0 px | 430 px | 430 px | None |
| 768 × 1024 | Compact | 76 px | 692 px | 768 px | None |
| 820 × 1180 | Compact | 76 px | 744 px | 820 px | None |
| 1024 × 768 | Compact | 76 px | 948 px | 1024 px | None |
| 1280 × 720 | Desktop | 220 px | 1060 px | 1280 px | None |
| 1440 × 900 | Desktop | 220 px | 1220 px | 1440 px | None |
| 1920 × 1080 | Desktop | 220 px | 1700 px | 1920 px | None |
| 2560 × 1440 | Desktop | 220 px | 2340 px | 2560 px | None |

Across all 20 theme/viewport combinations, `window.innerWidth`,
`document.documentElement.scrollWidth`, and the shell width matched; there was
no horizontal document overflow, and no page or console errors. Resizing an
open page from 390 × 844 to 1920 × 1080 recalculated the shell and navigation.
The raw dimensions, diagnostics, and screenshots are recorded in
[p06c-responsive-measurements.json](./screenshots/p06c-responsive-measurements.json).

## Screenshots and reference comparison

These are full React screenshots captured by `page.screenshot()` at the
specified browser dimensions:

- [Desktop 1920 × 1080, Light](./screenshots/p06c-desktop-1920x1080-light.png)
- [Laptop 1280 × 720, Dark](./screenshots/p06c-laptop-1280x720-dark.png)
- [Tablet 820 × 1180, Light](./screenshots/p06c-tablet-820x1180-light.png)
- [Mobile 390 × 844, Light](./screenshots/p06c-mobile-390x844-light.png)
- [Mobile 390 × 844, Dark, drawer open](./screenshots/p06c-mobile-390x844-dark-drawer.png)
- [Desktop 1440 × 900, user menu open](./screenshots/p06c-desktop-1440x900-user-menu.png)

The approved v0.4 screenshots show the Overview dashboard and its
demonstration widgets; P06C shows the real Banking workflow with synthetic
test data, so the center content is intentionally different and is not
pixel-identical. The full-width shell, module colors, surfaces, and compact
navigation are broadly consistent with the design reference. The implemented
sidebar is simpler and rectangular rather than using the prototype's curved
purple shape, and Finance's horizontal tab strip and banking cards replace the
Overview widgets. Mobile uses the drawer and keeps the selected Banking tab
visible. No claim of pixel-perfect matching is made.

## Verification results

Validation used Node.js **26.13.1**:

- Full `node --import ./backend/testEnv.js --test`: **221 passed, 0 failed,
  0 skipped**.
- Isolated Chrome/Playwright E2E: **17 checkpoints passed**; responsive
  measurements: **20/20** without overflow.
- ESLint on the new banking UI components, browser harness and runner, backend
  banking modules/routes/repository, and `src/App.jsx`: passed.
- ESLint including `src/life/finance/FinancePage.jsx` reports **53 existing
  `react/prop-types` errors and 4 `react-hooks/exhaustive-deps` warnings** in
  inline Finance page components. This file-level lint issue predates the
  P06C banking UI work and remains unresolved.
- Production build with an empty temporary `envDir` and temporary output:
  passed. The Design Lab route/component identifiers were absent from the
  production assets.
- `git diff --check`: passed.
- `.env` is ignored by `.gitignore` and is not tracked.

Existing build warnings remain: stale `caniuse-lite` data, use of `eval` in
`three-stdlib/libs/lottie.js`, and a minified JavaScript chunk above 500 kB
(1,469.83 kB, 424.21 kB gzip). External font/flag requests are blocked by the
browser harness as described above.

No OpenCode/Ollama delegation was used: no additional code generation task was
needed for the completed UI and validation.

## Reproduction

Use Node.js 26 and installed project dependencies. The E2E runner uses the
existing Chrome installation and a temporary, external `playwright-core`
installation; no browser is added to the repository:

```powershell
if (-not (Test-Path "$env:TEMP\life2-p06c-playwright\node_modules\playwright-core")) {
  npm install --prefix "$env:TEMP\life2-p06c-playwright" playwright-core
}
$env:P06C_PLAYWRIGHT_CORE_DIR = Join-Path $env:TEMP "life2-p06c-playwright\node_modules\playwright-core"
$env:P06C_CHROME_PATH = "C:\Program Files\Google\Chrome\Application\chrome.exe"
node backend/scripts/testLifeP06CBrowser.js
```

The runner starts and cleans up the synthetic services, creates a random
password, and writes the screenshots and measurements listed above. It does not
load `.env`.

For manual Product Owner review, start the harness in one terminal with a
synthetic password of at least 12 characters:

```powershell
$env:P06C_TEST_PASSWORD = Read-Host "Synthetic test password"
node backend/scripts/startLifeP06CBrowserHarness.js
```

Open `http://127.0.0.1:5174/` in a separate browser window. The synthetic owner
login is `banking-owner@example.test`; use the password entered above.
`http://127.0.0.1:5002` is the synthetic Express API. Stop the harness with
Ctrl+C; it shuts down Vite, Express, MongoDB, and its temporary environment.
Remove `$env:P06C_TEST_PASSWORD` from the starting terminal after stopping.

## Boundaries

- No live Enable Banking or other bank provider was contacted. The synthetic
  provider does not establish real institution availability, consent behavior,
  or Production approval.
- Finance review and sync operate on the explicit user/workspace scope and
  test records only; no scheduled sync, payment initiation, automatic
  reconciliation, currency conversion, or opening-balance creation was added.
- The documented lint errors and existing build warnings remain.
- P06C is local to `life2/p06c-banking-ui`; it was not pushed, merged,
  deployed, or used to start a later milestone.
