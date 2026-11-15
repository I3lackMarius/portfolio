import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDirectory, "../..");
const appUrl = "http://127.0.0.1:5173";
const apiUrl = "http://127.0.0.1:5001/api";
const password = process.env.P03_TEST_PASSWORD;
const chromePath =
  process.env.P03_CHROME_PATH ||
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const screenshotDirectory = path.join(
  projectRoot,
  "docs",
  "life2",
  "screenshots",
);
const moduleKeys = ["finance", "productivity", "health", "journal"];
const viewportMatrix = [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 768, height: 1024 },
  { width: 820, height: 1180 },
  { width: 1024, height: 768 },
  { width: 1280, height: 720 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
  { width: 2560, height: 1440 },
];

if (typeof password !== "string" || password.length < 12) {
  throw new Error(
    "Set P03_TEST_PASSWORD to the temporary synthetic password used by the P03 browser harness.",
  );
}

const requireFromRepository = createRequire(import.meta.url);
const requireFromTemporaryTools = process.env.P03_PLAYWRIGHT_CORE_DIR
  ? createRequire(
      path.join(process.env.P03_PLAYWRIGHT_CORE_DIR, "package.json"),
    )
  : null;
let playwrightCore;
try {
  playwrightCore = requireFromRepository("playwright-core");
} catch (localError) {
  if (!requireFromTemporaryTools) {
    throw new Error(
      "Install playwright-core in a temporary directory and set P03_PLAYWRIGHT_CORE_DIR.",
      { cause: localError },
    );
  }
  playwrightCore = requireFromTemporaryTools("playwright-core");
}

const { chromium } = playwrightCore;
const diagnosticsByContext = [];
let browser;
let completedChecks = 0;

const pass = (description) => {
  completedChecks += 1;
  console.log(`PASS ${description}`);
};

const createContext = async (viewport) => {
  const context = await browser.newContext({
    deviceScaleFactor: 1,
    locale: "en-US",
    reducedMotion: "reduce",
    viewport,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  page.setDefaultNavigationTimeout(20_000);

  const diagnostics = {
    pageErrors: [],
    consoleErrors: [],
    failedRequests: [],
    cancelledRequests: [],
    httpErrors: [],
  };
  page.on("pageerror", (error) => diagnostics.pageErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" && diagnostics.consoleErrors.length < 10) {
      diagnostics.consoleErrors.push(message.text().slice(0, 400));
    }
  });
  page.on("requestfailed", (request) => {
    const failure = request.failure()?.errorText || "failed";
    const description = `${request.method()} ${new URL(request.url()).pathname}: ${failure}`;
    if (failure === "net::ERR_ABORTED") {
      diagnostics.cancelledRequests.push(description);
    } else {
      diagnostics.failedRequests.push(description);
    }
  });
  page.on("response", (response) => {
    if (response.status() >= 400) {
      diagnostics.httpErrors.push({
        path: new URL(response.url()).pathname,
        status: response.status(),
      });
    }
  });
  diagnosticsByContext.push(diagnostics);
  return { context, page, diagnostics };
};

const goto = async (page, pathname) => {
  const response = await page.goto(`${appUrl}${pathname}`, {
    waitUntil: "domcontentloaded",
  });
  assert.equal(response?.status(), 200, `Unable to load ${pathname}`);
};

const login = async (page, email) => {
  await goto(page, "/login");
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(password);
  await page.locator("form button[type='submit']").click();
  await page.waitForURL((url) => url.pathname.startsWith("/private"));
  await page.locator(".life-platform-shell").waitFor({ state: "visible" });
};

const listWorkspaces = async (context) => {
  const response = await context.request.get(`${apiUrl}/life/v1/workspaces`);
  assert.equal(response.status(), 200);
  const { workspaces } = await response.json();
  assert.ok(Array.isArray(workspaces));
  return workspaces;
};

const workspaceByName = (workspaces, name) => {
  const workspace = workspaces.find((entry) => entry.name === name);
  assert.ok(workspace, `Synthetic workspace "${name}" was not returned`);
  return workspace;
};

const selectWorkspace = async (page, workspace) => {
  const selector = page.locator("#life-workspace");
  await selector.waitFor({ state: "visible" });
  await selector.selectOption(workspace.id);
  assert.equal(await selector.inputValue(), workspace.id);
  await page.locator('[data-testid="overview-dashboard"]').waitFor({
    state: "visible",
  });
};

const assertModuleLinks = async (page, expectedKeys) => {
  for (const moduleKey of moduleKeys) {
    const count = await page
      .locator(`#life-navigation a[href="/private/modules/${moduleKey}"]`)
      .count();
    assert.equal(
      count,
      expectedKeys.includes(moduleKey) ? 1 : 0,
      `${moduleKey} navigation entitlement mismatch`,
    );
  }
};

