import assert from "node:assert/strict";
import { test } from "node:test";
import {
  getDailyQuote,
  getFinanceOverviewData,
  getGoalProgress,
  getHealthOverviewData,
  getJournalOverviewData,
  getProductivityOverviewData,
  getRuntimeOverviewData,
} from "./widgetData.js";

test("Health Overview validates and restricts its widget projections", () => {
  const values = { waterLiters: 2, sleepHours: 8, steps: null, workoutMinutes: 60 };
  const summary = {
    date: "2025-03-08", timezone: "Europe/Rome",
    shared: { wellbeing: { ...values, notes: "private" }, targets: values },
    workout: { from: "2025-03-03", completedSessions: 1, recent: [{ date: "2025-03-08", durationMinutes: 60, notes: "private" }] },
    nutrition: { mealCount: 1, calories: { value: 300, complete: true }, protein: { value: null, complete: false },
      targets: { calories: null, protein: null }, notes: "private" },
  };
  const data = getHealthOverviewData(summary);
  assert.equal(data["nutrition-summary"].calories.value, 300);
  assert.equal(JSON.stringify(data).includes("private"), false);
  assert.throws(() => getHealthOverviewData({ ...summary, nutrition: { ...summary.nutrition, mealCount: -1 } }), TypeError);
});

test("daily quote selection is deterministic for each date", () => {
  assert.deepEqual(getDailyQuote("2026-11-15"), getDailyQuote("2026-11-15"));
  assert.throws(() => getDailyQuote("15-11-2026"), TypeError);
});

test("runtime adapters expose unavailable states instead of demo values", () => {
  const data = getRuntimeOverviewData("2026-11-15");
  assert.equal(data["finance-balance"].status, "unavailable");
  assert.equal(data["latest-transactions"].status, "unavailable");
  assert.equal(data["daily-goals"].status, "unavailable");
  assert.equal(data["weekly-calendar"].status, "unavailable");
  assert.equal(data.activity.status, "unavailable");
  assert.equal(data["daily-habits"].status, "unavailable");
  assert.equal(data["daily-quote"].status, "ready");
  assert.equal("amountMinor" in data["finance-balance"], false);
  assert.equal("items" in data["latest-transactions"], false);
});

test("Finance Overview keeps currencies separate and uses live signed movements", () => {
  const data = getFinanceOverviewData(
    {
      balancesByCurrency: [
        {
          currency: "EUR",
          amountMinor: 12345,
          status: "available",
          availableAccounts: 1,
          unavailableAccounts: 0,
        },
        {
          currency: "USD",
          status: "unavailable",
          availableAccounts: 0,
          unavailableAccounts: 1,
        },
      ],
      latestTransactions: [
        {
          id: "expense",
          description: "Groceries",
          amountMinor: -2599,
          currency: "EUR",
          bookingDate: "2026-11-15",
          categoryName: "Food",
          cashflowKind: "expense",
          cashflowMinor: 2599,
        },
        {
          id: "transfer",
          description: "Transfer from another account",
          amountMinor: 5000,
          currency: "EUR",
          bookingDate: "2026-11-14",
          cashflowKind: null,
          cashflowMinor: 0,
          transferRole: "destination",
        },
        {
          id: "income-reversal",
          description: "Reversal",
          amountMinor: -1000,
          currency: "EUR",
          bookingDate: "2026-11-13",
          cashflowKind: "income",
          cashflowMinor: -1000,
        },
      ],
    },
    "en-GB",
  );

  assert.deepEqual(
    data["finance-balance"].balances.map(({ currency, amountMinor }) => ({
      currency,
      amountMinor,
    })),
    [
      { currency: "EUR", amountMinor: 12345 },
      { currency: "USD", amountMinor: undefined },
    ],
  );
  assert.equal("money" in data["finance-balance"], false);
  assert.equal(data["latest-transactions"].transactions[0].direction, "expense");
  assert.equal(data["latest-transactions"].transactions[0].date, "2026-11-15");
  assert.equal(data["latest-transactions"].transactions[1].direction, "transfer");
  assert.equal(data["latest-transactions"].transactions[2].direction, "expense");
});

test("goal progress handles missing, zero, negative and exceeded targets", () => {
  assert.equal(getGoalProgress(5, 0), null);
  assert.equal(getGoalProgress(5, -1), null);
  assert.equal(getGoalProgress(Number.NaN, 10), null);
  assert.equal(getGoalProgress(15, 10), 100);
  assert.equal(getGoalProgress(-5, 10), 0);
});

test("Journal Overview exposes only habit and numeric-goal fields", () => {
  const data = getJournalOverviewData(
    {
      journalDate: "2026-11-15",
      timezone: "Europe/Rome",
      status: "ready",
      items: [
        {
          id: "habit-1",
          name: "Read",
          completed: true,
          privateNote: "must not reach Overview",
        },
      ],
      goals: [
        {
          id: "journal-sleepHours",
          metric: "sleepHours",
          value: 7.5,
          target: 8,
          module: "journal",
          note: "must not reach Overview",
        },
      ],
      reflections: { gratitude: "private" },
    },
    "en-GB",
  );

  assert.deepEqual(data["daily-habits"], {
    status: "ready",
    items: [{ id: "habit-1", name: "Read", completed: true }],
  });

  assert.deepEqual(data["daily-goals"], {
    status: "ready",
    goals: [
      {
        id: "journal-sleepHours",
        label: "Sleep",
        value: 7.5,
        target: 8,
        unit: "h",
        module: "journal",
      },
    ],
  });
  assert.throws(
    () =>
      getJournalOverviewData({
        journalDate: "2026-11-15",
        timezone: "not-an-iana-time-zone",
        status: "empty",
        items: [],
        goals: [],
      }),
    TypeError,
  );
});

test("Productivity Overview accepts scoped projections and excludes private fields", () => {
  const data = getProductivityOverviewData({
    today: "2026-11-15", timezone: "Europe/Rome",
    tasks: { total: 1, completed: 0, open: 1, items: [{ id: "1", title: "Task", status: "todo", notes: "private" }] },
    projects: { hasMore: false, items: [{ id: "2", name: "Project", status: "active", progressPercent: 50,
      notes: "private", milestones: [{ id: "3", name: "Milestone", status: "planned", notes: "private" }] }] },
  });
  assert.deepEqual(data["today-tasks"].items, [{ id: "1", title: "Task", status: "todo" }]);
  assert.equal("notes" in data["projects-progress"].items[0], false);
  assert.equal("notes" in data["projects-progress"].items[0].milestones[0], false);
  assert.throws(() => getProductivityOverviewData({ today: "2026-11-15" }), TypeError);
});
