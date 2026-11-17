import express from 'express';
import { protect } from '../../../middleware/auth.js';
import { requireModuleEntitlement } from '../../middleware/tenantAuthorization.js';
import { mapProductivityError } from '../productivityErrors.js';
import { productivityTaskService as service } from '../services/productivityTaskService.js';
import { productivityProjectService as projects } from '../services/productivityProjectService.js';
import { productivityPlanningService as planning } from '../services/productivityPlanningService.js';
import { productivityAnalyticsService as analytics } from '../services/productivityAnalyticsService.js';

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
router.get('/projects', handle((req, context) => projects.listProjects(context, req.query)));
router.post('/projects', handle((req, context) => projects.createProject(context, req.body, req.get('Idempotency-Key'))));
router.get('/projects/:projectId', handle((req, context) => projects.getProject(context, req.params.projectId)));
router.patch('/projects/:projectId', handle((req, context) => projects.updateProject(context, req.params.projectId, req.body)));
router.get('/projects/:projectId/milestones', handle((req, context) => projects.listMilestones(context, req.params.projectId, req.query)));
router.post('/projects/:projectId/milestones', handle((req, context) => projects.createMilestone(context, req.params.projectId, req.body, req.get('Idempotency-Key'))));
router.patch('/milestones/:milestoneId', handle((req, context) => projects.updateMilestone(context, req.params.milestoneId, req.body)));
router.get('/goals', handle((req, context) => projects.listGoals(context, req.query)));
router.post('/goals', handle((req, context) => projects.createGoal(context, req.body, req.get('Idempotency-Key'))));
router.get('/goals/:goalId', handle((req, context) => projects.getGoal(context, req.params.goalId)));
router.patch('/goals/:goalId', handle((req, context) => projects.updateGoal(context, req.params.goalId, req.body)));
router.get('/planning', handle((req, context) => planning.planner(context, req.query)));
router.post('/planning/blocks', handle((req, context) => planning.createBlock(context, req.body, req.get('Idempotency-Key'))));
router.patch('/planning/blocks/:blockId', handle((req, context) => planning.updateBlock(context, req.params.blockId, req.body)));
router.post('/time-entries', handle((req, context) => planning.createTimeEntry(context, req.body, req.get('Idempotency-Key'))));
router.patch('/time-entries/:entryId', handle((req, context) => planning.updateTimeEntry(context, req.params.entryId, req.body)));
router.get('/time-summary', handle((req, context) => planning.timeSummary(context, req.query)));
router.get('/settings', handle((req, context) => planning.getSettings(context)));
router.put('/settings', handle((req, context) => planning.updateSettings(context, req.body)));
router.get('/analytics', handle((req, context) => analytics.analytics(context, req.query)));
router.get('/overview', handle((req, context) => analytics.overview(context, req.query)));

export default router;
