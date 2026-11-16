export const INVESTMENT_QUANTITY_SCALE = 100_000_000n;
const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);

export class InvestmentDomainError extends Error {
  constructor(code) {
    super(code);
    this.name = 'InvestmentDomainError';
    this.code = code;
  }
}

const toSafeInteger = (value) => {
  if (value > MAX_SAFE_BIGINT || value < -MAX_SAFE_BIGINT) {
    throw new InvestmentDomainError('FINANCE_TOTAL_OUT_OF_RANGE');
  }
  return Number(value);
};

const getOperationOrder = (operation) => ({
  createdAt: operation.timelineCreatedAt ?? operation.createdAt,
  id: operation.timelineOrderId ?? operation._id,
});

export const getEffectiveInvestmentOperations = (operations, asOf) => {
  const applicable = operations.filter(
    (operation) =>
      (!asOf || operation.operationDate <= asOf) &&
      (!operation.correctsOperationId ||
        !asOf ||
        operation.correctionDate <= asOf),
  );
  const superseded = new Set(
    applicable
      .filter((operation) => operation.correctsOperationId)
      .map((operation) => String(operation.correctsOperationId)),
  );
  return applicable
    .filter((operation) => !superseded.has(String(operation._id)))
    .sort((left, right) => {
      const dateOrder = left.operationDate.localeCompare(right.operationDate);
      if (dateOrder !== 0) return dateOrder;
      const leftOrder = getOperationOrder(left);
      const rightOrder = getOperationOrder(right);
      const createdOrder =
        new Date(leftOrder.createdAt ?? 0).getTime() -
        new Date(rightOrder.createdAt ?? 0).getTime();
      if (createdOrder !== 0) return createdOrder;
      return String(leftOrder.id ?? '').localeCompare(
        String(rightOrder.id ?? ''),
      );
    });
};

export const parseInvestmentQuantity = (value) => {
  if (typeof value !== 'string' || value.length > 64) {
    throw new InvestmentDomainError('FINANCE_INVESTMENT_QUANTITY_INVALID');
  }
  const match = /^(0|[1-9]\d*)(?:\.(\d{1,8}))?$/.exec(value.trim());
  if (!match) {
    throw new InvestmentDomainError('FINANCE_INVESTMENT_QUANTITY_INVALID');
  }
  const [, whole, fraction = ''] = match;
  const atoms =
    BigInt(whole) * INVESTMENT_QUANTITY_SCALE +
    BigInt(fraction.padEnd(8, '0') || '0');
  if (atoms <= 0n || atoms > MAX_SAFE_BIGINT) {
    throw new InvestmentDomainError('FINANCE_INVESTMENT_QUANTITY_INVALID');
  }
  return Number(atoms);
};

export const formatInvestmentQuantity = (quantityAtoms) => {
  if (!Number.isSafeInteger(quantityAtoms) || quantityAtoms < 0) {
    throw new InvestmentDomainError('FINANCE_INVESTMENT_QUANTITY_INVALID');
  }
  const atoms = BigInt(quantityAtoms);
  const whole = atoms / INVESTMENT_QUANTITY_SCALE;
  const fraction = (atoms % INVESTMENT_QUANTITY_SCALE)
    .toString()
    .padStart(8, '0')
    .replace(/0+$/, '');
  return fraction ? `${whole}.${fraction}` : String(whole);
};

export const calculateTradeGrossMinor = (quantityAtoms, unitPriceMinor) => {
  if (
    !Number.isSafeInteger(quantityAtoms) ||
    quantityAtoms <= 0 ||
    !Number.isSafeInteger(unitPriceMinor) ||
    unitPriceMinor <= 0
  ) {
    throw new InvestmentDomainError('FINANCE_INVESTMENT_TRADE_INVALID');
  }
  const product = BigInt(quantityAtoms) * BigInt(unitPriceMinor);
  const rounded =
    (product + INVESTMENT_QUANTITY_SCALE / 2n) /
    INVESTMENT_QUANTITY_SCALE;
  if (rounded <= 0n) {
    throw new InvestmentDomainError('FINANCE_INVESTMENT_TRADE_INVALID');
  }
  return toSafeInteger(rounded);
};

