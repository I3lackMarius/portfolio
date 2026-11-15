import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assertInvestmentTimeline,
  calculateInvestmentSnapshot,
  calculateTradeGrossMinor,
  formatInvestmentQuantity,
  InvestmentDomainError,
  parseInvestmentQuantity,
} from './investments.js';

test('investment quantity conversion stays exact at eight decimal places', () => {
  const quantity = parseInvestmentQuantity('12.34000001');
  assert.equal(quantity, 1234000001);
  assert.equal(formatInvestmentQuantity(quantity), '12.34000001');
  assert.equal(formatInvestmentQuantity(parseInvestmentQuantity('4.50000000')), '4.5');
  assert.throws(
    () => parseInvestmentQuantity('0'),
    (error) =>
      error instanceof InvestmentDomainError &&
      error.code === 'FINANCE_INVESTMENT_QUANTITY_INVALID',
  );
  assert.throws(() => parseInvestmentQuantity('1.000000001'));
  assert.throws(() => parseInvestmentQuantity('1e3'));
});

test('trade gross uses deterministic half-up rounding in minor units', () => {
  assert.equal(calculateTradeGrossMinor(150000000, 101), 152);
  assert.equal(calculateTradeGrossMinor(100000000, 101), 101);
  assert.throws(() => calculateTradeGrossMinor(1, 1));
});

test('investment timeline rejects negative cash and short positions', () => {
  const base = { operationDate: '2026-11-01', createdAt: new Date(0) };
  assert.throws(
    () =>
      assertInvestmentTimeline([
        { ...base, kind: 'buy', cashDeltaMinor: -100, symbol: 'ABC', quantityAtoms: 1 },
      ]),
    (error) => error.code === 'FINANCE_INVESTMENT_CASH_NEGATIVE',
  );
  assert.throws(
    () =>
      assertInvestmentTimeline([
        { ...base, kind: 'contribution', cashDeltaMinor: 100, symbol: undefined },
        { ...base, kind: 'sell', cashDeltaMinor: 100, symbol: 'ABC', quantityAtoms: 1, createdAt: new Date(1) },
      ]),
    (error) => error.code === 'FINANCE_INVESTMENT_HOLDING_NEGATIVE',
  );
});

test('investment snapshot derives cash, contributions and open positions', () => {
  const snapshot = calculateInvestmentSnapshot([
    {
      kind: 'contribution',
      cashDeltaMinor: 10000,
      netContributionMinor: 10000,
    },
    {
      kind: 'buy',
      cashDeltaMinor: -3100,
      netContributionMinor: 0,
      symbol: 'ABC',
      instrumentName: 'Example fund',
      quantityAtoms: 300000000,
    },
    {
      kind: 'sell',
      cashDeltaMinor: 1050,
      netContributionMinor: 0,
      symbol: 'ABC',
      instrumentName: 'Example fund',
      quantityAtoms: 100000000,
    },
  ]);
  assert.equal(snapshot.cashBalanceMinor, 7950);
  assert.equal(snapshot.netContributionsMinor, 10000);
  assert.deepEqual(snapshot.positions, [
    { symbol: 'ABC', instrumentName: 'Example fund', quantityAtoms: 200000000 },
  ]);
});
