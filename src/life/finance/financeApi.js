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
};
