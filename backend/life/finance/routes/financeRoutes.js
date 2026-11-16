import express from 'express';
import multer from 'multer';
import { protect } from '../../../middleware/auth.js';
import { requireModuleEntitlement } from '../../middleware/tenantAuthorization.js';
import { financeError } from '../financeErrors.js';
import { createFinanceController } from '../controllers/financeController.js';
import { financeAccountService } from '../services/financeAccountService.js';
import { financeCategoryService } from '../services/financeCategoryService.js';
import { financeCategoryRuleService } from '../services/financeCategoryRuleService.js';
import { financeSummaryService } from '../services/financeSummaryService.js';
import { financeTransactionService } from '../services/financeTransactionService.js';
import { financeTransferService } from '../services/financeTransferService.js';
import { financeImportService } from '../services/financeImportService.js';
import { financeBankingService } from '../banking/financeBankingService.js';
import { financeBankSyncService } from '../banking/financeBankSyncService.js';
import { financeBudgetService } from '../services/financeBudgetService.js';
import { financeCashflowService } from '../services/financeCashflowService.js';
import { financeRecurringService } from '../services/financeRecurringService.js';
import { financeSavingsGoalService } from '../services/financeSavingsGoalService.js';
import { financeAssetService } from '../services/financeAssetService.js';
import { financeLiabilityService } from '../services/financeLiabilityService.js';
import { financeNetWorthService } from '../services/financeNetWorthService.js';
import { financeFxRateService } from '../services/financeFxRateService.js';
import { financeInvestmentService } from '../services/financeInvestmentService.js';
import { financeAnalyticsService } from '../analytics/financeAnalyticsService.js';
import { IMPORT_LIMITS } from '../import/limits.js';

const router = express.Router();
const controller = createFinanceController({
  accountService: financeAccountService,
  categoryService: financeCategoryService,
  categoryRuleService: financeCategoryRuleService,
  transactionService: financeTransactionService,
  transferService: financeTransferService,
  summaryService: financeSummaryService,
  importService: financeImportService,
  bankingService: financeBankingService,
  bankSyncService: financeBankSyncService,
  budgetService: financeBudgetService,
  cashflowService: financeCashflowService,
  recurringService: financeRecurringService,
  savingsGoalService: financeSavingsGoalService,
  assetService: financeAssetService,
  liabilityService: financeLiabilityService,
  fxRateService: financeFxRateService,
  netWorthService: financeNetWorthService,
  investmentService: financeInvestmentService,
  analyticsService: financeAnalyticsService,
});

router.get('/banking/callback', protect, controller.bankingCallback);
router.post('/banking/callback', protect, controller.bankingCallback);
router.use(protect, requireModuleEntitlement('finance'));

const uploadImportFile = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: IMPORT_LIMITS.maxFileBytes,
    files: 1,
    fields: 2,
    fieldSize: 128,
    parts: 3,
  },
}).single('file');

const parseImportUpload = (req, res, next) => {
  uploadImportFile(req, res, (error) => {
    if (!error) return next();
    if (error.code === 'LIMIT_FILE_SIZE') {
      return next(financeError(413, 'FINANCE_IMPORT_FILE_TOO_LARGE'));
    }
    if (error instanceof multer.MulterError) {
      return next(financeError(400, 'FINANCE_IMPORT_UPLOAD_INVALID'));
    }
    return next(error);
  });
};

