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
});

export default createFinanceController;
