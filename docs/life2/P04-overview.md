# Life2.0 P04 — Overview

Status: implementation and local QA complete; Product Owner validation pending.
Branch: `life2/p04-overview`, based on P03 commit `96c54cf`.
P05 has not started. No P04 merge, push, deployment, or production data access
was performed.

## Scope and implementation

P04 replaces the temporary P03 Overview placeholder with a responsive React
dashboard while retaining the authenticated Platform Shell and server-derived
workspace context.

- `src/life/overview/overviewRegistry.js` defines seven stable widget entries,
  their owning modules, destinations, layout positions, and source availability.
  The Overview filters this registry against the selected workspace's server
  entitlements. Entitlement does not grant access to an unimplemented module
  route.
- `OverviewDashboard.jsx` renders the date, welcome and day-progress summary,
  then composes the authorized widgets. `OverviewPage.jsx` handles loading,
  selection, error, no-workspace, and no-entitlement states.
- The widget components are Daily habits, Bank Card, Daily Goals, Latest
  Transactions, Weekly TODOs, Activity / Growth, and Today's Quote. They reuse
  the P02 WidgetCard, ListGroup, ProgressBar, ModuleTheme, and approved tokens.
- `data/dates.js` uses date-only keys and `Europe/Rome` for the calendar and day
  progress, including 23/25-hour daylight-saving days. `data/formatMoney.js`
  formats minor-unit amounts using the currency's ISO decimal scale; it does
  not convert or aggregate currencies.
- No P04 API, database model, migration, or persistence was added. Until module
  sources exist, the runtime renders explicit `unavailable` states for Finance,
  Productivity, Health, and Journal data. The local deterministic quote is the
  only ready runtime data. The normal Overview does not render the synthetic
  values used by the preview.
- The synthetic fixture module is loaded only by the authenticated
  `/private/overview-preview` route when `import.meta.env.DEV` is true. The
  preview displays a persistent synthetic-data banner and supports ready,
  loading, empty, unavailable, and error scenarios. It uses the actual
  workspace context and filters values by its entitlements.
- `src/App.jsx` keeps the public portfolio route unchanged and retains the P02
  development-only Design Lab. The preview route and its fixture chunk are not
  present in the production bundle.

### Widget and authorization behavior

| Widget | Required workspace entitlement | Runtime source state |
| --- | --- | --- |
| Daily habits | Journal | Unavailable |
| Bank Card | Finance | Unavailable |
| Daily Goals | Health or Journal; each metric is filtered by its owning module | Unavailable |
| Latest Transactions | Finance | Unavailable |
| Weekly TODOs | Productivity; events also require their owning entitlement | Unavailable |
| Activity / Growth | Productivity; each series is filtered by its owning entitlement | Unavailable |
| Today's Quote | None | Local, deterministic |

For the all-entitlement workspace, all seven widgets mount. A Finance-only
workspace receives only Bank Card, Latest Transactions, and Today's Quote. A
workspace with no membership receives no dashboard or module data. Preview data
is synthetic, local to the development preview, non-persistent, and never
falls back into the runtime adapter.

## Routes

| Route | Behavior |
| --- | --- |
| `/private` | Authenticated Overview and selected workspace context |
| `/private/overview-preview` | Authenticated synthetic preview in development only; redirects to `/private` in production |
| `/private/modules/:moduleKey` | Existing P03 entitlement-guarded module placeholder |
| `/private/settings` | Existing P03 settings |

The private routes remain nested below `PrivateRoute`; the development preview
does not bypass authentication. A full page reload with multiple workspaces
requires selecting a workspace again, consistent with the P03 provider's
in-memory selection behavior.

## Responsive browser measurements

Chrome ran each viewport in Light and Dark mode (20 measurements total).
`document.documentElement.scrollWidth` equaled `window.innerWidth` in every
measurement; no horizontal overflow occurred. Shell, sidebar, content, and
Overview dimensions were the same in both themes.

| Viewport | Shell width | Sidebar | Main content | Overview width | Grid columns | Navigation |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| 320×568 | 320px | 0px, hidden | 320px | 288px | 1 | Mobile drawer |
| 390×844 | 390px | 0px, hidden | 390px | 358px | 1 | Mobile drawer |
| 430×932 | 430px | 0px, hidden | 430px | 398px | 1 | Mobile drawer |
| 768×1024 | 768px | 76px | 692px | 646px | 2 | Compact |
| 820×1180 | 820px | 76px | 744px | 695px | 2 | Compact |
| 1024×768 | 1024px | 76px | 948px | 887px | 2 | Compact |
| 1280×720 | 1280px | 220px | 1060px | 983px | 2 | Desktop |
| 1440×900 | 1440px | 220px | 1220px | 1140px | 3 | Desktop |
| 1920×1080 | 1920px | 220px | 1700px | 1620px | 3 | Desktop |
| 2560×1440 | 2560px | 220px | 2340px | 2260px | 3 | Desktop |

The same session also resized dynamically through 1920×1080, 390×844,
820×1180, and 1280×720 while the authenticated application remained open.
All four resulting layouts recalculated without overflow or JavaScript errors.
Vertical page scrolling is expected at the smaller viewports.

## Browser screenshots and comparison

The screenshots are direct Chrome captures at the named viewport size; they
were not cropped or resized to simulate another viewport.

- [1920×1080 Light](./screenshots/p04-overview-1920-light.png)
- [1280×720 Dark](./screenshots/p04-overview-1280-dark.png)
- [820×1180 Light](./screenshots/p04-overview-820-light.png)
- [390×844 Light](./screenshots/p04-overview-390-light.png)
- [390×844 Dark, drawer open](./screenshots/p04-overview-390-dark-drawer.png)
- [1920×1080 Dark](./screenshots/p04-overview-1920-dark.png)
- [1920×1080, user menu open](./screenshots/p04-overview-1920-user-menu.png)
- [1920×1080 synthetic development preview](./screenshots/p04-overview-preview-1920-light.png)