const setTheme = async (page, theme) => {
  const shell = page.locator(".life-platform-shell");
  if ((await shell.getAttribute("data-theme")) !== theme) {
    const label =
      theme === "dark"
        ? /dark theme|switch to dark/i
        : /light theme|switch to light/i;
    await page.getByRole("button", { name: label }).click();
    await page.locator(`.life-platform-shell[data-theme="${theme}"]`).waitFor();
  }
  assert.equal(await shell.getAttribute("data-theme"), theme);
};

const saveScreenshot = async (page, name, viewport) => {
  const filePath = path.join(screenshotDirectory, name);
  const image = await page.screenshot({
    animations: "disabled",
    fullPage: false,
    path: filePath,
  });
  assert.equal(image.readUInt32BE(16), viewport.width);
  assert.equal(image.readUInt32BE(20), viewport.height);
  return path.relative(projectRoot, filePath).replaceAll("\\", "/");
};

const measureViewport = async (page, viewport, theme, diagnostics) => {
  await page.setViewportSize(viewport);
  await page.waitForFunction(
    ({ width, height }) =>
      window.innerWidth === width &&
      window.innerHeight === height &&
      Boolean(document.querySelector('[data-testid="overview-dashboard"]')),
    viewport,
  );
  const measurement = await page.evaluate(() => {
    const rect = (selector) => {
      const element = document.querySelector(selector);
      if (!element) return null;
      const bounds = element.getBoundingClientRect();
      return {
        x: Math.round(bounds.x),
        width: Math.round(bounds.width),
        height: Math.round(bounds.height),
      };
    };
    const shell = document.querySelector(".life-platform-shell");
    const sidebar = document.querySelector(".life-sidebar");
    const toggle = document.querySelector(".life-menu-toggle");
    const grid = document.querySelector('[data-testid="overview-grid"]');
    const sidebarStyle = getComputedStyle(sidebar);
    const navigationMode =
      getComputedStyle(toggle).display !== "none"
        ? "drawer"
        : sidebar.getBoundingClientRect().width <= 100
          ? "compact"
          : "desktop";
    const gridColumns =
      getComputedStyle(grid).gridTemplateColumns.split(/\s+/).length;
    return {
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      documentWidth: document.documentElement.scrollWidth,
      shell: rect(".life-platform-shell"),
      sidebar:
        sidebarStyle.visibility === "visible" &&
        sidebarStyle.display !== "none"
          ? rect(".life-sidebar")
          : { x: 0, width: 0, height: 0 },
      content: rect(".life-main"),
      overview: rect(".life-overview-page"),
      navigationMode,
      gridColumns,
      gridMode: grid.dataset.layout,
      theme: shell.getAttribute("data-theme"),
    };
  });

  assert.equal(measurement.innerWidth, viewport.width);
  assert.equal(measurement.innerHeight, viewport.height);
  assert.ok(
    measurement.documentWidth <= viewport.width,
    `Horizontal document overflow at ${viewport.width}x${viewport.height} ${theme}`,
  );
  assert.ok(
    Math.abs(measurement.shell.width - viewport.width) <= 1,
    `Shell is not full-width at ${viewport.width}px`,
  );
  assert.ok(measurement.content.width > 0);
  assert.ok(measurement.overview.width > 0);
  assert.equal(measurement.theme, theme);

  const expectedColumns =
    measurement.overview.width <= 620
      ? 1
      : measurement.overview.width < 1080
        ? 2
        : measurement.gridMode === "full"
          ? 3
          : 2;
  assert.equal(
    measurement.gridColumns,
    expectedColumns,
    `Unexpected Overview column count at ${viewport.width}px in ${theme}`,
  );
  assert.equal(
    measurement.navigationMode,
    viewport.width <= 760
      ? "drawer"
      : viewport.width <= 1100
        ? "compact"
        : "desktop",
  );

  return {
    ...measurement,
    theme,
    pageErrors: diagnostics.pageErrors.length,
    failedRequests: diagnostics.failedRequests.length,
  };
};

