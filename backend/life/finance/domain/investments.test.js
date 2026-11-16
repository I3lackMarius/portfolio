import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assertInvestmentTimeline,
  calculateInvestmentSnapshot,
  calculateTradeGrossMinor,
  formatInvestmentQuantity,
  getEffectiveInvestmentOperations,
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
      grossAmountMinor: 3000,
      feesMinor: 100,
    },
    {
      kind: 'sell',
      cashDeltaMinor: 1050,
      netContributionMinor: 0,
      symbol: 'ABC',
      instrumentName: 'Example fund',
      quantityAtoms: 100000000,
      grossAmountMinor: 1000,
      feesMinor: 0,
    },
  ]);
  assert.equal(snapshot.cashBalanceMinor, 7950);
  assert.equal(snapshot.netContributionsMinor, 10000);
  assert.equal(snapshot.realizedProfitLossMinor, 17);
  assert.deepEqual(snapshot.positions, [
    {
      symbol: 'ABC',
      instrumentName: 'Example fund',
      quantityAtoms: 200000000,
      costBasisMinor: 2067,
      averageCostMinorPerUnit: 1034,
      realizedProfitLossMinor: 17,
    },
  ]);
});

test('opening positions carry their stated basis and corrections preserve as-of history', () => {
  const original = {
    _id: 'aaaaaaaaaaaaaaaaaaaaaaaa',
    operationDate: '2026-01-10',
    createdAt: new Date('2026-01-10T12:00:00.000Z'),
    kind: 'opening_position',
    symbol: 'ABC',
    instrumentName: 'Example fund',
    quantityAtoms: 200000000,
    costBasisMinor: 20000,
    cashDeltaMinor: 0,
    netContributionMinor: 20000,
    feesMinor: 0,
  };
  const correction = {
    ...original,
    _id: 'bbbbbbbbbbbbbbbbbbbbbbbb',
    createdAt: new Date('2026-02-10T12:00:00.000Z'),
    costBasisMinor: 18000,
    netContributionMinor: 18000,
    correctsOperationId: original._id,
    correctionDate: '2026-02-10',
    timelineCreatedAt: original.createdAt,
    timelineOrderId: original._id,
  };

  assert.deepEqual(
    getEffectiveInvestmentOperations([original, correction], '2026-01-31'),
    [original],
  );
  const effective = getEffectiveInvestmentOperations(
    [original, correction],
    '2026-02-10',
  );
  assert.deepEqual(effective, [correction]);
  assert.equal(calculateInvestmentSnapshot(effective).netContributionsMinor, 18000);
  assert.equal(
    calculateInvestmentSnapshot(effective).positions[0].costBasisMinor,
    18000,
  );
});
