import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "react-router-dom/server.js";
import reactPlugin from "@vitejs/plugin-react";
import { createServer } from "vite";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
let vite;
let components;
let envDirectory;

before(async () => {
  envDirectory = mkdtempSync(resolve(tmpdir(), "life2-p04-widgets-"));
  vite = await createServer({
    appType: "custom",
    configFile: false,
    envDir: envDirectory,
    logLevel: "silent",
    plugins: [reactPlugin()],
    root: projectRoot,
    server: { middlewareMode: true },
  });
  components = {
    ...(await vite.ssrLoadModule(
      "/src/life/overview/widgets/ActivityWidget.jsx",
    )),
    ...(await vite.ssrLoadModule(
      "/src/life/overview/widgets/DailyGoalsWidget.jsx",
    )),
    ...(await vite.ssrLoadModule(
      "/src/life/overview/widgets/FinanceBalanceWidget.jsx",
    )),
    ...(await vite.ssrLoadModule(
      "/src/life/overview/widgets/LatestTransactionsWidget.jsx",
    )),
    ...(await vite.ssrLoadModule(
      "/src/life/overview/WidgetDataState.jsx",
    )),
  };
});

after(async () => {
  await vite?.close();
  if (envDirectory) rmSync(envDirectory, { recursive: true, force: true });
});

const render = (Component, props) =>
  renderToStaticMarkup(
    React.createElement(
      StaticRouter,
      { location: "/" },
      React.createElement(Component, props),
    ),
  );

test("runtime Finance widgets show unavailable states without synthetic values", () => {
  const balance = render(components.FinanceBalanceWidget, {
    data: {
      status: "unavailable",
      message: "No live Finance balance is available yet.",
    },
  });
  const transactions = render(components.LatestTransactionsWidget, {
    data: {
      status: "unavailable",
      message: "No live Finance transactions are available yet.",
    },
  });

  assert.match(balance, /No live Finance balance/);
  assert.match(transactions, /No live Finance transactions/);
  assert.doesNotMatch(balance, /3\.230|323000/);
  assert.doesNotMatch(transactions, /Ristorante|Stipendio/);
});

test("Finance preview formats each transaction in its own currency", () => {
  const markup = render(components.LatestTransactionsWidget, {
    data: {
      status: "ready",
      locale: "en-US",
      transactions: [
        {
          id: "eur-income",
          description: "Euro income",
          date: "2026-03-21",
          amountMinor: 12345,
          currency: "EUR",
          direction: "income",
        },
        {
          id: "jpy-expense",
          description: "Yen expense",
          date: "2026-03-20",
          amountMinor: -2500,
          currency: "JPY",
          direction: "expense",
        },
      ],
    },
    isPreview: true,
  });

  assert.match(markup, /\+€123\.45/);
  assert.match(markup, /−¥2,500/);
  assert.match(markup, /Synthetic preview/);
});

test("goal and activity widgets filter values owned by unentitled modules", () => {
  const journalModules = [
    { key: "health", entitled: false },
    { key: "journal", entitled: true },
  ];
  const goals = render(components.DailyGoalsWidget, {
    data: {
      status: "ready",
      goals: [
        { id: "water", label: "Water", value: 2, target: 3, unit: "L", module: "health" },
        { id: "habits", label: "Habits", value: 5, target: 9, unit: "", module: "journal" },
      ],
    },
    modules: journalModules,
  });
  const activity = render(components.ActivityWidget, {
    data: {
      status: "ready",
      labels: ["Mon", "Tue"],
      series: [
        { id: "health", label: "Health series", module: "health", unit: "min", values: [10, 20] },
      ],
    },
    modules: [{ key: "productivity", entitled: true }, ...journalModules],
  });

  assert.match(goals, /Habits/);
  assert.doesNotMatch(goals, /Water/);
  assert.match(activity, /No activity series are available/);
  assert.doesNotMatch(activity, /Health series/);
});

test("widget data errors are rendered as an explicit alert", () => {
  const markup = render(components.WidgetDataState, {
    data: { status: "error", message: "The source could not be loaded." },
  });
  assert.match(markup, /role="alert"/);
  assert.match(markup, /The source could not be loaded/);
});
