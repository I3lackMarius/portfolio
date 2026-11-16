import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import process from "node:process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDirectory, "../..");
const appUrl = "http://127.0.0.1:5173";
const apiUrl = "http://127.0.0.1:5001/api";
const password = process.env.P05B_TEST_PASSWORD;
const chromePath =
  process.env.P05B_CHROME_PATH ||
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const screenshotDirectory =
  process.env.P05B_SCREENSHOT_DIR ||
  path.join(projectRoot, "docs", "life2", "screenshots");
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
const financeSectionMatrix = [
  {
    section: "planning",
    prefix: "p07a",
    tab: "Planning",
    selector: ".life-finance-planning",
  },
  {
    section: "net-worth",
    prefix: "p07b",
    tab: "Net worth",
    selector: ".life-net-worth",
  },
  {
    section: "investments",
    prefix: "p07c",
    tab: "Investments",
    selector: ".life-investments",
  },
  {
    section: "analysis",
    tab: "Analysis",
    selector: ".life-finance-analytics",
  },
];

if (typeof password !== "string" || password.length < 12) {
  throw new Error(
    "Set P05B_TEST_PASSWORD to a temporary synthetic password of at least 12 characters.",
  );
}

const requireFromRepository = createRequire(import.meta.url);
const playwrightCoreDirectory = process.env.P05B_PLAYWRIGHT_CORE_DIR;
let requirePlaywrightCore = requireFromRepository;
if (playwrightCoreDirectory) {
  requirePlaywrightCore = createRequire(
    path.join(playwrightCoreDirectory, "package.json"),
  );
}
let playwrightCore;
try {
  playwrightCore = requirePlaywrightCore("playwright-core");
} catch (localError) {
  throw new Error(
    "Install playwright-core in a temporary directory and set P05B_PLAYWRIGHT_CORE_DIR.",
    { cause: localError },
  );
}

const { chromium } = playwrightCore;
const browserDiagnostics = [];
let passedChecks = 0;
let browser;
let harnessProcess;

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

