import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import process from "node:process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDirectory, "../..");
const harnessPath = path.join(
  scriptDirectory,
  "startLifeP06CBrowserHarness.js",
);
const appUrl = "http://127.0.0.1:5174";
const apiUrl = "http://127.0.0.1:5002/api";
const chromePath =
  process.env.P06C_CHROME_PATH ||
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const screenshotDirectory = path.join(
  projectRoot,
  "docs",
  "life2",
  "screenshots",
);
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
const syntheticPassword = `P06C-${randomBytes(24).toString("base64url")}!`;

let requirePlaywrightCore = createRequire(import.meta.url);
if (process.env.P06C_PLAYWRIGHT_CORE_DIR) {
  requirePlaywrightCore = createRequire(
    path.join(process.env.P06C_PLAYWRIGHT_CORE_DIR, "package.json"),
  );
}

let chromium;
try {
  ({ chromium } = requirePlaywrightCore("playwright-core"));
} catch (error) {
  throw new Error(
    "Install playwright-core in a temporary directory and set P06C_PLAYWRIGHT_CORE_DIR.",
    { cause: error },
  );
}

const diagnostics = [];
const screenshotFiles = [];
const responsiveResults = [];
let passed = 0;
let browser;
let harnessProcess;
let activeFinanceWorkspace;

const pass = (name) => {
  passed += 1;
  console.log(`PASS ${name}`);
};

const sanitizeConsoleError = (value) =>
  value
    .replace(
      /data:[\w./+-]+;base64,[A-Za-z0-9+/=]+/g,
      "data:[embedded image omitted]",
    )
    .slice(0, 500);

