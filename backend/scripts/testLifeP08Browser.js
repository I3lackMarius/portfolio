import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import process from "node:process";
import path from "node:path";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDirectory, "../..");
const appUrl = "http://127.0.0.1:5173";
const apiUrl = "http://127.0.0.1:5001/api";
const password = process.env.P08_TEST_PASSWORD;
const chromePath =
  process.env.P05B_CHROME_PATH ||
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
const resizeOrder = [0, 6, 1, 7, 2, 8, 3, 9, 4, 5];

if (typeof password !== "string" || password.length < 12) {
  throw new Error(
    "Set P08_TEST_PASSWORD to a temporary synthetic password of at least 12 characters.",
  );
}

const requireFromRepository = createRequire(import.meta.url);
const playwrightCoreDirectory = process.env.P05B_PLAYWRIGHT_CORE_DIR;
const requirePlaywrightCore = playwrightCoreDirectory
  ? createRequire(path.join(playwrightCoreDirectory, "package.json"))
  : requireFromRepository;
let chromium;
try {
  ({ chromium } = requirePlaywrightCore("playwright-core"));
} catch (localError) {
  throw new Error(
    "Install playwright-core in a temporary directory and set P05B_PLAYWRIGHT_CORE_DIR.",
    { cause: localError },
  );
}

let browser;
let context;
let page;
let harnessProcess;
const diagnostics = {
  pageErrors: [],
  consoleErrors: [],
  failedRequests: [],
  httpErrors: [],
};

const wait = (milliseconds) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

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
      const [frontend, csrf] = await Promise.all([
        fetch(appUrl, { signal: AbortSignal.timeout(3000) }),
        fetch(`${apiUrl}/auth/csrf`, {
          headers: { Origin: appUrl },
          signal: AbortSignal.timeout(3000),
        }),
      ]);
      assert.equal(frontend.status, 200);
      assert.equal(csrf.status, 200);
      return;
    } catch (error) {
      lastError = error;
      await wait(500);
    }
  }
  throw new Error("Synthetic browser harness did not become ready.", {
    cause: lastError,
  });
};

const goto = async (pathname) => {
  const response = await page.goto(`${appUrl}${pathname}`, {
    waitUntil: "domcontentloaded",
  });
  assert.equal(response?.status(), 200, `Unable to load ${pathname}`);
};

const findWorkspace = (workspaces, name) => {
  const workspace = workspaces.find((entry) => entry.name === name);
  assert.ok(workspace, `Synthetic workspace "${name}" was not returned`);
  return workspace;
};

const selectWorkspace = async (workspace) => {
  const selector = page.locator("#life-workspace");
  await selector.waitFor({ state: "visible" });
  await selector.selectOption(workspace.id);
  assert.equal(await selector.inputValue(), workspace.id);
  await page.waitForFunction(
    () =>
      !document.querySelector('.life-notice[role="status"]') &&
      Boolean(
        document.querySelector(
          ".life-overview-page, .life-module-page, .life-access-denied, .life-finance, .journal-page",
        ),
      ),
  );
};

const setTheme = async (theme) => {
  const shell = page.locator(".life-platform-shell");
  const currentTheme = await shell.getAttribute("data-theme");
  if (currentTheme !== theme) {
    await page
      .getByRole("button", {
        name:
          theme === "dark"
            ? /dark theme|switch to dark/i
            : /light theme|switch to light/i,
      })
      .click();
    await shell.waitFor({ state: "visible" });
    await page.locator(`.life-platform-shell[data-theme="${theme}"]`).waitFor();
  }
  assert.equal(await shell.getAttribute("data-theme"), theme);
};

