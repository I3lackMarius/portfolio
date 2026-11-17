import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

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
    await new Promise((resolve, reject) => {
      probe.once("error", reject);
      probe.listen(port, "127.0.0.1", resolve);
    });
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
  await page.goto(`${origin}/login`);
  await page.locator("#email").fill("health-owner@example.test");
  await page.locator("#password").fill(password);
  await page.locator("form button[type=submit]").click();
  await page.waitForURL((url) => url.pathname.startsWith("/private"));
  const { workspaces } = await (await context.request.get(`${api}/life/v1/workspaces`)).json();
  const shared = workspaces.find((item) => item.name === "Health shared workspace");
  assert.ok(shared);
  await page.locator("#life-workspace").selectOption(shared.id);
  await page.locator('.life-nav-link[href="/private/modules/health"]').click();
  await page.locator(".health-page > .health-tabs").getByRole("button", { name: /^(nutrition|alimentazione)$/i }).click();
  const nav = page.locator('nav[aria-label="Nutrition"]');
  await nav.waitFor();
  const show = async (label) => {
    await nav.getByRole("button", { name: label, exact: true }).click();
    await page.waitForTimeout(100);
  };
  const screenshot = async (name) => {
    const directory = path.join(root, "docs", "life2", "screenshots");
    await mkdir(directory, { recursive: true });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: path.join(directory, `p10-c-${name}.png`), fullPage: true, animations: "disabled" });
  };
  const response = (method, fragment) => page.waitForResponse(
    (result) => result.request().method() === method && result.url().includes(fragment));
  await show(/^(food catalog|catalogo alimenti)$/i);
  const food = page.locator(".life-widget").filter({ hasText: /new food|nuovo alimento/i });
  await food.getByLabel(/^(name|nome)$/i).fill("Synthetic food");
  await food.getByLabel(/calories|calorie/i).fill("200");
  await food.getByLabel(/protein|proteine/i).fill("10");
  await food.getByLabel(/carbohydrates|carboidrati/i).fill("20");
  await food.getByLabel(/^(fat|grassi)/i).fill("8");
  const foodSaved = response("POST", "/nutrition/foods");
  await food.getByRole("button", { name: /^(save|salva)$/i }).click();
  assert.equal((await foodSaved).status(), 200);
  await page.getByText("Synthetic food", { exact: true }).waitFor();
  await screenshot("foods");
  await show(/^(recipes|ricette)$/i);
  const recipe = page.locator(".life-widget").filter({ hasText: /new recipe|nuova ricetta/i });
  await recipe.getByLabel(/^(name|nome)$/i).fill("Synthetic recipe");
  await recipe.getByLabel(/^(servings|porzioni)$/i).fill("2");
  await recipe.getByLabel(/food|alimento/i).selectOption({ label: "Synthetic food (g)" });
  await recipe.getByRole("button", { name: /^(add|aggiungi)$/i }).click();
  await recipe.getByLabel(/quantity|quantità/i).fill("150");
  const recipeSaved = response("POST", "/nutrition/recipes");
  await recipe.getByRole("button", { name: /^(save|salva)$/i }).click();
  const recipeResult = await recipeSaved;
  assert.equal(recipeResult.status(), 200);
  assert.equal((await recipeResult.json()).totals.calories.value, 300);
  await page.getByText("Synthetic recipe", { exact: true }).waitFor();
  await screenshot("recipes");
  await show(/^(food diary|diario alimentare)$/i);
  const create = page.locator(".life-widget").filter({ hasText: /new meal|nuovo pasto/i });
  const mealChoice = create.getByLabel(/choose an item|scegli un elemento/i);
  const foodValue = await mealChoice.locator("option").filter({ hasText: "Synthetic food" }).getAttribute("value");
  await mealChoice.selectOption(foodValue);
  await create.getByRole("button", { name: /^(add|aggiungi)$/i }).click();
  await create.getByLabel(/quantity|quantità/i).fill("150");
  const mealSaved = response("POST", "/nutrition/meals");
  await create.getByRole("button", { name: /^(save|salva)$/i }).click();
  const saved = await mealSaved;
  assert.equal(saved.status(), 200);
  const meal = await saved.json();
  assert.equal(meal.totals.calories.value, 300);
  assert.equal(meal.totals.protein.value, 15);
  const daily = await (await context.request.get(`${api}/life/v1/health/nutrition/daily/${meal.date}?tenantId=${shared.id}`)).json();
  assert.equal(daily.totals.calories.value, 300);
  assert.equal(daily.totals.fiber.value, null);
  const recipeValue = await mealChoice.locator("option").filter({ hasText: "Synthetic recipe" }).getAttribute("value");
  await mealChoice.selectOption(recipeValue);
  await create.getByRole("button", { name: /^(add|aggiungi)$/i }).click();
  const recipeMealSaved = response("POST", "/nutrition/meals");
  await create.getByRole("button", { name: /^(save|salva)$/i }).click();
  const recipeMeal = await recipeMealSaved;
  assert.equal(recipeMeal.status(), 200);
  assert.equal((await recipeMeal.json()).totals.calories.value, 150);
  const combined = await (await context.request.get(`${api}/life/v1/health/nutrition/daily/${meal.date}?tenantId=${shared.id}`)).json();
  assert.equal(combined.totals.calories.value, 450);
  await screenshot("diary");
  await page.locator(".health-page > .health-tabs").getByRole("button", { name: /^(lifestyle|stile di vita)$/i }).click();
  const lifestyle = page.locator(".life-widget").filter({ hasText: /daily shared metrics|metriche giornaliere condivise/i });
  await lifestyle.getByLabel(/water unit|unità acqua/i).selectOption("milliliters");
  await lifestyle.getByLabel(/water \(milliliters\)|acqua \(millilitri\)/i).fill("1250");
  page.once("dialog", (dialog) => dialog.accept());
  const waterSaved = response("PATCH", "/health/metrics/");
  await lifestyle.getByRole("button", { name: /^(save|salva)$/i }).click();
  assert.equal((await waterSaved).status(), 200);
  const sharedMetrics = await (await context.request.get(`${api}/life/v1/health/metrics/${meal.date}?tenantId=${shared.id}`)).json();
  assert.equal(sharedMetrics.wellbeing.waterLiters, 1.25);
  const journal = await (await context.request.get(`${api}/life/v1/journal/entries/${meal.date}?tenantId=${shared.id}`)).json();
  assert.equal(journal.wellbeing.waterLiters, 1.25);
  await page.locator(".health-page > .health-tabs").getByRole("button", { name: /^(nutrition|alimentazione)$/i }).click();
  await nav.waitFor();
  await page.locator(".life-widget").filter({ hasText: /shared daily wellbeing|benessere giornaliero condiviso/i }).getByText(/1\.25/).waitFor();
  await show(/^(nutrition targets|obiettivi nutrizionali)$/i);
  const targets = page.locator(".life-widget").filter({ hasText: /optional targets|obiettivi facoltativi/i });
  await targets.getByLabel(/calories|calorie/i).fill("2000");
  const targetSaved = response("PATCH", "/nutrition/targets");
  await targets.getByRole("button", { name: /^(save|salva)$/i }).click();
  assert.equal((await targetSaved).status(), 200);
  await screenshot("targets");
  await show(/^(statistics|statistiche)$/i);
  await page.getByText(meal.date, { exact: true }).waitFor();
  await screenshot("statistics");
  let checked = 0;
  for (const theme of ["light", "dark"]) {
    const toggle = page.getByRole("button", { name: theme === "dark" ? /dark theme|tema scuro/i : /light theme|tema chiaro/i });
    if (await toggle.count()) await toggle.first().click();
    for (const label of [/^(food diary|diario alimentare)$/i, /^(food catalog|catalogo alimenti)$/i,
      /^(recipes|ricette)$/i, /^(nutrition targets|obiettivi nutrizionali)$/i, /^(statistics|statistiche)$/i]) {
      await show(label);
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height });
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        assert.ok(overflow <= 1, `${theme} ${label} ${width}x${height}: overflow ${overflow}`);
        checked += 1;
      }
    }
  }
  assert.equal(checked, 100);
  assert.deepEqual(failures, []);
  console.log(`P10C synthetic browser checks passed; ${checked} responsive overflow combinations.`);
} finally {
  await browser?.close();
  if (harness && harness.exitCode === null) {
    harness.kill("SIGTERM");
    await new Promise((resolve) => { harness.once("exit", resolve); setTimeout(resolve, 5000).unref(); });
  }
}
