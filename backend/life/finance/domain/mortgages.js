const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);

export class MortgageDomainError extends Error {
  constructor(code) {
    super(code);
    this.name = 'MortgageDomainError';
    this.code = code;
  }
}

const checkedNumber = (value) => {
  if (value > MAX_SAFE_BIGINT || value < -MAX_SAFE_BIGINT) {
    throw new MortgageDomainError('FINANCE_TOTAL_OUT_OF_RANGE');
  }
  return Number(value);
};

export const parsePercentageBasisPoints = (value) => {
  if (typeof value !== 'string' || value.length > 16) {
    throw new MortgageDomainError('FINANCE_VALIDATION_FAILED');
  }
  const match = /^(0|[1-9]\d*)(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) throw new MortgageDomainError('FINANCE_VALIDATION_FAILED');
  const [, whole, fraction = ''] = match;
  const basisPoints = Number(whole) * 100 + Number(fraction.padEnd(2, '0') || 0);
  if (!Number.isSafeInteger(basisPoints) || basisPoints < 1 || basisPoints > 10_000) {
    throw new MortgageDomainError('FINANCE_VALIDATION_FAILED');
  }
  return basisPoints;
};

export const parseAnnualInterestBasisPoints = (value) => {
  if (typeof value !== 'string' || value.length > 16) {
    throw new MortgageDomainError('FINANCE_VALIDATION_FAILED');
  }
  const match = /^(0|[1-9]\d*)(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) throw new MortgageDomainError('FINANCE_VALIDATION_FAILED');
  const [, whole, fraction = ''] = match;
  const basisPoints = Number(whole) * 100 + Number(fraction.padEnd(2, '0') || 0);
  if (!Number.isSafeInteger(basisPoints) || basisPoints > 100_000) {
    throw new MortgageDomainError('FINANCE_VALIDATION_FAILED');
  }
  return basisPoints;
};

const compareEvents = (left, right) =>
  left.date.localeCompare(right.date) ||
  new Date(left.createdAt ?? 0).getTime() -
    new Date(right.createdAt ?? 0).getTime() ||
  String(left.id ?? '').localeCompare(String(right.id ?? ''));

export const listMortgageBalanceEvents = (valuations, payments) =>
  [
    ...valuations.map((valuation) => ({
      type: 'valuation',
      date: valuation.valuationDate,
      balanceMinor: valuation.balanceMinor,
      createdAt: valuation.createdAt,
      id: valuation.id ?? valuation._id,
    })),
    ...payments.map((payment) => ({
      type: 'payment',
      date: payment.paymentDate,
      balanceMinor: payment.balanceAfterMinor,
      createdAt: payment.createdAt,
      id: payment.id ?? payment._id,
    })),
  ].sort(compareEvents);

export const getMortgageBalanceAt = (valuations, payments, asOf) => {
  const events = listMortgageBalanceEvents(valuations, payments);
  const current = events.filter((event) => event.date <= asOf).at(-1);
  return current ?? null;
};

const addMonths = (date, months) => {
  const [year, month, day] = date.split('-').map(Number);
  const first = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
  ).getUTCDate();
  first.setUTCDate(Math.min(day, lastDay));
  return first.toISOString().slice(0, 10);
};

export const createMortgageAmortizationSchedule = (
  balanceMinor,
  terms,
  asOf,
) => {
  if (!terms || !Number.isSafeInteger(balanceMinor) || balanceMinor < 0) {
    throw new MortgageDomainError('FINANCE_MORTGAGE_TERMS_INVALID');
  }
  const start = terms.startDate;
  const [startYear, startMonth, startDay] = start.split('-').map(Number);
  const [asOfYear, asOfMonth, asOfDay] = asOf.split('-').map(Number);
  const elapsedMonths = Math.max(
    0,
    (asOfYear - startYear) * 12 +
      asOfMonth -
      startMonth -
      Number(asOfDay < startDay),
  );
  const periods = Math.max(0, terms.termMonths - elapsedMonths);
  const schedule = [];
  let remaining = BigInt(balanceMinor);
  const annualRate = BigInt(terms.annualInterestRateBasisPoints);
  const interestDenominator = 120_000n;
  const paymentMinor = BigInt(terms.monthlyPaymentMinor);
  for (let index = 1; index <= periods && remaining > 0n; index += 1) {
    const interest =
      (remaining * annualRate + interestDenominator / 2n) /
      interestDenominator;
    const payment = paymentMinor < remaining + interest
      ? paymentMinor
      : remaining + interest;
    const principal = payment - interest;
    if (principal <= 0n) {
      return {
        status: 'non_amortizing',
        schedule,
        remainingBalanceMinor: checkedNumber(remaining),
      };
    }
    remaining -= principal;
    schedule.push({
      date: addMonths(asOf, index),
      paymentMinor: checkedNumber(payment),
      principalMinor: checkedNumber(principal),
      interestMinor: checkedNumber(interest),
      balanceAfterMinor: checkedNumber(remaining),
    });
  }
  return {
    status: remaining === 0n ? 'projected_payoff' : 'term_shortfall',
    schedule,
    remainingBalanceMinor: checkedNumber(remaining),
  };
};
