# Life2.0 P03 — Platform Shell

Status: implementation and browser QA complete; repository-wide ESLint has
pre-existing errors; Product Owner validation pending.

## Scope and implementation

P03 runs inside the existing `life2/p03-platform-shell` branch, based on
`657921d`. It adds an authenticated nested shell without implementing P04 or
operational module data.

- `src/App.jsx` keeps the public portfolio route and nests private routes under
  the existing authentication gate. The development-only Design Lab remains
  protected and lazy-loaded.
- `src/life/PlatformShell.jsx` provides Overview, Finance, Productivity, Health,
  Journal, Settings, workspace selection, theme control, user menu and logout.
  An unknown private path renders a not-found page inside the authenticated
  shell.
- Module navigation and route access use the server context; a missing
  entitlement is denied. Entitled modules remain clearly marked as not
  implemented and show no invented operational data.
- `src/life/LifeProvider.jsx` invalidates old context requests when the selected
  workspace changes, so a delayed response cannot restore an earlier tenant.
  No backend authorization changes were needed.
- `src/life/life.css` supplies the desktop, compact-sidebar and mobile-drawer
  layouts. The page content now uses the full available width instead of a
  1440px cap.
- Dark active-navigation and warning-badge colors use the existing accent and
  surface tokens. Measured contrast is above 4.5:1 in both themes.

## Routes

| Route | Behavior |
| --- | --- |
| `/` | Existing public portfolio |
| `/login` | Existing login |
| `/private` | Authenticated Overview and workspace context |
| `/private/modules/:moduleKey` | Authenticated, entitlement-guarded module placeholder |
| `/private/settings` | Authenticated account, workspace and appearance settings |
| `/private/design-lab` | Authenticated development-only Design Lab |
| Other `/private/*` paths | Authenticated not-found page |

## Synthetic environment and reproducible browser QA

`backend/scripts/startLifeP03BrowserHarness.js` starts the real Express app on
`http://127.0.0.1:5001` and Vite on `http://127.0.0.1:5173`, backed only by
MongoDB Memory Server 7.0.14. It clears inherited application credentials,
uses an empty Vite environment directory, seeds synthetic users/workspaces and
the public locale documents into the ephemeral database, and cleans up on
shutdown. It does not read the repository `.env` or connect to a production
database.

The browser runner launches the installed Chrome headless with Playwright Core,
creates a fresh browser context per authentication scenario, and never uses the
user's Chrome profile. On this machine the browser was
`C:\Program Files\Google\Chrome\Application\chrome.exe` (Chrome
138.0.7204.158).

PowerShell, Terminal 1 (Node 26.13.1):

```powershell
$env:P03_TEST_PASSWORD = 'choose-a-temporary-synthetic-passphrase'
npm exec --offline --yes --package=node@26.13.1 -- node backend/scripts/startLifeP03BrowserHarness.js
```

Wait for the harness to print both local URLs. In Terminal 2, use the same
temporary password and install Playwright Core outside the repository if it is
not already available:

```powershell
$env:P03_TEST_PASSWORD = 'choose-a-temporary-synthetic-passphrase'
$tools = Join-Path $env:LOCALAPPDATA 'Temp\life2-p03-tools'
npm install --prefix $tools --no-save playwright-core
$env:P03_PLAYWRIGHT_CORE_DIR = $tools
npm exec --offline --yes --package=node@26.13.1 -- node backend/scripts/testLifeP03Browser.js
```

`P03_CHROME_PATH` can override the default Chrome executable. Stop the harness
with Ctrl+C after QA. The synthetic login limiter is intentionally active;
restart the harness before repeating the full browser suite.

Synthetic accounts (all use the temporary password selected above):

| Account | Expected access |
| --- | --- |
| `all-modules@example.test` | All four entitlements; two workspaces for switch/race checks |
| `finance-only@example.test` | Finance only |
| `admin-no-workspace@example.test` | Administrator, no memberships |
| `workspace-member@example.test` | Non-admin with a valid Finance membership |

For Product Owner review, start the harness as above, then open
`http://127.0.0.1:5173/` for the public site, `http://127.0.0.1:5173/login`
to sign in, or `http://127.0.0.1:5173/private` for the protected shell.
Use `all-modules@example.test` to inspect workspace switching and all routes.
The Design Lab is at `http://127.0.0.1:5173/private/design-lab` in development
only. This local synthetic environment is not a deployed or publicly hosted
verification URL.

## Authorization and browser results

The Chrome E2E run completed **16/16 scenario checkpoints** (0 failed, 0
skipped). It covered public portfolio rendering, login, all module routes,
workspace loading and switching, the delayed stale-context response, nested
refresh, theme persistence, mobile drawer, unknown private routes, logout,
server-side session revocation, and private-route denial after logout.

| Scenario | Result |
| --- | --- |
| All-entitlement user | Overview and Finance, Productivity, Health and Journal routes navigable; no fabricated data |
| Finance-only user | Finance visible; Productivity, Health and Journal route access denied |
| Admin without membership | Empty workspace list; guessed tenant context returns 403 `TENANT_ACCESS_DENIED`; no privilege bypass |
| Non-admin member | Valid Finance membership loads; only Finance is exposed |
| Workspace switch / delayed response | Entitlements update immediately; stale response does not restore the former workspace |
| Logout | Server returns 204, replay of the captured synthetic session returns 401, and private route redirects to login |

