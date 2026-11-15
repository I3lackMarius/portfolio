import { FINANCE_DEFAULT_CATEGORIES } from '../domain/categories.js';
import { financeAccountRepository } from '../repositories/financeAccountRepository.js';
import { financeCategoryRepository } from '../repositories/financeCategoryRepository.js';
import { financeTransactionRepository } from '../repositories/financeTransactionRepository.js';
import {
  financeError,
} from '../financeErrors.js';
import {
  requestContext,
  requireDateOnly,
} from './serviceHelpers.js';
import { serializeTransaction } from './financeTransactionService.js';

const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);
const MIN_SAFE_BIGINT = BigInt(Number.MIN_SAFE_INTEGER);

const toSafeMinorUnits = (value) => {
  if (value > MAX_SAFE_BIGINT || value < MIN_SAFE_BIGINT) {
    throw financeError(422, 'FINANCE_TOTAL_OUT_OF_RANGE');
  }
  return Number(value);
};

const startOfMonth = (dateKey) => `${dateKey.slice(0, 7)}-01`;

const addSafeBigInt = (current, value) => {
  const result = current + BigInt(value);
  if (result > MAX_SAFE_BIGINT || result < MIN_SAFE_BIGINT) {
    throw financeError(422, 'FINANCE_TOTAL_OUT_OF_RANGE');
  }
  return result;
};

const calculateAccountBalance = async (tenantId, account, asOf) => {
  if (account.openingBalanceMinor === undefined) {
    return { status: 'unavailable', reason: 'opening_balance_required' };
  }
  if (account.openingDate > asOf) {
    return { status: 'unavailable', reason: 'before_opening_date' };
  }

  let total = BigInt(account.openingBalanceMinor);
  const cursor = financeTransactionRepository.findBookedForAccountAfter(
    tenantId,
    account._id,
    account.openingDate,
    asOf,
  );
  try {
    for await (const transaction of cursor) {
      total = addSafeBigInt(total, transaction.amountMinor);
    }
  } finally {
    await cursor.close();
  }
  return {
    status: 'available',
    amountMinor: toSafeMinorUnits(total),
  };
};

export const financeSummaryService = {
  async get(req, { includeArchivedAccounts = false } = {}) {
    const { tenantId } = requestContext(req);
    const asOf = req.query?.asOf
      ? requireDateOnly(req.query.asOf, 'asOf')
      : new Date().toISOString().slice(0, 10);
    const from = startOfMonth(asOf);
    const accounts = await financeAccountRepository.listByTenant(tenantId, {
      includeArchived: includeArchivedAccounts,
    });
    const balances = await Promise.all(
      accounts.map(async (account) => ({
        accountId: String(account._id),
        accountName: account.name,
        type: account.type,
        currency: account.currency,
        status: account.status,
        ...(account.archivedAt
          ? { archivedAt: account.archivedAt.toISOString() }
          : {}),
        ...(account.maskedReference
          ? { maskedReference: account.maskedReference }
          : {}),
        balance: await calculateAccountBalance(tenantId, account, asOf),
      })),
    );

    const balancesByCurrency = new Map();
    for (const balance of balances) {
      const current =
        balancesByCurrency.get(balance.currency) ?? {
          amount: 0n,
          availableAccounts: 0,
          unavailableAccounts: 0,
        };
      if (balance.balance.status === 'available') {
        current.amount = addSafeBigInt(
          current.amount,
          balance.balance.amountMinor,
        );
        current.availableAccounts += 1;
      } else {
        current.unavailableAccounts += 1;
      }
      balancesByCurrency.set(balance.currency, current);
    }

    const cashflowByCurrency = new Map();
    const categories = new Map(
      FINANCE_DEFAULT_CATEGORIES.map((category) => [
        category.id,
        { name: category.name, kind: category.kind, system: true },
      ]),
    );
    const customCategories =
      await financeCategoryRepository.listByTenant(tenantId, {
        includeArchived: true,
      });
    for (const category of customCategories) {
      categories.set(String(category._id), {
        name: category.name,
        kind: category.kind,
        system: false,
        status: category.status,
      });
    }

    const cursor = financeTransactionRepository.findCashflowByTenant(
      tenantId,
      { from, to: asOf },
    );
    try {
      for await (const transaction of cursor) {
        let current = cashflowByCurrency.get(transaction.currency);
        if (!current) {
          current = {
            income: 0n,
            expense: 0n,
            categories: new Map(),
          };
          cashflowByCurrency.set(transaction.currency, current);
        }
        if (transaction.cashflowKind === 'income') {
          current.income = addSafeBigInt(
            current.income,
            transaction.cashflowMinor,
          );
        } else {
          current.expense = addSafeBigInt(
            current.expense,
            transaction.cashflowMinor,
          );
          const categoryId = transaction.categoryId ?? 'system:other-expense';
          const categoryTotal = current.categories.get(categoryId) ?? 0n;
          current.categories.set(
            categoryId,
            addSafeBigInt(categoryTotal, transaction.cashflowMinor),
          );
        }
      }
    } finally {
      await cursor.close();
    }

    const cashflow = [...cashflowByCurrency.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([currency, totals]) => ({
        currency,
        incomeMinor: toSafeMinorUnits(totals.income),
        expenseMinor: toSafeMinorUnits(totals.expense),
        netMinor: toSafeMinorUnits(totals.income - totals.expense),
        categories: [...totals.categories.entries()]
          .map(([categoryId, amount]) => ({
            categoryId,
            name:
              categories.get(categoryId)?.name ??
              (categoryId.startsWith('system:')
                ? 'Other expense'
                : 'Archived category'),
            amountMinor: toSafeMinorUnits(amount),
          }))
          .sort((left, right) => right.amountMinor - left.amountMinor),
      }));

    const latest = await financeTransactionRepository.findLatestByTenant(
      tenantId,
      6,
    );
    const latestTransactions = latest.map((transaction) => ({
      ...serializeTransaction(transaction),
      accountName:
        accounts.find(
          (account) => String(account._id) === String(transaction.accountId),
        )?.name ?? 'Archived account',
      ...(transaction.categoryId
        ? {
            categoryName:
              categories.get(transaction.categoryId)?.name ??
              'Archived category',
          }
        : {}),
    }));

    return {
      asOf,
      period: { from, to: asOf },
      accounts: balances,
      balancesByCurrency: [...balancesByCurrency.entries()]
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([currency, value]) => ({
          currency,
          ...(value.availableAccounts > 0
            ? { amountMinor: toSafeMinorUnits(value.amount) }
            : {}),
          status:
            value.availableAccounts > 0 && value.unavailableAccounts > 0
              ? 'partial'
              : value.availableAccounts > 0
                ? 'available'
                : 'unavailable',
          availableAccounts: value.availableAccounts,
          unavailableAccounts: value.unavailableAccounts,
        })),
      cashflow,
      latestTransactions,
    };
  },
};
