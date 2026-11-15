import assert from "node:assert/strict";
import { test } from "node:test";
import {
  financeMinorToDecimalInput,
  formatFinanceMoney,
  formatFinanceDate,
} from "./financeFormatting.js";

test("formats minor units exactly for currencies with different scales", () => {
  assert.equal(financeMinorToDecimalInput(12345, "EUR"), "123.45");
  assert.equal(financeMinorToDecimalInput(12345, "KWD"), "12.345");
  assert.equal(financeMinorToDecimalInput(-123, "JPY"), "-123");
  assert.match(formatFinanceMoney(12345, "EUR", "en-GB"), /123\.45/);
  assert.throws(() => financeMinorToDecimalInput(Number.MAX_SAFE_INTEGER + 1, "EUR"));
});

test("formats date-only values without local timezone drift", () => {
  assert.match(formatFinanceDate("2026-11-15", "en-GB"), /15/);
  assert.throws(() => formatFinanceDate("2026-02-30", "en-GB"), TypeError);
});
