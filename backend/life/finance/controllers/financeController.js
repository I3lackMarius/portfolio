import { mapFinanceError } from '../financeErrors.js';

const respond = (serviceMethod, statusCode = 200) => async (req, res, next) => {
  try {
    const data = await serviceMethod(req);
    res.set('Cache-Control', 'no-store');
    return res.status(statusCode).json(data);
  } catch (error) {
    return next(mapFinanceError(error));
  }
};

export const createFinanceController = ({
  accountService,
  categoryService,
  categoryRuleService,
  transactionService,
  transferService,
  summaryService,
  importService,
  bankingService,
  bankSyncService,
  budgetService,
  cashflowService,
  recurringService,
  savingsGoalService,
  assetService,
  liabilityService,
  fxRateService,
  netWorthService,
  investmentService,
  analyticsService,
}) => ({
  listAccounts: respond((req) => accountService.list(req)),
  getAccount: respond((req) => accountService.get(req)),
  createAccount: respond((req) => accountService.create(req), 201),
  updateAccount: respond((req) => accountService.update(req)),
  listCategories: respond((req) => categoryService.list(req)),
  createCategory: respond((req) => categoryService.create(req), 201),
  updateCategory: respond((req) => categoryService.update(req)),
  listCategoryRules: respond((req) => categoryRuleService.list(req)),
  createCategoryRule: respond((req) => categoryRuleService.create(req), 201),
  updateCategoryRule: respond((req) => categoryRuleService.update(req)),
  previewCategoryRules: respond((req) => categoryRuleService.preview(req), 201),
  confirmCategoryRules: respond((req) => categoryRuleService.confirm(req)),
  listTransactions: respond((req) => transactionService.list(req)),
  createTransaction: respond((req) => transactionService.create(req), 201),
  reverseTransaction: respond((req) => transactionService.reverse(req), 201),
  correctTransaction: respond((req) => transactionService.correct(req), 201),
  listTransfers: respond((req) => transferService.list(req)),
  createTransfer: respond((req) => transferService.create(req), 201),
  reverseTransfer: respond((req) => transferService.reverse(req), 201),
  summary: respond((req) => summaryService.get(req)),
  listImports: respond((req) => importService.list(req)),
  uploadImport: respond((req) => importService.upload(req), 201),
  getImport: respond((req) => importService.get(req)),
  previewImport: respond((req) => importService.preview(req)),
  decideImport: respond((req) => importService.decisions(req)),
  confirmImport: respond((req) => importService.confirm(req)),
  cancelImport: respond((req) => importService.cancel(req)),
  bankingConfiguration: respond(() => bankingService.configuration()),
  bankingListAspsps: respond((req) => bankingService.listAspsps(req)),
  bankingStartAuthorization: respond(
    (req) => bankingService.startAuthorization(req),
    201,
  ),
  bankingCallback: respond((req) => bankingService.callback(req)),
  bankingListConnections: respond((req) => bankingService.listConnections(req)),
  bankingGetConnection: respond((req) => bankingService.getConnection(req)),
  bankingGetConsentStatus: respond((req) =>
    bankingService.getConsentStatus(req),
  ),
  bankingLinkAccount: respond((req) => bankingService.linkAccount(req)),
  bankingUnlinkAccount: respond((req) => bankingService.unlinkAccount(req)),
  bankingRevokeConnection: respond((req) =>
    bankingService.revokeConnection(req),
  ),
  bankingExcludeAccount: respond((req) => bankSyncService.setExcluded(req)),
  bankingSyncAccount: respond((req) => bankSyncService.runSync(req), 202),
  bankingListSyncRuns: respond((req) => bankSyncService.listRuns(req)),
  bankingListReviewCandidates: respond((req) =>
    bankSyncService.listCandidates(req),
  ),
  bankingResolveReviewCandidate: respond((req) =>
    bankSyncService.resolveCandidate(req),
  ),
  bankingAccountBalances: respond((req) =>
    bankSyncService.listBalances(req),
  ),
  listBudgets: respond((req) => budgetService.list(req)),
  createBudget: respond((req) => budgetService.create(req), 201),
  updateBudget: respond((req) => budgetService.update(req)),
  copyBudget: respond((req) => budgetService.copy(req), 201),
  cashflow: respond((req) => cashflowService.get(req)),
  listRecurring: respond((req) => recurringService.list(req)),
  createRecurring: respond((req) => recurringService.create(req), 201),
  updateRecurring: respond((req) => recurringService.update(req)),
  recordRecurringOccurrence: respond((req) =>
    recurringService.recordOccurrence(req),
    201,
  ),
  skipRecurringOccurrence: respond((req) =>
    recurringService.skipOccurrence(req),
    201,
  ),
  listSavingsGoals: respond((req) => savingsGoalService.list(req)),
  createSavingsGoal: respond((req) => savingsGoalService.create(req), 201),
  updateSavingsGoal: respond((req) => savingsGoalService.update(req)),
  addSavingsContribution: respond(
    (req) => savingsGoalService.addContribution(req),
    201,
  ),
  listAssets: respond((req) => assetService.list(req)),
  createAsset: respond((req) => assetService.create(req), 201),
  updateAsset: respond((req) => assetService.update(req)),
  addAssetValuation: respond((req) => assetService.addValuation(req), 201),
  listLiabilities: respond((req) => liabilityService.list(req)),
  createLiability: respond((req) => liabilityService.create(req), 201),
  updateLiability: respond((req) => liabilityService.update(req)),
  addLiabilityValuation: respond(
    (req) => liabilityService.addValuation(req),
    201,
  ),
  listMortgagePayments: respond((req) =>
    liabilityService.listMortgagePayments(req),
  ),
  createMortgagePayment: respond(
    (req) => liabilityService.createMortgagePayment(req),
    201,
  ),
  listFxRates: respond((req) => fxRateService.list(req)),
  createFxRate: respond((req) => fxRateService.create(req), 201),
  netWorth: respond((req) => netWorthService.get(req)),
  listInvestmentPortfolios: respond((req) => investmentService.list(req)),
  createInvestmentPortfolio: respond(
    (req) => investmentService.create(req),
    201,
  ),
  updateInvestmentPortfolio: respond((req) => investmentService.update(req)),
  listInvestmentUnlinkedMovements: respond((req) =>
    investmentService.listUnlinkedMovements(req),
  ),
  listInvestmentOperations: respond((req) =>
    investmentService.listOperations(req),
  ),
  createInvestmentOperation: respond(
    (req) => investmentService.createOperation(req),
    201,
  ),
  correctInvestmentOperation: respond(
    (req) => investmentService.correctOperation(req),
    201,
  ),
  getInvestmentContributionPlan: respond((req) =>
    investmentService.getContributionPlan(req),
  ),
  saveInvestmentContributionPlan: respond(
    (req) => investmentService.saveContributionPlan(req),
  ),
  addInvestmentValuation: respond(
    (req) => investmentService.addValuation(req),
    201,
  ),
  analyticsSummary: respond((req) => analyticsService.summary(req)),
  analyticsCashflow: respond((req) => analyticsService.cashflow(req)),
  analyticsExpenses: respond((req) => analyticsService.expenses(req)),
  analyticsTrends: respond((req) => analyticsService.trends(req)),
  analyticsNetWorth: respond((req) => analyticsService.netWorth(req)),
  analyticsInvestments: respond((req) => analyticsService.investments(req)),
  analyticsInsights: respond((req) => analyticsService.insights(req)),
  analyticsForecast: respond((req) => analyticsService.forecast(req)),
  analyticsScenarios: respond((req) => analyticsService.scenarios(req)),
  analyticsReports: respond((req) => analyticsService.reports(req)),
  analyticsReportExport: async (req, res, next) => {
    try {
      const { csv, filename } = await analyticsService.exportReport(req);
      res.set({
        'Cache-Control': 'no-store',
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
      });
      return res.status(200).send(csv);
    } catch (error) {
      return next(mapFinanceError(error));
    }
  },
});

export default createFinanceController;
