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
  transactionService,
  transferService,
  summaryService,
  importService,
  bankingService,
  bankSyncService,
}) => ({
  listAccounts: respond((req) => accountService.list(req)),
  getAccount: respond((req) => accountService.get(req)),
  createAccount: respond((req) => accountService.create(req), 201),
  updateAccount: respond((req) => accountService.update(req)),
  listCategories: respond((req) => categoryService.list(req)),
  createCategory: respond((req) => categoryService.create(req), 201),
  updateCategory: respond((req) => categoryService.update(req)),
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
});

export default createFinanceController;
