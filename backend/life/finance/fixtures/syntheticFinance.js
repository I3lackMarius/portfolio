export const syntheticFinanceAccounts = Object.freeze([
  Object.freeze({
    id: 'account-synthetic-eur-001',
    tenantId: 'tenant-synthetic-001',
    name: 'Synthetic everyday account',
    type: 'checking',
    currency: 'EUR',
    status: 'active',
    origin: 'manual',
  }),
  Object.freeze({
    id: 'account-synthetic-usd-001',
    tenantId: 'tenant-synthetic-001',
    name: 'Synthetic USD account',
    type: 'savings',
    currency: 'USD',
    status: 'active',
    origin: 'manual',
  }),
]);

export const syntheticFinanceTransactions = Object.freeze([
  Object.freeze({
    id: 'transaction-synthetic-001',
    tenantId: 'tenant-synthetic-001',
    accountId: 'account-synthetic-eur-001',
    amountMinor: -1250,
    currency: 'EUR',
    bookingDate: '2026-10-12',
    status: 'booked',
    description: 'Synthetic Example Market',
    origin: 'import',
    provider: 'synthetic-fixture',
    sourceReference: {
      importBatchId: 'batch-synthetic-001',
      importRowId: 'row-synthetic-001',
    },
  }),
  Object.freeze({
    id: 'transaction-synthetic-002',
    tenantId: 'tenant-synthetic-001',
    accountId: 'account-synthetic-eur-001',
    amountMinor: -1250,
    currency: 'EUR',
    bookingDate: '2026-10-12',
    status: 'booked',
    description: 'Synthetic Example Market',
    origin: 'bank_sync',
    provider: 'synthetic-fixture',
    sourceReference: { syncRunId: 'sync-synthetic-001' },
  }),
]);