const waitForHarness = async () => {
  const deadline = Date.now() + 120_000;
  let lastError;
  while (Date.now() < deadline) {
    if (harnessProcess.exitCode !== null) {
      throw new Error(
        `Synthetic P06C harness exited with code ${harnessProcess.exitCode}.`,
      );
    }
    try {
      const [frontend, csrf, content] = await Promise.all([
        fetch(appUrl, { signal: AbortSignal.timeout(3000) }),
        fetch(`${apiUrl}/auth/csrf`, {
          headers: { Origin: appUrl },
          signal: AbortSignal.timeout(3000),
        }),
        fetch(`${apiUrl}/content/gb`, {
          headers: { Origin: appUrl },
          signal: AbortSignal.timeout(3000),
        }),
      ]);
      assert.equal(frontend.status, 200);
      assert.equal(csrf.status, 200);
      assert.equal(content.status, 200);
      return;
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  throw new Error("Synthetic P06C harness did not become ready.", {
    cause: lastError,
  });
};

const createContext = async (viewport = { width: 1280, height: 800 }) => {
  const context = await browser.newContext({
    deviceScaleFactor: 1,
    locale: "en-US",
    reducedMotion: "reduce",
    viewport,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  page.setDefaultNavigationTimeout(20_000);
  const record = {
    scenario: `browser-context-${diagnostics.length + 1}`,
    pageErrors: [],
    consoleErrorCount: 0,
    consoleErrorSamples: [],
    expectedAuthConsoleErrors: 0,
    failedRequests: [],
    cancelledRequests: [],
    blockedExternalRequests: [],
    httpErrors: [],
  };
  page.on("pageerror", (error) => record.pageErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    if (message.text().includes("401 (Unauthorized)")) {
      record.expectedAuthConsoleErrors += 1;
      return;
    }
    if (message.text().includes("net::ERR_FAILED")) {
      record.blockedExternalConsoleErrors =
        (record.blockedExternalConsoleErrors || 0) + 1;
      return;
    }
    record.consoleErrorCount += 1;
    if (record.consoleErrorSamples.length < 10) {
      record.consoleErrorSamples.push(sanitizeConsoleError(message.text()));
    }
  });
  page.on("response", (response) => {
    if (response.status() >= 400) {
      record.httpErrors.push({
        path: new URL(response.url()).pathname,
        status: response.status(),
      });
    }
  });
  const allowedOrigins = new Set([
    new URL(appUrl).origin,
    new URL(apiUrl).origin,
    "https://auth.enablebanking.com",
  ]);
  await context.route("**/*", async (route) => {
    const requestUrl = new URL(route.request().url());
    if (allowedOrigins.has(requestUrl.origin)) {
      await route.continue();
      return;
    }
    record.blockedExternalRequests.push(
      `${route.request().method()} ${requestUrl.origin}${requestUrl.pathname}`,
    );
    await route.abort();
  });
  page.on("requestfailed", (request) => {
    const requestUrl = new URL(request.url());
    if (!allowedOrigins.has(requestUrl.origin)) return;
    const reason = request.failure()?.errorText || "failed";
    const description = `${request.method()} ${requestUrl.origin}${requestUrl.pathname}: ${reason}`;
    if (reason === "net::ERR_ABORTED") {
      record.cancelledRequests.push(description);
    } else {
      record.failedRequests.push(description);
    }
  });
  diagnostics.push(record);
  return { context, page, record };
};

const goto = async (page, pathname) => {
  const response = await page.goto(`${appUrl}${pathname}`, {
    waitUntil: "domcontentloaded",
  });
  assert.equal(response?.status(), 200, `Unable to open ${pathname}`);
};

const readPublicAppearance = (page) =>
  page.evaluate(() => {
    const hero = document.querySelector(".bg-hero-pattern");
    const heroStyle = getComputedStyle(hero);
    return {
      bodyClass: document.body.className,
      bodyBackground: getComputedStyle(document.body).backgroundColor,
      heroBackground: heroStyle.backgroundColor,
      heroImage: heroStyle.backgroundImage,
      heroFont: heroStyle.fontFamily,
    };
  });

const login = async (page, email) => {
  await goto(page, "/login");
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(syntheticPassword);
  await page.locator("form button[type='submit']").click();
  await page.waitForURL((url) => url.pathname.startsWith("/private"));
  await page.locator(".life-platform-shell").waitFor({ state: "visible" });
};

const listWorkspaces = async (context) => {
  const response = await context.request.get(`${apiUrl}/life/v1/workspaces`);
  assert.equal(response.status(), 200);
  const result = await response.json();
  assert.ok(Array.isArray(result.workspaces));
  return result.workspaces;
};

const workspaceByName = (workspaces, name) => {
  const result = workspaces.find((workspace) => workspace.name === name);
  assert.ok(result, `Synthetic workspace "${name}" was not returned`);
  return result;
};

const selectWorkspace = async (page, workspace) => {
  await page.waitForFunction(
    () =>
      document.querySelector("#life-workspace") ||
      document.querySelector(".life-workspace-current"),
  );
  const selector = page.locator("#life-workspace");
  if (await selector.count()) {
    await selector.selectOption(workspace.id);
  } else {
    await page
      .locator(".life-workspace-current")
      .filter({ hasText: workspace.name })
      .waitFor({ state: "visible" });
  }
  await page
    .locator('#life-navigation a[href="/private/modules/finance"]')
    .waitFor({ state: "visible" });
};

const navigateFinance = async (page) => {
  await page.locator('#life-navigation a[href="/private/modules/finance"]').click();
  await page.locator(".life-finance").waitFor({ state: "visible" });
};

const setTheme = async (page, theme) => {
  const shell = page.locator(".life-platform-shell");
  if ((await shell.getAttribute("data-theme")) !== theme) {
    const label =
      theme === "dark"
        ? /dark theme|switch to dark/i
        : /light theme|switch to light/i;
    await page.getByRole("button", { name: label }).click();
  }
  await page.locator(`.life-platform-shell[data-theme="${theme}"]`).waitFor();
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
  screenshotFiles.push(path.relative(projectRoot, filePath).replaceAll("\\", "/"));
};

const activeFinanceTabIsVisible = (page) =>
  page.evaluate(() => {
    const navigation = document.querySelector(".life-finance-tabs");
    const activeTab = navigation?.querySelector("button.is-active");
    if (!navigation || !activeTab) return false;
    const navigationRect = navigation.getBoundingClientRect();
    const tabRect = activeTab.getBoundingClientRect();
    return (
      tabRect.left >= navigationRect.left - 1 &&
      tabRect.right <= navigationRect.right + 1
    );
  });

const approveSyntheticBank = async (page) => {
  await page.route("https://auth.enablebanking.com/**", async (route) => {
    const authorizationUrl = new URL(route.request().url());
    const state = authorizationUrl.searchParams.get("state");
    const redirectUrl = authorizationUrl.searchParams.get("redirect_uri");
    assert.ok(state);
    assert.ok(redirectUrl);
    const callback = new URL(redirectUrl);
    callback.searchParams.set("state", state);
    callback.searchParams.set("code", `synthetic-code-${state}`);
    const href = callback.href.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
    await route.fulfill({
      status: 200,
      contentType: "text/html",
      body: `<!doctype html><html><body><main><h1>Synthetic bank authentication</h1><a id="approve-synthetic-bank" href="${href}">Approve synthetic bank access</a></main></body></html>`,
    });
  });
};

const connectSyntheticBank = async (page, { renew = false } = {}) => {
  const text = renew ? "Renew consent" : "Connect a bank";
  await page.getByRole("button", { name: text, exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Country code").fill("IT");
  await dialog.getByRole("button", { name: "Load banks" }).click();
  await dialog.getByRole("combobox", { name: "Choose a bank" }).selectOption({
    label: "Synthetic AIS Bank · IT",
  });
  await dialog.getByRole("button", { name: "Review authorization" }).click();
  await dialog.getByRole("button", { name: "Continue to bank" }).click();
  await page.waitForURL((url) => url.hostname === "auth.enablebanking.com");
  await page
    .getByRole("link", { name: "Approve synthetic bank access" })
    .click();
  await page.locator('[data-callback-status="success"]').waitFor({
    state: "visible",
  });
  await page.getByRole("link", { name: "Return to Finance" }).click();
  await selectWorkspace(page, activeFinanceWorkspace);
  await page.locator(".life-finance").waitFor({ state: "visible" });
  await page.getByRole("button", { name: "Banking", exact: true }).click();
  await page.locator(".life-bank-connection").first().waitFor({
    state: "visible",
  });
};

const waitForCompletedSync = async (context, tenantId) => {
  const deadline = Date.now() + 30_000;
  let latestStatus = "not_started";
  while (Date.now() < deadline) {
    const connectionsResponse = await context.request.get(
      `${apiUrl}/life/v1/finance/banking/connections`,
      { params: { tenantId } },
    );
    assert.equal(connectionsResponse.status(), 200);
    const connections = await connectionsResponse.json();
    const connection = connections.find(
      (item) =>
        item.aspsp.name === "Synthetic AIS Bank" &&
        item.status === "authorized",
    );
    assert.ok(connection, "Authorized synthetic bank connection was not found");
    const detailResponse = await context.request.get(
      `${apiUrl}/life/v1/finance/banking/connections/${connection.id}`,
      { params: { tenantId } },
    );
    assert.equal(detailResponse.status(), 200);
    const details = await detailResponse.json();
    const eurAccount = details.accounts.find((account) => account.currency === "EUR");
    assert.ok(eurAccount, "Linked synthetic EUR account was not found");
    const runsResponse = await context.request.get(
      `${apiUrl}/life/v1/finance/banking/connections/${connection.id}/accounts/${eurAccount.id}/sync-runs`,
      { params: { tenantId, limit: 10 } },
    );
    assert.equal(runsResponse.status(), 200);
    const { items } = await runsResponse.json();
    const run = items[0];
    latestStatus = run?.status || "not_started";
    if (latestStatus === "completed") {
      return { connection, eurAccount, run };
    }
    assert.notEqual(latestStatus, "failed", "The synthetic sync run failed");
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Synthetic sync did not complete; final status: ${latestStatus}`);
};

const measureViewport = async (page, viewport, theme, record) => {
  const measurement = await page.evaluate(() => {
    const shell = document.querySelector(".life-platform-shell");
    const sidebar = document.querySelector(".life-sidebar");
    const main = document.querySelector(".life-main");
    const content = document.querySelector("#life-page-content");
    const menuToggle = document.querySelector(".life-menu-toggle");
    const appLayout = document.querySelector(".life-app-layout");
    const sidebarStyle = getComputedStyle(sidebar);
    const menuVisible = getComputedStyle(menuToggle).display !== "none";
    const navigationOpen =
      appLayout?.getAttribute("data-navigation-open") === "true";
    const navigationMode = menuVisible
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
        sidebarStyle.visibility === "visible" &&
        (navigationMode !== "drawer" || navigationOpen)
          ? sidebar.getBoundingClientRect().width
          : 0,
      contentWidth: content.getBoundingClientRect().width,
      mainWidth: main.getBoundingClientRect().width,
      navigationMode,
      navigationOpen,
      theme: shell.getAttribute("data-theme"),
    };
  });
  assert.equal(measurement.innerWidth, viewport.width);
  assert.equal(measurement.innerHeight, viewport.height);
  assert.ok(
    measurement.documentWidth <= viewport.width,
    `Horizontal document overflow at ${viewport.width}x${viewport.height} (${theme}).`,
  );
  assert.ok(
    Math.abs(measurement.shellWidth - viewport.width) <= 1,
    `Platform shell is not full width at ${viewport.width}px.`,
  );
  assert.ok(measurement.contentWidth > 0);
  assert.equal(measurement.theme, theme);
  responsiveResults.push({
    ...measurement,
    pageErrors: record.pageErrors.length,
    consoleErrors: record.consoleErrorCount,
    failedRequests: record.failedRequests.length,
  });
  return measurement;
};

const runOwnerScenario = async () => {
  const { context, page, record } = await createContext();
  await approveSyntheticBank(page);
  await goto(page, "/");
  await page.locator(".bg-hero-pattern").waitFor({ state: "attached" });
  const publicAppearance = await readPublicAppearance(page);
  assert.equal(
    await page.locator(".life-platform-shell").count(),
    0,
    "The public portfolio should not render the private shell.",
  );
  pass("public portfolio loads independently of the private Finance application");

  await login(page, "banking-owner@example.test");
  const workspaces = await listWorkspaces(context);
  const financeWorkspace = workspaceByName(
    workspaces,
    "Synthetic Finance workspace",
  );
  activeFinanceWorkspace = financeWorkspace;
  const noFinanceWorkspace = workspaceByName(
    workspaces,
    "Synthetic workspace without Finance",
  );
  await selectWorkspace(page, financeWorkspace);
  await navigateFinance(page);
  pass("Finance entitlement and tenant selection resolve from the backend");

  await page.locator("#life-workspace").selectOption(noFinanceWorkspace.id);
  await page.locator(".life-access-denied").waitFor({ state: "visible" });
  assert.equal(
    await page.locator('#life-navigation a[href="/private/modules/finance"]').count(),
    0,
  );
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator("#life-workspace").waitFor({ state: "visible" });
  await page.locator("#life-workspace").selectOption(noFinanceWorkspace.id);
  await page.locator(".life-access-denied").waitFor({ state: "visible" });
  pass("direct Finance navigation is denied in a workspace without entitlement");
  await page.locator("#life-workspace").selectOption(financeWorkspace.id);
  await page.locator(".life-finance").waitFor({ state: "visible" });

  await navigateFinance(page);
  const tabs = page.locator(".life-finance-tabs");
  await tabs.getByRole("button", { name: "Accounts", exact: true }).click();
  await page.getByRole("heading", { name: "Synthetic checking" }).waitFor();
  await tabs.getByRole("button", { name: "Banking", exact: true }).click();
  await page.locator(".life-bank").waitFor({ state: "visible" });
  await page.getByRole("button", { name: "Connect a bank" }).waitFor({
    state: "visible",
  });
  await connectSyntheticBank(page);
  pass("dynamic bank catalog, explicit read-only consent, and server callback succeed");

  const bankConnection = page
    .locator(".life-bank-connection")
    .filter({ hasText: "Synthetic AIS Bank" })
    .first();
  await bankConnection.getByRole("button", { name: "Manage accounts" }).click();
  const bankAccounts = bankConnection.locator(".life-bank-account");
  await bankAccounts.nth(0).waitFor({ state: "visible" });
  const eurAccount = bankAccounts.filter({ hasText: "EUR" }).first();
  await eurAccount
    .getByRole("combobox", { name: "Choose an existing Finance account" })
    .selectOption({ label: "Synthetic checking" });
  await eurAccount.getByRole("button", { name: "Link account" }).click();
  await bankConnection
    .locator('.life-bank-account[data-account-link-status="linked"]')
    .filter({ hasText: "EUR" })
    .waitFor({ state: "visible" });

  const usdAccount = bankAccounts.filter({ hasText: "USD" }).first();
  await usdAccount.getByRole("button", { name: "Create a Finance account" }).click();
  await usdAccount.getByLabel("Finance account name").fill("Synthetic bank reserve");
  await usdAccount.getByLabel("Account type").selectOption("savings");
  await usdAccount.getByRole("button", { name: "Create and link" }).click();
  await bankConnection
    .locator('.life-bank-account[data-account-link-status="linked"]')
    .filter({ hasText: "USD" })
    .waitFor({ state: "visible" });
  pass("bank accounts map explicitly; creating a Finance account does not create an opening balance");

  await bankConnection.getByRole("button", { name: "Refresh consent" }).click();
  await page
    .getByRole("status")
    .filter({ hasText: "Consent status was refreshed" })
    .waitFor();
  await eurAccount
    .getByRole("button", { name: "Initial sync" })
    .click();
  const completedSync = await waitForCompletedSync(
    context,
    financeWorkspace.id,
  );
  await tabs.getByRole("button", { name: "Review", exact: true }).click();
  await tabs.getByRole("button", { name: "Banking", exact: true }).click();
  const syncedConnection = page
    .locator(".life-bank-connection")
    .filter({ hasText: "Synthetic AIS Bank" })
    .first();
  await syncedConnection.getByRole("button", { name: "Manage accounts" }).click();
  const syncedEurAccount = syncedConnection
    .locator('.life-bank-account[data-account-link-status="linked"]')
    .filter({ hasText: "EUR" });
  await syncedEurAccount
    .getByRole("heading", { name: "Recent sync history" })
    .waitFor();
  await syncedEurAccount.locator('[data-run-status="completed"]').waitFor();
  await syncedEurAccount
    .getByRole("region", { name: "Bank and ledger balances" })
    .waitFor();
  const balancesResponse = await context.request.get(
    `${apiUrl}/life/v1/finance/banking/accounts/${completedSync.eurAccount.financeAccountId}/balances`,
    { params: { tenantId: financeWorkspace.id } },
  );
  assert.equal(balancesResponse.status(), 200);
  const balanceData = await balancesResponse.json();
  assert.ok(
    balanceData.snapshots.some(
      (snapshot) =>
        snapshot.balanceType === "CLBD" &&
        snapshot.amountMinor === 51_234 &&
        snapshot.referenceDate,
    ),
    "The dated closing bank balance snapshot was not persisted.",
  );
  pass("initial sync records history and dated bank balances without reconciling the ledger");

  const accountsResponse = await context.request.get(
    `${apiUrl}/life/v1/finance/accounts`,
    { params: { tenantId: financeWorkspace.id, includeArchived: true } },
  );
  assert.equal(accountsResponse.status(), 200);
  const accountPayload = await accountsResponse.json();
  const createdReserve = accountPayload.find(
    (account) => account.name === "Synthetic bank reserve",
  );
  assert.ok(createdReserve);
  assert.equal(createdReserve.openingBalanceMinor, undefined);
  const transactionsResponse = await context.request.get(
    `${apiUrl}/life/v1/finance/transactions`,
    { params: { tenantId: financeWorkspace.id } },
  );
  assert.equal(transactionsResponse.status(), 200);
  const transactionPayload = await transactionsResponse.json();
  assert.equal(
    transactionPayload.transactions.filter(
      (transaction) => transaction.description === "Synthetic bank payment",
    ).length,
    1,
  );
  pass("bank matching preserves the existing ledger row and the new account has no opening balance");

  await tabs.getByRole("button", { name: "Review", exact: true }).click();
  const possibleDuplicate = page.locator(
    '.life-bank-review-item[data-candidate-kind="possible_duplicate"]',
  );
  const pendingMovement = page.locator(
    '.life-bank-review-item[data-candidate-kind="pending"]',
  );
  await possibleDuplicate.waitFor({ state: "visible" });
  await pendingMovement.waitFor({ state: "visible" });
  await possibleDuplicate
    .getByRole("button", { name: "Link existing movement" })
    .click();
  await possibleDuplicate.waitFor({ state: "detached" });
  await pendingMovement.getByRole("button", { name: "Ignore" }).click();
  await page.getByText("There are no bank review items in this workspace.").waitFor();
  pass("review UI links a possible match and explicitly ignores a pending movement");

  await tabs.getByRole("button", { name: "Banking", exact: true }).click();
  await page.locator(".life-bank-connection").first().waitFor();
  const connectionCard = page.locator(".life-bank-connection").filter({
    hasText: "Synthetic AIS Bank",
  }).first();
  if (!(await connectionCard.locator(".life-bank-connection__details").count())) {
    await connectionCard.getByRole("button", { name: "Manage accounts" }).click();
  }
  const screenshotEurAccount = connectionCard
    .locator('.life-bank-account[data-account-link-status="linked"]')
    .filter({ hasText: "EUR" });
  await screenshotEurAccount
    .getByRole("heading", { name: "Bank and ledger balances" })
    .waitFor();
  await screenshotEurAccount.locator('[data-run-status="completed"]').waitFor();

  await setTheme(page, "light");
  await page.setViewportSize({ width: 1920, height: 1080 });
  await saveScreenshot(page, "p06c-desktop-1920x1080-light.png", {
    width: 1920,
    height: 1080,
  });
  await setTheme(page, "dark");
  await page.setViewportSize({ width: 1280, height: 720 });
  await saveScreenshot(page, "p06c-laptop-1280x720-dark.png", {
    width: 1280,
    height: 720,
  });
  await setTheme(page, "light");
  await page.setViewportSize({ width: 820, height: 1180 });
  await saveScreenshot(page, "p06c-tablet-820x1180-light.png", {
    width: 820,
    height: 1180,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(() => {
    const navigation = document.querySelector(".life-finance-tabs");
    const activeTab = navigation?.querySelector("button.is-active");
    if (!navigation || !activeTab) return false;
    const navigationRect = navigation.getBoundingClientRect();
    const tabRect = activeTab.getBoundingClientRect();
    return (
      tabRect.left >= navigationRect.left - 1 &&
      tabRect.right <= navigationRect.right + 1
    );
  });
  assert.equal(await activeFinanceTabIsVisible(page), true);
  await saveScreenshot(page, "p06c-mobile-390x844-light.png", {
    width: 390,
    height: 844,
  });
  await setTheme(page, "dark");
  await page.locator(".life-menu-toggle").click();
  await page.locator('.life-app-layout[data-navigation-open="true"]').waitFor();
  await saveScreenshot(page, "p06c-mobile-390x844-dark-drawer.png", {
    width: 390,
    height: 844,
  });
  await page.keyboard.press("Escape");
  await page.locator('.life-app-layout[data-navigation-open="false"]').waitFor();
  await page.setViewportSize({ width: 1440, height: 900 });
  const userMenu = page.locator(".life-user-control");
  await userMenu.locator("summary").click();
  await userMenu.locator(".life-user-menu").waitFor({ state: "visible" });
  await saveScreenshot(page, "p06c-desktop-1440x900-user-menu.png", {
    width: 1440,
    height: 900,
  });
  await userMenu.locator("summary").click();
  pass("React banking UI screenshots were captured at their actual browser viewports");

  for (const theme of ["light", "dark"]) {
    await setTheme(page, theme);
    for (const viewport of viewportMatrix) {
      await page.setViewportSize(viewport);
      await page.waitForFunction(
        ({ width, height }) =>
          window.innerWidth === width && window.innerHeight === height,
        viewport,
      );
      await measureViewport(page, viewport, theme, record);
    }
  }
  assert.ok(
    responsiveResults.some(
      (result) =>
        result.innerWidth === 320 && result.navigationMode === "drawer",
    ),
  );
  assert.ok(
    responsiveResults.some(
      (result) =>
        result.innerWidth === 1920 && result.navigationMode === "desktop",
    ),
  );
  pass("all ten responsive viewports pass in Light and Dark with no horizontal overflow");
  await runResponsiveResizeCheck(page, record);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".life-menu-toggle").click();
  await page.locator('.life-app-layout[data-navigation-open="true"]').waitFor();
  await page.keyboard.press("Escape");
  await page.locator('.life-app-layout[data-navigation-open="false"]').waitFor();
  await page.locator(".life-menu-toggle").click();
  await page.locator('.life-app-layout[data-navigation-open="true"]').waitFor();
  await page.locator(".life-nav-overlay").click({
    position: { x: 360, y: 400 },
  });
  await page.locator('.life-app-layout[data-navigation-open="false"]').waitFor();
  pass("mobile navigation drawer opens and closes using Escape and its overlay");

  await page.setViewportSize({ width: 1280, height: 800 });
  await connectSyntheticBank(page, { renew: true });
  const renewedConnectionsResponse = await context.request.get(
    `${apiUrl}/life/v1/finance/banking/connections`,
    { params: { tenantId: financeWorkspace.id } },
  );
  assert.equal(renewedConnectionsResponse.status(), 200);
  const renewedConnections = await renewedConnectionsResponse.json();
  const renewedConnectionData = renewedConnections.find(
    (connection) => connection.status === "authorized",
  );
  assert.ok(renewedConnectionData);
  const renewedConnection = page.locator(
    '.life-bank-connection[data-connection-status="authorized"]',
  ).first();
  await renewedConnection.getByRole("button", { name: "Manage accounts" }).click();
  await renewedConnection
    .locator('.life-bank-account[data-account-link-status="linked"]')
    .filter({ hasText: "EUR" })
    .waitFor({ state: "visible" });
  await renewedConnection
    .locator('.life-bank-account[data-account-link-status="linked"]')
    .filter({ hasText: "USD" })
    .waitFor({ state: "visible" });
  await renewedConnection.getByRole("button", { name: "Revoke bank access" }).click();
  const revokeDialog = page.getByRole("dialog");
  const revokeResponsePromise = page.waitForResponse(
    (response) =>
      response.request().method() === "DELETE" &&
      new URL(response.url()).pathname ===
        `/api/life/v1/finance/banking/connections/${renewedConnectionData.id}`,
  );
  await revokeDialog.getByRole("button", { name: "Confirm", exact: true }).click();
  const revokeResponse = await revokeResponsePromise;
  assert.equal(revokeResponse.status(), 200);
  const revokeResult = await revokeResponse.json();
  assert.equal(revokeResult.status, "revoked");
  assert.equal(revokeResult.connection.id, renewedConnectionData.id);
  const revokedConnectionsResponse = await context.request.get(
    `${apiUrl}/life/v1/finance/banking/connections`,
    { params: { tenantId: financeWorkspace.id } },
  );
  const revokedConnections = await revokedConnectionsResponse.json();
  assert.ok(
    revokedConnections.some(
      (connection) =>
        connection.id === renewedConnectionData.id &&
        connection.status === "revoked",
    ),
    `Revocation response did not close the renewed connection: ${JSON.stringify(
      revokedConnections.map(({ id, status, renewedFromConnectionId }) => ({
        id,
        status,
        renewedFromConnectionId,
      })),
    )}`,
  );
  const persistedTransactions = await context.request.get(
    `${apiUrl}/life/v1/finance/transactions`,
    { params: { tenantId: financeWorkspace.id } },
  );
  assert.equal(persistedTransactions.status(), 200);
  assert.equal(
    (await persistedTransactions.json()).transactions.filter(
      (transaction) => transaction.description === "Synthetic bank payment",
    ).length,
    1,
  );
  pass("consent renewal remaps accounts; revocation preserves Finance movements");

  await page.locator(".life-user-control summary").click();
  await page.getByRole("button", { name: "Log out", exact: true }).click();
  await page.waitForURL(`${appUrl}/`);
  await page.locator(".bg-hero-pattern").waitFor({ state: "attached" });
  assert.deepEqual(await readPublicAppearance(page), publicAppearance);
  await goto(page, "/private/modules/finance");
  await page.waitForURL((url) => url.pathname === "/login");
  pass("logout returns to the public portfolio and denies a later private-route request");

  return { context, record };
};

const runMemberScenario = async () => {
  const { context, page, record } = await createContext();
  await login(page, "banking-member@example.test");
  const workspaces = await listWorkspaces(context);
  const workspace = workspaceByName(
    workspaces,
    "Synthetic member Finance workspace",
  );
  await selectWorkspace(page, workspace);
  await navigateFinance(page);
  await page.getByRole("button", { name: "Banking", exact: true }).click();
  await page.getByText(
    "You can view bank history and balances. A workspace owner must manage connections, synchronization, and review decisions.",
  ).waitFor();
  assert.equal(
    await page.getByRole("button", { name: "Connect a bank" }).count(),
    0,
  );
  pass("Finance member has read-only banking controls");
  await context.close();
  return record;
};

const runNoMembershipScenario = async (email, label) => {
  const { context, page, record } = await createContext();
  await login(page, email);
  await goto(page, "/private/modules/finance");
  await page.locator(".life-access-denied").waitFor({ state: "visible" });
  assert.equal(
    await page.locator("#life-navigation a[href='/private/modules/finance']").count(),
    0,
  );
  pass(`${label} without membership cannot access Finance`);
  await context.close();
  return record;
};

const runResponsiveResizeCheck = async (page, record) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const narrow = await measureViewport(
    page,
    { width: 390, height: 844 },
    "dark",
    record,
  );
  await page.setViewportSize({ width: 1920, height: 1080 });
  const wide = await measureViewport(
    page,
    { width: 1920, height: 1080 },
    "dark",
    record,
  );
  assert.notEqual(narrow.shellWidth, wide.shellWidth);
  pass("open-page resizing from mobile to desktop recalculates the shell dimensions");
};

const run = async () => {
  assert.ok(
    await import("node:fs/promises").then(({ access }) =>
      access(chromePath).then(() => true, () => false),
    ),
    `Chrome executable not found at ${chromePath}`,
  );
  await mkdir(screenshotDirectory, { recursive: true });

  harnessProcess = spawn(
    process.execPath,
    [harnessPath],
    {
      cwd: projectRoot,
      env: { ...process.env, P06C_TEST_PASSWORD: syntheticPassword },
      stdio: "inherit",
    },
  );
  harnessProcess.once("error", (error) => {
    console.error("Unable to start the P06C harness process:", error.message);
  });
  await waitForHarness();
  browser = await chromium.launch({
    executablePath: chromePath,
    headless: true,
  });

  const { context } = await runOwnerScenario();
  await context.close();
  await runMemberScenario();
  await runNoMembershipScenario(
    "banking-admin-no-membership@example.test",
    "administrator",
  );
  await runNoMembershipScenario(
    "banking-no-membership@example.test",
    "regular user",
  );

  for (const recordItem of diagnostics) {
    assert.equal(
      recordItem.pageErrors.length,
      0,
      `${recordItem.scenario} emitted page errors: ${recordItem.pageErrors.join(" | ")}`,
    );
    assert.equal(
      recordItem.consoleErrorCount,
      0,
      `${recordItem.scenario} emitted unexpected console errors: ${recordItem.consoleErrorSamples.join(" | ")}`,
    );
    assert.equal(
      recordItem.failedRequests.length,
      0,
      `${recordItem.scenario} had failed requests: ${recordItem.failedRequests.join(" | ")}`,
    );
    assert.ok(
      recordItem.httpErrors.every(
        ({ path: requestPath, status }) =>
          requestPath === "/api/auth/me" && status === 401,
      ),
      `${recordItem.scenario} had unexpected HTTP errors: ${JSON.stringify(recordItem.httpErrors)}`,
    );
  }

  await writeFile(
    path.join(screenshotDirectory, "p06c-responsive-measurements.json"),
    JSON.stringify(
      {
        measuredAt: new Date().toISOString(),
        responsiveResults,
        diagnostics,
        screenshotFiles,
      },
      null,
      2,
    ),
  );
  console.log(`P06C browser checkpoints passed: ${passed}`);
  console.log(`P06C responsive measurements: ${JSON.stringify(responsiveResults)}`);
  console.log(`P06C screenshots: ${JSON.stringify(screenshotFiles)}`);
  console.log(`P06C browser diagnostics: ${JSON.stringify(diagnostics)}`);
};

const stopHarness = async () => {
  if (!harnessProcess || harnessProcess.exitCode !== null) return;
  harnessProcess.kill("SIGINT");
  await Promise.race([
    new Promise((resolve) => harnessProcess.once("exit", resolve)),
    new Promise((resolve) => setTimeout(resolve, 5000)),
  ]);
  if (harnessProcess.exitCode === null) harnessProcess.kill();
};

try {
  await run();
} finally {
  await browser?.close();
  await stopHarness();
}
