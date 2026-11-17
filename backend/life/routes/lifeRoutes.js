import express from 'express';
import { createLifeController } from '../controllers/lifeController.js';
import { protect } from '../../middleware/auth.js';
import { requireTenantMembership } from '../middleware/tenantAuthorization.js';
import financeRoutes from '../finance/routes/financeRoutes.js';
import journalRoutes from '../journal/routes/journalRoutes.js';
import productivityRoutes from '../productivity/routes/productivityRoutes.js';
import healthRoutes from '../health/routes/healthRoutes.js';

const router = express.Router();
const lifeController = createLifeController();

router.get('/workspaces', protect, lifeController.workspaces);
router.get(
  '/context',
  protect,
  requireTenantMembership,
  lifeController.context,
);
router.use('/finance', financeRoutes);
router.use('/journal', journalRoutes);
router.use('/productivity', productivityRoutes);
router.use('/health', healthRoutes);

export default router;
