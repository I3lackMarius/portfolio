import assert from "node:assert/strict";
import { test } from "node:test";
import { formatMoney } from "./formatMoney.js";

test("formats EUR positive and negative minor-unit amounts", () => {
  assert.equal(
    formatMoney({ amountMinor: 123456, currency: "EUR" }),
    new Intl.NumberFormat("it-IT", {
      style: "currency",
      currency: "EUR",
    }).format(1234.56),
  );
  assert.equal(
    formatMoney({ amountMinor: -123456, currency: "EUR" }),
    new Intl.NumberFormat("it-IT", {
      style: "currency",
      currency: "EUR",
    }).format(-1234.56),
  );
});

test("uses currency-specific minor-unit scales", () => {
  assert.equal(
    formatMoney({ amountMinor: 123456, currency: "JPY" }),
    new Intl.NumberFormat("it-IT", {
      style: "currency",
      currency: "JPY",
    }).format(123456),
  );
  assert.equal(
    formatMoney({ amountMinor: 12345, currency: "KWD" }),
    new Intl.NumberFormat("it-IT", {
      style: "currency",
      currency: "KWD",
    }).format(12.345),
  );
});

test("rejects malformed monetary values", () => {
  for (const money of [
    null,
    [],
    { amountMinor: "123", currency: "EUR" },
    { amountMinor: 1.5, currency: "EUR" },
    { amountMinor: Number.MAX_SAFE_INTEGER + 1, currency: "EUR" },
    { amountMinor: 123, currency: "eur" },
    { amountMinor: 123, currency: "EU" },
  ]) {
    assert.throws(() => formatMoney(money), TypeError);
  }

  assert.throws(
    () => formatMoney({ amountMinor: 1, currency: "EUR" }, 42),
    TypeError,
  );
});
