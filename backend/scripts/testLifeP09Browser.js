import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const password = process.env.P09_TEST_PASSWORD;
const tools = process.env.P05B_PLAYWRIGHT_CORE_DIR;
if (!password || password.length < 12 || !tools) throw new Error("Synthetic password and P05B_PLAYWRIGHT_CORE_DIR are required.");
const { chromium } = createRequire(path.join(tools, "package.json"))("playwright-core");
const origin = "http://127.0.0.1:5173";
const api = "http://127.0.0.1:5001/api";
const screenshots = path.join(root, "docs", "life2", "screenshots");
const sizes = [[320, 568], [390, 844], [430, 932], [768, 1024], [820, 1180],
  [1024, 768], [1280, 720], [1440, 900], [1920, 1080], [2560, 1440]];
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let harness;
let browser;
const failures = [];

const assertPortsAvailable = async () => {
  for (const port of [5001, 5173]) {
    const probe = createServer();
    await new Promise((resolve, reject) => {
      probe.once("error", reject);
      probe.listen(port, "127.0.0.1", resolve);
    });
    await new Promise((resolve, reject) => probe.close((error) => error ? reject(error) : resolve()));
  }
};

const run = async () => {
  await assertPortsAvailable();
  harness = spawn(process.execPath, [path.join(root, "backend", "scripts", "startLifeP09BrowserHarness.js")],
    { cwd: root, env: process.env, stdio: "inherit" });
  let ready = false;
  for (let attempt = 0; attempt < 120; attempt += 1) {
    if (harness.exitCode !== null) throw new Error("Synthetic harness exited before becoming ready.");
    try {
      const [frontend, csrf] = await Promise.all([
        fetch(origin, { signal: AbortSignal.timeout(2000) }),
        fetch(`${api}/auth/csrf`, { headers: { Origin: origin }, signal: AbortSignal.timeout(2000) }),
      ]);
      if (frontend.status === 200 && csrf.status === 200) { ready = true; break; }
    } catch { /* The isolated server may still be starting. */ }
    await wait(1000);
  }
  assert.ok(ready, "Synthetic harness did not become ready.");
  browser = await chromium.launch({
    executablePath: process.env.P05B_CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    headless: true,
  });
  const context = await browser.newContext({ locale: "en-US", timezoneId: "Europe/Rome",
    reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  page.on("pageerror", (error) => failures.push(`page: ${error.message}`));
  page.on("requestfailed", (request) => {
    if (request.failure()?.errorText !== "net::ERR_ABORTED") failures.push(`request: ${new URL(request.url()).pathname}`);
  });
  page.on("response", (response) => {
    const pathname = new URL(response.url()).pathname;
    if (response.status() >= 400 && !(response.status() === 401 && pathname === "/api/auth/me")) {
      failures.push(`HTTP ${response.status()}: ${pathname}`);
    }
  });
  await page.goto(`${origin}/login`);
  await page.locator("#email").fill("productivity-owner@example.test");
  await page.locator("#password").fill(password);
  await page.locator("form button[type=submit]").click();
  await page.waitForURL((url) => url.pathname.startsWith("/private"));
  const workspaceResponse = await context.request.get(`${api}/life/v1/workspaces`);
  assert.equal(workspaceResponse.status(), 200);
  const { workspaces } = await workspaceResponse.json();
  const shared = workspaces.find((item) => item.name === "Productivity shared workspace");
  const disabled = workspaces.find((item) => item.name === "Workspace without Productivity");
  assert.ok(shared && disabled);
  await page.locator("#life-workspace").selectOption(shared.id);
  await page.locator('.life-nav-link[href="/private/modules/productivity"]').click();
  await page.locator(".productivity-page").waitFor();
  const nav = page.locator(".productivity-nav");
  const switchView = async (label) => {
    await nav.getByRole("button", { name: label, exact: true }).click();
    await page.waitForTimeout(300);
  };
  const screenshot = async (name) => {
    await mkdir(screenshots, { recursive: true });
    await page.setViewportSize(name === "mobile" ? { width: 390, height: 844 } : { width: 1440, height: 900 });
    await page.screenshot({ path: path.join(screenshots, `p09-${name}.png`), fullPage: true, animations: "disabled" });
  };
  await page.getByLabel(/quick capture|acquisizione rapida/i).fill("Synthetic browser task");
  await page.getByRole("button", { name: /^(add task|aggiungi attività)$/i }).click();
  await page.locator(".productivity-task").filter({ hasText: "Synthetic browser task" }).waitFor();
  await screenshot("inbox");
  await page.locator(".productivity-task").filter({ hasText: "Synthetic browser task" }).click();
  await page.locator(".productivity-form").getByText(/^(priority|priorità)$/i, { exact: true })
    .locator("..").locator("select").selectOption("high");
  const today = await page.evaluate(() => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome",
    year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()));
  await page.getByLabel(/^(planned date|data pianificata)$/i).fill(today);
  await page.getByLabel(/^(due date|scadenza)$/i).fill(today);
  const saved = page.waitForResponse((response) =>
    response.request().method() === "PATCH" && response.url().includes("/productivity/tasks/"));
  await page.getByRole("button", { name: /^(save changes|salva modifiche)$/i }).click();
  assert.equal((await saved).status(), 200);
  await page.waitForFunction(() => !document.querySelector(".productivity-form button[type=submit]")?.disabled);
  await page.getByLabel(/add subtask|aggiungi sottoattività/i).fill("Synthetic subtask");
  await page.locator(".productivity-subtasks").getByRole("button", { name: /^(add task|aggiungi attività)$/i }).click();
  await page.getByText("Synthetic subtask", { exact: true }).waitFor();
  await screenshot("task-detail");
  await page.getByRole("button", { name: /^(close|chiudi)$/i }).click();
  await page.getByLabel(/quick capture|acquisizione rapida/i).fill("Synthetic recurring task");
  await page.getByRole("button", { name: /^(add task|aggiungi attività)$/i }).click();
  await page.locator(".productivity-task").filter({ hasText: "Synthetic recurring task" }).click();
  await page.locator(".productivity-form").getByText(/^(recurrence|ricorrenza)$/i, { exact: true })
    .locator("..").locator("select").selectOption("daily");
  await page.getByLabel(/^(start date|data iniziale)$/i).fill(today);
  const recurrenceSaved = page.waitForResponse((response) =>
    response.request().method() === "PATCH" && response.url().includes("/productivity/tasks/"));
  await page.getByRole("button", { name: /^(save changes|salva modifiche)$/i }).click();
  assert.equal((await recurrenceSaved).status(), 200);
  await page.getByRole("button", { name: /^(show occurrences|mostra occorrenze)$/i }).click();
  await page.locator(".productivity-subtasks").last().getByRole("button", { name: /^(complete|completa)$/i }).first().click();
  await page.locator(".productivity-subtasks").last().getByRole("button", { name: /^(reopen|riapri)$/i }).first().waitFor();

  const call = async (method, endpoint, body) => page.evaluate(async ({ method: verb, endpoint: route, body: payload, base, tenant }) => {
    const csrf = await fetch(`${base}/auth/csrf`, { credentials: "include" }).then((response) => response.json());
    const response = await fetch(`${base}/life/v1/productivity${route}${route.includes("?") ? "&" : "?"}tenantId=${tenant}`, {
      method: verb, credentials: "include",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf.csrfToken, "Idempotency-Key": crypto.randomUUID() },
      ...(payload ? { body: JSON.stringify(payload) } : {}),
    });
    if (!response.ok) throw new Error(`Synthetic API ${route} failed: ${response.status}`);
    return response.json();
  }, { method, endpoint, body, base: api, tenant: shared.id });
  const taskList = await call("GET", "/tasks?limit=30");
  const task = taskList.items.find((item) => item.title === "Synthetic browser task");
  assert.ok(task);
  const project = await call("POST", "/projects", { name: "Synthetic browser project", status: "active" });
  await call("POST", `/projects/${project.id}/milestones`, { name: "Synthetic milestone" });
  await call("PATCH", `/tasks/${task.id}`, { version: task.version, projectId: project.id, status: "completed" });
  await call("POST", "/goals", { title: "Synthetic browser goal", measurement: "numeric",
    initialValue: 0, targetValue: 40, currentValue: 10, unit: "hours" });
  await call("POST", "/planning/blocks", { title: "Synthetic browser block", date: today, startTime: "10:00",
    endTime: "11:00", timezone: "Europe/Rome" });
  await call("POST", "/time-entries", { taskId: task.id, date: today, minutes: 25 });
  await page.reload();
  await page.locator("#life-workspace").selectOption(shared.id);
  await page.locator(".productivity-page").waitFor();

  const views = [
    { button: /^(today|oggi)$/i, name: "today" },
    { button: /^inbox$/i, name: "inbox" },
    { button: /^(all tasks|tutte le attività)$/i, name: "tasks" },
    { button: /^(projects|progetti)$/i, name: "projects" },
    { button: /^(goals|obiettivi)$/i, name: "goals" },
    { button: /^(planning|pianificazione)$/i, name: "planning" },
    { button: /^(statistics|statistiche)$/i, name: "statistics" },
  ];
  let measured = 0;
  for (const view of views) {
    await switchView(view.button);
    if (view.name === "statistics") await page.getByText(/completion rate|tasso di completamento/i).first().waitFor();
    if (view.name === "planning") await page.getByText("Synthetic browser block", { exact: false }).first().waitFor();
    if (view.name === "projects") {
      await page.locator(".productivity-task").filter({ hasText: "Synthetic browser project" }).click();
      await page.getByText("Synthetic milestone", { exact: false }).first().waitFor();
      await screenshot("project-dashboard");
      await screenshot("project-milestone");
    }
    if (view.name === "goals") {
      await page.locator(".productivity-task").filter({ hasText: "Synthetic browser goal" }).click();
      await page.getByText(/25%/).first().waitFor();
      await screenshot("goal-detail");
      await page.getByLabel(/^(current value|valore corrente)$/i).fill("15");
      const goalSaved = page.waitForResponse((response) =>
        response.request().method() === "PATCH" && response.url().includes("/productivity/goals/"));
      await page.locator(".productivity-form").getByRole("button", { name: /^(save|salva)$/i }).click();
      assert.equal((await goalSaved).status(), 200);
      await page.getByText(/37\.5%/).first().waitFor();
    }
    if (view.name === "planning") {
      await screenshot("daily-planner");
      await screenshot("time-tracking");
      await page.getByRole("button", { name: /^(weekly planner|pianificazione settimanale)$/i }).click();
      await page.getByText("Synthetic browser block", { exact: false }).first().waitFor();
      await screenshot("weekly-planner");
    }
    if (["today", "statistics"].includes(view.name)) await screenshot(view.name);
    for (const theme of ["light", "dark"]) {
      const shell = page.locator(".life-platform-shell");
      if (await shell.getAttribute("data-theme") !== theme) {
        await page.getByRole("button", { name: theme === "dark" ? /dark theme|switch to dark/i : /light theme|switch to light/i }).click();
      }
      assert.equal(await shell.getAttribute("data-theme"), theme);
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height });
        await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
        const dimensions = await page.locator(".productivity-page").evaluate((element) => ({
          document: document.documentElement.scrollWidth,
          width: element.clientWidth, content: element.scrollWidth,
        }));
        assert.ok(dimensions.document <= width && dimensions.content <= dimensions.width + 1,
          `${view.name} overflows at ${width}x${height} ${theme}: ${JSON.stringify(dimensions)}`);
        measured += 1;
      }
    }
    if (view.name === "statistics") {
      await screenshot("mobile");
      await screenshot("dark");
    }
    console.log(`PASS ${view.name}: 20 responsive combinations`);
  }
  assert.equal(measured, 140);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator('.life-nav-link[href="/private"]').click();
  const todayWidget = page.getByTestId("overview-widget-today-tasks");
  await todayWidget.getByText("Synthetic browser task").waitFor();
  await page.getByTestId("overview-widget-projects-progress").getByText("Synthetic browser project").waitFor();
  await screenshot("overview");
  await page.locator("#life-workspace").selectOption(disabled.id);
  await page.waitForFunction(() => !document.querySelector('[data-testid="overview-widget-today-tasks"]'));
  assert.equal(await page.getByText("Synthetic browser task", { exact: true }).count(), 0);
  await page.locator("#life-workspace").selectOption(shared.id);
  await page.getByTestId("overview-widget-today-tasks").getByText("Synthetic browser task").waitFor();
  await page.locator(".life-user-control summary").click();
  await page.getByRole("button", { name: /^(log out|esci)$/i }).click();
  await page.waitForURL((url) => url.pathname === "/");
  await page.goto(`${origin}/login`);
  await page.locator("#email").fill("productivity-member@example.test");
  await page.locator("#password").fill(password);
  await page.locator("form button[type=submit]").click();
  await page.waitForURL((url) => url.pathname.startsWith("/private"));
  const memberTasks = page.getByTestId("overview-widget-today-tasks");
  await memberTasks.getByText("No tasks are planned today.").waitFor();
  assert.equal(await page.getByText("Synthetic browser task", { exact: true }).count(), 0);
  assert.equal(await page.getByText("Synthetic browser project", { exact: true }).count(), 0);
  await page.locator('.life-nav-link[href="/private/modules/productivity"]').click();
  await page.locator(".productivity-nav").getByRole("button", { name: /^(statistics|statistiche)$/i }).click();
  await page.getByText(/no data for this period|nessun dato nel periodo/i).first().waitFor();
  await page.locator(".life-user-control summary").click();
  await page.getByRole("button", { name: /^(log out|esci)$/i }).click();
  await page.waitForURL((url) => url.pathname === "/");
  assert.deepEqual(failures, []);
  await context.close();
  console.log("PASS Overview, workspace and same-tenant privacy, logout; 140/140 responsive combinations");
};

try {
  await run();
} finally {
  await browser?.close();
  if (harness && harness.exitCode === null) {
    const exited = new Promise((resolve) => harness.once("exit", () => resolve(true)));
    harness.kill();
    const stopped = await Promise.race([exited, wait(30_000).then(() => false)]);
    if (!stopped) throw new Error("Synthetic browser harness did not stop.");
  }
}
