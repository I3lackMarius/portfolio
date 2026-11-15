import { financeBalanceSheetRepository } from '../repositories/financeBalanceSheetRepository.js';
import { createFinanceBalanceSheetService } from './financeBalanceSheetServiceFactory.js';

export const financeAssetService = createFinanceBalanceSheetService({
  entityName: 'Asset',
  collectionName: 'assets',
  auditEntityType: 'asset',
  valuationAuditEntityType: 'assetValuation',
  recordField: 'assetId',
  amountField: 'valueMinor',
  amountInputField: 'value',
  kinds: ['property', 'vehicle', 'valuable', 'other'],
  allowZero: false,
  repository: financeBalanceSheetRepository,
});