Browser diagnostics recorded **0 unhandled JavaScript errors**, **0 failed
network requests**, and **1 request cancelled by navigation** (`/logo.png`).
Seven expected 401 responses came from unauthenticated auth checks; two
additional public-portfolio console errors are existing Three.js GLTF embedded
texture warnings. No production service or credentials were used.

The Design Lab was exercised in both themes at 1280×720, 1440×900, 1920×1080
and 2560×1440. Its modal was checked for keyboard focus cycling and Escape
close. Production build verification found no Design Lab UI strings or
development component chunk.

## Responsive matrix

Each viewport was measured in Light and Dark mode in the same live browser
session, including dynamic resizing. Document width equaled viewport width in
all 20 measurements; shell width also equaled viewport width. The measured
sidebar/content widths are unchanged between themes.

| Viewport | Document / shell width | Sidebar | Content | Navigation |
| --- | ---: | ---: | ---: | --- |
| 320×568 | 320px | 0px, hidden | 320px | Mobile drawer |
| 390×844 | 390px | 0px, hidden | 390px | Mobile drawer |
| 430×932 | 430px | 0px, hidden | 430px | Mobile drawer |
| 768×1024 | 768px | 76px | 692px | Compact |
| 820×1180 | 820px | 76px | 744px | Compact |
| 1024×768 | 1024px | 76px | 948px | Compact |
| 1280×720 | 1280px | 220px | 1060px | Desktop |
| 1440×900 | 1440px | 220px | 1220px | Desktop |
| 1920×1080 | 1920px | 220px | 1700px | Desktop |
| 2560×1440 | 2560px | 220px | 2340px | Desktop |

No horizontal overflow occurred. The measured Light/Dark minimum contrast ratios
were 13.98:1 / 11.57:1 for the active navigation item and 15.03:1 / 9.22:1 for
warning badges.

## Screenshots and comparison with v0.4

All captures are direct Chrome `page.screenshot()` output at the named viewport
dimensions; none were cropped or rescaled.

- [Desktop 1920×1080 Light](./screenshots/p03-shell-1920-light.png)
- [Laptop 1280×720 Dark](./screenshots/p03-shell-1280-dark.png)
- [Tablet 820×1180 Light](./screenshots/p03-shell-820-light.png)
- [Mobile 390×844 Light](./screenshots/p03-shell-390-light.png)
- [Mobile 390×844 Dark, drawer open](./screenshots/p03-shell-390-dark-drawer.png)
- [Desktop 1920×1080, user menu open](./screenshots/p03-shell-1920-user-menu.png)

The captures were visually reviewed beside the approved
[1920 Light](../design/reference/life2-v04-1920-light.png),
[1280 Dark](../design/reference/life2-v04-1280-dark.png),
[820 Light](../design/reference/life2-v04-820-light.png), and
[390 Light](../design/reference/life2-v04-390-light.png) references.
The approved canvas/surface palette and module accents are retained, and the
shell is full width. P03 is a navigation shell rather than the prototype
dashboard: the Overview is intentionally sparse, the header has workspace,
theme and user controls instead of the prototype's task/calendar widgets, and
the sidebar uses simple glyphs and a neutral surface rather than the reference's
curved purple treatment. The mobile drawer is functional but is not a
pixel-for-pixel recreation. No automated pixel-difference score is claimed.
The final Overview and operational module interfaces remain out of scope for
P03.

## Validation

- Full Node test suite on Node 26.13.1: **99 passed, 0 failed, 0 skipped**.
- Browser E2E on Express + ephemeral MongoDB: **16 scenario checkpoints
  passed**; 20 responsive theme/viewport measurements passed.
- Targeted ESLint on P03-modified JavaScript and configuration files passed
  with `react/prop-types` disabled for the JSX components, matching the
  repository's existing component convention. React Fast Refresh emitted
  non-blocking export-shape warnings.
- Repository-wide `npx eslint .`: **45 pre-existing errors** in unrelated
  files (Node globals, unused parameters/variables, existing prop validation
  and CommonJS globals); no errors were reported for the P03-touched files.
- Production build on Node 26.13.1 with an empty Vite environment directory:
  passed. Design Lab component/UI strings and chunk are absent from production
  assets.
- Build retains existing warnings for stale Browserslist data, `eval` in
  `three-stdlib/libs/lottie.js`, and a 1,344.86 kB minified JavaScript chunk.
- `git diff --check` passed. `.env` is ignored by `.gitignore` and is not
  tracked.

No further OpenCode/Ollama delegation was used during this final QA; no model
patch was applied.

## Remaining limitations

- Overview content, final sidebar artwork, and all operational module features
  are intentionally deferred; no P04 work has started.
- Visual comparison is qualitative, not pixel-difference testing.
- The repository-wide ESLint baseline remains failing as noted above; only
  unrelated existing files are affected.
- The public portfolio's two GLTF embedded texture console warnings were
  observed but are outside P03 and were not modified.

P03 changes are local only. No push, merge, deployment, or `main` modification
was performed.