const verifyAllModulesOverview = async () => {
  const { context, page, diagnostics } = await createContext({
    width: 1280,
    height: 800,
  });
  await goto(page, "/");
  await page.locator(".bg-hero-pattern").waitFor({ state: "attached" });
  assert.equal(
    await page.locator('[data-testid="overview-dashboard"]').count(),
    0,
  );
  const publicStyleBefore = await page.evaluate(() => ({
    lifeActive: document.body.classList.contains("life-active"),
    animation: getComputedStyle(document.body).animationName,
    cursor: getComputedStyle(document.body).cursor,
  }));
  assert.equal(publicStyleBefore.lifeActive, false);

  await login(page, "all-modules@example.test");
  const workspaces = await listWorkspaces(context);
  const allWorkspace = workspaceByName(workspaces, "All modules");
  const financeWorkspace = workspaceByName(workspaces, "Finance workspace");
  const screenshots = [];
  await selectWorkspace(page, allWorkspace);
  await assertModuleLinks(page, moduleKeys);
  assert.equal(
    await page.locator('[data-testid^="overview-widget-"]').count(),
    7,
  );
  const runtimeText = await page.locator(".life-overview-page").innerText();
  assert.match(runtimeText, /No live Finance balance/);
  assert.match(runtimeText, /No live Productivity schedule/);
  assert.doesNotMatch(runtimeText, /Life Finance · demo|Ristorante|Stipendio/);
  pass("all-entitlement workspace renders seven widgets without demo data");

  await goto(page, "/private/overview-preview");
  await page.locator(".life-platform-shell").waitFor({ state: "visible" });
  await selectWorkspace(page, allWorkspace);
  assert.match(
    await page.locator("body").innerText(),
    /Synthetic preview only/,
    "Authenticated Overview preview banner should be visible",
  );
  assert.match(await page.locator(".life-overview-page").innerText(), /Ristorante/);
  assert.match(await page.locator(".life-overview-page").innerText(), /Life Finance/);
  await setTheme(page, "light");
  await page.setViewportSize({ width: 1920, height: 1080 });
  screenshots.push(
    await saveScreenshot(
      page,
      "p04-overview-preview-1920-light.png",
      { width: 1920, height: 1080 },
    ),
  );
  const previewStates = page.getByTestId("overview-preview-state");
  await previewStates.selectOption("loading");
  await page.locator(".life-overview-state--loading").first().waitFor();
  await previewStates.selectOption("empty");
  await page.locator(".life-overview-state--empty").first().waitFor();
  await previewStates.selectOption("unavailable");
  await page.locator(".life-overview-state--unavailable").first().waitFor();
  await previewStates.selectOption("error");
  await page.locator(".life-overview-state--error").first().waitFor();
  assert.ok(await page.locator('[role="alert"]').count());
  pass("authenticated development preview covers loading, empty, unavailable and error states");

  await goto(page, "/private");
  await selectWorkspace(page, allWorkspace);
  const responsiveMetrics = [];
  for (const theme of ["light", "dark"]) {
    await setTheme(page, theme);
    for (const viewport of viewportMatrix) {
      const row = await measureViewport(page, viewport, theme, diagnostics);
      responsiveMetrics.push(row);

      if (theme === "light" && viewport.width === 1920) {
        screenshots.push(
          await saveScreenshot(
            page,
            "p04-overview-1920-light.png",
            viewport,
          ),
        );
      }
      if (theme === "dark" && viewport.width === 1280) {
        screenshots.push(
          await saveScreenshot(
            page,
            "p04-overview-1280-dark.png",
            viewport,
          ),
        );
      }
      if (theme === "light" && viewport.width === 820) {
        screenshots.push(
          await saveScreenshot(
            page,
            "p04-overview-820-light.png",
            viewport,
          ),
        );
      }
      if (theme === "light" && viewport.width === 390) {
        screenshots.push(
          await saveScreenshot(
            page,
            "p04-overview-390-light.png",
            viewport,
          ),
        );
      }
      if (theme === "dark" && viewport.width === 1920) {
        screenshots.push(
          await saveScreenshot(
            page,
            "p04-overview-1920-dark.png",
            viewport,
          ),
        );
      }
    }
  }

  const resizeMetrics = [];
  for (const viewport of [
    { width: 1920, height: 1080 },
    { width: 390, height: 844 },
    { width: 820, height: 1180 },
    { width: 1280, height: 720 },
  ]) {
    resizeMetrics.push(
      await measureViewport(page, viewport, "dark", diagnostics),
    );
  }
  pass("20 responsive viewport/theme measurements and four dynamic resizes pass");

  const mobileViewport = { width: 390, height: 844 };
  await setTheme(page, "dark");
  await page.setViewportSize(mobileViewport);
  await page.getByRole("button", { name: /open navigation/i }).click();
  await page.locator(".life-sidebar").waitFor({ state: "visible" });
  screenshots.push(
    await saveScreenshot(
      page,
      "p04-overview-390-dark-drawer.png",
      mobileViewport,
    ),
  );
  await page.locator(".life-nav-overlay").click({
    position: {
      x: mobileViewport.width - 8,
      y: Math.round(mobileViewport.height / 2),
    },
  });
  await page.locator(".life-sidebar").waitFor({ state: "hidden" });
  pass("mobile navigation drawer opens and closes; Dark drawer screenshot captured");

  await setTheme(page, "light");
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.locator(".life-user-control__summary").click();
  await page.locator(".life-user-menu").waitFor({ state: "visible" });
  screenshots.push(
    await saveScreenshot(
      page,
      "p04-overview-1920-user-menu.png",
      { width: 1920, height: 1080 },
    ),
  );

  await page.locator(".life-user-control__summary").click();
  await page.locator("#life-workspace").selectOption(financeWorkspace.id);
  await page.locator('[data-layout="finance-only"]').waitFor();
  assert.equal(
    await page.locator('[data-testid^="overview-widget-"]').count(),
    3,
  );
  await assertModuleLinks(page, ["finance"]);
  assert.doesNotMatch(
    await page.locator(".life-overview-page").innerText(),
    /No live Productivity schedule|No live activity series/,
  );
  pass("workspace switch renders only Finance Overview widgets and navigation");

  await context.close();
  return {
    screenshots,
    responsiveMetrics,
    resizeMetrics,
    publicStyleBefore,
  };
};

