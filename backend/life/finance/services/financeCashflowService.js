import { calculateMonthlyCashflow } from '../domain/cashflow.js';
import { financePlanningRepository } from '../repositories/financePlanningRepository.js';
import { financeTransactionRepository } from '../repositories/financeTransactionRepository.js';
import { financeError } from '../financeErrors.js';
import { requestContext } from './serviceHelpers.js';
import {
  requirePlanningDate,
  requirePlanningMonth,
} from './financePlanningHelpers.js';

const loadTransactions = async (tenantId, from, to) => {
  const cursor = financeTransactionRepository.findLedgerActivityByTenant(
    tenantId,
    { from, to },
  );
  const transactions = [];
  try {
    for await (const transaction of cursor) transactions.push(transaction);
  } finally {
    await cursor.close();
  }
  return transactions;
};

export const financeCashflowService = {
  async get(req) {
    const { tenantId } = requestContext(req);
    const period = requirePlanningMonth(
      req.query?.month ?? new Date().toISOString().slice(0, 7),
    );
    const asOf = req.query?.asOf
      ? requirePlanningDate(req.query.asOf, 'asOf')
      : new Date().toISOString().slice(0, 10);
    const throughDate =
      asOf < period.start
        ? null
        : asOf < period.end
          ? asOf
          : period.end;
    const [transactions, plans] = await Promise.all([
      throughDate
        ? loadTransactions(tenantId, period.start, throughDate)
        : Promise.resolve([]),
      financePlanningRepository.listRecurringPlans(tenantId, {
        includeArchived: true,
      }),
    ]);
    const occurrences =
      await financePlanningRepository.listRecurringOccurrences(
        tenantId,
        plans.map(({ _id }) => _id),
        period.start,
        period.end,
      );
    try {
      return {
        month: period.month,
        asOf,
        currencies: calculateMonthlyCashflow({
          month: period.month,
          asOf,
          transactions,
          plans,
          occurrences,
        }),
        definitions: {
          expenses:
            'Booked classified expenses, including fee-only transfer cash flow; reversals reduce the original category total.',
          transfers:
            'Internal transfer principal is reported separately from consumption; values remain grouped by currency.',
          forecast:
            'Recurring occurrences are projections only. No forecast creates a ledger entry.',
          savings:
            'Savings-goal contributions are virtual allocations and do not change account balances.',
          unclassified:
            'Booked bank-sync movements without a confirmed income or expense classification are excluded from spending totals.',
        },
      };
    } catch (error) {
      if (error instanceof RangeError) {
        throw financeError(422, 'FINANCE_TOTAL_OUT_OF_RANGE');
      }
      throw error;
    }
  },
};
