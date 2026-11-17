import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import reactPlugin from "@vitejs/plugin-react";
import { createServer } from "vite";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
let vite;
let registry;
let buildPreviewData;
let envDirectory;

const modules = (entitledKeys) =>
  ["finance", "productivity", "health", "journal"].map((key) => ({
    key,
    entitled: entitledKeys.includes(key),
    implemented: false,
    available: false,
  }));

before(async () => {
  envDirectory = mkdtempSync(resolve(tmpdir(), "life2-p04-tests-"));
  vite = await createServer({
    appType: "custom",
    configFile: false,
    envDir: envDirectory,
    logLevel: "silent",
    plugins: [reactPlugin()],
    root: projectRoot,
    server: { middlewareMode: true },
  });
  registry = await vite.ssrLoadModule(
    "/src/life/overview/overviewRegistry.js",
  );
  ({ buildPreviewData } = await vite.ssrLoadModule(
    "/src/life/overview/data/previewFixtures.js",
  ));
});

after(async () => {
  await vite?.close();
  if (envDirectory) rmSync(envDirectory, { recursive: true, force: true });
});

test("registry includes the approved widgets and stable module destinations", () => {
  assert.deepEqual(
    registry.overviewWidgetRegistry.map(({ id }) => id),
    [
      "daily-habits",
      "finance-balance",
      "daily-goals",
      "latest-transactions",
      "weekly-calendar",
      "activity",
      "today-tasks",
      "projects-progress",
      "health-today",
      "workout-progress",
      "nutrition-summary",
      "daily-quote",
    ],
  );
  assert.equal(
    registry.overviewWidgetRegistry.find(({ id }) => id === "weekly-calendar")
      .destination,
    "/private/modules/productivity",
  );
});

test("workspaces mount only the Overview widgets allowed by their entitlements", () => {
  const personalModules = modules([
    "finance",
    "productivity",
    "health",
    "journal",
  ]);
  const personal = registry.getAuthorizedOverviewWidgets(personalModules);
  const financeOnlyModules = modules(["finance"]);
  const financeOnly =
    registry.getAuthorizedOverviewWidgets(financeOnlyModules);

  assert.equal(personal.length, 12);
  assert.deepEqual(
    financeOnly.map(({ id }) => id),
    ["finance-balance", "latest-transactions", "daily-quote"],
  );
  assert.equal(
    registry.getOverviewGridMode(personal, personalModules),
    "full",
  );
  assert.equal(
    registry.getOverviewGridMode(financeOnly, financeOnlyModules),
    "finance-only",
  );
  assert.deepEqual(
    registry
      .getAuthorizedOverviewWidgets(modules(["journal"]))
      .map(({ id }) => id),
    ["daily-habits", "daily-goals", "daily-quote"],
  );
});

test("goal metrics are filtered by their owning module", () => {
  const metrics = [
    { id: "water", module: "health" },
    { id: "sleep", module: "health" },
    { id: "habits", module: "journal" },
    { id: "unknown", module: "finance" },
  ];
  assert.deepEqual(
    registry.filterAuthorizedGoalMetrics(metrics, modules(["journal"])),
    [{ id: "habits", module: "journal" }],
  );
  assert.deepEqual(
    registry.filterAuthorizedGoalMetrics(metrics, modules(["finance"])),
    [],
  );
});

test("invalid module lists fail closed", () => {
  assert.deepEqual(registry.getAuthorizedOverviewWidgets(null), []);
  assert.deepEqual(registry.filterAuthorizedGoalMetrics([], null), []);
});

test("preview fixtures are explicit and scoped to entitled widget IDs", () => {
  const financeModules = modules(["finance"]);
  const preview = buildPreviewData(
    financeModules,
    "ready",
    new Date("2026-03-21T11:00:00.000Z"),
  );

  assert.deepEqual(Object.keys(preview), [
    "finance-balance",
    "latest-transactions",
    "daily-quote",
  ]);
  assert.equal(preview["finance-balance"].money.amountMinor, 323000);
  assert.equal(preview["latest-transactions"].transactions.length, 5);
  assert.equal(preview["daily-quote"].status, "ready");
});

test("preview scenarios expose their matching widget states without fake runtime fallback", () => {
  const allModules = modules([
    "finance",
    "productivity",
    "health",
    "journal",
  ]);
  for (const scenario of ["loading", "empty", "unavailable", "error"]) {
    const data = buildPreviewData(
      allModules,
      scenario,
      new Date("2026-03-21T11:00:00.000Z"),
    );
    assert.ok(
      Object.entries(data)
        .filter(([id]) => id !== "daily-quote")
        .every(([, widgetData]) => widgetData.status === scenario),
    );
  }

  assert.throws(
    () => buildPreviewData(allModules, "unknown"),
    /Unknown Overview preview scenario/,
  );
});
