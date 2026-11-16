import express from 'express';
import { protect } from '../../../middleware/auth.js';
import { requireModuleEntitlement } from '../../middleware/tenantAuthorization.js';
import { mapProductivityError } from '../productivityErrors.js';
import { productivityTaskService as service } from '../services/productivityTaskService.js';

const router = express.Router();
const handle = (action) => async (req, res, next) => {
  try {
    const context = { tenantId: req.life.tenant._id, userId: req.user._id };
    return res.json(await action(req, context));
  } catch (error) {
    return next(mapProductivityError(error));
  }
};

router.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
router.use(protect, requireModuleEntitlement('productivity'));
router.get('/tasks', handle((req, context) => service.listTasks(context, req.query)));
router.post('/tasks', handle((req, context) => service.createTask(context, req.body, req.get('Idempotency-Key'))));
router.get('/tasks/:taskId', handle((req, context) => service.getTask(context, req.params.taskId)));
router.patch('/tasks/:taskId', handle((req, context) => service.updateTask(context, req.params.taskId, req.body)));
router.post('/tasks/:taskId/archive', handle((req, context) => service.archiveTask(context, req.params.taskId, req.body)));
router.get('/tasks/:taskId/occurrences', handle((req, context) => service.listOccurrences(context, req.params.taskId, req.query)));
router.put('/tasks/:taskId/occurrences/:date', handle((req, context) => service.updateOccurrence(context, req.params.taskId, req.params.date, req.body)));

export default router;
