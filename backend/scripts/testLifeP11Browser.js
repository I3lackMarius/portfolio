import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { createServer } from "node:net";
import { createRequire } from "node:module";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const password = process.env.P11_TEST_PASSWORD;
const tools = process.env.P05B_PLAYWRIGHT_CORE_DIR;
if (!password || password.length < 12 || !tools) throw new Error("Synthetic password and P05B_PLAYWRIGHT_CORE_DIR are required.");
const { chromium } = createRequire(path.join(tools, "package.json"))("playwright-core");
const systemVariables = new Set(["PATH", "SYSTEMROOT", "WINDIR", "TEMP", "TMP", "LOCALAPPDATA", "USERPROFILE", "PROGRAMDATA", "HOME"]);
const systemEnvironment = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => systemVariables.has(name.toUpperCase())),
);
const origin = "http://127.0.0.1:5173";
const api = "http://127.0.0.1:5001/api";
const screenshots = path.join(root, "docs", "life2", "screenshots");
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let harness;
let browser;
const failures = [];
let blockedExternalRequests = 0;

try {
  for (const port of [5001, 5173]) {
    const probe = createServer();
    await new Promise((resolve, reject) => { probe.once("error", reject); probe.listen(port, "127.0.0.1", resolve); });
    await new Promise((resolve, reject) => probe.close((error) => error ? reject(error) : resolve()));
  }
  harness = spawn(process.execPath, [path.join(root, "backend", "scripts", "startLifeP11BrowserHarness.js")],
    { cwd: root, env: {
      ...systemEnvironment, P11_TEST_PASSWORD: password,
      MONGODB_URI: "mongodb://127.0.0.1:1/synthetic-do-not-connect",
      ENABLE_BANKING_ENABLED: "true",
    }, stdio: "inherit" });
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
    args: ["--disable-background-networking", "--disable-component-update"],
    env: systemEnvironment,
  });
  const context = await browser.newContext({
    locale: "en-US", timezoneId: "Europe/Rome", reducedMotion: "reduce",
    viewport: { width: 1440, height: 900 },
  });
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (["127.0.0.1", "localhost"].includes(url.hostname)) return route.continue();
    blockedExternalRequests += 1;
    return route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  page.on("pageerror", (error) => failures.push(`page: ${error.message}`));
  page.on("requestfailed", (request) => {
    const url = new URL(request.url());
    if (["127.0.0.1", "localhost"].includes(url.hostname) && request.failure()?.errorText !== "net::ERR_ABORTED") {
      failures.push(`request: ${url.pathname}`);
    }
  });
  await page.goto(`${origin}/`);
  assert.equal((await context.request.get(`${api}/content/it`)).status(), 200);
  await page.goto(`${origin}/login`);
  await page.locator("#email").fill("integrated-owner@example.test");
  await page.locator("#password").fill(password);
  await page.locator("form button[type=submit]").click();
  await page.waitForURL((url) => url.pathname.startsWith("/private"));
  const { workspaces } = await (await context.request.get(`${api}/life/v1/workspaces`)).json();
  const shared = workspaces.find((item) => item.name === "Integrated workspace");
  const alternate = workspaces.find((item) => item.name === "Alternate integrated workspace");
  const restricted = workspaces.find((item) => item.name === "Integrated Journal-only workspace");
  assert.ok(shared && alternate && restricted);
  await page.locator("#life-workspace").selectOption(shared.id);
  await page.getByTestId("overview-dashboard").waitFor();
  const csrf = await page.evaluate(async () => (await import("/src/services/api.js")).getCsrfToken());
  const today = await page.evaluate(() => new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date()));
  const request = async (module, endpoint, { method = "GET", body, key, tenant = shared.id } = {}) => {
    const url = new URL(`${api}/life/v1/${module}${endpoint}`);
    url.searchParams.set("tenantId", tenant);
    return context.request.fetch(url.toString(), {
      method, ...(body ? { data: body } : {}),
      headers: { Origin: origin, "X-CSRF-Token": csrf, ...(key ? { "Idempotency-Key": key } : {}) },
    });
  };
  const accountResponse = await request("finance", "/accounts", {
    method: "POST", key: "p11-browser-account",
    body: { name: "Synthetic browser account", type: "checking", currency: "EUR", openingBalance: "1000.00", openingDate: today },
  });
  const banking = await request("finance", "/banking/configuration");
  assert.equal(banking.status(), 200);
  assert.equal((await banking.json()).enabled, false);
  assert.equal(accountResponse.status(), 201);
  const account = await accountResponse.json();
  assert.equal((await request("finance", "/transactions", {
    method: "POST", key: "p11-browser-expense",
    body: { accountId: account.id, kind: "expense", amount: "125.00", bookingDate: today, description: "Synthetic browser expense", categoryId: "system:food" },
  })).status(), 201);
  const projectResponse = await request("productivity", "/projects", {
    method: "POST", key: "p11-browser-project", body: { name: "Synthetic browser project" },
  });
  assert.equal(projectResponse.status(), 200);
  const project = await projectResponse.json();
  const taskResponse = await request("productivity", "/tasks", {
    method: "POST", key: "p11-browser-task",
    body: { title: "Synthetic browser task", plannedDate: today, projectId: project.id },
  });
  assert.equal(taskResponse.status(), 200);
  const task = await taskResponse.json();
  assert.equal(task.projectId, project.id);
  assert.equal((await request("productivity", "/planning/blocks", {
    method: "POST", key: "p11-browser-planning",
    body: { title: "Synthetic browser block", date: today, startTime: "09:00", endTime: "10:00", timezone: "Europe/Rome", taskId: task.id },
  })).status(), 200);
  assert.equal((await request("productivity", "/time-entries", {
    method: "POST", key: "p11-browser-time", body: { taskId: task.id, date: today, mode: "duration", minutes: 25 },
  })).status(), 200);
  const habitResponse = await request("journal", "/habits", {
    method: "POST", body: { name: "Synthetic browser habit", version: 0 },
  });
  assert.equal(habitResponse.status(), 200);
  const habit = (await habitResponse.json()).habits[0];
  assert.equal((await request("journal", `/entries/${today}`, {
    method: "PUT", body: { version: 0, habitResponses: [{ habitId: habit.id, value: "yes" }],
      wellbeing: { waterLiters: 2.2 }, reflections: { gratitude: "Synthetic browser private reflection" } },
  })).status(), 200);
  assert.equal((await request("journal", `/entries/${today}`, {
    method: "PUT", body: { version: 0, wellbeing: { waterLiters: 1 } },
  })).status(), 409);
  assert.equal((await request("health", "/measurements", {
    method: "POST", key: "p11-browser-measurement",
    body: { date: today, recordedAt: `${today}T08:00:00Z`, weightKg: 80 },
  })).status(), 200);
  assert.equal((await request("health", "/fitness/sessions", {
    method: "POST", key: "p11-browser-workout",
    body: { date: today, timezone: "Europe/Rome", type: "strength", status: "completed", durationMinutes: 60 },
  })).status(), 200);
  const foodResponse = await request("health", "/nutrition/foods", {
    method: "POST", key: "p11-browser-food",
    body: { name: "Synthetic browser food", referenceQuantity: 100, unit: "g",
      nutrients: { calories: 200, protein: 10, carbohydrates: 20, fat: 8 } },
  });
  assert.equal(foodResponse.status(), 200);
  const food = await foodResponse.json();
  assert.equal((await request("health", "/nutrition/meals", {
    method: "POST", key: "p11-browser-meal",
    body: { date: today, type: "lunch", items: [{ kind: "food", id: food.id, quantity: 150 }] },
  })).status(), 200);
  const dailyNutrition = await request("health", `/nutrition/daily/${today}`);
  assert.equal((await dailyNutrition.json()).totals.calories.value, 300);
  await page.reload();
  await page.locator("#life-workspace").selectOption(shared.id);
  const financeWidget = page.getByTestId("overview-widget-finance-balance");
  const taskWidget = page.getByTestId("overview-widget-today-tasks");
  const healthWidget = page.getByTestId("overview-widget-health-today");
  await financeWidget.getByText(/875[.,]00/).waitFor();
  await taskWidget.getByText("Synthetic browser task").waitFor();
  await healthWidget.getByText(/2[.,]2 L/).waitFor();
  assert.equal(await page.getByText("Synthetic browser private reflection").count(), 0);

  await mkdir(screenshots, { recursive: true });
  const views = [
    { name: "overview", path: "/private", selector: "[data-testid=overview-dashboard]" },
    { name: "finance", path: "/private/modules/finance", selector: ".life-finance" },
    { name: "journal", path: "/private/modules/journal", selector: ".journal-page" },
    { name: "productivity", path: "/private/modules/productivity", selector: ".productivity-page" },
    { name: "health", path: "/private/modules/health", selector: ".health-page" },
  ];
  let checks = 0;
  for (const theme of ["light", "dark"]) {
    await page.setViewportSize({ width: 1440, height: 900 });
    const toggle = page.getByRole("button", { name: theme === "dark" ? /dark theme|tema scuro/i : /light theme|tema chiaro/i });
    if (await toggle.count()) await toggle.first().click();
    assert.equal(await page.locator(".life-shell").getAttribute("data-theme"), theme);
    await page.locator("#life-workspace").focus();
    await page.keyboard.press("Tab");
    const focused = await page.evaluate(() => ({
      tag: document.activeElement.tagName,
      outline: getComputedStyle(document.activeElement).outlineStyle,
    }));
    assert.equal(focused.tag, "BUTTON");
    assert.notEqual(focused.outline, "none");
    for (const view of views) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.locator(`.life-nav-link[href="${view.path}"]`).first().click();
      await page.locator(view.selector).waitFor();
      if (view.name === "overview") {
        const contrast = await financeWidget.evaluate((widget) => {
          const luminance = (color) => color.match(/[\d.]+/g).slice(0, 3).map((value) => {
            const channel = Number(value) / 255;
            return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
          }).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
          const foreground = luminance(getComputedStyle(widget.querySelector("h2")).color);
          const background = luminance(getComputedStyle(widget.querySelector("article")).backgroundColor);
          return (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05);
        });
        assert.ok(contrast >= 4.5, `${theme}: Finance heading contrast ${contrast}`);
      }
      if (theme === "light") {
        await page.screenshot({ path: path.join(screenshots, `p11-${view.name}.png`), fullPage: true, animations: "disabled" });
      }
      for (const [width, height] of [
        [320, 568], [390, 844], [430, 932], [768, 1024], [820, 1180],
        [1024, 768], [1280, 720], [1440, 900], [1920, 1080], [2560, 1440],
      ]) {
        await page.setViewportSize({ width, height });
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        assert.ok(overflow <= 1, `${theme} ${view.name} ${width}x${height}: overflow ${overflow}`);
        if (view.name === "overview") {
          const gap = await financeWidget.evaluate((widget) => {
            const title = widget.querySelector(".life-widget__title").getBoundingClientRect();
            const card = widget.querySelector(".life-overview-bankcard");
            return card.getBoundingClientRect().top + parseFloat(getComputedStyle(card, "::before").top) - title.bottom;
          });
          assert.ok(gap >= 8, `${theme} ${width}x${height}: Finance card title gap ${gap}px`);
        }
        if (theme === "dark" && width === 390 && view.name === "overview") {
          await page.screenshot({ path: path.join(screenshots, "p11-overview-mobile-dark.png"), fullPage: true, animations: "disabled" });
        }
        checks += 1;
      }
    }
    await page.setViewportSize({ width: 390, height: 844 });
    const menu = page.locator(".life-menu-toggle");
    await menu.focus();
    await page.keyboard.press("Enter");
    assert.equal(await menu.getAttribute("aria-expanded"), "true");
    await page.keyboard.press("Escape");
    assert.equal(await menu.getAttribute("aria-expanded"), "false");
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator('.life-nav-link[href="/private"]').first().click();
  await page.route("**/api/life/v1/health/overview?*", (route) =>
    route.fulfill({ status: 503, body: "Synthetic failure" }));
  await page.reload();
  await page.locator("#life-workspace").selectOption(shared.id);
  await healthWidget.getByText(/health data could not be loaded/i).waitFor();
  await page.unroute("**/api/life/v1/health/overview?*");
  await page.reload();
  await page.locator("#life-workspace").selectOption(shared.id);
  await healthWidget.getByText(/2[.,]2 L/).waitFor();
  await page.locator("#life-workspace").selectOption(alternate.id);
  await financeWidget.getByText(/no Finance accounts/i).waitFor();
  assert.equal(await taskWidget.getByText("Synthetic browser task").count(), 0);
  assert.equal(await healthWidget.getByText(/2[.,]2 L/).count(), 0);
  await page.locator("#life-workspace").selectOption(restricted.id);
  await page.getByTestId("overview-dashboard").waitFor();
  assert.equal(await financeWidget.count(), 0);
  assert.equal(await taskWidget.count(), 0);
  assert.equal(await healthWidget.count(), 0);
  assert.equal((await request("health", "/overview", { tenant: restricted.id })).status(), 403);
  await page.locator("#life-workspace").selectOption(shared.id);
  await taskWidget.getByText("Synthetic browser task").waitFor();
  await page.locator("summary.life-user-control__summary").click();
  await page.getByRole("button", { name: /^(log out|esci)$/i }).click();
  await page.waitForURL((url) => url.pathname === "/");
  assert.equal((await request("productivity", "/tasks")).status(), 401);
  await page.goto(`${origin}/login`);
  await page.locator("#email").fill("integrated-member@example.test");
  await page.locator("#password").fill(password);
  await page.locator("form button[type=submit]").click();
  await page.waitForURL((url) => url.pathname.startsWith("/private"));
  await financeWidget.getByText(/875[.,]00/).waitFor();
  assert.equal(await taskWidget.getByText("Synthetic browser task").count(), 0);
  assert.equal(await healthWidget.getByText(/2[.,]2 L/).count(), 0);
  assert.equal(await page.getByText("Synthetic browser private reflection").count(), 0);
  assert.deepEqual(failures, []);
  console.log(`P11 integrated browser checks passed; ${checks} viewport/theme combinations; ${blockedExternalRequests} external requests blocked.`);
} finally {
  await browser?.close();
  if (harness && harness.exitCode === null) {
    harness.kill("SIGTERM");
    await new Promise((resolve) => { harness.once("exit", resolve); setTimeout(resolve, 5000).unref(); });
  }
}
