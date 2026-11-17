import express from 'express';
import { protect } from '../../../middleware/auth.js';
import { requireModuleEntitlement } from '../../middleware/tenantAuthorization.js';
import { journalService } from '../../journal/services/journalService.js';
import { mapHealthError } from '../healthErrors.js';
import { healthFoundationService as health } from '../services/healthFoundationService.js';
import { sharedMetricsService as metrics } from '../services/sharedMetricsService.js';

const router = express.Router();
const handle = (action) => async (req, res, next) => {
  try {
    const context = { tenantId: req.life.tenant._id, userId: req.user._id };
    return res.json(await action(req, context));
  } catch (error) {
    return next(mapHealthError(error));
  }
};

router.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
router.use(protect, requireModuleEntitlement('health'));
router.get('/profile', handle((_req, context) => health.getProfile(context)));
router.patch('/profile', handle((req, context) => health.saveProfile(context, req.body)));
router.delete('/profile', handle((req, context) => health.deleteProfile(context, req.body)));
router.get('/measurements', handle((req, context) => health.listMeasurements(context, req.query)));
router.post('/measurements', handle((req, context) =>
  health.createMeasurement(context, req.body, req.get('Idempotency-Key'))));
router.get('/measurements/:id', handle((req, context) => health.getMeasurement(context, req.params.id)));
router.patch('/measurements/:id', handle((req, context) => health.updateMeasurement(context, req.params.id, req.body)));
router.delete('/measurements/:id', handle((req, context) => health.deleteMeasurement(context, req.params.id, req.body)));
router.get('/body-summary', handle((req, context) => health.bodySummary(context, req.query)));
router.get('/goals', handle((req, context) => health.listGoals(context, req.query)));
router.post('/goals', handle((req, context) => health.createGoal(context, req.body, req.get('Idempotency-Key'))));
router.patch('/goals/:id', handle((req, context) => health.updateGoal(context, req.params.id, req.body)));
router.get('/metrics/:date', handle((req, context) => metrics.get(context, req.params.date)));
router.patch('/metrics/:date', handle((req, context) =>
  metrics.update(context, req.params.date, req.body, req.get('Idempotency-Key'))));
router.get('/targets', handle((_req, context) => journalService.getSettings(context)));
router.patch('/targets', handle((req, context) => {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body) ||
      Object.keys(req.body).some((field) => !['version', 'targets'].includes(field)) ||
      !Object.hasOwn(req.body, 'targets')) {
    throw new TypeError('Invalid shared targets.');
  }
  return journalService.updateSettings(context, req.body);
}));
router.get('/export', handle(async (req, context) => {
  const { section, ...query } = req.query;
  if (section === 'metrics') return metrics.listForExport(context, req.query);
  if (section === 'measurements') return health.exportMeasurements(context, query);
  if (section === 'goals') return health.listGoals(context, query);
  if (section === 'profile' && Object.keys(query).every((key) => key === 'tenantId')) {
    return { profile: await health.getProfile(context), targets: await journalService.getSettings(context) };
  }
  throw new TypeError('Invalid export section.');
}));

export default router;