const measureResponsive = async (selector, viewport, theme) => {
  await page.setViewportSize(viewport);
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => resolve())),
  );
  const measurement = await page.evaluate((sectionSelector) => {
    const shell = document.querySelector(".life-platform-shell");
    const section = document.querySelector(sectionSelector);
    if (!shell || !section) return null;
    return {
      width: window.innerWidth,
      height: window.innerHeight,
      documentWidth: document.documentElement.scrollWidth,
      sectionWidth: section.getBoundingClientRect().width,
      sectionClientWidth: section.clientWidth,
      sectionScrollWidth: section.scrollWidth,
      theme: shell.getAttribute("data-theme"),
    };
  }, selector);
  assert.ok(measurement, `Missing responsive target ${selector}`);
  assert.equal(measurement.width, viewport.width);
  assert.equal(measurement.height, viewport.height);
  assert.ok(
    measurement.documentWidth <= viewport.width,
    `${selector} overflows at ${viewport.width}x${viewport.height} (${theme})`,
  );
  assert.ok(
    measurement.sectionWidth <= viewport.width + 1,
    `${selector} exceeds viewport width at ${viewport.width}px (${theme})`,
  );
  assert.ok(
    measurement.sectionScrollWidth <= measurement.sectionClientWidth + 1,
    `${selector} content overflows at ${viewport.width}px (${theme})`,
  );
  assert.equal(measurement.theme, theme);
};

const measureSection = async (selector) => {
  for (const [theme, order] of [
    ["light", resizeOrder],
    ["dark", [...resizeOrder].reverse()],
  ]) {
    await setTheme(theme);
    for (const index of order) {
      const viewport = viewportMatrix[index];
      await measureResponsive(selector, viewport, theme);
    }
  }
};

const saveScreenshot = async (name) => {
  await mkdir(screenshotDirectory, { recursive: true });
  const screenshotPath = path.join(screenshotDirectory, name);
  await page.screenshot({
    animations: "disabled",
    fullPage: false,
    path: screenshotPath,
  });
  console.log(`Screenshot saved: docs/life2/screenshots/${name}`);
};

const startHarness = () => {
  const environment = {
    ...process.env,
    P05B_TEST_PASSWORD: password,
    NODE_ENV: "test",
  };
  delete environment.P08_TEST_PASSWORD;
  delete environment.P05B_PLAYWRIGHT_CORE_DIR;
  harnessProcess = spawn(
    process.execPath,
    [path.join(scriptDirectory, "startLifeP05BBrowserHarness.js")],
    {
      cwd: projectRoot,
      env: environment,
      stdio: "inherit",
    },
  );
};

const stopHarness = async () => {
  if (!harnessProcess || harnessProcess.exitCode !== null) return;
  const exited = new Promise((resolve) =>
    harnessProcess.once("exit", () => resolve(true)),
  );
  harnessProcess.kill();
  const result = await Promise.race([
    exited,
    wait(30_000).then(() => false),
  ]);
  if (!result) {
    throw new Error("Synthetic browser harness did not shut down cleanly.");
  }
};

