import { assertDateOnly } from '../../domain/dateOnly.js';

const MAX_SAFE = BigInt(Number.MAX_SAFE_INTEGER);
const MAX_FORECAST_MONTHS = 120;
const PERIODS = new Set([
  'current_month',
  'previous_month',
  'last_3_months',
  'last_6_months',
  'last_12_months',
  'year_to_date',
  'custom',
]);

const toDate = (dateOnly) => new Date(`${dateOnly}T00:00:00.000Z`);
const toDateOnly = (date) => date.toISOString().slice(0, 10);
const monthStart = (dateOnly) => `${dateOnly.slice(0, 7)}-01`;
const lastDayOfMonth = (year, monthIndex) =>
  new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();

const shiftMonth = (dateOnly, offset) => {
  const date = toDate(dateOnly);
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + offset;
  const day = Math.min(
    date.getUTCDate(),
    lastDayOfMonth(year, month),
  );
  return toDateOnly(new Date(Date.UTC(year, month, day)));
};

const shiftDays = (dateOnly, offset) => {
  const date = toDate(dateOnly);
  date.setUTCDate(date.getUTCDate() + offset);
  return toDateOnly(date);
};

export const parseAnalyticsPeriod = ({
  period = 'current_month',
  from,
  to,
  asOf,
}) => {
  assertDateOnly(asOf, 'asOf');
  if (!PERIODS.has(period)) throw new TypeError('Unsupported analytics period');

  let start;
  let end = asOf;
  if (period === 'custom') {
    start = assertDateOnly(from, 'from');
    end = assertDateOnly(to, 'to');
    if (start > end || end > asOf) {
      throw new TypeError('Custom analytics dates are out of range');
    }
    if (toDate(end) - toDate(start) > 366 * 24 * 60 * 60 * 1000) {
      throw new RangeError('Custom analytics period is limited to 367 days');
    }
  } else if (period === 'previous_month') {
    start = monthStart(shiftMonth(monthStart(asOf), -1));
    end = toDateOnly(new Date(Date.parse(`${monthStart(asOf)}T00:00:00.000Z`) - 1));
  } else if (period === 'year_to_date') {
    start = `${asOf.slice(0, 4)}-01-01`;
  } else if (period.startsWith('last_')) {
    const months = Number(period.slice(5, -7));
    start = monthStart(shiftMonth(monthStart(asOf), -(months - 1)));
  } else {
    start = monthStart(asOf);
  }

  return {
    period,
    from: start,
    to: end,
    days: Math.floor((toDate(end) - toDate(start)) / 86_400_000) + 1,
  };
};

export const getPreviousComparisonPeriod = (period) => {
  if (period.period === 'current_month') {
    const from = shiftMonth(period.from, -1);
    const to = shiftMonth(period.to, -1);
    return {
      from,
      to,
      days: Math.floor((toDate(to) - toDate(from)) / 86_400_000) + 1,
    };
  }
  const to = shiftDays(period.from, -1);
  const from = shiftDays(to, -(period.days - 1));
  return { from, to, days: period.days };
};

export const listMonthsInPeriod = ({ from, to }) => {
  assertDateOnly(from, 'from');
  assertDateOnly(to, 'to');
  if (from > to) throw new TypeError('Period start must not follow its end');
  const months = [];
  let month = monthStart(from);
  while (month <= to) {
    months.push(month.slice(0, 7));
    month = shiftMonth(month, 1);
  }
  return months;
};

const safeNumber = (value) => {
  if (value > MAX_SAFE || value < -MAX_SAFE) {
    throw new RangeError('Financial total exceeds the safe integer range');
  }
  return Number(value);
};

const safeAdd = (left, right) => safeNumber(BigInt(left) + BigInt(right));

const validateMinor = (value, field, { allowNegative = false } = {}) => {
  if (
    !Number.isSafeInteger(value) ||
    (!allowNegative && value < 0)
  ) {
    throw new TypeError(`${field} must be a safe integer minor-unit amount`);
  }
  return value;
};

const projectionKeys = new Set([
  'horizonMonths',
  'initialCashMinor',
  'initialInvestmentMinor',
  'initialDebtMinor',
  'monthlyIncomeMinor',
  'monthlyFixedExpenseMinor',
  'monthlyVariableExpenseMinor',
  'monthlyExtraordinaryExpenseMinor',
  'monthlyInvestmentContributionMinor',
  'monthlyDebtPaymentMinor',
  'monthlyDebtPrincipalMinor',
  'annualReturnBasisPoints',
  'annualInflationBasisPoints',
]);

