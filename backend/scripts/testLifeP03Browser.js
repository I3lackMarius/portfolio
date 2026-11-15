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
    "Set P03_TEST_PASSWORD to the same temporary synthetic password used by the browser harness.",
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
const browserDiagnostics = [];
let passedChecks = 0;
let browser;

const pass = (name) => {
  passedChecks += 1;
  console.log(`PASS ${name}`);
};

const sanitizeConsoleError = (text) =>
  text
    .replace(
      /data:[\w./+-]+;base64,[A-Za-z0-9+/=]+/g,
      "data:[embedded image omitted]",
    )
    .slice(0, 500);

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
    scenario: `context-${browserDiagnostics.length + 1}`,
    pageErrors: [],
    consoleErrorCount: 0,
    consoleErrorSamples: [],
    failedRequests: [],
    cancelledRequests: [],
    httpErrors: [],
  };
  page.on("pageerror", (error) => diagnostics.pageErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") {
      diagnostics.consoleErrorCount += 1;
      if (diagnostics.consoleErrorSamples.length < 12) {
        diagnostics.consoleErrorSamples.push(
          sanitizeConsoleError(message.text()),
        );
      }
    }
  });
  page.on("requestfailed", (request) => {
    const requestUrl = new URL(request.url());
    const failure = request.failure()?.errorText || "failed";
    const description = `${request.method()} ${requestUrl.pathname}: ${failure}`;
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
  browserDiagnostics.push(diagnostics);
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
  const data = await response.json();
  assert.ok(Array.isArray(data.workspaces));
  return data.workspaces;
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
  const pathname = new URL(page.url()).pathname;
  if (pathname === "/private" || pathname === "/private/overview-preview") {
    await page.locator('[data-testid="overview-dashboard"]').waitFor({
      state: "visible",
    });
  } else if (pathname.startsWith("/private/modules/")) {
    await page.waitForFunction(
      () =>
        !document.querySelector('.life-notice[role="status"]') &&
        Boolean(
          document.querySelector(".life-module-page, .life-access-denied"),
        ),
    );
  }
  const overviewWorkspace = page.locator("#life-workspace-title");
  if (await overviewWorkspace.count()) {
    assert.equal((await overviewWorkspace.textContent()).trim(), workspace.name);
  }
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
  const shell = page.locator(".life-shell");
  const currentTheme = await shell.getAttribute("data-theme");
  if (currentTheme !== theme) {
    const themeLabel =
      theme === "dark" ? /dark theme|switch to dark/i : /light theme|switch to light/i;
    await page.getByRole("button", { name: themeLabel }).click();
    await page.locator(`.life-shell[data-theme="${theme}"]`).waitFor();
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

const measureViewport = async (page, expectedViewport, theme, diagnostics) => {
  const measurement = await page.evaluate(() => {
    const luminance = (color) => {
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) throw new Error("Unable to create a contrast-test canvas");
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      const channels = Array.from(context.getImageData(0, 0, 1, 1).data)
        .slice(0, 3);
      const linear = channels.map((channel) => {
        const normalized = channel / 255;
        return normalized <= 0.04045
          ? normalized / 12.92
          : ((normalized + 0.055) / 1.055) ** 2.4;
      });
      return (
        0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]
      );
    };
    const contrast = (foreground, background) => {
      const first = luminance(foreground);
      const second = luminance(background);
      return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
    };
    const shell = document.querySelector(".life-platform-shell");
    const sidebar = document.querySelector(".life-sidebar");
    const main = document.querySelector(".life-main");
    const menuToggle = document.querySelector(".life-menu-toggle");
    const activeLink = sidebar.querySelector(".life-nav-link.is-active");
    const activeLinkStyle = getComputedStyle(activeLink);
    const warningContrasts = Array.from(
      document.querySelectorAll(".life-status-badge--warning"),
    ).map((badge) => {
      const badgeStyle = getComputedStyle(badge);
      return contrast(badgeStyle.color, badgeStyle.backgroundColor);
    });
    const sidebarStyle = getComputedStyle(sidebar);
    const navigationMode =
      getComputedStyle(menuToggle).display !== "none"
        ? "drawer"
        : sidebar.getBoundingClientRect().width <= 100
          ? "compact"
          : "desktop";
    return {
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      documentWidth: document.documentElement.scrollWidth,
      shellWidth: shell.getBoundingClientRect().width,
      sidebarWidth:
        sidebarStyle.visibility === "visible"
          ? sidebar.getBoundingClientRect().width
          : 0,
      sidebarVisibility: sidebarStyle.visibility,
      contentWidth: main.getBoundingClientRect().width,
      navigationMode,
      theme: shell.getAttribute("data-theme"),
      activeNavigationForeground: activeLinkStyle.color,
      activeNavigationBackground: activeLinkStyle.backgroundColor,
      activeNavigationContrast: contrast(
        activeLinkStyle.color,
        activeLinkStyle.backgroundColor,
      ),
      minimumWarningContrast: Math.min(...warningContrasts),
    };
  });

  assert.equal(measurement.innerWidth, expectedViewport.width);
  assert.equal(measurement.innerHeight, expectedViewport.height);
  assert.ok(
    measurement.documentWidth <= measurement.innerWidth,
    `Horizontal overflow at ${expectedViewport.width}x${expectedViewport.height} ${theme}`,
  );
  assert.ok(
    Math.abs(measurement.shellWidth - measurement.innerWidth) <= 1,
    `Shell is not full-width at ${expectedViewport.width}px`,
  );
  assert.ok(measurement.contentWidth > 0);
  assert.equal(measurement.theme, theme);
  assert.ok(
    measurement.activeNavigationContrast >= 4.5,
    `Active navigation contrast is too low at ${expectedViewport.width}px in ${theme}: ${measurement.activeNavigationContrast.toFixed(2)}:1 (${measurement.activeNavigationForeground} on ${measurement.activeNavigationBackground})`,
  );
  assert.ok(
    measurement.minimumWarningContrast >= 4.5,
    `Warning badge contrast is too low at ${expectedViewport.width}px in ${theme}`,
  );
  assert.equal(
    measurement.navigationMode,
    expectedViewport.width <= 760
      ? "drawer"
      : expectedViewport.width <= 1100
        ? "compact"
        : "desktop",
  );

  return {
    ...measurement,
    theme,
    pageErrors: diagnostics.pageErrors.length,
    failedRequests: diagnostics.failedRequests.length,
    cancelledRequests: diagnostics.cancelledRequests.length,
    consoleErrors: diagnostics.consoleErrorCount,
  };
};

const checkDiagnostics = () => {
  const pageErrors = browserDiagnostics.flatMap((entry) => entry.pageErrors);
  const failedRequests = browserDiagnostics.flatMap(
    (entry) => entry.failedRequests,
  );
  const cancelledRequests = browserDiagnostics.flatMap(
    (entry) => entry.cancelledRequests,
  );
  const consoleErrorCount = browserDiagnostics.reduce(
    (count, entry) => count + entry.consoleErrorCount,
    0,
  );
  const consoleErrorSamples = browserDiagnostics.flatMap(
    (entry) => entry.consoleErrorSamples,
  );
  const unexpectedHttpErrors = browserDiagnostics.flatMap((entry) =>
    entry.httpErrors.filter(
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
    cancelledRequests,
    consoleErrorCount,
    consoleErrorSamples,
    expectedAuthHttpErrors: browserDiagnostics
      .flatMap((entry) => entry.httpErrors)
      .filter(({ status }) => status === 401 || status === 403).length,
    unexpectedHttpErrors,
  };
};

const runAllModulesScenario = async () => {
  const { context, page } = await createContext({
    width: 1280,
    height: 800,
  });

  await goto(page, "/");
  await page.locator(".bg-hero-pattern").waitFor({ state: "attached" });
  const portfolioModelResponse = await page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/laptop_holoscreen/scene.gltf",
    { timeout: 20_000 },
  );
  assert.equal(portfolioModelResponse.status(), 200);
  const publicStyleBefore = await page.evaluate(() => ({
    lifeActive: document.body.classList.contains("life-active"),
    animation: getComputedStyle(document.body).animationName,
    cursor: getComputedStyle(document.body).cursor,
  }));
  assert.equal(publicStyleBefore.lifeActive, false);
  pass("public portfolio renders with public body styles");

  await login(page, "all-modules@example.test");
  const workspaces = await listWorkspaces(context);
  const allWorkspace = workspaceByName(workspaces, "All modules");
  const financeWorkspace = workspaceByName(workspaces, "Finance workspace");
  await selectWorkspace(page, allWorkspace);
  await assertModuleLinks(page, moduleKeys);
  pass("all four server-derived entitlements appear in navigation");

  for (const moduleKey of moduleKeys) {
    const moduleLabel =
      moduleKey[0].toUpperCase() + moduleKey.slice(1);
    await page
      .locator(`#life-navigation a[href="/private/modules/${moduleKey}"]`)
      .click();
    await page
      .getByRole("heading", { name: moduleLabel, exact: true })
      .waitFor();
    assert.match(
      await page.locator(".life-module-page").innerText(),
      /not available yet/i,
    );
    assert.equal(await page.locator(".life-module-page table").count(), 0);
  }
  await page.getByRole("link", { name: "Overview", exact: true }).click();
  await page.getByRole("heading", { name: "Overview", exact: true }).waitFor();
  await page.locator('[data-testid="overview-dashboard"]').waitFor({
    state: "visible",
  });
  assert.doesNotMatch(
    await page.locator(".life-overview-page").innerText(),
    /Life Finance · demo|Ristorante|Stipendio/,
  );
  pass("Overview and all four entitled routes navigate without fabricated data");

  await page
    .locator('#life-navigation a[href="/private/modules/finance"]')
    .click();
  await page.getByRole("heading", { name: "Finance", exact: true }).waitFor();
  assert.match(await page.locator(".life-module-page").innerText(), /not available yet/i);
  assert.equal(await page.locator(".life-module-page table").count(), 0);
  pass("entitled but unimplemented module shows no fictitious data");

  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator(".life-platform-shell").waitFor({ state: "visible" });
  await selectWorkspace(page, allWorkspace);
  await page.getByRole("heading", { name: "Finance", exact: true }).waitFor();
  pass("refresh preserves a nested route and revalidates workspace context");

  await setTheme(page, "dark");
  await page.locator('#life-navigation a[href="/private/settings"]').click();
  await page.getByRole("heading", { name: "Settings", exact: true }).waitFor();
  assert.equal(
    await page.locator(".life-platform-shell").getAttribute("data-theme"),
    "dark",
  );
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator('.life-platform-shell[data-theme="dark"]').waitFor();
  await page.getByRole("heading", { name: "Settings", exact: true }).waitFor();
  pass("theme preference persists across private navigation and refresh");

  await selectWorkspace(page, allWorkspace);
  await page
    .locator('#life-navigation a[href="/private/modules/journal"]')
    .click();
  await page.getByRole("heading", { name: "Journal", exact: true }).waitFor();

  let releaseFinanceResponse;
  let resolveFinanceReady;
  let resolveFinanceDelivered;
  const financeReady = new Promise((resolve) => {
    resolveFinanceReady = resolve;
  });
  const financeDelivered = new Promise((resolve) => {
    resolveFinanceDelivered = resolve;
  });
  const financeGate = new Promise((resolve) => {
    releaseFinanceResponse = resolve;
  });
  const contextRouteHandler = async (route) => {
    const requestUrl = new URL(route.request().url());
    if (requestUrl.searchParams.get("tenantId") !== financeWorkspace.id) {
      await route.continue();
      return;
    }

    try {
      const response = await route.fetch();
      resolveFinanceReady(response.status());
      await financeGate;
      await route.fulfill({ response });
      resolveFinanceDelivered();
    } catch (error) {
      resolveFinanceReady(error);
      resolveFinanceDelivered(error);
      throw error;
    }
  };

  await page.route("**/api/life/v1/context*", contextRouteHandler);
  try {
    await page.locator("#life-workspace").selectOption(financeWorkspace.id);
    assert.equal(await financeReady, 200);
    await page.locator("#life-workspace").selectOption(allWorkspace.id);
    await page
      .locator('#life-navigation a[href="/private/modules/journal"]')
      .waitFor({ state: "visible" });
    assert.equal(
      await page.locator("#life-workspace").inputValue(),
      allWorkspace.id,
    );
    releaseFinanceResponse();
    await financeDelivered;
    await page.getByRole("heading", { name: "Journal", exact: true }).waitFor();
    await assertModuleLinks(page, moduleKeys);
  } finally {
    releaseFinanceResponse();
    await page.unroute("**/api/life/v1/context*", contextRouteHandler);
  }
  pass("late context response cannot restore the previous workspace");

  await page.locator("#life-workspace").selectOption(financeWorkspace.id);
  await page
    .getByRole("heading", { name: "Module access denied", exact: true })
    .waitFor();
  await assertModuleLinks(page, ["finance"]);
  pass("workspace switch immediately removes unentitled module routes");

  await page.locator("#life-workspace").selectOption(allWorkspace.id);
  await page
    .locator('#life-navigation a[href="/private/modules/finance"]')
    .click();
  await page.getByRole("heading", { name: "Finance", exact: true }).waitFor();
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator("#life-workspace").waitFor({ state: "visible" });
  await selectWorkspace(page, allWorkspace);
  await page.getByRole("heading", { name: "Finance", exact: true }).waitFor();
  pass("nested module route remains private and rehydrates after refresh");

  await goto(page, "/private/design-lab");
  await page.getByRole("heading", { name: "Design Lab", exact: true }).waitFor();
  for (const viewport of [
    { width: 1280, height: 720 },
    { width: 1440, height: 900 },
    { width: 1920, height: 1080 },
    { width: 2560, height: 1440 },
  ]) {
    for (const theme of ["light", "dark"]) {
      await setTheme(page, theme);
      await page.setViewportSize(viewport);
      const metrics = await page.evaluate(() => ({
        width: window.innerWidth,
        documentWidth: document.documentElement.scrollWidth,
      }));
      assert.equal(metrics.width, viewport.width);
      assert.ok(metrics.documentWidth <= metrics.width);
    }
  }

  await setTheme(page, "light");
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.getByRole("button", { name: "Open modal" }).click();
  const dialog = page.getByRole("dialog", { name: "Preview dialog" });
  await dialog.waitFor({ state: "visible" });
  await page.getByRole("button", { name: "Close", exact: true }).focus();
  await page.keyboard.press("Tab");
  assert.equal(
    await page.locator('[aria-label="Close dialog"]').evaluate(
      (element) => document.activeElement === element,
    ),
    true,
  );
  await page.locator('[aria-label="Close dialog"]').focus();
  await page.keyboard.press("Shift+Tab");
  assert.equal(
    await page.getByRole("button", { name: "Close", exact: true }).evaluate(
      (element) => document.activeElement === element,
    ),
    true,
  );
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
  pass("P02 Design Lab desktop layout and modal focus handling remain valid");

  await goto(page, "/private/not-a-real-page");
  await page.getByRole("heading", { name: "Page not found", exact: true }).waitFor();
  assert.equal(await page.locator(".life-platform-shell").count(), 1);
  pass("unknown private routes remain inside the authenticated shell");

  await goto(page, "/private");
  await page.locator(".life-platform-shell").waitFor({ state: "visible" });
  await selectWorkspace(page, allWorkspace);
  await setTheme(page, "light");
  const sessionCookie = (await context.cookies(`${apiUrl}/auth/me`)).find(
    (cookie) => cookie.httpOnly && /session/i.test(cookie.name),
  );
  assert.ok(sessionCookie, "Expected an HttpOnly synthetic session cookie");
  await page.locator(".life-user-control__summary").click();
  await page.locator(".life-user-menu button").click();
  await page.waitForURL((url) => url.pathname === "/");
  await page.locator(".bg-hero-pattern").waitFor({ state: "attached" });

  const replay = await context.request.get(`${apiUrl}/auth/me`, {
    headers: {
      Cookie: `${sessionCookie.name}=${sessionCookie.value}`,
    },
  });
  assert.equal(replay.status(), 401);
  await goto(page, "/private");
  await page.waitForURL((url) => url.pathname === "/login");
  await goto(page, "/");
  const publicStyleAfter = await page.evaluate(() => ({
    lifeActive: document.body.classList.contains("life-active"),
    animation: getComputedStyle(document.body).animationName,
    cursor: getComputedStyle(document.body).cursor,
  }));
  assert.deepEqual(publicStyleAfter, publicStyleBefore);
  pass("logout revokes the server session and restores public portfolio styles");

  await context.close();
  return { allWorkspace, financeWorkspace };
};

const runFinanceOnlyScenario = async () => {
  const { context, page } = await createContext({
    width: 1280,
    height: 800,
  });
  await login(page, "finance-only@example.test");
  await page.locator('[data-layout="finance-only"]').waitFor();
  await assertModuleLinks(page, ["finance"]);

  for (const moduleKey of ["productivity", "health", "journal"]) {
    await goto(page, `/private/modules/${moduleKey}`);
    await page
      .getByRole("heading", { name: "Module access denied", exact: true })
      .waitFor();
  }
  await goto(page, "/private/modules/finance");
  await page.getByRole("heading", { name: "Finance", exact: true }).waitFor();
  assert.match(await page.locator(".life-module-page").innerText(), /not available yet/i);
  await context.close();
  pass("Finance-only user is denied all other module routes");
};

const runAdminWithoutMembershipScenario = async (allWorkspaceId) => {
  const { context, page } = await createContext({
    width: 1280,
    height: 800,
  });
  await login(page, "admin-no-workspace@example.test");
  await page.getByText(/no active workspace/i).waitFor();
  assert.match(
    await page.locator(".life-overview-access-state").innerText(),
    /no active workspace/i,
  );
  const workspaces = await listWorkspaces(context);
  assert.deepEqual(workspaces, []);

  await goto(page, "/private/modules/finance");
  await page
    .getByRole("heading", { name: "Module access denied", exact: true })
    .waitFor();
  const guessedTenantContext = await context.request.get(
    `${apiUrl}/life/v1/context?tenantId=${allWorkspaceId}`,
  );
  assert.equal(guessedTenantContext.status(), 403);
  const body = await guessedTenantContext.json();
  assert.equal(body.code, "TENANT_ACCESS_DENIED");
  await context.close();
  pass("admin without membership receives no workspace and cannot access another tenant");
};

const runMemberScenario = async () => {
  const { context, page } = await createContext({
    width: 1280,
    height: 800,
  });
  await login(page, "workspace-member@example.test");
  await page.locator('[data-testid="overview-dashboard"]').waitFor();
  const memberWorkspaces = await listWorkspaces(context);
  assert.equal(memberWorkspaces.length, 1);
  const memberContext = await context.request.get(
    `${apiUrl}/life/v1/context?tenantId=${memberWorkspaces[0].id}`,
  );
  assert.equal(memberContext.status(), 200);
  assert.equal((await memberContext.json()).membership.role, "member");
  await assertModuleLinks(page, ["finance"]);
  await context.close();
  pass("non-admin member with valid membership receives only its entitlement");
};

const runResponsiveScenario = async () => {
  const { context, page, diagnostics } = await createContext({
    width: 1920,
    height: 1080,
  });
  await login(page, "all-modules@example.test");
  const workspaces = await listWorkspaces(context);
  const allWorkspace = workspaceByName(workspaces, "All modules");
  await selectWorkspace(page, allWorkspace);
  const metrics = [];

  for (const theme of ["light", "dark"]) {
    await setTheme(page, theme);
    for (const viewport of viewportMatrix) {
      await page.setViewportSize(viewport);
      const row = await measureViewport(page, viewport, theme, diagnostics);
      metrics.push(row);

      if (theme === "light" && viewport.width === 1920) {
        await saveScreenshot(
          page,
          "p03-shell-1920-light.png",
          viewport,
        );
      }
      if (theme === "dark" && viewport.width === 1280) {
        await saveScreenshot(
          page,
          "p03-shell-1280-dark.png",
          viewport,
        );
      }
      if (theme === "light" && viewport.width === 820) {
        await saveScreenshot(
          page,
          "p03-shell-820-light.png",
          viewport,
        );
      }
      if (theme === "light" && viewport.width === 390) {
        await saveScreenshot(
          page,
          "p03-shell-390-light.png",
          viewport,
        );
      }
    }
  }

  await page.setViewportSize({ width: 1920, height: 1080 });
  await setTheme(page, "light");
  await page.locator(".life-user-control__summary").click();
  await page.locator(".life-user-control[open] .life-user-menu").waitFor({
    state: "visible",
  });
  await saveScreenshot(page, "p03-shell-1920-user-menu.png", {
    width: 1920,
    height: 1080,
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await setTheme(page, "dark");
  await page.locator(".life-menu-toggle").click();
  await page.locator('.life-app-layout[data-navigation-open="true"]').waitFor();
  const drawerVisible = await page.locator(".life-sidebar").evaluate(
    (element) => getComputedStyle(element).visibility === "visible",
  );
  assert.equal(drawerVisible, true);
  await saveScreenshot(page, "p03-shell-390-dark-drawer.png", {
    width: 390,
    height: 844,
  });
  await page.keyboard.press("Escape");
  await page.locator('.life-app-layout[data-navigation-open="false"]').waitFor();
  await page.setViewportSize({ width: 1280, height: 720 });
  const resizedMetrics = await measureViewport(
    page,
    { width: 1280, height: 720 },
    "dark",
    diagnostics,
  );
  await setTheme(page, "light");
  assert.equal(resizedMetrics.navigationMode, "desktop");
  pass("mobile drawer opens/closes and dynamic resizing recalculates navigation");

  await context.close();
  return metrics;
};

const main = async () => {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Browser E2E must not run with NODE_ENV=production.");
  }
  await mkdir(screenshotDirectory, { recursive: true });

  const frontendResponse = await fetch(appUrl);
  assert.equal(frontendResponse.status, 200);
  const csrfResponse = await fetch(`${apiUrl}/auth/csrf`, {
    headers: { Origin: appUrl },
  });
  assert.equal(csrfResponse.status, 200);
  const contentResponse = await fetch(`${apiUrl}/content/gb`, {
    headers: { Origin: appUrl },
  });
  assert.equal(contentResponse.status, 200);

  browser = await chromium.launch({
    executablePath: chromePath,
    headless: true,
  });

  const { allWorkspace } = await runAllModulesScenario();
  await runFinanceOnlyScenario();
  await runAdminWithoutMembershipScenario(allWorkspace.id);
  await runMemberScenario();
  const responsiveMetrics = await runResponsiveScenario();
  const diagnostics = checkDiagnostics();

  console.log(`E2E_PASS=${passedChecks}`);
  console.log("RESPONSIVE_MATRIX=" + JSON.stringify(responsiveMetrics));
  console.log("BROWSER_DIAGNOSTICS=" + JSON.stringify(diagnostics));
  console.log(
    "SCREENSHOTS=" +
      JSON.stringify([
        "p03-shell-1920-light.png",
        "p03-shell-1280-dark.png",
        "p03-shell-820-light.png",
        "p03-shell-390-light.png",
        "p03-shell-390-dark-drawer.png",
        "p03-shell-1920-user-menu.png",
      ]),
  );
};

try {
  await main();
} finally {
  await browser?.close();
}
