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
  await page.locator(".health-page").waitFor();
  await page.locator(".health-page > .health-tabs").getByRole("button", { name: /^(fitness|allenamenti)$/i }).click();
  const nav = page.locator('nav[aria-label="Fitness"]');
  await nav.waitFor();
  const show = async (label) => {
    await nav.getByRole("button", { name: label, exact: true }).click();
    await page.waitForTimeout(100);
  };
  const screenshot = async (name) => {
    const directory = path.join(root, "docs", "life2", "screenshots");
    await mkdir(directory, { recursive: true });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: path.join(directory, `p10-b-${name}.png`), fullPage: true, animations: "disabled" });
  };
  const saveResponse = (method, fragment) => page.waitForResponse(
    (response) => response.request().method() === method && response.url().includes(fragment));
  const exercise = page.locator(".life-widget").filter({ hasText: /new exercise|nuovo esercizio/i });
  await exercise.getByLabel(/^(name|nome)$/i).fill("Synthetic lift");
  const createdExercise = saveResponse("POST", "/fitness/exercises");
  await exercise.getByRole("button", { name: /^(save|salva)$/i }).click();
  assert.equal((await createdExercise).status(), 200);
  await page.getByText("Synthetic lift", { exact: true }).waitFor();
  await screenshot("exercises");
  await show(/^(workout plans|schede)$/i);
  const plan = page.locator(".life-widget").filter({ hasText: /new plan|nuova scheda/i });
  await plan.getByLabel(/^(name|nome)$/i).fill("Synthetic plan");
  await plan.getByLabel(/choose an exercise|scegli un esercizio/i).selectOption({ label: "Synthetic lift" });
  await plan.getByRole("button", { name: /add exercise|aggiungi esercizio/i }).click();
  await plan.getByLabel(/planned sets|serie previste/i).fill("3");
  await plan.getByLabel(/planned reps|ripetizioni previste/i).fill("10");
  const createdPlan = saveResponse("POST", "/fitness/templates");
  await plan.getByRole("button", { name: /^(save|salva)$/i }).click();
  assert.equal((await createdPlan).status(), 200);
  await page.getByText("Synthetic plan", { exact: true }).waitFor();
  await screenshot("templates");
  await show(/^(workout sessions|allenamenti)$/i);
  const create = page.locator(".life-widget").filter({ hasText: /create session|crea sessione/i }).first();
  await create.getByLabel(/plan \(optional\)|scheda \(facoltativa\)/i).selectOption({ label: "Synthetic plan" });
  const createdSession = saveResponse("POST", "/fitness/sessions");
  await create.getByRole("button", { name: /create session|crea sessione/i }).click();
  const created = await createdSession;
  assert.equal(created.status(), 200);
  const initial = await created.json();
  assert.equal(initial.status, "planned");
  assert.equal(initial.durationMinutes, null);
  const session = page.locator(".life-widget").filter({ hasText: /save session|salva sessione/i });
  await session.getByRole("button", { name: /add set|aggiungi serie/i }).click();
  await session.getByLabel(/^(repetitions|ripetizioni)$/i).fill("10");
  await session.getByLabel(/^(weight|carico)$/i).fill("20");
  await session.locator('input[type="checkbox"]').check();
  await session.getByLabel(/actual duration|durata effettiva/i).fill("60");
  await session.getByLabel(/status|stato/i).selectOption("completed");
  const savedSession = saveResponse("PATCH", "/fitness/sessions/");
  await session.getByRole("button", { name: /save session|salva sessione/i }).click();
  const saved = await savedSession;
  assert.equal(saved.status(), 200);
  assert.equal((await saved.json()).exercises[0].summary.volumeKg, 200);
  const metric = await context.request.get(`${api}/life/v1/health/metrics/${initial.date}?tenantId=${shared.id}`);
  assert.equal((await metric.json()).wellbeing.workoutMinutes, 60);
  page.once("dialog", (dialog) => dialog.accept());
  const reconciled = saveResponse("POST", "/fitness/reconcile/");
  await session.getByRole("button", { name: /share daily workout total|condividi il totale giornaliero/i }).click();
  assert.equal((await reconciled).status(), 200);
  const sharedAfterReconcile = await (await context.request.get(`${api}/life/v1/health/metrics/${initial.date}?tenantId=${shared.id}`)).json();
  assert.equal(sharedAfterReconcile.wellbeing.workoutMinutes, 60);
  assert.equal(sharedAfterReconcile.provenance.workoutMinutes.source, "workout");
  await session.getByLabel(/actual duration|durata effettiva/i).fill("45");
  const corrected = saveResponse("PATCH", "/fitness/sessions/");
  await session.getByRole("button", { name: /save session|salva sessione/i }).click();
  assert.equal((await corrected).status(), 200);
  assert.equal((await (await context.request.get(`${api}/life/v1/health/metrics/${initial.date}?tenantId=${shared.id}`)).json()).wellbeing.workoutMinutes, 45);
  await screenshot("sessions");
  await session.getByRole("button", { name: /add cardio|aggiungi cardio/i }).click();
  await session.getByLabel(/cardio activity|attività cardio/i).fill("Synthetic run");
  await session.getByLabel(/duration \(seconds\)|durata \(secondi\)/i).last().fill("1800");
  await session.getByLabel(/distance \(meters\)|distanza \(metri\)/i).last().fill("5000");
  const cardioSaved = saveResponse("PATCH", "/fitness/sessions/");
  await session.getByRole("button", { name: /save session|salva sessione/i }).click();
  const cardioResult = await cardioSaved;
  assert.equal(cardioResult.status(), 200);
  assert.equal((await cardioResult.json()).exercises[0].cardioMetrics.speedKph, 10);
  await session.getByText(/10.*360/).waitFor();
  await screenshot("cardio");
  await show(/^(progress|progressi)$/i);
  await page.getByText(/200/).first().waitFor();
  await screenshot("progress");
  let checked = 0;
  for (const theme of ["light", "dark"]) {
    const toggle = page.getByRole("button", { name: theme === "dark" ? /dark theme|tema scuro/i : /light theme|tema chiaro/i });
    if (await toggle.count()) await toggle.first().click();
    for (const label of [/^(exercises|esercizi)$/i, /^(workout plans|schede)$/i, /^(workout sessions|allenamenti)$/i, /^(progress|progressi)$/i]) {
      await show(label);
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height });
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        assert.ok(overflow <= 1, `${theme} ${label} ${width}x${height}: overflow ${overflow}`);
        checked += 1;
      }
    }
  }
  assert.equal(checked, 80);
  assert.deepEqual(failures, []);
  console.log(`P10B synthetic browser checks passed; ${checked} responsive overflow combinations.`);
} finally {
  await browser?.close();
  if (harness && harness.exitCode === null) {
    harness.kill("SIGTERM");
    await new Promise((resolve) => { harness.once("exit", resolve); setTimeout(resolve, 5000).unref(); });
  }
}