export const calculateInvestmentSnapshot = (operations) => {
  let cash = 0n;
  let netContributions = 0n;
  let realizedProfitLoss = 0n;
  const positions = new Map();
  for (const operation of operations) {
    cash += BigInt(operation.cashDeltaMinor);
    netContributions += BigInt(operation.netContributionMinor);
    if (
      ['buy', 'sell', 'opening_position'].includes(operation.kind)
    ) {
      const current = positions.get(operation.symbol) ?? {
        symbol: operation.symbol,
        instrumentName: operation.instrumentName,
        quantity: 0n,
        costBasis: 0n,
        realizedProfitLoss: 0n,
      };
      const quantity = BigInt(operation.quantityAtoms);
      if (operation.kind === 'buy') {
        current.quantity += quantity;
        current.costBasis +=
          BigInt(operation.grossAmountMinor) + BigInt(operation.feesMinor);
      } else if (operation.kind === 'opening_position') {
        current.quantity += quantity;
        current.costBasis += BigInt(operation.costBasisMinor);
      } else {
        if (quantity > current.quantity) {
          throw new InvestmentDomainError(
            'FINANCE_INVESTMENT_HOLDING_NEGATIVE',
          );
        }
        const basisReleased =
          quantity === current.quantity
            ? current.costBasis
            : (current.costBasis * quantity + current.quantity / 2n) /
              current.quantity;
        current.quantity -= quantity;
        current.costBasis -= basisReleased;
        const saleProfitLoss = BigInt(operation.cashDeltaMinor) - basisReleased;
        current.realizedProfitLoss += saleProfitLoss;
        realizedProfitLoss += saleProfitLoss;
      }
      positions.set(operation.symbol, current);
    }
  }
  if (cash < 0n) {
    throw new InvestmentDomainError('FINANCE_INVESTMENT_CASH_NEGATIVE');
  }
  for (const position of positions.values()) {
    if (position.quantity < 0n || position.costBasis < 0n) {
      throw new InvestmentDomainError('FINANCE_INVESTMENT_HOLDING_NEGATIVE');
    }
  }
  return {
    cashBalanceMinor: toSafeInteger(cash),
    netContributionsMinor: toSafeInteger(netContributions),
    positions: [...positions.values()]
      .filter(({ quantity }) => quantity > 0n)
      .map(({ symbol, instrumentName, quantity, costBasis, realizedProfitLoss }) => ({
        symbol,
        instrumentName,
        quantityAtoms: toSafeInteger(quantity),
        costBasisMinor: toSafeInteger(costBasis),
        averageCostMinorPerUnit: toSafeInteger(
          (costBasis * INVESTMENT_QUANTITY_SCALE + quantity / 2n) / quantity,
        ),
        realizedProfitLossMinor: toSafeInteger(realizedProfitLoss),
      }))
      .sort((left, right) => left.symbol.localeCompare(right.symbol)),
    realizedProfitLossMinor: toSafeInteger(realizedProfitLoss),
  };
};

export const assertInvestmentTimeline = (operations) => {
  const ordered = [...operations].sort((left, right) => {
    const dateOrder = left.operationDate.localeCompare(right.operationDate);
    if (dateOrder !== 0) return dateOrder;
    const leftOrder = getOperationOrder(left);
    const rightOrder = getOperationOrder(right);
    const createdOrder =
      new Date(leftOrder.createdAt ?? 0).getTime() -
      new Date(rightOrder.createdAt ?? 0).getTime();
    if (createdOrder !== 0) return createdOrder;
    return String(leftOrder.id ?? '').localeCompare(
      String(rightOrder.id ?? ''),
    );
  });
  let cash = 0n;
  const positions = new Map();
  for (const operation of ordered) {
    cash += BigInt(operation.cashDeltaMinor);
    if (cash < 0n) {
      throw new InvestmentDomainError('FINANCE_INVESTMENT_CASH_NEGATIVE');
    }
    if (
      ['buy', 'sell', 'opening_position'].includes(operation.kind)
    ) {
      const current =
        positions.get(operation.symbol) ?? 0n;
      const next =
        current +
        (operation.kind === 'sell'
          ? -BigInt(operation.quantityAtoms)
          : BigInt(operation.quantityAtoms));
      if (next < 0n) {
        throw new InvestmentDomainError('FINANCE_INVESTMENT_HOLDING_NEGATIVE');
      }
      positions.set(operation.symbol, next);
    }
  }
  return true;
};
