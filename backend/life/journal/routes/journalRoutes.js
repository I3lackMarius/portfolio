import express from 'express';
import { protect } from '../../../middleware/auth.js';
import { requireModuleEntitlement } from '../../middleware/tenantAuthorization.js';
import { createJournalController } from '../controllers/journalController.js';
import { journalService } from '../services/journalService.js';

const router = express.Router();
const controller = createJournalController({ service: journalService });

router.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  return next();
});
router.use(protect, requireModuleEntitlement('journal'));

router.get('/entries', controller.listEntries);
router.get('/entries/:journalDate', controller.getEntry);
router.put('/entries/:journalDate', controller.putEntry);
router.patch('/entries/:journalDate', controller.patchEntry);
router.post('/entries/:journalDate/complete', controller.completeEntry);
router.post('/entries/:journalDate/reopen', controller.reopenEntry);
router.get('/calendar', controller.getCalendar);
router.get('/search', controller.searchEntries);
router.get('/settings', controller.getSettings);
router.patch('/settings', controller.updateSettings);

export default router;
