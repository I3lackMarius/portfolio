import { api } from "../../services/api.js";

const tenantConfig = (tenantId, signal) => ({
  params: { tenantId },
  ...(signal ? { signal } : {}),
});

const idempotencyConfig = (tenantId, idempotencyKey) => ({
  params: { tenantId },
  headers: { "Idempotency-Key": idempotencyKey },
});

export const financeApi = {
  async load(tenantId, { asOf, signal }) {
    const config = tenantConfig(tenantId, signal);
    const [summary, accounts, categories, transactions] = await Promise.all([
      api.get("/life/v1/finance/summary", {
        ...config,
        params: { tenantId, asOf },
      }),
      api.get("/life/v1/finance/accounts", {
        ...config,
        params: { tenantId, includeArchived: true },
      }),
      api.get("/life/v1/finance/categories", config),
      api.get("/life/v1/finance/transactions", config),
    ]);
    return {
      summary: summary.data,
      accounts: accounts.data,
      categories: categories.data.categories,
      transactions: transactions.data.transactions,
      nextCursor: transactions.data.nextCursor,
    };
  },

  async loadBalanceSheet(
    tenantId,
    { asOf, reportingCurrency, signal },
  ) {
    const config = tenantConfig(tenantId, signal);
    const params = { tenantId, asOf, includeArchived: true };
    const [netWorth, assets, liabilities, transactions, fxRates] = await Promise.all([
      api.get("/life/v1/finance/net-worth", {
        ...config,
        params: { tenantId, asOf, reportingCurrency },
      }),
      api.get("/life/v1/finance/assets", { ...config, params }),
      api.get("/life/v1/finance/liabilities", { ...config, params }),
      api.get("/life/v1/finance/transactions", {
        ...config,
        params: { tenantId, limit: 100 },
      }),
      api.get("/life/v1/finance/fx-rates", {
        ...config,
        params: { tenantId, asOf },
      }),
    ]);
    return {
      netWorth: netWorth.data,
      assets: assets.data.assets,
      liabilities: liabilities.data.liabilities,
      transactions: transactions.data.transactions,
      nextTransactionCursor: transactions.data.nextCursor,
      fxRates: fxRates.data.rates,
    };
  },

  createMortgagePayment(tenantId, liabilityId, payload, idempotencyKey) {
    return api
      .post(
        `/life/v1/finance/liabilities/${liabilityId}/mortgage-payments`,
        payload,
        idempotencyConfig(tenantId, idempotencyKey),
      )
      .then(({ data }) => data);
  },

  createFxRate(tenantId, payload, idempotencyKey) {
    return api
      .post(
        "/life/v1/finance/fx-rates",
        payload,
        idempotencyConfig(tenantId, idempotencyKey),
      )
      .then(({ data }) => data);
  },

  loadInvestments(tenantId, { asOf, signal }) {
    return api
      .get("/life/v1/finance/investments", {
        ...tenantConfig(tenantId, signal),
        params: { tenantId, asOf, includeArchived: true },
      })
      .then(({ data }) => data);
  },

  listAccounts(tenantId, { signal } = {}) {
    return api
      .get("/life/v1/finance/accounts", {
        ...tenantConfig(tenantId, signal),
        params: { tenantId, includeArchived: true },
      })
      .then(({ data }) => data);
  },

  getAnalyticsSummary(tenantId, { period, from, to, asOf, signal }) {
    return api
      .get("/life/v1/finance/analytics/summary", {
        ...tenantConfig(tenantId, signal),
        params: { tenantId, period, from, to, asOf },
      })
      .then(({ data }) => data);
  },

  getAnalyticsInsights(tenantId, { period, from, to, asOf, signal }) {
    return api
      .get("/life/v1/finance/analytics/insights", {
        ...tenantConfig(tenantId, signal),
        params: { tenantId, period, from, to, asOf },
      })
      .then(({ data }) => data);
  },

  getAnalyticsReports(tenantId, { type, month, year, asOf, signal }) {
    return api
      .get("/life/v1/finance/analytics/reports", {
        ...tenantConfig(tenantId, signal),
        params: { tenantId, type, month, year, asOf },
      })
      .then(({ data }) => data);
  },

  exportAnalyticsReport(tenantId, { type, month, year, asOf, signal }) {
    return api.get("/life/v1/finance/analytics/reports/export", {
      ...tenantConfig(tenantId, signal),
      params: { tenantId, type, month, year, asOf },
      responseType: "blob",
    });
  },

  createAnalyticsForecast(tenantId, payload) {
    return api
      .post("/life/v1/finance/analytics/forecast", payload, {
        params: { tenantId },
      })
      .then(({ data }) => data);
  },

  createAnalyticsScenarios(tenantId, payload) {
    return api
      .post("/life/v1/finance/analytics/scenarios", payload, {
        params: { tenantId },
      })
      .then(({ data }) => data);
  },

  listInvestmentOperations(tenantId, portfolioId, { signal } = {}) {
    return api
      .get(`/life/v1/finance/investments/${portfolioId}/operations`, {
        ...tenantConfig(tenantId, signal),
        params: { tenantId },
      })
      .then(({ data }) => data);
  },

  listInvestmentUnlinkedMovements(tenantId, portfolioId, { signal } = {}) {
    return api
      .get(
        `/life/v1/finance/investments/${portfolioId}/unlinked-movements`,
        {
          ...tenantConfig(tenantId, signal),
          params: { tenantId },
        },
      )
      .then(({ data }) => data);
  },

  createInvestmentPortfolio(tenantId, payload, idempotencyKey) {
    return api
      .post(
        "/life/v1/finance/investments",
        payload,
        idempotencyConfig(tenantId, idempotencyKey),
      )
      .then(({ data }) => data);
  },

  updateInvestmentPortfolio(tenantId, portfolioId, payload) {
    return api
      .patch(`/life/v1/finance/investments/${portfolioId}`, payload, {
        params: { tenantId },
      })
      .then(({ data }) => data);
  },

  createInvestmentOperation(
    tenantId,
    portfolioId,
    payload,
    idempotencyKey,
  ) {
    return api
      .post(
        `/life/v1/finance/investments/${portfolioId}/operations`,
        payload,
        idempotencyConfig(tenantId, idempotencyKey),
      )
      .then(({ data }) => data);
  },

  correctInvestmentOperation(
    tenantId,
    portfolioId,
    operationId,
    payload,
    idempotencyKey,
  ) {
    return api
      .post(
        `/life/v1/finance/investments/${portfolioId}/operations/${operationId}/correct`,
        payload,
        idempotencyConfig(tenantId, idempotencyKey),
      )
      .then(({ data }) => data);
  },

  getInvestmentContributionPlan(tenantId, portfolioId, { asOf, signal } = {}) {
    return api
      .get(
        `/life/v1/finance/investments/${portfolioId}/contribution-plan`,
        {
          ...tenantConfig(tenantId, signal),
          params: { tenantId, ...(asOf ? { asOf } : {}) },
        },
      )
      .then(({ data }) => data);
  },

  saveInvestmentContributionPlan(tenantId, portfolioId, payload) {
    return api
      .put(
        `/life/v1/finance/investments/${portfolioId}/contribution-plan`,
        payload,
        { params: { tenantId } },
      )
      .then(({ data }) => data);
  },

  addInvestmentValuation(
    tenantId,
    portfolioId,
    payload,
    idempotencyKey,
  ) {
    return api
      .post(
        `/life/v1/finance/investments/${portfolioId}/valuations`,
        payload,
        idempotencyConfig(tenantId, idempotencyKey),
      )
      .then(({ data }) => data);
  },

  createAsset(tenantId, payload, idempotencyKey) {
    return api
      .post(
        "/life/v1/finance/assets",
        payload,
        idempotencyConfig(tenantId, idempotencyKey),
      )
      .then(({ data }) => data);
  },

  updateAsset(tenantId, assetId, payload) {
    return api
      .patch(`/life/v1/finance/assets/${assetId}`, payload, {
        params: { tenantId },
      })
      .then(({ data }) => data);
  },

  addAssetValuation(tenantId, assetId, payload, idempotencyKey) {
    return api
      .post(
        `/life/v1/finance/assets/${assetId}/valuations`,
        payload,
        idempotencyConfig(tenantId, idempotencyKey),
      )
      .then(({ data }) => data);
  },

  createLiability(tenantId, payload, idempotencyKey) {
    return api
      .post(
        "/life/v1/finance/liabilities",
        payload,
        idempotencyConfig(tenantId, idempotencyKey),
      )
      .then(({ data }) => data);
  },

  updateLiability(tenantId, liabilityId, payload) {
    return api
      .patch(`/life/v1/finance/liabilities/${liabilityId}`, payload, {
        params: { tenantId },
      })
      .then(({ data }) => data);
  },

  addLiabilityValuation(tenantId, liabilityId, payload, idempotencyKey) {
    return api
      .post(
        `/life/v1/finance/liabilities/${liabilityId}/valuations`,
        payload,
        idempotencyConfig(tenantId, idempotencyKey),
      )
      .then(({ data }) => data);
  },

  async loadMoreTransactions(tenantId, cursor, signal) {
    const response = await api.get("/life/v1/finance/transactions", {
      ...tenantConfig(tenantId, signal),
      params: { tenantId, cursor },
    });
    return response.data;
  },

  createAccount(tenantId, payload, idempotencyKey) {
    return api
      .post(
        "/life/v1/finance/accounts",
        payload,
        idempotencyConfig(tenantId, idempotencyKey),
      )
      .then(({ data }) => data);
  },

  updateAccount(tenantId, accountId, payload) {
    return api
      .patch(`/life/v1/finance/accounts/${accountId}`, payload, {
        params: { tenantId },
      })
      .then(({ data }) => data);
  },

  createCategory(tenantId, payload, idempotencyKey) {
    return api
      .post(
        "/life/v1/finance/categories",
        payload,
        idempotencyConfig(tenantId, idempotencyKey),
      )
      .then(({ data }) => data);
  },

  listCategoryRules(tenantId, signal) {
    return api
      .get("/life/v1/finance/category-rules", tenantConfig(tenantId, signal))
      .then(({ data }) => data);
  },

  createCategoryRule(tenantId, payload, idempotencyKey) {
    return api
      .post(
        "/life/v1/finance/category-rules",
        payload,
        idempotencyConfig(tenantId, idempotencyKey),
      )
      .then(({ data }) => data);
  },

  updateCategoryRule(tenantId, ruleId, payload) {
    return api
      .patch(`/life/v1/finance/category-rules/${ruleId}`, payload, {
        params: { tenantId },
      })
      .then(({ data }) => data);
  },

  previewCategoryRules(tenantId, payload) {
    return api
      .post(
        "/life/v1/finance/category-rules/retroactive/preview",
        payload,
        { params: { tenantId } },
      )
      .then(({ data }) => data);
  },

  confirmCategoryRules(tenantId, previewId, idempotencyKey) {
    return api
      .post(
        "/life/v1/finance/category-rules/retroactive/confirm",
        { previewId },
        idempotencyConfig(tenantId, idempotencyKey),
      )
      .then(({ data }) => data);
  },

  createTransaction(tenantId, payload, idempotencyKey) {
    return api
      .post(
        "/life/v1/finance/transactions",
        payload,
        idempotencyConfig(tenantId, idempotencyKey),
      )
      .then(({ data }) => data);
  },

  reverseTransaction(tenantId, transactionId, payload, idempotencyKey) {
    return api
      .post(
        `/life/v1/finance/transactions/${transactionId}/reverse`,
        payload,
        idempotencyConfig(tenantId, idempotencyKey),
      )
      .then(({ data }) => data);
  },

  correctTransaction(tenantId, transactionId, payload, idempotencyKey) {
    return api
      .post(
        `/life/v1/finance/transactions/${transactionId}/correct`,
        payload,
        idempotencyConfig(tenantId, idempotencyKey),
      )
      .then(({ data }) => data);
  },

  createTransfer(tenantId, payload, idempotencyKey) {
    return api
      .post(
        "/life/v1/finance/transfers",
        payload,
        idempotencyConfig(tenantId, idempotencyKey),
      )
      .then(({ data }) => data);
  },

  reverseTransfer(tenantId, transferId, payload, idempotencyKey) {
    return api
      .post(
        `/life/v1/finance/transfers/${transferId}/reverse`,
        payload,
        idempotencyConfig(tenantId, idempotencyKey),
      )
      .then(({ data }) => data);
  },

  listImports(tenantId, signal) {
    return api
      .get("/life/v1/finance/imports", tenantConfig(tenantId, signal))
      .then(({ data }) => data);
  },

  uploadImport(tenantId, formData) {
    return api
      .post("/life/v1/finance/imports", formData, {
        params: { tenantId },
        headers: { "Content-Type": undefined },
      })
      .then(({ data }) => data);
  },

  loadImportBatch(tenantId, batchId, { limit = 100, offset = 0, signal } = {}) {
    return api
      .get(`/life/v1/finance/imports/${batchId}`, {
        ...tenantConfig(tenantId, signal),
        params: { tenantId, limit, offset },
      })
      .then(({ data }) => data);
  },

  previewImport(tenantId, batchId, payload) {
    return api
      .post(`/life/v1/finance/imports/${batchId}/preview`, payload, {
        params: { tenantId },
      })
      .then(({ data }) => data);
  },

  decideImportRows(tenantId, batchId, payload) {
    return api
      .put(`/life/v1/finance/imports/${batchId}/decisions`, payload, {
        params: { tenantId },
      })
      .then(({ data }) => data);
  },

  confirmImportRows(tenantId, batchId, payload) {
    return api
      .post(`/life/v1/finance/imports/${batchId}/confirm`, payload, {
        params: { tenantId },
      })
      .then(({ data }) => data);
  },

  cancelImport(tenantId, batchId) {
    return api
      .delete(`/life/v1/finance/imports/${batchId}`, {
        params: { tenantId },
      })
      .then(({ data }) => data);
  },

  listBudgets(tenantId, month, signal) {
    return api
      .get("/life/v1/finance/budgets", {
        ...tenantConfig(tenantId, signal),
        params: { tenantId, month },
      })
      .then(({ data }) => data);
  },

  createBudget(tenantId, payload, idempotencyKey) {
    return api
      .post(
        "/life/v1/finance/budgets",
        payload,
        idempotencyConfig(tenantId, idempotencyKey),
      )
      .then(({ data }) => data);
  },

  updateBudget(tenantId, budgetId, payload) {
    return api
      .patch(`/life/v1/finance/budgets/${budgetId}`, payload, {
        params: { tenantId },
      })
      .then(({ data }) => data);
  },

  copyBudget(tenantId, budgetId, period, idempotencyKey) {
    return api
      .post(
        `/life/v1/finance/budgets/${budgetId}/copy`,
        { period },
        idempotencyConfig(tenantId, idempotencyKey),
      )
      .then(({ data }) => data);
  },

  getCashflow(tenantId, month, signal) {
    return api
      .get("/life/v1/finance/cashflow", {
        ...tenantConfig(tenantId, signal),
        params: { tenantId, month },
      })
      .then(({ data }) => data);
  },

  listRecurring(tenantId, month, signal) {
    return api
      .get("/life/v1/finance/recurring", {
        ...tenantConfig(tenantId, signal),
        params: { tenantId, month },
      })
      .then(({ data }) => data);
  },

  createRecurring(tenantId, payload, idempotencyKey) {
    return api
      .post(
        "/life/v1/finance/recurring",
        payload,
        idempotencyConfig(tenantId, idempotencyKey),
      )
      .then(({ data }) => data);
  },

  updateRecurring(tenantId, planId, payload) {
    return api
      .patch(`/life/v1/finance/recurring/${planId}`, payload, {
        params: { tenantId },
      })
      .then(({ data }) => data);
  },

  recordRecurringOccurrence(
    tenantId,
    planId,
    occurrenceDate,
    transactionId,
    idempotencyKey,
  ) {
    return api
      .post(
        `/life/v1/finance/recurring/${planId}/occurrences/${occurrenceDate}/record`,
        { transactionId },
        idempotencyConfig(tenantId, idempotencyKey),
      )
      .then(({ data }) => data);
  },

  skipRecurringOccurrence(
    tenantId,
    planId,
    occurrenceDate,
    note,
    idempotencyKey,
  ) {
    return api
      .post(
        `/life/v1/finance/recurring/${planId}/occurrences/${occurrenceDate}/skip`,
        note ? { note } : {},
        idempotencyConfig(tenantId, idempotencyKey),
      )
      .then(({ data }) => data);
  },

  listSavingsGoals(tenantId, signal) {
    return api
      .get("/life/v1/finance/savings-goals", tenantConfig(tenantId, signal))
      .then(({ data }) => data);
  },

  createSavingsGoal(tenantId, payload, idempotencyKey) {
    return api
      .post(
        "/life/v1/finance/savings-goals",
        payload,
        idempotencyConfig(tenantId, idempotencyKey),
      )
      .then(({ data }) => data);
  },

  updateSavingsGoal(tenantId, goalId, payload) {
    return api
      .patch(`/life/v1/finance/savings-goals/${goalId}`, payload, {
        params: { tenantId },
      })
      .then(({ data }) => data);
  },

  addSavingsContribution(tenantId, goalId, payload, idempotencyKey) {
    return api
      .post(
        `/life/v1/finance/savings-goals/${goalId}/contributions`,
        payload,
        idempotencyConfig(tenantId, idempotencyKey),
      )
      .then(({ data }) => data);
  },
};