export const calculateFinanceProjection = (input) => {
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    Object.keys(input).some((key) => !projectionKeys.has(key))
  ) {
    throw new TypeError('Projection input contains unsupported fields');
  }
  const horizonMonths = input.horizonMonths;
  if (
    !Number.isInteger(horizonMonths) ||
    horizonMonths < 1 ||
    horizonMonths > MAX_FORECAST_MONTHS
  ) {
    throw new RangeError('Forecast horizon must be between 1 and 120 months');
  }

  const required = [
    'initialCashMinor',
    'monthlyIncomeMinor',
    'monthlyFixedExpenseMinor',
    'monthlyVariableExpenseMinor',
    'monthlyInvestmentContributionMinor',
    'monthlyDebtPaymentMinor',
    'monthlyDebtPrincipalMinor',
    'annualReturnBasisPoints',
  ];
  for (const field of required) {
    if (!Object.hasOwn(input, field)) {
      throw new TypeError(`${field} is required`);
    }
  }
  const assumptions = {
    initialCashMinor: validateMinor(input.initialCashMinor, 'initialCashMinor'),
    initialInvestmentMinor: validateMinor(
      input.initialInvestmentMinor ?? 0,
      'initialInvestmentMinor',
    ),
    initialDebtMinor: validateMinor(input.initialDebtMinor ?? 0, 'initialDebtMinor'),
    monthlyIncomeMinor: validateMinor(input.monthlyIncomeMinor, 'monthlyIncomeMinor'),
    monthlyFixedExpenseMinor: validateMinor(
      input.monthlyFixedExpenseMinor,
      'monthlyFixedExpenseMinor',
    ),
    monthlyVariableExpenseMinor: validateMinor(
      input.monthlyVariableExpenseMinor,
      'monthlyVariableExpenseMinor',
    ),
    monthlyExtraordinaryExpenseMinor: validateMinor(
      input.monthlyExtraordinaryExpenseMinor ?? 0,
      'monthlyExtraordinaryExpenseMinor',
    ),
    monthlyInvestmentContributionMinor: validateMinor(
      input.monthlyInvestmentContributionMinor,
      'monthlyInvestmentContributionMinor',
    ),
    monthlyDebtPaymentMinor: validateMinor(
      input.monthlyDebtPaymentMinor,
      'monthlyDebtPaymentMinor',
    ),
    monthlyDebtPrincipalMinor: validateMinor(
      input.monthlyDebtPrincipalMinor,
      'monthlyDebtPrincipalMinor',
    ),
  };
  if (
    assumptions.monthlyDebtPrincipalMinor >
    assumptions.monthlyDebtPaymentMinor
  ) {
    throw new TypeError('Debt principal cannot exceed the debt payment');
  }
  const annualReturnBasisPoints = input.annualReturnBasisPoints;
  const annualInflationBasisPoints = input.annualInflationBasisPoints ?? 0;
  if (
    !Number.isSafeInteger(annualReturnBasisPoints) ||
    annualReturnBasisPoints < -10_000 ||
    annualReturnBasisPoints > 100_000 ||
    !Number.isSafeInteger(annualInflationBasisPoints) ||
    annualInflationBasisPoints < 0 ||
    annualInflationBasisPoints > 100_000
  ) {
    throw new RangeError('Annual rates are outside the supported range');
  }

  const monthlyReturn =
    (1 + annualReturnBasisPoints / 10_000) ** (1 / 12) - 1;
  const monthlyInflation =
    (1 + annualInflationBasisPoints / 10_000) ** (1 / 12) - 1;
  let cash = BigInt(assumptions.initialCashMinor);
  let investment = BigInt(assumptions.initialInvestmentMinor);
  let debt = BigInt(assumptions.initialDebtMinor);
  let contributed = BigInt(assumptions.initialInvestmentMinor);
  const series = [];

  for (let month = 1; month <= horizonMonths; month += 1) {
    const grownInvestment = BigInt(
      Math.round(Number(investment) * (1 + monthlyReturn)),
    );
    const investmentContribution = BigInt(
      assumptions.monthlyInvestmentContributionMinor,
    );
    investment = grownInvestment + investmentContribution;
    cash +=
      BigInt(assumptions.monthlyIncomeMinor) -
      BigInt(assumptions.monthlyFixedExpenseMinor) -
      BigInt(assumptions.monthlyVariableExpenseMinor) -
      BigInt(assumptions.monthlyExtraordinaryExpenseMinor) -
      investmentContribution -
      BigInt(assumptions.monthlyDebtPaymentMinor);
    debt -= BigInt(assumptions.monthlyDebtPrincipalMinor);
    if (debt < 0n) debt = 0n;
    contributed += investmentContribution;

    const nominalTotal = safeNumber(cash + investment - debt);
    const inflationFactor = (1 + monthlyInflation) ** month;
    const realTotal = Math.round(nominalTotal / inflationFactor);
    series.push({
      month,
      cashMinor: safeNumber(cash),
      investmentValueMinor: safeNumber(investment),
      debtMinor: safeNumber(debt),
      contributedMinor: safeNumber(contributed),
      nominalNetWorthMinor: nominalTotal,
      ...(annualInflationBasisPoints > 0
        ? { realNetWorthMinor: safeNumber(BigInt(realTotal)) }
        : {}),
    });
  }

  const final = series.at(-1);
  return {
    horizonMonths,
    assumptions: {
      ...assumptions,
      annualReturnBasisPoints,
      annualInflationBasisPoints,
      returnMethod: 'effective_annual_to_equivalent_monthly',
      contributionTiming: 'end_of_month',
      costs: 'No unprovided fees, taxes, or inflation adjustments are assumed.',
    },
    final,
    contributedMinor: final.contributedMinor,
    investmentResultMinor: safeAdd(
      final.investmentValueMinor,
      -final.contributedMinor,
    ),
    series,
    warning:
      'Illustrative scenario only; assumptions are user-supplied and outcomes are not guaranteed.',
  };
};

const csvCell = (value) => {
  let text = value === null || value === undefined ? '' : String(value);
  if (typeof value !== 'number' && /^[\s]*[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  return `"${text.replaceAll('"', '""')}"`;
};

export const serializeAnalyticsCsv = (headers, rows) =>
  [
    headers.map(csvCell).join(','),
    ...rows.map((row) => headers.map((header) => csvCell(row[header])).join(',')),
  ].join('\r\n');

export const makeAnalyticsKpi = ({
  id,
  name,
  definition,
  period,
  unit,
  value,
  source,
  asOf,
  status = value === 0 ? 'zero' : 'available',
  warnings = [],
}) => ({
  id,
  name,
  definition,
  period,
  unit,
  value,
  source,
  asOf,
  status,
  warnings,
});
