import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEFAULT_TIME_ZONE,
  formatDateKey,
  getDateKey,
  getDayProgress,
  getWeekDays,
  shiftDateKey,
} from "./dates.js";

test("uses the configured time zone when resolving calendar dates", () => {
  assert.equal(DEFAULT_TIME_ZONE, "Europe/Rome");
  assert.equal(
    getDateKey(new Date("2025-03-30T23:30:00.000Z")),
    "2025-03-31",
  );
  assert.equal(
    getDateKey(new Date("2025-03-30T23:30:00.000Z"), "UTC"),
    "2025-03-30",
  );
});

test("builds a Monday-first week across a daylight-saving boundary", () => {
  const week = getWeekDays(new Date("2025-03-30T00:30:00.000Z"));
  assert.deepEqual(
    week.map(({ dateKey }) => dateKey),
    [
      "2025-03-24",
      "2025-03-25",
      "2025-03-26",
      "2025-03-27",
      "2025-03-28",
      "2025-03-29",
      "2025-03-30",
    ],
  );
  assert.equal(week[6].isToday, true);
  assert.equal(getWeekDays(new Date("2025-03-30T00:30:00.000Z"), DEFAULT_TIME_ZONE, 1)[0].dateKey, "2025-03-31");
});

test("formats and shifts date-only values without crossing time zones", () => {
  assert.equal(formatDateKey("2026-11-14", "en-US"), "Nov 14");
  assert.equal(shiftDateKey("2024-12-31", 1), "2025-01-01");
  assert.equal(shiftDateKey("2026-01-01", -1), "2025-12-31");
});

test("calculates progress from the actual local time", () => {
  assert.equal(
    getDayProgress(new Date("2025-03-30T00:00:00.000Z"), "Europe/Rome"),
    (3600 / (23 * 3600)) * 100,
  );
  assert.equal(
    getDayProgress(new Date("2025-03-30T22:00:00.000Z"), "Europe/Rome"),
    0,
  );
  assert.equal(
    getDayProgress(new Date("2025-03-31T00:00:00.000Z"), "Europe/Rome"),
    (2 / 24) * 100,
  );
  assert.equal(getDayProgress(new Date("2025-03-30T23:00:00.000Z"), "UTC"), (23 / 24) * 100);
});

test("rejects invalid date inputs", () => {
  assert.throws(() => getDateKey(new Date("invalid")), TypeError);
  assert.throws(() => getWeekDays(new Date(), DEFAULT_TIME_ZONE, 0.5), TypeError);
  assert.throws(() => formatDateKey("2026-02-30"), RangeError);
});