const verifyFinanceOnlyAndNoMembership = async () => {
  const financeScenario = await createContext({
    width: 1280,
    height: 800,
  });
  await login(financeScenario.page, "finance-only@example.test");
  await financeScenario.page
    .locator('[data-layout="finance-only"]')
    .waitFor();
  assert.equal(
    await financeScenario.page.locator('[data-testid^="overview-widget-"]').count(),
    3,
  );
  await assertModuleLinks(financeScenario.page, ["finance"]);
  for (const moduleKey of ["productivity", "health", "journal"]) {
    await goto(financeScenario.page, `/private/modules/${moduleKey}`);
    await financeScenario.page
      .getByRole("heading", { name: "Module access denied", exact: true })
      .waitFor();
  }
  await financeScenario.context.close();
  pass("Finance-only user sees only three finance-safe widgets and cannot open other modules");

  const noMembership = await createContext({
    width: 1280,
    height: 800,
  });
  await login(noMembership.page, "admin-no-workspace@example.test");
  await noMembership.page
    .getByText(/no active workspace|no workspace is available/i)
    .first()
    .waitFor();
  assert.equal(
    await noMembership.page.locator('[data-testid="overview-dashboard"]').count(),
    0,
  );
  await goto(noMembership.page, "/private/modules/finance");
  await noMembership.page
    .getByRole("heading", { name: "Module access denied", exact: true })
    .waitFor();
  await noMembership.context.close();
  pass("account without membership receives no Overview data or module access");
};

const checkDiagnostics = () => {
  const pageErrors = diagnosticsByContext.flatMap(
    ({ pageErrors: errors }) => errors,
  );
  const failedRequests = diagnosticsByContext.flatMap(
    ({ failedRequests: requests }) => requests,
  );
  const unexpectedHttpErrors = diagnosticsByContext.flatMap(({ httpErrors }) =>
    httpErrors.filter(
      ({ path: responsePath, status }) =>
        !(
          (status === 401 && responsePath === "/api/auth/me") ||
          (status === 403 && responsePath === "/api/life/v1/context")
        ),
    ),
  );
  assert.deepEqual(pageErrors, [], "Unhandled browser JavaScript errors");
  assert.deepEqual(failedRequests, [], "Failed browser network requests");
  assert.deepEqual(unexpectedHttpErrors, [], "Unexpected HTTP error responses");
  return {
    pageErrors,
    failedRequests,
    expectedAuthHttpErrors: diagnosticsByContext
      .flatMap(({ httpErrors }) => httpErrors)
      .filter(({ status }) => status === 401 || status === 403).length,
    consoleErrorSamples: diagnosticsByContext.flatMap(
      ({ consoleErrors }) => consoleErrors,
    ),
  };
};

const verifyHarness = async () => {
  const [appResponse, apiResponse] = await Promise.all([
    fetch(appUrl, { signal: AbortSignal.timeout(5_000) }),
    fetch(`${apiUrl}/auth/me`, { signal: AbortSignal.timeout(5_000) }),
  ]);
  assert.equal(appResponse.status, 200);
  assert.equal(apiResponse.status, 401);
};

try {
  await verifyHarness();
  await mkdir(screenshotDirectory, { recursive: true });
  browser = await chromium.launch({
    executablePath: chromePath,
    headless: true,
  });
  const allModulesResults = await verifyAllModulesOverview();
  await verifyFinanceOnlyAndNoMembership();
  const diagnostics = checkDiagnostics();
  console.log(
    JSON.stringify(
      {
        completedChecks,
        responsiveMetrics: allModulesResults.responsiveMetrics,
        resizeMetrics: allModulesResults.resizeMetrics,
        screenshots: allModulesResults.screenshots,
        publicStyleBefore: allModulesResults.publicStyleBefore,
        diagnostics,
      },
      null,
      2,
    ),
  );
  console.log(`P04 browser checks passed: ${completedChecks}`);
} finally {
  await browser?.close();
}
