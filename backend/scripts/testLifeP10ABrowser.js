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
  const response = await context.request.get(`${api}/life/v1/workspaces`);
  assert.equal(response.status(), 200);
  const { workspaces } = await response.json();
  const shared = workspaces.find((item) => item.name === "Health shared workspace");
  const healthOnly = workspaces.find((item) => item.name === "Health-only workspace");
  assert.ok(shared && healthOnly);
  await page.locator("#life-workspace").selectOption(shared.id);
  await page.locator('.life-nav-link[href="/private/modules/health"]').click();
  await page.locator(".health-page").waitFor();
  const nav = page.locator(".health-tabs");
  const show = async (label) => {
    await nav.getByRole("button", { name: label, exact: true }).click();
    await page.waitForTimeout(100);
  };
  const screenshot = async (name) => {
    const directory = path.join(root, "docs", "life2", "screenshots");
    await mkdir(directory, { recursive: true });
    await page.screenshot({ path: path.join(directory, `p10-a-${name}.png`), fullPage: true, animations: "disabled" });
  };
  await show(/^(settings|impostazioni)$/i);
  const profile = page.locator(".life-widget").filter({ hasText: /personal profile|profilo personale/i });
  await profile.getByLabel(/^(height|altezza) \(cm\)$/i).fill("180");
  const profileSaved = page.waitForResponse((result) => result.request().method() === "PATCH" && result.url().includes("/health/profile"));
  await profile.getByRole("button", { name: /^(save|salva)$/i }).click();
  assert.equal((await profileSaved).status(), 200);
  await page.locator(".health-page").waitFor();
  await show(/^(body|corpo)$/i);
  const measurement = page.locator(".life-widget").filter({ hasText: /new measurement|nuova misurazione/i });
  await measurement.getByLabel(/^(weight|peso) \(kg\)$/i).fill("80");
  await measurement.getByLabel(/^(height|altezza) \(cm\)$/i).fill("180");
  const measurementSaved = page.waitForResponse((result) => result.request().method() === "POST" && result.url().includes("/health/measurements"));
  await measurement.getByRole("button", { name: /^(save|salva)$/i }).click();
  assert.equal((await measurementSaved).status(), 200);
  await page.locator(".health-page").waitFor();
  await page.getByText(/Weight \(kg\): 80|Peso \(kg\): 80/).waitFor();
  await measurement.getByLabel(/^(weight|peso) \(kg\)$/i).fill("79");
  await measurement.getByLabel(/^(height|altezza) \(cm\)$/i).fill("180");
  const secondMeasurement = page.waitForResponse((result) => result.request().method() === "POST" && result.url().includes("/health/measurements"));
  await measurement.getByRole("button", { name: /^(save|salva)$/i }).click();
  assert.equal((await secondMeasurement).status(), 200);
  await page.getByText(/Weight \(kg\): 79|Peso \(kg\): 79/).waitFor();
  await screenshot("body");

  await show(/^(goals|obiettivi)$/i);
  await page.getByLabel(/^(target)$/i).fill("75");
  const goalSaved = page.waitForResponse((result) => result.request().method() === "POST" && result.url().includes("/health/goals"));
  await page.getByRole("button", { name: /^(add goal|aggiungi obiettivo)$/i }).click();
  assert.equal((await goalSaved).status(), 200);
  await page.locator(".health-page").waitFor();
  await page.getByText(/75 kg/).first().waitFor();
  await screenshot("goals");

  await show(/^(lifestyle|stile di vita)$/i);
  const water = page.getByLabel(/water \(liters\)|acqua \(litri\)/i);
  assert.equal(await water.inputValue(), "2");
  await water.fill("2.5");
  page.once("dialog", (dialog) => dialog.accept());
  const metricsSaved = page.waitForResponse((result) => result.request().method() === "PATCH" && result.url().includes("/health/metrics/"));
  await page.getByRole("button", { name: /^(save|salva)$/i }).click();
  assert.equal((await metricsSaved).status(), 200);
  await page.locator(".health-page").waitFor();
  assert.equal(await page.getByLabel(/water \(liters\)|acqua \(litri\)/i).inputValue(), "2.5");
  const date = await page.getByLabel(/^(date|data)$/i).inputValue();
  const journal = await context.request.get(`${api}/life/v1/journal/entries/${date}?tenantId=${shared.id}`);
  assert.equal(journal.status(), 200);
  const entry = await journal.json();
  assert.equal(entry.wellbeing.waterLiters, 2.5);
  assert.equal(entry.wellbeing.workoutMinutes, 60);
  assert.equal(entry.reflections.gratitude, "Synthetic private Health browser reflection");
  await screenshot("lifestyle");

  await page.locator('.life-nav-link[href="/private/modules/journal"]').click();
  await page.locator(".journal-page").waitFor();
  const journalWater = page.getByLabel(/water \(liters\)|acqua \(litri\)/i);
  await journalWater.waitFor();
  await journalWater.fill("2.75");
  let dismissed = false;
  page.once("dialog", async (dialog) => { dismissed = true; await dialog.dismiss(); });
  await page.getByRole("button", { name: /save draft|salva bozza/i }).click();
  assert.ok(dismissed, "Journal did not ask before replacing a Health value.");
  assert.equal((await (await context.request.get(`${api}/life/v1/health/metrics/${date}?tenantId=${shared.id}`)).json()).wellbeing.waterLiters, 2.5);
  page.once("dialog", (dialog) => dialog.accept());
  const journalSaved = page.waitForResponse((result) => result.request().method() === "PUT" && result.url().includes("/journal/entries/"));
  await page.getByRole("button", { name: /save draft|salva bozza/i }).click();
  assert.equal((await journalSaved).status(), 200);
  assert.equal((await (await context.request.get(`${api}/life/v1/health/metrics/${date}?tenantId=${shared.id}`)).json()).wellbeing.waterLiters, 2.75);
  await page.locator('.life-nav-link[href="/private/modules/health"]').click();
  await page.locator(".health-page").waitFor();
  await show(/^(settings|impostazioni)$/i);
  const units = page.getByLabel(/preferred units|unità preferite/i);
  await units.selectOption("imperial");
  assert.equal(await profile.getByLabel(/^(height|altezza) \(in\)$/i).inputValue(), "70.87");
  const imperialSaved = page.waitForResponse((result) => result.request().method() === "PATCH" && result.url().includes("/health/profile"));
  await profile.getByRole("button", { name: /^(save|salva)$/i }).click();
  assert.equal((await imperialSaved).status(), 200);
  await page.locator(".health-page").waitFor();
  const canonicalProfile = await context.request.get(`${api}/life/v1/health/profile?tenantId=${shared.id}`);
  assert.equal((await canonicalProfile.json()).heightCm, 180);
  await show(/^(body|corpo)$/i);
  await page.getByText(/Weight \(lb\): 176.37|Peso \(lb\): 176.37/).waitFor();
  await show(/^(settings|impostazioni)$/i);
  await units.selectOption("metric");
  const metricSaved = page.waitForResponse((result) => result.request().method() === "PATCH" && result.url().includes("/health/profile"));
  await profile.getByRole("button", { name: /^(save|salva)$/i }).click();
  assert.equal((await metricSaved).status(), 200);
  await page.locator(".health-page").waitFor();

  await show(/^(overview|panoramica)$/i);
  await screenshot("overview");
  let checked = 0;
  for (const theme of ["light", "dark"]) {
    const toggle = page.getByRole("button", { name: theme === "dark" ? /dark theme|tema scuro/i : /light theme|tema chiaro/i });
    if (await toggle.count()) await toggle.first().click();
    for (const label of [/^(overview|panoramica)$/i, /^(body|corpo)$/i, /^(goals|obiettivi)$/i, /^(lifestyle|stile di vita)$/i, /^(settings|impostazioni)$/i]) {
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
  await page.locator("#life-workspace").selectOption(healthOnly.id);
  await page.locator(".health-page").waitFor();
  await show(/^(body|corpo)$/i);
  await page.getByText(/no measurements recorded|nessuna misurazione registrata/i).waitFor();
  assert.deepEqual(failures, []);
  console.log(`P10A synthetic browser checks passed; ${checked} responsive overflow combinations.`);
};

try {
  await run();
} finally {
  await browser?.close();
  if (harness && harness.exitCode === null) {
    harness.kill("SIGTERM");
    await new Promise((resolve) => { harness.once("exit", resolve); setTimeout(resolve, 5000).unref(); });
  }
}
