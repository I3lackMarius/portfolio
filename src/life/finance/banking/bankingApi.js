import { api } from "../../../services/api.js";

const tenantConfig = (tenantId, signal) => ({
  params: { tenantId },
  ...(signal ? { signal } : {}),
});

const idempotencyConfig = (tenantId, idempotencyKey) => ({
  params: { tenantId },
  headers: { "Idempotency-Key": idempotencyKey },
});

const bankingPath = "/life/v1/finance/banking";

export const bankingApi = {
  getConfiguration(tenantId, signal) {
    return api
      .get(`${bankingPath}/configuration`, tenantConfig(tenantId, signal))
      .then(({ data }) => data);
  },

  listAspsps(tenantId, { country, psuType, signal }) {
    return api
      .get(`${bankingPath}/aspsps`, {
        ...tenantConfig(tenantId, signal),
        params: { tenantId, country, psuType },
      })
      .then(({ data }) => data);
  },

  startAuthorization(tenantId, payload) {
    return api
      .post(`${bankingPath}/authorizations`, payload, {
        params: { tenantId },
      })
      .then(({ data }) => data);
  },

  processCallback(query, signal) {
    return api
      .post(`${bankingPath}/callback`, query, signal ? { signal } : {})
      .then(({ data }) => data);
  },

  listConnections(tenantId, signal) {
    return api
      .get(`${bankingPath}/connections`, tenantConfig(tenantId, signal))
      .then(({ data }) => data);
  },

  getConnection(tenantId, connectionId, signal) {
    return api
      .get(`${bankingPath}/connections/${connectionId}`, {
        ...tenantConfig(tenantId, signal),
      })
      .then(({ data }) => data);
  },

  getConsentStatus(tenantId, connectionId, signal) {
    return api
      .get(`${bankingPath}/connections/${connectionId}/consent`, {
        ...tenantConfig(tenantId, signal),
      })
      .then(({ data }) => data);
  },

  linkAccount(tenantId, connectionId, accountLinkId, financeAccountId) {
    return api
      .put(
        `${bankingPath}/connections/${connectionId}/accounts/${accountLinkId}`,
        { financeAccountId },
        { params: { tenantId } },
      )
      .then(({ data }) => data);
  },

  setAccountExcluded(tenantId, connectionId, accountLinkId, excluded) {
    return api
      .put(
        `${bankingPath}/connections/${connectionId}/accounts/${accountLinkId}/exclusion`,
        { excluded },
        { params: { tenantId } },
      )
      .then(({ data }) => data);
  },

  unlinkAccount(tenantId, connectionId, accountLinkId) {
    return api
      .delete(
        `${bankingPath}/connections/${connectionId}/accounts/${accountLinkId}`,
        { params: { tenantId } },
      )
      .then(({ data }) => data);
  },

  revokeConnection(tenantId, connectionId) {
    return api
      .delete(`${bankingPath}/connections/${connectionId}`, {
        params: { tenantId },
      })
      .then(({ data }) => data);
  },

  synchronizeAccount(tenantId, connectionId, accountLinkId, payload, key) {
    return api
      .post(
        `${bankingPath}/connections/${connectionId}/accounts/${accountLinkId}/sync`,
        payload,
        idempotencyConfig(tenantId, key),
      )
      .then(({ data }) => data);
  },

  listSyncRuns(tenantId, connectionId, accountLinkId, signal) {
    return api
      .get(
        `${bankingPath}/connections/${connectionId}/accounts/${accountLinkId}/sync-runs`,
        { ...tenantConfig(tenantId, signal), params: { tenantId, limit: 10 } },
      )
      .then(({ data }) => data.items);
  },

  listReviewCandidates(tenantId, connectionId, signal) {
    return api
      .get(`${bankingPath}/review-candidates`, {
        ...tenantConfig(tenantId, signal),
        params: { tenantId, connectionId, limit: 100 },
      })
      .then(({ data }) => data.items);
  },

  decideReviewCandidate(tenantId, candidateId, decision, candidateTransactionId) {
    return api
      .post(
        `${bankingPath}/review-candidates/${candidateId}/decision`,
        {
          decision,
          ...(candidateTransactionId ? { candidateTransactionId } : {}),
        },
        { params: { tenantId } },
      )
      .then(({ data }) => data);
  },

  getAccountBalances(tenantId, financeAccountId, signal) {
    return api
      .get(`${bankingPath}/accounts/${financeAccountId}/balances`, {
        ...tenantConfig(tenantId, signal),
      })
      .then(({ data }) => data);
  },
};
