import express from 'express';
import { protect } from '../../../middleware/auth.js';
import { requireModuleEntitlement } from '../../middleware/tenantAuthorization.js';
import { createFinanceController } from '../controllers/financeController.js';
import { financeAccountService } from '../services/financeAccountService.js';
import { financeCategoryService } from '../services/financeCategoryService.js';
import { financeSummaryService } from '../services/financeSummaryService.js';
import { financeTransactionService } from '../services/financeTransactionService.js';
import { financeTransferService } from '../services/financeTransferService.js';

const router = express.Router();
const controller = createFinanceController({
  accountService: financeAccountService,
  categoryService: financeCategoryService,
  transactionService: financeTransactionService,
  transferService: financeTransferService,
  summaryService: financeSummaryService,
});

router.use(protect, requireModuleEntitlement('finance'));

router.get('/summary', controller.summary);

router.get('/accounts', controller.listAccounts);
router.post('/accounts', controller.createAccount);
router.get('/accounts/:accountId', controller.getAccount);
router.patch('/accounts/:accountId', controller.updateAccount);

router.get('/categories', controller.listCategories);
router.post('/categories', controller.createCategory);
router.patch('/categories/:categoryId', controller.updateCategory);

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