The captures were visually reviewed beside the approved
[1920 Light](../design/reference/life2-v04-1920-light.png),
[1280 Dark](../design/reference/life2-v04-1280-dark.png),
[820 Light](../design/reference/life2-v04-820-light.png), and
[390 Light](../design/reference/life2-v04-390-light.png) references.

The approved light/dark surfaces and module accents are retained. The Bank Card
uses the approved blue gradient and layered edge; Daily Goals uses the approved
purple frame; the calendar retains the seven-day interaction. The responsive
grid is full width within the P03 content area.

This is not pixel-perfect. The P03 sidebar, header, workspace selector, theme
button, and user menu remain around the dashboard and reduce the usable width.
At 1280px the Overview container measures 983px and therefore uses two columns;
the three-column composition begins at 1440px. The reference has no P03 shell.
Runtime source states are intentionally unavailable rather than the populated
demo values shown in the reference. The synthetic preview's Daily Goals figure
is CSS-drawn, the habits list omits the reference avatars, the activity chart is
an accessible SVG line chart rather than the prototype's mark style, and
calendar events are shown for the selected date rather than as the prototype's
full set of event bars. No automated pixel-difference score is claimed.

## Validation results

| Validation | Result |
| --- | --- |
| Full Node test suite, Node 26.13.1 | 120 passed, 0 failed, 0 skipped |
| Focused Overview and P03 shell tests | 24 passed, 0 failed |
| P04 browser checks, Express + ephemeral MongoDB + Chrome | 7 workflow checkpoints passed |
| Responsive matrix | 20 viewport/theme measurements passed; 4 dynamic resizes passed |
| P04 browser diagnostics | 0 page errors, 0 failed requests; 4 expected unauthenticated auth checks |
| P03 browser regression | 16 scenario checkpoints passed; existing auth and portfolio GLTF console warnings remain |
| Production build, Node 26.13.1 | Passed |
| Targeted ESLint on changed files | 0 errors; one existing React Fast Refresh warning in `PlatformShell.jsx` |
| Repository-wide ESLint | 45 existing errors in unrelated backend/configuration files |
| `git diff --check` | Passed |
| `.env` | Ignored by Git and not tracked |
| Production preview fixtures / route chunk | Synthetic fixture strings and preview chunk absent from production JavaScript |

The build retains existing warnings for stale Browserslist data, `eval` in
`three-stdlib/libs/lottie.js`, and a 1,365.70 kB minified JavaScript bundle.
The production bundle check searched for preview-only fixture values and the
preview banner; none were present. `life-overview-preview` CSS helper classes
remain in shared widget code, but the development route and fixture module are
not shipped.

The P03 regression runner was updated to wait for the P04 dashboard/context
instead of the removed P03 placeholder heading. It still exercises public
styles, module authorization, workspace switching, stale-response rejection,
theme persistence, nested refresh, Design Lab behavior, mobile navigation, and
server-side logout revocation.

## Local model delegation

The prior P04 work session made two tool-free requests to the local
`qwen3-coder:30b` model about currency formatting. The first suggestion was
rejected because it used a fixed two-decimal scale. The second correctly
highlighted currency-specific decimal digits; the implementation was written
and tested locally using `Intl.NumberFormat` currency metadata. No model patch
was applied verbatim, and no credentials, personal data, repository-wide
context, filesystem tool, or shell access was sent to the model.

## Reproducible development browser QA

Use Node.js 26.13.1 and the existing synthetic harness. It clears inherited
application credentials, uses MongoDB Memory Server, seeds only synthetic
accounts/workspaces, and starts Express and Vite locally. It does not read the
repository `.env` or connect to a production database.

PowerShell, Terminal 1:

```powershell
$env:P03_TEST_PASSWORD = 'choose-a-temporary-synthetic-passphrase'
npm exec --offline --yes --package=node@26.13.1 -- node backend/scripts/startLifeP03BrowserHarness.js
```

In Terminal 2, use the same passphrase. If Playwright Core is not already
available in the temporary tools directory, install it there, not in the
project:

```powershell
$env:P03_TEST_PASSWORD = 'choose-a-temporary-synthetic-passphrase'
$tools = Join-Path $env:LOCALAPPDATA 'Temp\life2-p03-tools'
npm install --prefix $tools --no-save playwright-core
$env:P03_PLAYWRIGHT_CORE_DIR = $tools
npm exec --offline --yes --package=node@26.13.1 -- node backend/scripts/testLifeP04Browser.js
```

For the P03 route/shell regression suite, run:

```powershell
npm exec --offline --yes --package=node@26.13.1 -- node backend/scripts/testLifeP03Browser.js
```

The synthetic users are `all-modules@example.test`,
`finance-only@example.test`, `admin-no-workspace@example.test`, and
`workspace-member@example.test`; all use the temporary passphrase selected for
the harness. Open `http://127.0.0.1:5173/` for the public site,
`http://127.0.0.1:5173/login` to sign in, or
`http://127.0.0.1:5173/private` for the authenticated Overview. The development
preview is `http://127.0.0.1:5173/private/overview-preview`. Stop the harness
with Ctrl+C after QA. The login limiter is active; restart the harness before
repeating the full suite.

## Remaining limitations

- Finance, Health, Journal, and Productivity operational data sources and
  persistence remain out of scope; widgets explicitly communicate that state.
- Product Owner visual and functional validation is pending. P04 must not be
  merged until that approval; P05 has not started.
- Repository-wide ESLint remains blocked by the 45 unrelated existing errors.
