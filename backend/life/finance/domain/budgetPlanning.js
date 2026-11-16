import { assertDateOnly } from './dateOnly.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);

const toDate = (dateOnly) =>
  new Date(`${assertDateOnly(dateOnly)}T00:00:00.000Z`);

const toDateOnly = (date) => date.toISOString().slice(0, 10);

const toSafeMinorUnits = (value) => {
  if (value > MAX_SAFE_BIGINT || value < -MAX_SAFE_BIGINT) {
    throw new RangeError('Finance total exceeds the safe integer range');
  }
  return Number(value);
};

const addSafeBigInt = (current, value) => {
  if (!Number.isSafeInteger(value)) {
    throw new TypeError('Cash-flow amount must be a safe integer');
  }
  const result = current + BigInt(value);
  if (result > MAX_SAFE_BIGINT || result < -MAX_SAFE_BIGINT) {
    throw new RangeError('Finance total exceeds the safe integer range');
  }
  return result;
};

export const parseFinanceMonth = (value) => {
  if (typeof value !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) {
    throw new TypeError('Month must use the YYYY-MM format');
  }
  const start = `${value}-01`;
  const [year, month] = value.split('-').map(Number);
  const endDate = new Date(Date.UTC(year, month, 0));
  return {
    month: value,
    start,
    end: toDateOnly(endDate),
    daysInMonth: endDate.getUTCDate(),
  };
};

const addMonthsAnchored = (anchorDate, monthOffset) => {
  const anchor = toDate(anchorDate);
  const year = anchor.getUTCFullYear();
  const month = anchor.getUTCMonth() + monthOffset;
  const targetYear = year + Math.floor(month / 12);
  const targetMonth = ((month % 12) + 12) % 12;
  const anchorDay = anchor.getUTCDate();
  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  return toDateOnly(
    new Date(Date.UTC(targetYear, targetMonth, Math.min(anchorDay, lastDay))),
  );
};

export const listRecurringDates = ({
  startDate,
  endDate,
  frequency,
  from,
  to,
  limit = 120,
}) => {
  assertDateOnly(startDate, 'startDate');
  if (endDate) assertDateOnly(endDate, 'endDate');
  assertDateOnly(from, 'from');
  assertDateOnly(to, 'to');
  if (from > to) throw new RangeError('from must not be after to');
  if (!['weekly', 'monthly', 'quarterly', 'yearly'].includes(frequency)) {
    throw new TypeError('Unsupported recurring frequency');
  }
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 1200) {
    throw new RangeError('Occurrence limit must be between 1 and 1200');
  }

  const stepMonths = {
    monthly: 1,
    quarterly: 3,
    yearly: 12,
  }[frequency];
  const occurrences = [];
  const start = toDate(startDate);
  const rangeStart = toDate(from);
  let index = 0;
  if (frequency === 'weekly') {
    index = Math.max(
      0,
      Math.floor((rangeStart.getTime() - start.getTime()) / (7 * DAY_MS)),
    );
  } else {
    const monthDifference =
      (rangeStart.getUTCFullYear() - start.getUTCFullYear()) * 12 +
      rangeStart.getUTCMonth() -
      start.getUTCMonth();
    index = Math.max(0, Math.floor(monthDifference / stepMonths));
  }
  for (let count = 0; count < limit; index += 1) {
    let occurrence;
    if (frequency === 'weekly') {
      occurrence = toDateOnly(
        new Date(start.getTime() + index * 7 * DAY_MS),
      );
    } else {
      occurrence = addMonthsAnchored(startDate, index * stepMonths);
    }

    if (endDate && occurrence > endDate) break;
    if (occurrence > to) break;
    if (occurrence >= from) {
      occurrences.push(occurrence);
      count += 1;
    }
  }
  return occurrences;
};

export const calculateBudgetUsageFromTotals = ({
  budget,
  asOf,
  spentMinor,
  categories,
}) => {
  const period = parseFinanceMonth(budget.period);
  assertDateOnly(asOf, 'asOf');
  const throughDate =
    asOf < period.start
        ? null
        : asOf < period.end
          ? asOf
          : period.end;
  if (!Number.isSafeInteger(spentMinor) || !Array.isArray(categories)) {
    throw new TypeError('Budget totals must be safe and category-grouped');
  }
  const spent = throughDate ? BigInt(spentMinor) : 0n;
  const spentByCategory = throughDate
    ? new Map(
        categories.map(({ categoryId, amountMinor }) => {
          if (!Number.isSafeInteger(amountMinor)) {
            throw new TypeError('Budget category total must be a safe integer');
          }
          return [categoryId, BigInt(amountMinor)];
        }),
      )
    : new Map();

  const planned = BigInt(budget.plannedMinor);
  const daysElapsed = throughDate
    ? Math.floor(
        (toDate(throughDate).getTime() - toDate(period.start).getTime()) /
          DAY_MS,
      ) + 1
    : 0;
  const daysRemaining = throughDate
    ? Math.floor(
        (toDate(period.end).getTime() - toDate(throughDate).getTime()) /
          DAY_MS,
      )
    : period.daysInMonth;
  const projected =
    daysElapsed > 0
      ? (spent * BigInt(period.daysInMonth) + BigInt(daysElapsed) / 2n) /
        BigInt(daysElapsed)
      : null;

  return {
    period: period.month,
    currency: budget.currency,
    plannedMinor: budget.plannedMinor,
    spentMinor: toSafeMinorUnits(spent),
    remainingMinor: toSafeMinorUnits(planned - spent),
    percentUsed:
      budget.plannedMinor === 0
        ? null
        : Number((spent * 10000n) / planned) / 100,
    overBudget: spent > planned,
    daysElapsed,
    daysRemaining,
    projection:
      projected === null
        ? { status: 'unavailable', reason: 'period_not_started' }
        : {
            status: 'available',
            projectedMinor: toSafeMinorUnits(projected),
          },
    categories: [...spentByCategory.entries()].map(
      ([categoryId, amountMinor]) => ({
        categoryId,
        spentMinor: toSafeMinorUnits(amountMinor),
      }),
    ),
  };
};

export const calculateBudgetUsage = ({
  budget,
  transactions,
  asOf,
}) => {
  const period = parseFinanceMonth(budget.period);
  assertDateOnly(asOf, 'asOf');
  if (!Array.isArray(transactions)) {
    throw new TypeError('Transactions must be an array');
  }
  const throughDate =
    asOf < period.start
    ? null
    : asOf < period.end
      ? asOf
      : period.end;
  const spentByCategory = new Map();
  let spent = 0n;

  if (throughDate) {
    for (const transaction of transactions) {
      if (
        transaction.status !== 'booked' &&
        transaction.status !== 'reversed'
      ) {
        continue;
      }
      if (
        transaction.cashflowKind !== 'expense' ||
        transaction.currency !== budget.currency ||
        transaction.bookingDate < period.start ||
        transaction.bookingDate > throughDate
      ) {
        continue;
      }
      const amount = transaction.cashflowMinor;
      spent = addSafeBigInt(spent, amount);
      if (transaction.categoryId) {
        const categoryTotal =
          spentByCategory.get(transaction.categoryId) ?? 0n;
        spentByCategory.set(
          transaction.categoryId,
          addSafeBigInt(categoryTotal, amount),
        );
      }
    }
  }

  return calculateBudgetUsageFromTotals({
    budget,
    asOf,
    spentMinor: toSafeMinorUnits(spent),
    categories: [...spentByCategory.entries()].map(
      ([categoryId, amountMinor]) => ({
        categoryId,
        amountMinor: toSafeMinorUnits(amountMinor),
      }),
    ),
  });
};
