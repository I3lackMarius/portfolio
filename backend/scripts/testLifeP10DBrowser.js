import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { getDateKey, shiftDateKey } from "../../src/life/overview/data/dates.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const password = process.env.P10_TEST_PASSWORD;
const tools = process.env.P05B_PLAYWRIGHT_CORE_DIR;
if (!password || password.length < 12 || !tools) throw new Error("Synthetic password and P05B_PLAYWRIGHT_CORE_DIR are required.");
const { chromium } = createRequire(path.join(tools, "package.json"))("playwright-core");
const origin = "http://127.0.0.1:5173";
const api = "http://127.0.0.1:5001/api";
const sizes = [[320, 568], [390, 844], [430, 932], [768, 1024], [820, 1180],
  [1024, 768], [1280, 720], [1440, 900], [1920, 1080], [2560, 1440]];
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let harness;
let browser;
const failures = [];

try {
  for (const port of [5001, 5173]) {
    const probe = createServer();
    await new Promise((resolve, reject) => { probe.once("error", reject); probe.listen(port, "127.0.0.1", resolve); });
    await new Promise((resolve, reject) => probe.close((error) => error ? reject(error) : resolve()));
  }
  harness = spawn(process.execPath, [path.join(root, "backend", "scripts", "startLifeP10BrowserHarness.js")],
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
    executablePath: process.env.P05B_CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", headless: true,
  });
  const context = await browser.newContext({ locale: "en-US", timezoneId: "Europe/Rome",
    reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  page.on("pageerror", (error) => failures.push(`page: ${error.message}`));
  page.on("requestfailed", (request) => {
    if (request.failure()?.errorText !== "net::ERR_ABORTED") failures.push(`request: ${new URL(request.url()).pathname}`);
  });
  await page.goto(`${origin}/login`);
  await page.locator("#email").fill("health-owner@example.test");
  await page.locator("#password").fill(password);
  await page.locator("form button[type=submit]").click();
  await page.waitForURL((url) => url.pathname.startsWith("/private"));
  const { workspaces } = await (await context.request.get(`${api}/life/v1/workspaces`)).json();
  const shared = workspaces.find((item) => item.name === "Health shared workspace");
  const healthOnly = workspaces.find((item) => item.name === "Health-only workspace");
  const journalOnly = workspaces.find((item) => item.name === "Journal-only workspace");
  const noHealth = workspaces.find((item) => item.name === "Workspace without Health");
  assert.ok(shared && healthOnly && journalOnly && noHealth);
  await page.locator("#life-workspace").selectOption(shared.id);
  const csrfToken = await page.evaluate(async () => (await import("/src/services/api.js")).getCsrfToken());
  const today = getDateKey(new Date(), "Europe/Rome");
  const previous = shiftDateKey(today, -2);
  const request = async (method, endpoint, body, key) => {
    const response = await context.request.fetch(`${api}/life/v1/health${endpoint}?tenantId=${shared.id}`, {
      method, data: body, headers: { Origin: origin, "X-CSRF-Token": csrfToken, ...(key ? { "Idempotency-Key": key } : {}) },
    });
    assert.equal(response.status(), 200, `${method} ${endpoint}`);
    return response.json();
  };
  const measurement = await request("POST", "/measurements", {
    date: today, recordedAt: `${today}T08:00:00Z`, weightKg: 80, notes: "Synthetic health private note",
  }, "p10d-owner-measurement");
  await request("PATCH", `/metrics/${previous}`, { version: 0, wellbeing: { sleepHours: 6 } }, "p10d-sleep-entry");
  await request("POST", "/fitness/sessions", { date: previous, timezone: "Europe/Rome", type: "strength", status: "completed", durationMinutes: 45 }, "p10d-workout-previous");
  await request("POST", "/fitness/sessions", { date: today, timezone: "Europe/Rome", type: "cardio", status: "completed", durationMinutes: 60 }, "p10d-workout-today");
  const food = await request("POST", "/nutrition/foods", {
    name: "Synthetic food", referenceQuantity: 100, unit: "g", nutrients: { calories: 200, protein: 10 },
  }, "p10d-food-entry");
  await request("POST", "/nutrition/meals", { date: today, type: "lunch", items: [{ kind: "food", id: food.id, quantity: 150 }] }, "p10d-meal-entry");
  await page.locator('.life-nav-link[href="/private/modules/health"]').click();
  const healthNav = page.locator(".health-page > .health-tabs");
  const analytics = page.locator(".life-widget").filter({ hasText: /health analytics|analisi salute/i });
  await analytics.getByText(/105/).first().waitFor();
  await analytics.getByLabel(/^(from|dal)$/i).fill(today);
  await analytics.getByLabel(/^(to|al)$/i).fill(previous);
  await analytics.getByRole("button", { name: /apply period|applica periodo/i }).click();
  await analytics.getByRole("alert").getByText(/valid period|periodo valido/i).waitFor();
  await analytics.getByLabel(/^(from|dal)$/i).fill(previous);
  await analytics.getByLabel(/^(to|al)$/i).fill(today);
  await analytics.getByRole("button", { name: /apply period|applica periodo/i }).click();
  await analytics.getByText(/105/).first().waitFor();
  const result = await (await context.request.get(`${api}/life/v1/health/analytics?tenantId=${shared.id}&from=${previous}&to=${today}`)).json();
  assert.equal(result.workouts.totalMinutes, 105);
  assert.deepEqual(result.shared.sleepHours, { value: 7, samples: 2 });
  assert.equal(result.nutrition.averages.calories.value, 300);
  const directory = path.join(root, "docs", "life2", "screenshots");
  await mkdir(directory, { recursive: true });
  await page.screenshot({ path: path.join(directory, "p10-d-analytics.png"), fullPage: true, animations: "disabled" });
  await page.route("**/api/life/v1/health/analytics?*", (route) => route.fulfill({ status: 503, body: "Synthetic failure" }));
  await healthNav.getByRole("button", { name: /^(analytics|analisi)$/i }).click();
  await analytics.getByRole("alert").waitFor();
  await page.unroute("**/api/life/v1/health/analytics?*");
  await analytics.getByRole("button", { name: /^(reload|ricarica)$/i }).click();
  await analytics.getByText(/105/).first().waitFor();
  await healthNav.getByRole("button", { name: /^(lifestyle|stile di vita)$/i }).click();
  await page.getByLabel(/water \(liters\)|acqua \(litri\)/i).fill("2.4");
  page.once("dialog", (dialog) => dialog.accept());
  const metricsSaved = page.waitForResponse((response) =>
    response.request().method() === "PATCH" && response.url().includes("/health/metrics/"));
  await page.getByRole("button", { name: /^(save|salva)$/i }).click();
  assert.equal((await metricsSaved).status(), 200);
  await page.locator('.life-nav-link[href="/private"]').click();
  const todayWidget = page.getByTestId("overview-widget-health-today");
  const workoutWidget = page.getByTestId("overview-widget-workout-progress");
  const nutritionWidget = page.getByTestId("overview-widget-nutrition-summary");
  await todayWidget.getByText(/2\.4 L/).waitFor();
  await nutritionWidget.getByText(/300 kcal/).waitFor();
  await workoutWidget.locator("li").getByText(new RegExp(today)).first().waitFor();
  await page.screenshot({ path: path.join(directory, "p10-d-overview.png"), fullPage: true, animations: "disabled" });
  await page.locator("#life-workspace").selectOption(healthOnly.id);
  await nutritionWidget.getByText(/0/).first().waitFor();
  assert.equal(await nutritionWidget.getByText(/300 kcal/).count(), 0);
  assert.equal(await page.locator('.life-nav-link[href="/private/modules/journal"]').count(), 0);
  await page.locator("#life-workspace").selectOption(journalOnly.id);
  await page.locator('.life-nav-link[href="/private/modules/journal"]').waitFor();
  assert.equal(await todayWidget.count(), 0);
  assert.equal((await context.request.get(`${api}/life/v1/health/overview?tenantId=${journalOnly.id}`)).status(), 403);
  const contextLoaded = page.waitForResponse((response) =>
    response.url().includes("/life/v1/context") && response.url().includes(noHealth.id));
  await page.locator("#life-workspace").selectOption(noHealth.id);
  assert.equal((await contextLoaded).status(), 200);
  assert.equal((await context.request.get(`${api}/life/v1/health/overview?tenantId=${noHealth.id}`)).status(), 403);
  assert.equal(await todayWidget.count(), 0);
  await page.locator("#life-workspace").selectOption(shared.id);
  await nutritionWidget.getByText(/300 kcal/).waitFor();
  await page.reload();
  await page.locator("#life-workspace").selectOption(shared.id);
  await nutritionWidget.getByText(/300 kcal/).waitFor();
  await todayWidget.getByText(/2\.4 L/).waitFor();
  await page.locator('.life-nav-link[href="/private/modules/health"]').click();
  const views = [
    { main: /^(overview|panoramica)$/i },
    { main: /^(body|corpo)$/i },
    { main: /^(fitness|allenamenti)$/i, sub: /^(workout sessions|allenamenti)$/i, nav: "Fitness" },
    { main: /^(fitness|allenamenti)$/i, sub: /^(workout plans|schede)$/i, nav: "Fitness" },
    { main: /^(nutrition|alimentazione)$/i, sub: /^(food diary|diario alimentare)$/i, nav: "Nutrition" },
    { main: /^(lifestyle|stile di vita)$/i },
    { main: /^(analytics|analisi)$/i },
    { main: /^(settings|impostazioni)$/i },
  ];
  let checked = 0;
  for (const theme of ["light", "dark"]) {
    const toggle = page.getByRole("button", { name: theme === "dark" ? /dark theme|tema scuro/i : /light theme|tema chiaro/i });
    if (await toggle.count()) await toggle.first().click();
    assert.equal(await page.locator(".life-shell").getAttribute("data-theme"), theme);
    for (const view of views) {
      await healthNav.getByRole("button", { name: view.main, exact: true }).click();
      if (view.sub) await page.locator(`nav[aria-label="${view.nav}"]`).getByRole("button", { name: view.sub, exact: true }).click();
      await page.locator(".health-page .life-widget").first().waitFor();
      if (view.main.source.includes("analytics")) {
        await analytics.getByLabel(/period|periodo/i).focus();
        await page.keyboard.press("Tab");
        const from = analytics.getByLabel(/^(from|dal)$/i);
        assert.ok(await from.evaluate((element) => element === document.activeElement));
        assert.notEqual(await from.evaluate((element) => getComputedStyle(element).outlineStyle), "none");
        const to = analytics.getByLabel(/^(to|al)$/i);
        let reachedTo = false;
        for (let tab = 0; tab < 8 && !reachedTo; tab += 1) {
          await page.keyboard.press("Tab");
          reachedTo = await to.evaluate((element) => element === document.activeElement);
        }
        assert.ok(reachedTo, "The end-date field must be reachable by keyboard.");
        const contrast = await analytics.evaluate((card) => {
          const rgb = (color) => color.match(/[\d.]+/g).slice(0, 3).map(Number);
          const luminance = (color) => rgb(color).map((value) => {
            const channel = value / 255;
            return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
          }).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
          const foreground = luminance(getComputedStyle(card.querySelector("h2")).color);
          const background = luminance(getComputedStyle(card).backgroundColor);
          return (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05);
        });
        assert.ok(contrast >= 4.5, `${theme} Health analytics heading contrast ${contrast}`);
      }
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height });
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        assert.ok(overflow <= 1, `${theme} ${view.main} ${width}x${height}: overflow ${overflow}`);
        if (theme === "dark" && width === 390 && view.main.source.includes("overview")) {
          await page.screenshot({ path: path.join(directory, "p10-d-mobile-dark.png"), fullPage: true, animations: "disabled" });
        }
        checked += 1;
      }
    }
  }
  assert.equal(checked, 160);
  assert.equal(await page.getByText("Synthetic private Health browser reflection").count(), 0);
  await page.locator("summary.life-user-control__summary").click();
  await page.getByRole("button", { name: /^(log out|esci)$/i }).click();
  await page.waitForURL((url) => url.pathname === "/");
  await page.goto(`${origin}/login`);
  await page.locator("#email").fill("health-member@example.test");
  await page.locator("#password").fill(password);
  await page.locator("form button[type=submit]").click();
  await page.waitForURL((url) => url.pathname.startsWith("/private"));
  await nutritionWidget.getByText(/0/).first().waitFor();
  assert.equal(await nutritionWidget.getByText(/300 kcal/).count(), 0);
  assert.equal((await context.request.get(`${api}/life/v1/health/measurements/${measurement.id}?tenantId=${shared.id}`)).status(), 404);
  assert.equal((await context.request.get(`${api}/life/v1/health/overview?tenantId=${healthOnly.id}`)).status(), 403);
  await page.locator('.life-nav-link[href="/private/modules/health"]').click();
  await healthNav.getByRole("button", { name: /^(body|corpo)$/i }).click();
  await page.getByText(/no measurements recorded|nessuna misurazione registrata/i).waitFor();
  assert.equal(await page.getByText("Synthetic health private note").count(), 0);
  await page.locator("summary.life-user-control__summary").click();
  await page.getByRole("button", { name: /^(log out|esci)$/i }).click();
  await page.waitForURL((url) => url.pathname === "/");
  assert.deepEqual(failures, []);
  console.log(`P10D synthetic browser checks passed; ${checked} responsive overflow combinations.`);
} finally {
  await browser?.close();
  if (harness && harness.exitCode === null) {
    harness.kill("SIGTERM");
    await new Promise((resolve) => { harness.once("exit", resolve); setTimeout(resolve, 5000).unref(); });
  }
}