const run = async () => {
  startHarness();
  await waitForHarness();
  browser = await chromium.launch({
    executablePath: chromePath,
    headless: true,
  });
  context = await browser.newContext({
    deviceScaleFactor: 1,
    locale: "en-US",
    reducedMotion: "reduce",
    timezoneId: "Europe/Rome",
    viewport: { width: 1440, height: 900 },
  });
  page = await context.newPage();
  page.setDefaultTimeout(15_000);
  page.setDefaultNavigationTimeout(60_000);
  page.on("pageerror", (error) => diagnostics.pageErrors.push(error.message));
  page.on("console", (message) => {
    if (
      message.type() === "error" &&
      !message.text().includes("status of 401 (Unauthorized)")
    ) {
      diagnostics.consoleErrors.push(message.text().slice(0, 500));
    }
  });
  page.on("requestfailed", (request) => {
    const failure = request.failure()?.errorText || "failed";
    if (failure !== "net::ERR_ABORTED") {
      diagnostics.failedRequests.push(
        `${request.method()} ${new URL(request.url()).pathname}: ${failure}`,
      );
    }
  });
  page.on("response", (response) => {
    const responsePath = new URL(response.url()).pathname;
    const expectedUnauthenticatedProbe =
      response.status() === 401 &&
      ["/api/auth/me", "/api/auth/private"].includes(responsePath);
    if (response.status() >= 400 && !expectedUnauthenticatedProbe) {
      diagnostics.httpErrors.push({
        path: responsePath,
        status: response.status(),
      });
    }
  });

  await goto("/login");
  await page.locator("#email").fill("journal-owner@example.test");
  await page.locator("#password").fill(password);
  await page.locator("form button[type='submit']").click();
  await page.waitForURL((url) => url.pathname.startsWith("/private"));
  await page.locator(".life-platform-shell").waitFor({ state: "visible" });

  const workspaceResponse = await context.request.get(
    `${apiUrl}/life/v1/workspaces`,
  );
  assert.equal(workspaceResponse.status(), 200);
  const { workspaces } = await workspaceResponse.json();
  const journalWorkspace = findWorkspace(workspaces, "Journal workspace");
  const noJournalWorkspace = findWorkspace(
    workspaces,
    "Workspace without Journal",
  );
  await selectWorkspace(journalWorkspace);

  await page
    .locator('.life-nav-link[href="/private/modules/journal"]')
    .click();
  await page.waitForURL((url) => url.pathname.endsWith("/modules/journal"));
  await page.locator(".journal-page, .life-access-denied, .life-module-page").waitFor();
  assert.equal(await page.locator(".journal-page").count(), 1);
  await page.getByRole("heading", { name: /daily journal|diario quotidiano/i }).waitFor();
  await page.getByRole("group", { name: "Morning reading" }).waitFor();
  await page.locator(".journal-stat-table").waitFor();
  assert.equal(
    await page
      .getByLabel(/additional notes|note aggiuntive/i)
      .inputValue(),
    "Synthetic P08 browser fixture",
  );

  await page.getByLabel(/habit name|nome abitudine/i).fill("Evening walk");
  await page
    .getByLabel(/days per week|giorni a settimana/i)
    .selectOption("4");
  await page.getByRole("button", { name: /add habit|aggiungi abitudine/i }).click();
  await page
    .locator(".journal-habit-management")
    .getByText("Evening walk", { exact: true })
    .waitFor();
  await page
    .getByRole("group", { name: "Evening walk" })
    .getByRole("button", { name: /^(?:done|fatto)$/i })
    .click();
  await page
    .getByLabel(/additional notes|note aggiuntive/i)
    .fill("Synthetic P08 browser persistence check");
  const journalForm = page.locator("form.journal-form");
  const invalidFields = await journalForm.evaluate((form) =>
    [...form.elements]
      .filter((element) => !element.validity.valid)
      .map((element) => element.labels?.[0]?.innerText || element.type),
  );
  assert.deepEqual(invalidFields, [], "Journal form must be valid before saving");
  const saveResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.includes("/journal/entries/") &&
      response.request().method() === "PUT",
  );
  await journalForm.locator('button[type="submit"]').click();
  assert.equal((await saveResponse).status(), 200);
  await page
    .getByText(/draft saved\.|bozza salvata\./i)
    .waitFor({ state: "visible" });
  await page
    .getByRole("button", { name: /complete day|completa la giornata/i })
    .click();
  await page.getByText(/completed|completata/i).first().waitFor();
  const eveningWalkRow = page
    .locator(".journal-stat-table tbody tr")
    .filter({ hasText: "Evening walk" });
  await eveningWalkRow.getByText("100%", { exact: true }).waitFor();
  console.log("PASS Journal entry, habit, wellbeing stats, and completion");

  await page.evaluate(() => window.scrollTo(0, 0));
  await saveScreenshot("p08a-journal.png");
  await page.locator(".journal-sidebar .journal-habit-list").scrollIntoViewIfNeeded();
  await saveScreenshot("p08b-habits.png");
  await page.locator(".journal-stat-table").scrollIntoViewIfNeeded();
  await saveScreenshot("p08c-statistics.png");

  await page.reload({ waitUntil: "domcontentloaded" });
  await selectWorkspace(journalWorkspace);
  await page.locator(".journal-page").waitFor({ state: "visible" });
  await page
    .getByLabel(/additional notes|note aggiuntive/i)
    .waitFor({ state: "visible" });
  assert.equal(
    await page
      .getByLabel(/additional notes|note aggiuntive/i)
      .inputValue(),
    "Synthetic P08 browser persistence check",
  );
  await page.getByText(/completed|completata/i).first().waitFor();
  console.log("PASS Journal persistence after reload");

  await page.locator('.life-nav-link[href="/private"]').click();
  await page.locator(".life-overview-page").waitFor({ state: "visible" });
  const habitsWidget = page.locator(
    '[data-testid="overview-widget-daily-habits"]',
  );
  const goalsWidget = page.locator(
    '[data-testid="overview-widget-daily-goals"]',
  );
  await habitsWidget.getByText("Morning reading", { exact: true }).waitFor();
  await habitsWidget.getByText("Evening walk", { exact: true }).waitFor();
  await goalsWidget.getByText(/sleep|sonno/i).waitFor();
  assert.equal(
    await page.getByText("Synthetic P08 browser persistence check", {
      exact: true,
    }).count(),
    0,
  );
  await saveScreenshot("p08d-overview.png");
  console.log("PASS Overview shows authorized habits and numeric goals only");

  await page
    .locator("#life-workspace")
    .selectOption(noJournalWorkspace.id);
  await page
    .getByText(/no modules are enabled|nessun modulo/i)
    .waitFor({ state: "visible" });
  assert.equal(
    await page
      .locator('[data-testid="overview-widget-daily-habits"]')
      .count(),
    0,
  );
  assert.equal(
    await page.getByText("Morning reading", { exact: true }).count(),
    0,
  );
  await goto("/private/modules/journal");
  await selectWorkspace(noJournalWorkspace);
  await page.locator(".life-access-denied").waitFor({ state: "visible" });
  await page.getByRole("heading", { name: /module access denied|accesso al modulo negato/i }).waitFor();
  assert.equal(
    await page.getByText("Morning reading", { exact: true }).count(),
    0,
  );
  await page.locator("#life-workspace").selectOption(journalWorkspace.id);
  await page.locator(".journal-page").waitFor({ state: "visible" });
  assert.equal(
    await page
      .getByLabel(/additional notes|note aggiuntive/i)
      .inputValue(),
    "Synthetic P08 browser persistence check",
  );
  console.log("PASS workspace switch clears unauthorized Journal state");

  await measureSection(".journal-page");
  console.log("PASS Journal responsive checks: 20 viewport/theme combinations");
  await goto("/private");
  await selectWorkspace(journalWorkspace);
  await page.locator(".life-overview-page").waitFor({ state: "visible" });
  await measureSection(".life-overview-page");
  console.log("PASS Overview responsive checks: 20 viewport/theme combinations");

  assert.deepEqual(diagnostics.pageErrors, []);
  assert.deepEqual(diagnostics.consoleErrors, []);
  assert.deepEqual(diagnostics.failedRequests, []);
  assert.deepEqual(diagnostics.httpErrors, []);
  console.log("PASS browser diagnostics: no page, request, or HTTP errors");
};

try {
  await run();
} catch (error) {
  console.error("P08 browser verification failed:", error);
  if (page) {
    let browserState;
    try {
      browserState = await page.evaluate(() => ({
        path: window.location.pathname,
        readyState: document.readyState,
        workspaceId: document.querySelector("#life-workspace")?.value ?? "",
        text: document.body.innerText.slice(0, 1500),
      }));
    } catch (diagnosticError) {
      browserState = { error: diagnosticError.message };
    }
    console.error("Current synthetic UI state:", browserState);
    console.error("Browser page errors:", diagnostics.pageErrors);
    console.error("Browser console errors:", diagnostics.consoleErrors);
  }
  process.exitCode = 1;
} finally {
  await context?.close();
  await browser?.close();
  try {
    await stopHarness();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
