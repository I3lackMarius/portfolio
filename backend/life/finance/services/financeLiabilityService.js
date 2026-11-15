import { financeBalanceSheetRepository } from '../repositories/financeBalanceSheetRepository.js';
import { createFinanceBalanceSheetService } from './financeBalanceSheetServiceFactory.js';

export const financeLiabilityService = createFinanceBalanceSheetService({
  entityName: 'Liability',
  collectionName: 'liabilities',
  auditEntityType: 'liability',
  valuationAuditEntityType: 'liabilityValuation',
  recordField: 'liabilityId',
  amountField: 'balanceMinor',
  amountInputField: 'balance',
  kinds: ['mortgage', 'loan', 'credit_card', 'other'],
  allowZero: true,
  repository: financeBalanceSheetRepository,
});
