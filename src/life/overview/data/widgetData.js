export const WIDGET_DATA_STATUSES = Object.freeze([
  "loading",
  "ready",
  "empty",
  "unavailable",
  "error",
]);

const quotes = Object.freeze([
  "Small steps still move a life forward.",
  "Make room for what matters.",
  "Consistency can be quiet and still be powerful.",
  "Begin again with intention.",
  "Notice what is already working.",
]);

export const getDailyQuote = (dateKey) => {
  if (typeof dateKey !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
    throw new TypeError("Daily quote requires a YYYY-MM-DD date key");
  }
  const dayNumber = Number(dateKey.replaceAll("-", ""));
  return { text: quotes[dayNumber % quotes.length] };
};

export const getRuntimeOverviewData = (dateKey) => ({
  "daily-habits": {
    status: "unavailable",
    message: "Journal habits are not connected to a live data source yet.",
  },
  "finance-balance": {
    status: "unavailable",
    message: "No live Finance balance is available yet.",
  },
  "daily-goals": {
    status: "unavailable",
    message: "No live goal measurements are available yet.",
  },
  "latest-transactions": {
    status: "unavailable",
    message: "No live Finance transactions are available yet.",
  },
  "weekly-calendar": {
    status: "unavailable",
    message: "No live Productivity schedule is available yet.",
  },
  activity: {
    status: "unavailable",
    message: "No live activity series is available yet.",
  },
  "daily-quote": {
    status: "ready",
    ...getDailyQuote(dateKey),
  },
});

export const getFinanceOverviewData = (summary, locale = "it-IT") => {
  if (
    !summary ||
    !Array.isArray(summary.balancesByCurrency) ||
    !Array.isArray(summary.latestTransactions)
  ) {
    throw new TypeError("Finance summary must contain balances and transactions");
  }

  const balances = summary.balancesByCurrency.map((balance) => {
    if (
      typeof balance.currency !== "string" ||
      !/^[A-Z]{3}$/.test(balance.currency) ||
      !["available", "partial", "unavailable"].includes(balance.status) ||
      (balance.amountMinor !== undefined &&
        !Number.isSafeInteger(balance.amountMinor))
    ) {
      throw new TypeError("Finance summary contains an invalid currency balance");
    }
    return {
      currency: balance.currency,
      status: balance.status,
      ...(balance.amountMinor !== undefined
        ? { amountMinor: balance.amountMinor }
        : {}),
      availableAccounts: balance.availableAccounts,
      unavailableAccounts: balance.unavailableAccounts,
    };
  });

  const transactions = summary.latestTransactions.map((transaction) => {
    if (
      typeof transaction.id !== "string" ||
      typeof transaction.description !== "string" ||
      !Number.isSafeInteger(transaction.amountMinor) ||
      typeof transaction.currency !== "string" ||
      !/^[A-Z]{3}$/.test(transaction.currency) ||
      typeof transaction.bookingDate !== "string" ||
      ![null, "income", "expense"].includes(transaction.cashflowKind) ||
      !Number.isSafeInteger(transaction.cashflowMinor) ||
      (!transaction.cashflowKind && !transaction.transferRole)
    ) {
      throw new TypeError("Finance summary contains an invalid transaction");
    }
    const direction = transaction.cashflowKind
      ? transaction.cashflowMinor >= 0
        ? transaction.cashflowKind
        : transaction.cashflowKind === "income"
          ? "expense"
          : "income"
      : "transfer";
    return {
      id: transaction.id,
      description: transaction.description,
      amountMinor: transaction.amountMinor,
      currency: transaction.currency,
      direction,
      date: transaction.bookingDate,
      category:
        transaction.categoryName ||
        (transaction.transferRole ? "Transfer" : transaction.accountName),
    };
  });

  return {
    "finance-balance": {
      status: balances.length ? "ready" : "empty",
      message: balances.length ? undefined : "No Finance accounts are available.",
      balances,
      locale,
    },
    "latest-transactions": {
      status: transactions.length ? "ready" : "empty",
      message: transactions.length
        ? undefined
        : "No Finance transactions are available.",
      transactions,
      locale,
    },
  };
};

export const getGoalProgress = (value, target) => {
  if (
    !Number.isFinite(value) ||
    !Number.isFinite(target) ||
    target <= 0
  ) {
    return null;
  }
  return Math.min(100, Math.max(0, (value / target) * 100));
};