const waitForHarness = async () => {
  const deadline = Date.now() + 120_000;
  let lastError;
  while (Date.now() < deadline) {
    if (harnessProcess.exitCode !== null) {
      throw new Error(
        `Synthetic browser harness exited with code ${harnessProcess.exitCode}.`,
      );
    }
    try {
      const [frontend, csrf, content] = await Promise.all([
        fetch(appUrl),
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
  throw new Error("Synthetic browser harness did not become ready.", {
    cause: lastError,
  });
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
  page.setDefaultNavigationTimeout(60_000);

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
  await page.waitForFunction(
    () =>
      !document.querySelector('.life-notice[role="status"]') &&
      Boolean(
        document.querySelector(
          ".life-overview-page, .life-module-page, .life-access-denied, .life-finance",
        ),
      ),
  );
};

const setTheme = async (page, theme) => {
  const shell = page.locator(".life-platform-shell");
  const currentTheme = await shell.getAttribute("data-theme");
  if (currentTheme !== theme) {
    const themeLabel =
      theme === "dark"
        ? /dark theme|switch to dark/i
        : /light theme|switch to light/i;
    await page.getByRole("button", { name: themeLabel }).click();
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
  const measurement = await page.evaluate(() => {
    const shell = document.querySelector(".life-platform-shell");
    const sidebar = document.querySelector(".life-sidebar");
    const main = document.querySelector(".life-main");
    const menuToggle = document.querySelector(".life-menu-toggle");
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
      contentWidth: main.getBoundingClientRect().width,
      navigationMode,
      theme: shell.getAttribute("data-theme"),
    };
  });

  assert.equal(measurement.innerWidth, viewport.width);
  assert.equal(measurement.innerHeight, viewport.height);
  assert.ok(
    measurement.documentWidth <= measurement.innerWidth,
    `Horizontal overflow at ${viewport.width}x${viewport.height} ${theme}`,
  );
  assert.ok(
    Math.abs(measurement.shellWidth - measurement.innerWidth) <= 1,
    `Shell is not full-width at ${viewport.width}px`,
  );
  assert.ok(measurement.contentWidth > 0);
  assert.equal(measurement.theme, theme);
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
    pageErrors: diagnostics.pageErrors.length,
    failedRequests: diagnostics.failedRequests.length,
    cancelledRequests: diagnostics.cancelledRequests.length,
    consoleErrors: diagnostics.consoleErrorCount,
  };
};

const measureFinanceSection = async (
  page,
  section,
  viewport,
  theme,
  diagnostics,
) => {
  const panel = page.locator(section.selector);
  await panel.waitFor({ state: "visible" });
  const readySelectors = {
    planning: ".life-finance-planning__tabs",
    "net-worth": ".life-net-worth__totals",
    investments: ".life-finance__balance-grid",
    analysis: ".life-finance-analytics__content",
  };
  await panel.locator(readySelectors[section.section]).waitFor({
    state: "visible",
  });
  const measurement = await page.evaluate((selector) => {
    const element = document.querySelector(selector);
    const bounds = element.getBoundingClientRect();
    const main = document.querySelector(".life-main");
    const sidebar = document.querySelector(".life-sidebar");
    const menuToggle = document.querySelector(".life-menu-toggle");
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
      shellWidth: document
        .querySelector(".life-platform-shell")
        .getBoundingClientRect().width,
      sidebarWidth:
        sidebarStyle.visibility === "visible"
          ? sidebar.getBoundingClientRect().width
          : 0,
      contentWidth: main.getBoundingClientRect().width,
      panelWidth: bounds.width,
      panelLeft: bounds.left,
      panelRight: bounds.right,
      panelScrollWidth: element.scrollWidth,
      panelClientWidth: element.clientWidth,
      formCount: element.querySelectorAll("form").length,
      tableCount: element.querySelectorAll("table").length,
      chartCount: element.querySelectorAll("svg, canvas").length,
      navigationMode,
      theme: document
        .querySelector(".life-platform-shell")
        .getAttribute("data-theme"),
    };
  }, section.selector);

  assert.equal(measurement.innerWidth, viewport.width);
  assert.equal(measurement.innerHeight, viewport.height);
  assert.ok(
    measurement.documentWidth <= viewport.width,
    `${section.section} overflows document at ${viewport.width}x${viewport.height} ${theme}`,
  );
  assert.ok(
    Math.abs(measurement.shellWidth - viewport.width) <= 1,
    `${section.section} shell is not full-width at ${viewport.width}px`,
  );
  assert.ok(measurement.panelWidth > 0);
  assert.ok(
    measurement.panelLeft >= -1 &&
      measurement.panelRight <= viewport.width + 1,
    `${section.section} panel is outside the viewport at ${viewport.width}px`,
  );
  assert.equal(measurement.theme, theme);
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
    section: section.section,
    pageErrors: diagnostics.pageErrors.length,
    failedRequests: diagnostics.failedRequests.length,
  };
};

const measureCategoryRulesSection = async (page, viewport, theme) => {
  const measurement = await page.evaluate(() => {
    const panel = document.querySelector(".life-finance-planning");
    const bounds = panel.getBoundingClientRect();
    return {
      innerWidth: window.innerWidth,
      documentWidth: document.documentElement.scrollWidth,
      panelLeft: bounds.left,
      panelWidth: bounds.width,
    };
  });
  assert.equal(measurement.innerWidth, viewport.width);
  assert.ok(
    measurement.documentWidth <= viewport.width,
    `Categorization rules overflow horizontally at ${viewport.width}px (${theme})`,
  );
  assert.ok(measurement.panelLeft >= 0);
  assert.ok(measurement.panelLeft + measurement.panelWidth <= viewport.width);
  return { ...measurement, viewport, theme };
};

const runOwnerScenario = async () => {
  const { context, page, diagnostics } = await createContext({
    width: 1280,
    height: 800,
  });

  await goto(page, "/");
  await page.locator(".bg-hero-pattern").waitFor({ state: "attached" });
  const publicStylesBefore = await page.evaluate(() => ({
    lifeActive: document.body.classList.contains("life-active"),
    animation: getComputedStyle(document.body).animationName,
    cursor: getComputedStyle(document.body).cursor,
  }));
  assert.equal(publicStylesBefore.lifeActive, false);
  pass("public portfolio loads with its public styles");

  await login(page, "finance-owner@example.test");
  const workspaces = await listWorkspaces(context);
  const financeWorkspace = workspaceByName(workspaces, "Finance workspace");
  const alternateFinanceWorkspace = workspaceByName(
    workspaces,
    "Alternate Finance workspace",
  );
  const noFinanceWorkspace = workspaceByName(
    workspaces,
    "Workspace without Finance",
  );
  await selectWorkspace(page, financeWorkspace);
  await page
    .locator('#life-navigation a[href="/private/modules/finance"]')
    .waitFor({ state: "visible" });
  await page
    .locator('#life-navigation a[href="/private/modules/productivity"]')
    .waitFor({ state: "detached" });

  await page
    .locator('#life-navigation a[href="/private/modules/finance"]')
    .click();
  await page.getByRole("heading", { name: "Finance", exact: true }).waitFor();
  await page.locator(".life-finance").waitFor({ state: "visible" });
  const initialFinanceText = await page.locator(".life-finance").innerText();
  assert.match(initialFinanceText, /No accounts yet/i);
  assert.doesNotMatch(initialFinanceText, /demo|restaurant|paycheck/i);
  pass("Finance loads from the server-derived entitlement without demo data");

  const tabs = page.locator(".life-finance-tabs");
  const dialog = page.getByRole("dialog");
  const today = await page.evaluate(() => new Date().toISOString().slice(0, 10));
  const createAccount = async (name, amount) => {
    await page.getByRole("button", { name: "Add account", exact: true }).first().click();
    await dialog.getByLabel("Account name").fill(name);
    await dialog.getByLabel("Currency").fill("EUR");
    await dialog.getByLabel("Opening balance (optional)").fill(amount);
    await dialog.getByLabel("Opening date").fill(today);
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await page.getByRole("status").filter({ hasText: "Account created." }).waitFor();
    await dialog.waitFor({ state: "hidden" });
  };

  await createAccount("Synthetic checking", "1000.00");
  await createAccount("Synthetic reserve", "250.00");
  await createAccount("Synthetic broker cash", "0.00");
  await tabs.getByRole("button", { name: "Accounts", exact: true }).click();
  await page.getByRole("heading", {
    name: "Synthetic checking",
    exact: true,
  }).waitFor();
  await page.getByRole("heading", {
    name: "Synthetic reserve",
    exact: true,
  }).waitFor();
  const checkingAccount = page
    .locator(".life-finance-account")
    .filter({ has: page.getByRole("heading", { name: "Synthetic checking" }) });
  await checkingAccount.getByRole("button", { name: "Archive" }).click();
  await checkingAccount.getByText("Archived", { exact: true }).waitFor();
  await checkingAccount.getByRole("button", { name: "Restore" }).click();
  await checkingAccount.getByText("Active", { exact: true }).waitFor();
  pass("owner can create accounts with explicit opening balances");

  await tabs.getByRole("button", { name: "Movements", exact: true }).click();
  await page.getByRole("button", { name: "Add category", exact: true }).click();
  await dialog.getByLabel("Category name").fill("Synthetic groceries");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Category created." }).waitFor();
  await dialog.waitFor({ state: "hidden" });

  const createMovement = async ({ kind, amount, description, category }) => {
    await page.getByRole("button", { name: "Add movement", exact: true }).first().click();
    await dialog
      .getByRole("option", { name: /Synthetic checking/ })
      .waitFor({ state: "attached" });
    await dialog
      .getByLabel("Account")
      .selectOption({ label: "Synthetic checking · EUR" });
    await dialog.getByLabel("Type").selectOption(kind);
    await dialog.getByLabel("Amount").fill(amount);
    await dialog.getByLabel("Description").fill(description);
    await dialog.getByLabel("Date").fill(today);
    if (category) {
      await dialog
        .getByLabel("Category")
        .selectOption({ label: "Synthetic groceries" });
    }
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await page.getByRole("status").filter({ hasText: "Movement recorded." }).waitFor();
    await dialog.waitFor({ state: "hidden" });
  };

  await createMovement({
    kind: "expense",
    amount: "12.34",
    description: "Synthetic groceries",
    category: true,
  });
  await createMovement({
    kind: "income",
    amount: "42.00",
    description: "Synthetic test income",
    category: false,
  });
  await createMovement({
    kind: "expense",
    amount: "7.00",
    description: "Synthetic rule market",
    category: false,
  });
  await tabs.getByRole("button", { name: "Import", exact: true }).click();
  const importPanel = page.locator(".life-finance-import");
  await importPanel.getByLabel("Target account").selectOption({
    label: "Synthetic checking · EUR",
  });
  await importPanel.locator('input[type="file"]').setInputFiles({
    name: "synthetic-import.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "Date,Description,Amount\r\n02/11/2026,Synthetic import purchase,-3.50",
    ),
  });
  await importPanel.getByRole("button", { name: "Upload file" }).click();
  await importPanel.getByRole("status").filter({
    hasText: "Statement uploaded",
  }).waitFor();
  await importPanel
    .locator('.life-finance-import__mapping select[name="dateColumn"]')
    .selectOption("0");
  await importPanel
    .locator('.life-finance-import__mapping select[name="descriptionColumn"]')
    .selectOption("1");
  await importPanel
    .locator('.life-finance-import__mapping select[name="amountColumn"]')
    .selectOption("2");
  await importPanel
    .locator('.life-finance-import__mapping select[name="dateFormat"]')
    .selectOption("dmy");
  await importPanel.getByRole("button", { name: "Build preview" }).click();
  await importPanel.getByText("Synthetic import purchase", {
    exact: true,
  }).waitFor();
  await importPanel.getByLabel("Decision 2").selectOption("import");
  await importPanel.getByRole("button", { name: "Save decisions" }).click();
  await importPanel.getByRole("status").filter({
    hasText: "Decisions saved",
  }).waitFor();
  await importPanel.getByRole("button", { name: /Confirm next batch/ }).click();
  await importPanel.getByText(/Batch status: Confirmed/).waitFor();

  await importPanel.locator('input[type="file"]').setInputFiles({
    name: "synthetic-candidate.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "Date,Description,Amount\r\n03/11/2026,Synthetic import purchase,-3.50",
    ),
  });
  await importPanel.getByRole("button", { name: "Upload file" }).click();
  await importPanel.getByRole("status").filter({
    hasText: "Statement uploaded",
  }).waitFor();
  await importPanel
    .locator('.life-finance-import__mapping select[name="dateColumn"]')
    .selectOption("0");
  await importPanel
    .locator('.life-finance-import__mapping select[name="descriptionColumn"]')
    .selectOption("1");
  await importPanel
    .locator('.life-finance-import__mapping select[name="amountColumn"]')
    .selectOption("2");
  await importPanel
    .locator('.life-finance-import__mapping select[name="dateFormat"]')
    .selectOption("dmy");
  await importPanel.getByRole("button", { name: "Build preview" }).click();
  await importPanel.locator('tr[data-import-status="review_candidate"]').waitFor();
  await tabs.getByRole("button", { name: "Review", exact: true }).click();
  await importPanel.getByLabel("Decision 2").selectOption("skip");
  await importPanel.getByRole("button", { name: "Save decisions" }).click();
  await importPanel.getByRole("status").filter({
    hasText: "Decisions saved",
  }).waitFor();
  pass("owner maps and previews a CSV, confirms it, and resolves a candidate in Review");

  await tabs.getByRole("button", { name: "Movements", exact: true }).click();
  assert.equal(
    await page.getByRole("button", { name: "Reverse: Synthetic groceries" }).count(),
    1,
  );
  pass("owner can record categorized expenses and income");

  await page.getByRole("button", { name: "Transfer", exact: true }).click();
  await dialog.getByLabel("From account").selectOption({
    label: "Synthetic checking · EUR",
  });
  await dialog.getByLabel("To account").selectOption({
    label: "Synthetic reserve · EUR",
  });
  await dialog.getByLabel("Amount debited").fill("50.00");
  await dialog.getByLabel("Amount credited").fill("50.00");
  await dialog.getByLabel("Date").fill(today);
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Transfer recorded." }).waitFor();
  await dialog.waitFor({ state: "hidden" });
  pass("owner can record a balanced same-currency transfer");

  await page
    .getByRole("button", { name: "Correct: Synthetic groceries", exact: true })
    .click();
  await dialog.getByLabel("Description").fill("Synthetic groceries corrected");
  await dialog.getByLabel("Amount").fill("13.00");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await page
    .getByRole("status")
    .filter({ hasText: "Movement reversed and corrected." })
    .waitFor();
  await dialog.waitFor({ state: "hidden" });
  await page
    .getByRole("button", {
      name: "Reverse: Synthetic test income",
      exact: true,
    })
    .click();
  await dialog.getByLabel("Date").fill(today);
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Movement reversed." }).waitFor();
  await dialog.waitFor({ state: "hidden" });
  pass("correction and reversal preserve the original ledger events");

  await tabs.getByRole("button", { name: "Planning", exact: true }).click();
  const planningPanel = page.locator(".life-finance-planning");
  await planningPanel.waitFor({ state: "visible" });
  const budgetForm = planningPanel.locator(
    "form.life-finance-planning__form",
  );
  await budgetForm.getByLabel("Name").fill("Synthetic monthly budget");
  await budgetForm.getByLabel("Amount").first().fill("100.00");
  await budgetForm.getByRole("button", { name: "Add allocation" }).click();
  const allocation = planningPanel.locator(
    ".life-finance-planning__allocation",
  );
  await allocation.getByLabel("Category allocation (optional)").selectOption({
    label: "Synthetic groceries",
  });
  await allocation.getByLabel("Amount").fill("100.00");
  const createBudgetResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith("/finance/budgets") &&
      response.request().method() === "POST",
  );
  await budgetForm.getByRole("button", { name: "Create budget" }).click();
  assert.equal((await createBudgetResponse).status(), 201);
  const budgetCard = planningPanel
    .locator(".life-finance-planning__card")
    .filter({ hasText: "Synthetic monthly budget" });
  await budgetCard
    .getByRole("heading", { name: "Synthetic monthly budget", exact: true })
    .waitFor();
  assert.equal(await budgetCard.locator(".life-finance-planning__values > div").count(), 3);
  const copyBudgetResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith("/copy") &&
      response.request().method() === "POST",
  );
  const copiedBudgetReload = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith("/finance/budgets") &&
      response.request().method() === "GET",
  );
  await budgetCard.getByRole("button", { name: "Copy to next month" }).click();
  assert.equal((await copyBudgetResponse).status(), 201);
  assert.equal((await copiedBudgetReload).status(), 200);

  await planningPanel
    .getByRole("button", { name: "Categorization rules", exact: true })
    .click();
  const ruleForms = planningPanel.locator("form.life-finance-planning__form");
  const createRuleForm = ruleForms.first();
  await planningPanel
    .locator('.life-finance-planning__tabs button[aria-current="page"]')
    .filter({ hasText: "Categorization rules" })
    .waitFor({ state: "visible" });
  await createRuleForm.locator('[name="ruleName"]').waitFor({ state: "visible" });
  await createRuleForm.locator('[name="ruleName"]').fill("Market classification");
  await createRuleForm.locator('[name="priority"]').fill("25");
  await createRuleForm.locator('select[name="categoryId"]').selectOption("system:food");
  await createRuleForm.locator('select[aria-label="Condition"]').nth(0).selectOption("description");
  await createRuleForm.locator('select[aria-label="Condition"]').nth(1).selectOption("contains");
  await createRuleForm.locator('input[name="rule-condition-0"]').fill("market");
  const createRuleResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith("/finance/category-rules") &&
      response.request().method() === "POST",
  );
  await createRuleForm.getByRole("button", { name: "Create rule", exact: true }).click();
  assert.equal((await createRuleResponse).status(), 201);
  const previewForm = planningPanel
    .locator("form.life-finance-planning__form")
    .nth(1);
  await previewForm.locator('[name="from"]').fill(today);
  await previewForm.locator('[name="to"]').fill(today);
  const beforeRuleTransactionsResponse = await context.request.get(
    `${apiUrl}/life/v1/finance/transactions?tenantId=${financeWorkspace.id}`,
  );
  assert.equal(beforeRuleTransactionsResponse.status(), 200);
  const beforeRuleTransactions = await beforeRuleTransactionsResponse.json();
  const financialLedgerShape = (response) =>
    response.transactions
      .map((transaction) => ({
        id: transaction.id,
        amountMinor: transaction.amountMinor,
        currency: transaction.currency,
        cashflowKind: transaction.cashflowKind,
        cashflowMinor: transaction.cashflowMinor,
        bookingDate: transaction.bookingDate,
        status: transaction.status,
      }))
      .sort((left, right) => left.id.localeCompare(right.id));
  const beforeRuleFinancialLedger = financialLedgerShape(beforeRuleTransactions);
  const previewRuleResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith("/category-rules/retroactive/preview") &&
      response.request().method() === "POST",
  );
  await previewForm
    .getByRole("button", { name: "Preview reclassification", exact: true })
    .click();
  assert.equal((await previewRuleResponse).status(), 201);
  const previewCard = planningPanel
    .locator(".life-finance-planning__card")
    .filter({ hasText: "Synthetic rule market" });
  await previewCard.getByText("Food", { exact: true }).waitFor();
  await selectWorkspace(page, alternateFinanceWorkspace);
  await page.locator(".life-finance").getByText(/No accounts yet/i).waitFor();
  assert.doesNotMatch(
    await page.locator(".life-finance").innerText(),
    /Synthetic rule market|Market classification/,
  );
  await selectWorkspace(page, financeWorkspace);
  await page.getByRole("heading", { name: "Finance", exact: true }).waitFor();
  await tabs.getByRole("button", { name: "Planning", exact: true }).click();
  const reloadedPlanningPanel = page.locator(".life-finance-planning");
  await reloadedPlanningPanel.waitFor({ state: "visible" });
  await reloadedPlanningPanel
    .getByRole("button", { name: "Categorization rules", exact: true })
    .click();
  const reloadedPreviewForm = reloadedPlanningPanel
    .locator("form.life-finance-planning__form")
    .nth(1);
  await reloadedPreviewForm.locator('[name="from"]').fill(today);
  await reloadedPreviewForm.locator('[name="to"]').fill(today);
  assert.equal(
    await reloadedPlanningPanel
      .locator(".life-finance-planning__card")
      .filter({ hasText: "Synthetic rule market" })
      .count(),
    0,
  );
  const refreshedPreviewResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith("/category-rules/retroactive/preview") &&
      response.request().method() === "POST",
  );
  await reloadedPreviewForm
    .getByRole("button", { name: "Preview reclassification", exact: true })
    .click();
  assert.equal((await refreshedPreviewResponse).status(), 201);
  const confirmedPreviewCard = reloadedPlanningPanel
    .locator(".life-finance-planning__card")
    .filter({ hasText: "Synthetic rule market" });
  await confirmedPreviewCard.getByText("Food", { exact: true }).waitFor();
  const confirmRuleResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith("/category-rules/retroactive/confirm") &&
      response.request().method() === "POST",
  );
  await confirmedPreviewCard
    .getByRole("button", { name: "Confirm changes", exact: true })
    .click();
  assert.equal((await confirmRuleResponse).status(), 200);
  await previewCard.waitFor({ state: "detached" });
  const afterRuleTransactionsResponse = await context.request.get(
    `${apiUrl}/life/v1/finance/transactions?tenantId=${financeWorkspace.id}`,
  );
  assert.equal(afterRuleTransactionsResponse.status(), 200);
  const afterRuleTransactions = await afterRuleTransactionsResponse.json();
  assert.deepEqual(financialLedgerShape(afterRuleTransactions), beforeRuleFinancialLedger);
  const categorizedMarket = afterRuleTransactions.transactions.find(
    ({ description }) => description === "Synthetic rule market",
  );
  assert.equal(categorizedMarket.categoryId, "system:food");
  assert.equal(categorizedMarket.categoryOrigin, "rule");
  pass("Planning creates rules, previews and confirms retroactive classification without changing ledger amounts");

  await planningPanel
    .getByRole("button", { name: "Recurring", exact: true })
    .click();
  const recurringForm = planningPanel.locator(
    "form.life-finance-planning__form",
  );
  await recurringForm.getByLabel("Plan name").fill("Synthetic grocery plan");
  await recurringForm.getByLabel("Type").selectOption("expense");
  await recurringForm.getByLabel("Amount").fill("13.00");
  await recurringForm.getByLabel("Starts").fill(today);
  await recurringForm
    .getByLabel("Category allocation (optional)")
    .selectOption({ label: "Synthetic groceries" });
  const createRecurringResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith("/finance/recurring") &&
      response.request().method() === "POST",
  );
  await recurringForm
    .getByRole("button", { name: "Create recurring plan" })
    .click();
  assert.equal((await createRecurringResponse).status(), 201);
  const occurrence = planningPanel
    .locator(".life-finance-planning__card")
    .filter({ hasText: "Synthetic grocery plan" });
  await occurrence.getByText("Expected", { exact: true }).waitFor();
  const recordOccurrenceResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith("/record") &&
      response.request().method() === "POST",
  );
  await occurrence.getByRole("button", { name: "Link movement" }).click();
  assert.equal((await recordOccurrenceResponse).status(), 201);
  await occurrence.getByText("Recorded", { exact: true }).waitFor();

  await planningPanel
    .getByRole("button", { name: "Savings goals", exact: true })
    .click();
  const goalForm = planningPanel.locator(
    "form.life-finance-planning__form",
  );
  await goalForm.getByLabel("Goal name").fill("Synthetic reserve goal");
  await goalForm.getByLabel("Target amount").fill("50.00");
  const createGoalResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith("/finance/savings-goals") &&
      response.request().method() === "POST",
  );
  await goalForm.getByRole("button", { name: "Create savings goal" }).click();
  assert.equal((await createGoalResponse).status(), 201);
  const goalCard = planningPanel
    .locator(".life-finance-planning__card")
    .filter({ hasText: "Synthetic reserve goal" });
  await goalCard.getByText("0%", { exact: true }).waitFor();
  await goalCard.locator("details > summary").click();
  const contributionForm = goalCard.locator("details form");
  await contributionForm.getByLabel("Amount").fill("10.00");
  await contributionForm.getByLabel("Contribution date").fill(today);
  const goalContributionResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith("/contributions") &&
      response.request().method() === "POST",
  );
  await contributionForm
    .getByRole("button", { name: "Add contribution" })
    .click();
  assert.equal((await goalContributionResponse).status(), 201);
  await goalCard.getByText("20%", { exact: true }).waitFor();
  pass("Planning creates/copies budgets, links recurring movements, and records virtual goals");

  await page.getByRole("link", { name: "Overview", exact: true }).click();
  await page.locator('[data-testid="overview-dashboard"]').waitFor();
  const financeBalance = page.getByRole("link", {
    name: "Open Finance balance",
  });
  await financeBalance.waitFor();
  await page.getByText("Synthetic groceries corrected", { exact: true }).waitFor();
  assert.match(await financeBalance.innerText(), /€1,230\.00/);
  pass("Overview displays live tenant Finance balances and transactions");

  await page
    .locator('#life-navigation a[href="/private/modules/finance"]')
    .click();
  await page.getByRole("heading", { name: "Finance", exact: true }).waitFor();
  await tabs.getByRole("button", { name: "Movements", exact: true }).click();
  await createMovement({
    kind: "expense",
    amount: "100.00",
    description: "Synthetic mortgage installment",
    category: false,
  });
  await page
    .locator(".life-finance-tabs")
    .getByRole("button", { name: "Net worth", exact: true })
    .click();
  const netWorthPanel = page.locator(".life-net-worth");
  await netWorthPanel.waitFor({ state: "visible" });
  const netWorthColumns = netWorthPanel.locator(
    ".life-net-worth__columns > section",
  );
  const assetSection = netWorthColumns.nth(0);
  const assetForm = assetSection.locator(".life-net-worth-form").first();
  const yesterday = await page.evaluate(() => {
    const date = new Date();
    date.setUTCDate(date.getUTCDate() - 1);
    return date.toISOString().slice(0, 10);
  });
  await assetForm.getByLabel("Name").fill("Synthetic home");
  await assetForm.getByLabel("Type").selectOption("property");
  await assetForm.getByLabel("Currency").fill("EUR");
  await assetForm.getByLabel("Ownership share").fill("50");
  await assetForm.getByLabel("Value").fill("50000.00");
  await assetForm.getByLabel("Valuation date").fill(yesterday);
  const createAssetResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith("/finance/assets") &&
      response.request().method() === "POST",
  );
  await assetForm.getByRole("button", { name: "Save", exact: true }).click();
  assert.equal((await createAssetResponse).status(), 201);
  const assetRecord = assetSection
    .locator(".life-net-worth-record")
    .filter({ hasText: "Synthetic home" });
  await assetRecord
    .locator(".life-net-worth-record__heading > strong")
    .filter({ hasText: "€25,000.00" })
    .waitFor();

  await assetRecord.getByText("Add valuation", { exact: true }).click();
  const valuationForm = assetRecord.locator(".life-net-worth-form");
  await valuationForm.getByLabel("Value").fill("51000.00");
  await valuationForm.getByLabel("Valuation date").fill(today);
  const addValuationResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith("/valuations") &&
      response.request().method() === "POST",
  );
  await valuationForm.getByRole("button", { name: "Save", exact: true }).click();
  assert.equal((await addValuationResponse).status(), 201);
  await assetRecord
    .locator(".life-net-worth-record__heading > strong")
    .filter({ hasText: "€25,500.00" })
    .waitFor();
  await assetRecord.getByText("Total property value: €51,000.00").waitFor();
  await assetRecord.getByText("Valuation history", { exact: true }).click();
  await assetRecord.locator(".life-net-worth-history li").nth(1).waitFor();

  const liabilitySection = netWorthColumns.nth(1);
  const liabilityForm = liabilitySection.locator(".life-net-worth-form").first();
  await liabilityForm.getByLabel("Name").fill("Synthetic mortgage");
  await liabilityForm.getByLabel("Type").selectOption("mortgage");
  await liabilityForm.getByLabel("Currency").fill("EUR");
  await liabilityForm.getByLabel("Outstanding balance").fill("20000.00");
  await liabilityForm.getByLabel("Valuation date").fill(today);
  await liabilityForm.getByLabel("Annual interest rate (%)").fill("4.5");
  await liabilityForm.getByLabel("Monthly payment").fill("1000.00");
  await liabilityForm.getByLabel("Term (months)").fill("240");
  await liabilityForm.getByLabel("Loan start date").fill(today);
  const createLiabilityResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith("/finance/liabilities") &&
      response.request().method() === "POST",
  );
  await liabilityForm.getByRole("button", { name: "Save", exact: true }).click();
  assert.equal((await createLiabilityResponse).status(), 201);
  const mortgageRecord = liabilitySection
    .locator(".life-net-worth-record")
    .filter({ hasText: "Synthetic mortgage" });
  await mortgageRecord
    .getByRole("heading", { name: "Synthetic mortgage", exact: true })
    .waitFor();
  await mortgageRecord.getByText("Indicative amortization", { exact: true }).waitFor();
  await mortgageRecord
    .getByText("Link an existing ledger movement", { exact: true })
    .click();
  const mortgagePaymentForm = mortgageRecord
    .locator("details")
    .filter({ hasText: "Link an existing ledger movement" })
    .locator("form");
  const paymentOptions = mortgagePaymentForm.locator(
    'select[name="transactionId"] option',
  );
  const paymentOptionData = await paymentOptions.evaluateAll((options) =>
    options.map((option) => ({
      label: option.textContent || "",
      value: option.value,
    })),
  );
  const mortgageOption = paymentOptionData.find(({ label }) =>
    label.includes("Synthetic mortgage installment"),
  );
  assert.ok(mortgageOption, JSON.stringify(paymentOptionData));
  const mortgageTransactionId = mortgageOption.value;
  assert.ok(mortgageTransactionId);
  await mortgagePaymentForm
    .locator('select[name="transactionId"]')
    .selectOption(mortgageTransactionId);
  await mortgagePaymentForm.getByLabel("Principal").fill("80.00");
  await mortgagePaymentForm.getByLabel("Interest").fill("18.00");
  await mortgagePaymentForm.getByLabel("Fees").fill("2.00");
  const createMortgagePaymentResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith("/mortgage-payments") &&
      response.request().method() === "POST",
  );
  await mortgagePaymentForm
    .getByRole("button", { name: "Link payment", exact: true })
    .click();
  assert.equal((await createMortgagePaymentResponse).status(), 201);
  await mortgageRecord
    .getByText("Linked payments", { exact: true })
    .click();
  await mortgageRecord.getByText(/Principal: €80\.00/).waitFor();

  const fxForm = netWorthPanel.locator(".life-net-worth__fx form");
  await fxForm.getByLabel("Base currency").fill("EUR");
  await fxForm.getByLabel("Quote currency").fill("USD");
  await fxForm.getByLabel("Rate (1 base = quote)").fill("1.1");
  await fxForm.getByLabel("Effective date").fill(today);
  const createFxRateResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith("/finance/fx-rates") &&
      response.request().method() === "POST",
  );
  await fxForm.getByRole("button", { name: "Add exchange rate" }).click();
  assert.equal((await createFxRateResponse).status(), 201);
  await netWorthPanel.getByText("1 EUR = 1.1 USD", { exact: true }).waitFor();

  await tabs.getByRole("button", { name: "Investments", exact: true }).click();
  const investmentsPanel = page.locator(".life-investments");
  await investmentsPanel.waitFor({ state: "visible" });
  await investmentsPanel.getByText("New portfolio", { exact: true }).click();
  const portfolioForm = investmentsPanel.locator("details form");
  await portfolioForm.getByLabel("Portfolio name").fill("Synthetic ETF portfolio");
  await portfolioForm.getByLabel("Currency").fill("EUR");
  await portfolioForm
    .getByLabel("Dedicated broker cash account")
    .selectOption({ label: "Synthetic broker cash" });
  const createPortfolioResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith("/finance/investments") &&
      response.request().method() === "POST",
  );
  await portfolioForm.getByRole("button", { name: "Create portfolio" }).click();
  assert.equal((await createPortfolioResponse).status(), 201);
  const portfolioSelector = investmentsPanel.locator("select").first();
  await portfolioSelector.selectOption({ label: "Synthetic ETF portfolio · EUR" });

  await tabs.getByRole("button", { name: "Movements", exact: true }).click();
  await page.getByRole("button", { name: "Transfer", exact: true }).click();
  await dialog.getByLabel("From account").selectOption({
    label: "Synthetic checking · EUR",
  });
  await dialog.getByLabel("To account").selectOption({
    label: "Synthetic broker cash · EUR",
  });
  await dialog.getByLabel("Amount debited").fill("500.00");
  await dialog.getByLabel("Amount credited").fill("500.00");
  await dialog.getByLabel("Date").fill(today);
  const contributionResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith("/transfers") &&
      response.request().method() === "POST",
  );
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  assert.equal((await contributionResponse).status(), 201);
  await page.getByRole("status").filter({ hasText: "Transfer recorded." }).waitFor();
  await dialog.waitFor({ state: "hidden" });
  await tabs.getByRole("button", { name: "Investments", exact: true }).click();
  await investmentsPanel.waitFor({ state: "visible" });

  const planForm = investmentsPanel.locator(".life-investments__forms form").first();
  await planForm.getByLabel("Monthly amount").fill("100.00");
  await planForm.getByLabel("Plan start date").fill(today);
  const contributionPlanResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith("/contribution-plan") &&
      response.request().method() === "PUT",
  );
  await planForm.getByRole("button", { name: "Save plan", exact: true }).click();
  assert.equal((await contributionPlanResponse).status(), 200);
  const contributionPlanTable = investmentsPanel.locator(
    ".life-investments__forms table",
  );
  await contributionPlanTable
    .getByText("€500.00", { exact: true })
    .first()
    .waitFor();
  await contributionPlanTable
    .getByText("€100.00", { exact: true })
    .first()
    .waitFor();

  const operationForm = investmentsPanel
    .locator(".life-investments__forms form")
    .nth(1);
  await operationForm.getByLabel("Operation type").selectOption("buy");
  await operationForm.getByLabel("Date").fill(today);
  await operationForm.getByLabel("Ticker / symbol").fill("SYN");
  await operationForm.getByLabel("Instrument name").fill("Synthetic ETF");
  await operationForm.getByLabel("Quantity").fill("1");
  await operationForm.getByLabel("Unit price").fill("100.00");
  await operationForm.getByLabel("Fees (optional)").fill("1.00");
  const buyResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith("/operations") &&
      response.request().method() === "POST",
  );
  await operationForm.getByRole("button", { name: "Record", exact: true }).click();
  assert.equal((await buyResponse).status(), 201);

  const correctBuy = investmentsPanel.getByRole("button", {
    name: "Correct investment operation: SYN",
    exact: true,
  });
  await correctBuy.waitFor();
  await correctBuy.click();
  const correctionHeading = investmentsPanel.getByRole("heading", {
    name: "Correct investment operation",
    exact: true,
  });
  await correctionHeading.waitFor();
  const correctionPanel = correctionHeading.locator("xpath=..");
  const correctionForm = correctionPanel.locator("form");
  await correctionForm.getByLabel("Unit price").fill("90.00");
  const correctionResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith("/correct") &&
      response.request().method() === "POST",
  );
  await correctionForm
    .getByRole("button", { name: "Save correction", exact: true })
    .click();
  assert.equal((await correctionResponse).status(), 201);

  const investmentValuationForm = investmentsPanel
    .locator(".life-investments__forms form")
    .nth(2);
  await investmentValuationForm.getByLabel("Securities value").fill("120.00");
  await investmentValuationForm.getByLabel("Date").fill(today);
  const investmentValuationResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith("/valuations") &&
      response.request().method() === "POST",
  );
  await investmentValuationForm
    .getByRole("button", { name: "Add valuation", exact: true })
    .click();
  assert.equal((await investmentValuationResponse).status(), 201);
  await investmentsPanel.getByText("€529.00", { exact: true }).waitFor();
  await investmentsPanel
    .getByRole("heading", { name: "Valuation history", exact: true })
    .waitFor();
  await investmentsPanel
    .locator(".life-finance-category-list")
    .getByText(/Synthetic ETF/)
    .waitFor();
  assert.match(await investmentsPanel.innerText(), /€409\.00/);
  assert.match(await investmentsPanel.innerText(), /€529\.00/);
  pass("owner can transfer, create a PAC plan, record trades, correct them, and value positions");
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const investmentLayout = await page.evaluate(() => ({
      viewport: window.innerWidth,
      document: document.documentElement.scrollWidth,
      panel: document.querySelector(".life-investments").getBoundingClientRect()
        .width,
    }));
    assert.equal(investmentLayout.viewport, width);
    assert.ok(
      investmentLayout.document <= width,
      `Investments overflows horizontally at ${width}px`,
    );
    assert.ok(investmentLayout.panel <= width);
  }
  await page.setViewportSize({ width: 1280, height: 800 });

  await tabs.getByRole("button", { name: "Net worth", exact: true }).click();
  const updatedNetWorthPanel = page.locator(".life-net-worth");
  await updatedNetWorthPanel.waitFor({ state: "visible" });
  await updatedNetWorthPanel.getByText("Investment cash", { exact: true }).waitFor();
  assert.match(await updatedNetWorthPanel.innerText(), /€409\.00/);
  assert.match(await updatedNetWorthPanel.innerText(), /€120\.00/);
  pass("investment cash and securities are included in net worth");

  await tabs.getByRole("button", { name: "Analysis", exact: true }).click();
  const analysisPanel = page.locator('[aria-label="Finance analytics"]');
  await analysisPanel.getByRole("heading", {
    name: "Financial analysis",
    exact: true,
  }).waitFor();
  await analysisPanel.getByRole("button", { name: "Expenses", exact: true }).click();
  await analysisPanel.getByText("Synthetic groceries", { exact: true }).waitFor();
  await analysisPanel.getByRole("button", { name: "Forecast", exact: true }).click();
  await analysisPanel.getByRole("button", {
    name: "Calculate forecast",
    exact: true,
  }).click();
  await analysisPanel.getByRole("region", { name: "Forecast results" }).waitFor();
  await analysisPanel.getByRole("button", { name: "Scenarios", exact: true }).click();
  await analysisPanel.getByRole("button", {
    name: "Compare scenarios",
    exact: true,
  }).click();
  await analysisPanel.getByText("Final nominal value:", { exact: false }).waitFor();
  await analysisPanel.getByRole("button", { name: "Reports", exact: true }).click();
  await analysisPanel.getByRole("button", { name: "Load report", exact: true }).click();
  await analysisPanel.getByRole("heading", {
    name: "Recorded spending by category",
    exact: true,
  }).waitFor();
  const monthlyCsvResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith("/analytics/reports/export"),
  );
  const monthlyCsvDownload = page.waitForEvent("download");
  await analysisPanel.getByRole("button", { name: "Export CSV", exact: true }).click();
  assert.equal((await monthlyCsvResponse).status(), 200);
  assert.match((await monthlyCsvDownload).suggestedFilename(), /\.csv$/);
  pass("P07D analytics load category reports, run forecasts and scenarios, and export CSV");

  await tabs.getByRole("button", { name: "Net worth", exact: true }).click();
  await page.locator(".life-net-worth").waitFor({ state: "visible" });
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const responsive = await page.evaluate(() => ({
      viewport: window.innerWidth,
      document: document.documentElement.scrollWidth,
      panel: document.querySelector(".life-net-worth").getBoundingClientRect()
        .width,
    }));
    assert.equal(responsive.viewport, width);
    assert.ok(
      responsive.document <= width,
      `Net Worth overflows horizontally at ${width}px`,
    );
    assert.ok(responsive.panel <= width);
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  pass("owner can manage assets, liabilities, and dated valuation history");

  await page.locator(".life-finance-tabs").getByRole("button", { name: "Overview" }).click();
  await page.locator(".life-finance-balance").first().waitFor();
  await page.locator(".life-finance-movement-list").waitFor();

  await setTheme(page, "dark");
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator('.life-platform-shell[data-theme="dark"]').waitFor();
  await selectWorkspace(page, financeWorkspace);
  await page.getByRole("heading", { name: "Finance", exact: true }).waitFor();
  pass("theme preference persists after refreshing a nested Finance route");

  await selectWorkspace(page, alternateFinanceWorkspace);
  const alternateFinanceText = await page.locator(".life-finance").innerText();
  assert.match(alternateFinanceText, /No accounts yet/i);
  assert.doesNotMatch(
    alternateFinanceText,
    /Synthetic checking|Synthetic reserve|Synthetic groceries corrected/i,
  );
  await selectWorkspace(page, financeWorkspace);
  await page.getByRole("heading", { name: "Finance", exact: true }).waitFor();
  pass("switching between Finance workspaces does not retain prior-tenant data");

  await page.locator("#life-workspace").selectOption(noFinanceWorkspace.id);
  await page
    .getByRole("heading", { name: "Module access denied", exact: true })
    .waitFor();
  await page.locator("#life-workspace").selectOption(financeWorkspace.id);
  await page.getByRole("heading", { name: "Finance", exact: true }).waitFor();
  pass("workspace changes revoke the current Finance route without entitlement");

  await page
    .locator(".life-finance-tabs")
    .getByRole("button", { name: "Analysis", exact: true })
    .click();
  await page.locator('[aria-label="Finance analytics"]').waitFor();
  const responsiveMetrics = [];
  const sectionMeasurements = [];
  const categoryRuleMeasurements = [];
  for (const theme of ["light", "dark"]) {
    await setTheme(page, theme);
    for (const viewport of viewportMatrix) {
      await page.setViewportSize(viewport);
      const row = await measureViewport(page, viewport, theme, diagnostics);
      responsiveMetrics.push(row);

      for (const section of financeSectionMatrix) {
        await tabs
          .getByRole("button", { name: section.tab, exact: true })
          .click();
        if (section.section === "planning") {
          await page
            .locator(".life-finance-planning__tabs")
            .getByRole("button", { name: "Budgets", exact: true })
            .click();
        }
        const sectionRow = await measureFinanceSection(
          page,
          section,
          viewport,
          theme,
          diagnostics,
        );
        sectionMeasurements.push(sectionRow);

        if (
          theme === "light" &&
          viewport.width === 1280 &&
          viewport.height === 720 &&
          ["planning", "net-worth", "investments"].includes(section.section)
        ) {
          await saveScreenshot(
            page,
            `${section.prefix}-${section.section}-1280-light.png`,
            viewport,
          );
        }
        if (section.section === "planning") {
          const planningTabs = page.locator(".life-finance-planning__tabs");
          await planningTabs
            .getByRole("button", { name: "Categorization rules", exact: true })
            .click();
          await page.locator(".life-finance-planning__content").waitFor();
          categoryRuleMeasurements.push(
            await measureCategoryRulesSection(page, viewport, theme),
          );
          if (
            theme === "light" &&
            viewport.width === 1280 &&
            viewport.height === 720
          ) {
            await saveScreenshot(
              page,
              "p07r1-categorization-rules-1280-light.png",
              viewport,
            );
          }
        }
      }
    }
  }

  await page.setViewportSize({ width: 1920, height: 1080 });
  await setTheme(page, "light");
  await page.locator(".life-user-control__summary").click();
  await page.locator(".life-user-control[open] .life-user-menu").waitFor({
    state: "visible",
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await setTheme(page, "dark");
  await page.locator(".life-menu-toggle").click();
  await page.locator('.life-app-layout[data-navigation-open="true"]').waitFor();
  assert.equal(
    await page.locator(".life-sidebar").evaluate(
      (element) => getComputedStyle(element).visibility === "visible",
    ),
    true,
  );
  await page.keyboard.press("Escape");
  await page.locator('.life-app-layout[data-navigation-open="false"]').waitFor();
  await page.setViewportSize({ width: 1280, height: 720 });
  const resizeMetrics = await measureViewport(
    page,
    { width: 1280, height: 720 },
    "dark",
    diagnostics,
  );
  assert.equal(resizeMetrics.navigationMode, "desktop");
  pass("responsive matrix, dynamic resizing, and mobile navigation work");
  assert.equal(
    sectionMeasurements.length,
    viewportMatrix.length * 2 * financeSectionMatrix.length,
  );
  pass("Planning, net-worth, investments, and analysis pass all 80 viewport/theme measurements");
  assert.equal(
    categoryRuleMeasurements.length,
    viewportMatrix.length * 2,
  );
  pass("P07-R1 categorization rules pass all 20 additional viewport/theme measurements");

  const sessionCookie = (await context.cookies(`${apiUrl}/auth/me`)).find(
    (cookie) => cookie.httpOnly && /session/i.test(cookie.name),
  );
  assert.ok(sessionCookie, "Expected an HttpOnly synthetic session cookie");
  const userMenu = page.locator(".life-user-control[open] .life-user-menu");
  if (!(await userMenu.count())) {
    await page.locator(".life-user-control__summary").click();
  }
  await userMenu.getByRole("button", { name: /log out/i }).click();
  await page.waitForURL((url) => url.pathname === "/");

  const replay = await context.request.get(`${apiUrl}/auth/me`, {
    headers: {
      Cookie: `${sessionCookie.name}=${sessionCookie.value}`,
    },
  });
  assert.equal(replay.status(), 401);
  await goto(page, "/private");
  await page.waitForURL((url) => url.pathname === "/login");
  await goto(page, "/");
  const publicStylesAfter = await page.evaluate(() => ({
    lifeActive: document.body.classList.contains("life-active"),
    animation: getComputedStyle(document.body).animationName,
    cursor: getComputedStyle(document.body).cursor,
  }));
  assert.deepEqual(publicStylesAfter, publicStylesBefore);
  pass("logout revokes the session and restores public portfolio styles");

  await context.close();
  return {
    financeWorkspace,
    responsiveMetrics,
    resizeMetrics,
    sectionMeasurements,
    categoryRuleMeasurements,
  };
};

const runMemberScenario = async () => {
  const { context, page } = await createContext({ width: 1280, height: 800 });
  await login(page, "finance-member@example.test");
  const workspaces = await listWorkspaces(context);
  assert.equal(workspaces.length, 1);
  await goto(page, "/private/modules/finance");
  await page.getByRole("heading", { name: "Finance", exact: true }).waitFor();
  await page.locator(".life-finance").waitFor({ state: "visible" });
  assert.equal(
    await page.getByRole("button", { name: "Add account", exact: true }).count(),
    0,
  );
  assert.equal(
    await page.getByRole("button", { name: "Add movement", exact: true }).count(),
    0,
  );
  await context.close();
  pass("Finance workspace member can read but does not see owner write controls");
};

const runNoMembershipScenario = async (financeWorkspaceId) => {
  const { context, page } = await createContext({ width: 1280, height: 800 });
  await login(page, "admin-no-workspace@example.test");
  await page.getByText(/no active workspace/i).waitFor();
  assert.deepEqual(await listWorkspaces(context), []);
  await goto(page, "/private/modules/finance");
  await page
    .getByRole("heading", { name: "Module access denied", exact: true })
    .waitFor();

  const response = await context.request.get(
    `${apiUrl}/life/v1/context?tenantId=${financeWorkspaceId}`,
  );
  assert.equal(response.status(), 403);
  assert.equal((await response.json()).code, "TENANT_ACCESS_DENIED");
  await context.close();
  pass("global admin without membership receives no Finance access");
};

const runDevelopmentDesignLabScenario = async () => {
  const { context, page } = await createContext({ width: 1280, height: 800 });
  await login(page, "finance-owner@example.test");
  const workspaces = await listWorkspaces(context);
  await selectWorkspace(page, workspaceByName(workspaces, "Finance workspace"));
  await goto(page, "/private/design-lab");
  await page.getByRole("heading", { name: "Design Lab", exact: true }).waitFor();
  await context.close();
  pass("authenticated Design Lab remains available in development");
};

const checkDiagnostics = () => {
  const pageErrors = browserDiagnostics.flatMap((entry) => entry.pageErrors);
  const failedRequests = browserDiagnostics.flatMap(
    (entry) => entry.failedRequests,
  );
  const unexpectedHttpErrors = browserDiagnostics.flatMap((entry) =>
    entry.httpErrors.filter(
      ({ path: responsePath, status }) =>
        !(
          (status === 401 &&
            ["/api/auth/me", "/api/auth/logout"].includes(responsePath)) ||
          (status === 403 &&
            [
              "/api/life/v1/context",
              "/api/life/v1/finance/accounts",
            ].includes(responsePath))
        ),
    ),
  );
  assert.deepEqual(pageErrors, [], "Unhandled browser JavaScript errors");
  assert.deepEqual(failedRequests, [], "Failed browser network requests");
  assert.deepEqual(unexpectedHttpErrors, [], "Unexpected HTTP error responses");
  return {
    pageErrors,
    failedRequests,
    cancelledRequests: browserDiagnostics.flatMap(
      (entry) => entry.cancelledRequests,
    ),
    consoleErrorCount: browserDiagnostics.reduce(
      (count, entry) => count + entry.consoleErrorCount,
      0,
    ),
    consoleErrorSamples: browserDiagnostics.flatMap(
      (entry) => entry.consoleErrorSamples,
    ),
    unexpectedHttpErrors,
  };
};

const stopHarness = async () => {
  if (!harnessProcess || harnessProcess.exitCode !== null) return;
  harnessProcess.kill();
  await new Promise((resolve) => {
    harnessProcess.once("exit", resolve);
    setTimeout(resolve, 10_000).unref();
  });
};

const main = async () => {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Browser E2E must not run with NODE_ENV=production.");
  }
  if (process.env.P05B_TEST_PASSWORD.length < 12) {
    throw new Error("P05B_TEST_PASSWORD must contain at least 12 characters.");
  }
  await mkdir(screenshotDirectory, { recursive: true });

  harnessProcess = spawn(
    process.execPath,
    [path.join(scriptDirectory, "startLifeP05BBrowserHarness.js")],
    {
      cwd: projectRoot,
      env: process.env,
      stdio: "inherit",
    },
  );
  await waitForHarness();
  browser = await chromium.launch({ executablePath: chromePath, headless: true });

  const {
    financeWorkspace,
    responsiveMetrics,
    resizeMetrics,
    sectionMeasurements,
    categoryRuleMeasurements,
  } =
    await runOwnerScenario();
  await runMemberScenario();
  await runNoMembershipScenario(financeWorkspace.id);
  await runDevelopmentDesignLabScenario();
  const diagnostics = checkDiagnostics();
  const measurementPath = path.join(
    screenshotDirectory,
    "p07-responsive-section-measurements.json",
  );
  await writeFile(
    measurementPath,
    `${JSON.stringify(
      {
        responsiveMetrics,
        resizeMetrics,
        sectionMeasurements,
        categoryRuleMeasurements,
        diagnostics,
      },
      null,
      2,
    )}\n`,
    "utf8",
  );

  console.log(`E2E_PASS=${passedChecks}`);
  console.log("RESPONSIVE_MATRIX=" + JSON.stringify(responsiveMetrics));
  console.log(
    `SECTION_RESPONSIVE_MEASUREMENTS=${sectionMeasurements.length}`,
  );
  console.log(
    `CATEGORY_RULE_RESPONSIVE_MEASUREMENTS=${categoryRuleMeasurements.length}`,
  );
  console.log(
    "RESPONSIVE_MEASUREMENTS=" +
      path.relative(projectRoot, measurementPath).replaceAll("\\", "/"),
  );
  console.log("BROWSER_DIAGNOSTICS=" + JSON.stringify(diagnostics));
  console.log(
    "SCREENSHOTS=" +
      JSON.stringify([
        "p07a-planning-1280-light.png",
        "p07b-net-worth-1280-light.png",
        "p07c-investments-1280-light.png",
        "p07d-finance-analysis-1920-light.png",
        "p07d-finance-analysis-1280-dark.png",
        "p07d-finance-analysis-820-light.png",
        "p07d-finance-analysis-390-light.png",
        "p07d-finance-analysis-390-dark-drawer.png",
        "p07d-finance-analysis-1920-user-menu.png",
        "p07r1-categorization-rules-1280-light.png",
      ]),
  );
};

try {
  await main();
} finally {
  await browser?.close();
  await stopHarness();
}
