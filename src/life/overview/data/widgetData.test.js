import assert from "node:assert/strict";
import { test } from "node:test";
import {
  getDailyQuote,
  getGoalProgress,
  getRuntimeOverviewData,
} from "./widgetData.js";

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

test("goal progress handles missing, zero, negative and exceeded targets", () => {
  assert.equal(getGoalProgress(5, 0), null);
  assert.equal(getGoalProgress(5, -1), null);
  assert.equal(getGoalProgress(Number.NaN, 10), null);
  assert.equal(getGoalProgress(15, 10), 100);
  assert.equal(getGoalProgress(-5, 10), 0);
});
