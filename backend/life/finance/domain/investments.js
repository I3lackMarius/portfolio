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
  const positions = new Map();
  for (const operation of operations) {
    cash += BigInt(operation.cashDeltaMinor);
    netContributions += BigInt(operation.netContributionMinor);
    if (operation.kind === 'buy' || operation.kind === 'sell') {
      const current = positions.get(operation.symbol) ?? {
        symbol: operation.symbol,
        instrumentName: operation.instrumentName,
        quantity: 0n,
      };
      current.quantity +=
        operation.kind === 'buy'
          ? BigInt(operation.quantityAtoms)
          : -BigInt(operation.quantityAtoms);
      positions.set(operation.symbol, current);
    }
  }
  if (cash < 0n) {
    throw new InvestmentDomainError('FINANCE_INVESTMENT_CASH_NEGATIVE');
  }
  for (const position of positions.values()) {
    if (position.quantity < 0n) {
      throw new InvestmentDomainError('FINANCE_INVESTMENT_HOLDING_NEGATIVE');
    }
  }
  return {
    cashBalanceMinor: toSafeInteger(cash),
    netContributionsMinor: toSafeInteger(netContributions),
    positions: [...positions.values()]
      .filter(({ quantity }) => quantity > 0n)
      .map(({ symbol, instrumentName, quantity }) => ({
        symbol,
        instrumentName,
        quantityAtoms: toSafeInteger(quantity),
      }))
      .sort((left, right) => left.symbol.localeCompare(right.symbol)),
  };
};

export const assertInvestmentTimeline = (operations) => {
  const ordered = [...operations].sort((left, right) => {
    const dateOrder = left.operationDate.localeCompare(right.operationDate);
    if (dateOrder !== 0) return dateOrder;
    const createdOrder =
      new Date(left.createdAt ?? 0).getTime() -
      new Date(right.createdAt ?? 0).getTime();
    if (createdOrder !== 0) return createdOrder;
    return String(left._id ?? '').localeCompare(String(right._id ?? ''));
  });
  let cash = 0n;
  const positions = new Map();
  for (const operation of ordered) {
    cash += BigInt(operation.cashDeltaMinor);
    if (cash < 0n) {
      throw new InvestmentDomainError('FINANCE_INVESTMENT_CASH_NEGATIVE');
    }
    if (operation.kind === 'buy' || operation.kind === 'sell') {
      const current =
        positions.get(operation.symbol) ?? 0n;
      const next =
        current +
        (operation.kind === 'buy'
          ? BigInt(operation.quantityAtoms)
          : -BigInt(operation.quantityAtoms));
      if (next < 0n) {
        throw new InvestmentDomainError('FINANCE_INVESTMENT_HOLDING_NEGATIVE');
      }
      positions.set(operation.symbol, next);
    }
  }
  return true;
};
