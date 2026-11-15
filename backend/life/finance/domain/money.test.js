import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addMoney,
  assertCurrencyCode,
  assertMoney,
  directionFromMoney,
  formatMoney,
  getMinorUnitDigits,
  moneyFromDirection,
  moneyToDecimalString,
  parseDecimalMoney,
  sumMoney,
} from './money.js';

test('currency metadata applies the currency-specific minor-unit scale', () => {
  assert.equal(getMinorUnitDigits('EUR'), 2);
  assert.equal(getMinorUnitDigits('JPY'), 0);
  assert.equal(getMinorUnitDigits('KWD'), 3);
  assert.equal(assertCurrencyCode('EUR'), 'EUR');
});

test('decimal parsing uses integer arithmetic for signed values', () => {
  assert.deepEqual(parseDecimalMoney('12.34', 'EUR'), {
    amountMinor: 1234,
    currency: 'EUR',
  });
  assert.deepEqual(parseDecimalMoney('-12.34', 'EUR'), {
    amountMinor: -1234,
    currency: 'EUR',
  });
  assert.deepEqual(parseDecimalMoney('1.2300', 'KWD'), {
    amountMinor: 1230,
    currency: 'KWD',
  });
  assert.deepEqual(parseDecimalMoney('12', 'JPY'), {
    amountMinor: 12,
    currency: 'JPY',
  });
});

test('decimal parsing permits only excess fractional zeroes', () => {
  assert.deepEqual(parseDecimalMoney('1.230', 'EUR'), {
    amountMinor: 123,
    currency: 'EUR',
  });
  assert.throws(() => parseDecimalMoney('1.231', 'EUR'), RangeError);
  assert.throws(() => parseDecimalMoney('1.1', 'JPY'), RangeError);
  assert.throws(() => parseDecimalMoney('1.0001', 'KWD'), RangeError);
});

test('ambiguous and non-string decimal inputs are rejected', () => {
  for (const input of ['1,234.50', '1.234,50', '+1.00', '.50', '1.', '1e3', '01.00']) {
    assert.throws(() => parseDecimalMoney(input, 'EUR'), TypeError, input);
  }
  assert.throws(() => parseDecimalMoney(1.25, 'EUR'), TypeError);
  assert.throws(() => parseDecimalMoney('   ', 'EUR'), TypeError);
});

test('zero is valid Money but has no increase or decrease direction', () => {
  const zero = parseDecimalMoney('-0.00', 'EUR');
  assert.deepEqual(zero, { amountMinor: 0, currency: 'EUR' });
  assert.equal(directionFromMoney(zero), 'zero');
});

test('safe integer boundary is accepted and overflow is rejected', () => {
  const maximum = parseDecimalMoney('90071992547409.91', 'EUR');
  assert.equal(maximum.amountMinor, Number.MAX_SAFE_INTEGER);
  assert.deepEqual(
    parseDecimalMoney('-90071992547409.91', 'EUR'),
    { amountMinor: Number.MIN_SAFE_INTEGER, currency: 'EUR' },
  );
  assert.throws(
    () => parseDecimalMoney('90071992547409.92', 'EUR'),
    RangeError,
  );
  assert.throws(() => assertMoney({ amountMinor: Infinity, currency: 'EUR' }));
});

test('money operations preserve currency and detect sum overflow', () => {
  assert.deepEqual(
    addMoney(
      { amountMinor: 125, currency: 'EUR' },
      { amountMinor: -25, currency: 'EUR' },
    ),
    { amountMinor: 100, currency: 'EUR' },
  );
  assert.deepEqual(
    sumMoney(
      [
        { amountMinor: 10, currency: 'EUR' },
        { amountMinor: -3, currency: 'EUR' },
      ],
      'EUR',
    ),
    { amountMinor: 7, currency: 'EUR' },
  );
  assert.deepEqual(sumMoney([], 'JPY'), { amountMinor: 0, currency: 'JPY' });
  assert.throws(
    () =>
      addMoney(
        { amountMinor: 1, currency: 'EUR' },
        { amountMinor: 1, currency: 'USD' },
      ),
    RangeError,
  );
  assert.throws(
    () =>
      sumMoney(
        [
          { amountMinor: 1, currency: 'EUR' },
          { amountMinor: 1, currency: 'USD' },
        ],
        'EUR',
      ),
    RangeError,
  );
  assert.throws(
    () =>
      addMoney(
        { amountMinor: Number.MAX_SAFE_INTEGER, currency: 'EUR' },
        { amountMinor: 1, currency: 'EUR' },
      ),
    RangeError,
  );
});

test('directional amounts normalize to a signed account-balance delta', () => {
  assert.deepEqual(moneyFromDirection(123, 'EUR', 'increase'), {
    amountMinor: 123,
    currency: 'EUR',
  });
  assert.deepEqual(moneyFromDirection(123, 'EUR', 'decrease'), {
    amountMinor: -123,
    currency: 'EUR',
  });
  assert.equal(
    Object.is(moneyFromDirection(0, 'EUR', 'decrease').amountMinor, -0),
    false,
  );
  assert.equal(
    directionFromMoney({ amountMinor: -123, currency: 'EUR' }),
    'decrease',
  );
  assert.throws(() => moneyFromDirection(-1, 'EUR', 'decrease'), TypeError);
  assert.throws(() => moneyFromDirection(1, 'EUR', 'debit'), TypeError);
});

test('decimal conversion and formatting retain exact minor units at the range limit', () => {
  const money = {
    amountMinor: Number.MAX_SAFE_INTEGER,
    currency: 'EUR',
  };
  assert.equal(moneyToDecimalString(money), '90071992547409.91');
  assert.equal(formatMoney(money, 'en-US'), '€90,071,992,547,409.91');
  assert.equal(
    formatMoney({ amountMinor: 123456, currency: 'EUR' }, 'de-DE'),
    '1.234,56 €',
  );
  assert.equal(
    moneyToDecimalString({ amountMinor: 125, currency: 'JPY' }),
    '125',
  );
});

test('currency codes must be supported active codes, not only three letters', () => {
  assert.throws(() => assertCurrencyCode('eur'), TypeError);
  assert.throws(() => assertCurrencyCode('XYZ'), RangeError);
});