router.get('/summary', controller.summary);
router.get('/net-worth', controller.netWorth);
router.get('/analytics/summary', controller.analyticsSummary);
router.get('/analytics/cashflow', controller.analyticsCashflow);
router.get('/analytics/expenses', controller.analyticsExpenses);
router.get('/analytics/trends', controller.analyticsTrends);
router.get('/analytics/net-worth', controller.analyticsNetWorth);
router.get('/analytics/investments', controller.analyticsInvestments);
router.get('/analytics/insights', controller.analyticsInsights);
router.post('/analytics/forecast', controller.analyticsForecast);
router.post('/analytics/scenarios', controller.analyticsScenarios);
router.get('/analytics/reports', controller.analyticsReports);
router.get('/analytics/reports/export', controller.analyticsReportExport);
router.get('/investments', controller.listInvestmentPortfolios);
router.post('/investments', controller.createInvestmentPortfolio);
router.patch(
  '/investments/:portfolioId',
  controller.updateInvestmentPortfolio,
);
router.get(
  '/investments/:portfolioId/unlinked-movements',
  controller.listInvestmentUnlinkedMovements,
);
router.get(
  '/investments/:portfolioId/operations',
  controller.listInvestmentOperations,
);
router.post(
  '/investments/:portfolioId/operations',
  controller.createInvestmentOperation,
);
router.post(
  '/investments/:portfolioId/operations/:operationId/correct',
  controller.correctInvestmentOperation,
);
router.get(
  '/investments/:portfolioId/contribution-plan',
  controller.getInvestmentContributionPlan,
);
router.put(
  '/investments/:portfolioId/contribution-plan',
  controller.saveInvestmentContributionPlan,
);
router.post(
  '/investments/:portfolioId/valuations',
  controller.addInvestmentValuation,
);
router.get('/assets', controller.listAssets);
router.post('/assets', controller.createAsset);
router.patch('/assets/:assetId', controller.updateAsset);
router.post('/assets/:assetId/valuations', controller.addAssetValuation);
router.get('/liabilities', controller.listLiabilities);
router.post('/liabilities', controller.createLiability);
router.patch('/liabilities/:liabilityId', controller.updateLiability);
router.post(
  '/liabilities/:liabilityId/valuations',
  controller.addLiabilityValuation,
);
router.get(
  '/liabilities/:liabilityId/mortgage-payments',
  controller.listMortgagePayments,
);
router.post(
  '/liabilities/:liabilityId/mortgage-payments',
  controller.createMortgagePayment,
);
router.get('/fx-rates', controller.listFxRates);
router.post('/fx-rates', controller.createFxRate);
router.get('/budgets', controller.listBudgets);
router.post('/budgets', controller.createBudget);
router.patch('/budgets/:budgetId', controller.updateBudget);
router.post('/budgets/:budgetId/copy', controller.copyBudget);
router.get('/cashflow', controller.cashflow);
router.get('/recurring', controller.listRecurring);
router.post('/recurring', controller.createRecurring);
router.patch('/recurring/:planId', controller.updateRecurring);
router.post(
  '/recurring/:planId/occurrences/:occurrenceDate/record',
  controller.recordRecurringOccurrence,
);
router.post(
  '/recurring/:planId/occurrences/:occurrenceDate/skip',
  controller.skipRecurringOccurrence,
);
router.get('/savings-goals', controller.listSavingsGoals);
router.post('/savings-goals', controller.createSavingsGoal);
router.patch('/savings-goals/:goalId', controller.updateSavingsGoal);
router.post(
  '/savings-goals/:goalId/contributions',
  controller.addSavingsContribution,
);

router.get('/imports', controller.listImports);
router.post('/imports', parseImportUpload, controller.uploadImport);
router.get('/imports/:batchId', controller.getImport);
router.post('/imports/:batchId/preview', controller.previewImport);
router.put('/imports/:batchId/decisions', controller.decideImport);
router.post('/imports/:batchId/confirm', controller.confirmImport);
router.delete('/imports/:batchId', controller.cancelImport);

router.get('/banking/configuration', controller.bankingConfiguration);
router.get('/banking/aspsps', controller.bankingListAspsps);
router.get('/banking/review-candidates', controller.bankingListReviewCandidates);
router.post(
  '/banking/review-candidates/:candidateId/decision',
  controller.bankingResolveReviewCandidate,
);
router.get(
  '/banking/accounts/:financeAccountId/balances',
  controller.bankingAccountBalances,
);
router.post('/banking/authorizations', controller.bankingStartAuthorization);
router.get('/banking/connections', controller.bankingListConnections);
router.get('/banking/connections/:connectionId', controller.bankingGetConnection);
router.get(
  '/banking/connections/:connectionId/consent',
  controller.bankingGetConsentStatus,
);
router.put(
  '/banking/connections/:connectionId/accounts/:accountLinkId',
  controller.bankingLinkAccount,
);
router.put(
  '/banking/connections/:connectionId/accounts/:accountLinkId/exclusion',
  controller.bankingExcludeAccount,
);
router.post(
  '/banking/connections/:connectionId/accounts/:accountLinkId/sync',
  controller.bankingSyncAccount,
);
router.get(
  '/banking/connections/:connectionId/accounts/:accountLinkId/sync-runs',
  controller.bankingListSyncRuns,
);
router.delete(
  '/banking/connections/:connectionId/accounts/:accountLinkId',
  controller.bankingUnlinkAccount,
);
router.delete(
  '/banking/connections/:connectionId',
  controller.bankingRevokeConnection,
);

router.get('/accounts', controller.listAccounts);
router.post('/accounts', controller.createAccount);
router.get('/accounts/:accountId', controller.getAccount);
router.patch('/accounts/:accountId', controller.updateAccount);

router.get('/categories', controller.listCategories);
router.post('/categories', controller.createCategory);
router.patch('/categories/:categoryId', controller.updateCategory);
router.get('/category-rules', controller.listCategoryRules);
router.post('/category-rules', controller.createCategoryRule);
router.post(
  '/category-rules/retroactive/preview',
  controller.previewCategoryRules,
);
router.post(
  '/category-rules/retroactive/confirm',
  controller.confirmCategoryRules,
);
router.patch('/category-rules/:ruleId', controller.updateCategoryRule);

router.get('/transactions', controller.listTransactions);
router.post('/transactions', controller.createTransaction);
router.post(
  '/transactions/:transactionId/reverse',
  controller.reverseTransaction,
);
router.post(
  '/transactions/:transactionId/correct',
  controller.correctTransaction,
);

router.get('/transfers', controller.listTransfers);
router.post('/transfers', controller.createTransfer);
router.post('/transfers/:transferId/reverse', controller.reverseTransfer);

export default router;
