import { mapJournalError } from '../journalErrors.js';

const getContext = (req) => ({
  tenantId: req.life?.tenant?._id,
  userId: req.user?._id,
});

const send = (res, body) => {
  res.set('Cache-Control', 'no-store');
  return res.json(body);
};

export const createJournalController = ({ service }) => {
  const handle = (action) => async (req, res, next) => {
    try {
      return send(res, await action(req, getContext(req)));
    } catch (error) {
      return next(mapJournalError(error));
    }
  };

  return {
    getEntry: handle((req, context) =>
      service.getEntry(context, req.params.journalDate),
    ),
    putEntry: handle((req, context) =>
      service.saveEntry(context, req.params.journalDate, req.body),
    ),
    patchEntry: handle((req, context) =>
      service.saveEntry(context, req.params.journalDate, req.body, {
        partial: true,
      }),
    ),
    completeEntry: handle((req, context) =>
      service.setEntryStatus(
        context,
        req.params.journalDate,
        req.body,
        'completed',
      ),
    ),
    reopenEntry: handle((req, context) =>
      service.setEntryStatus(
        context,
        req.params.journalDate,
        req.body,
        'draft',
      ),
    ),
    listEntries: handle((req, context) =>
      service.listEntries(context, req.query),
    ),
    getCalendar: handle((req, context) =>
      service.getCalendar(context, req.query.month),
    ),
    searchEntries: handle((req, context) =>
      service.searchEntries(context, req.query),
    ),
    getSettings: handle((_req, context) => service.getSettings(context)),
    updateSettings: handle((req, context) =>
      service.updateSettings(context, req.body),
    ),
    getStatistics: handle((req, context) =>
      service.getStatistics(context, req.query),
    ),
    getOverview: handle((req, context) =>
      service.getOverview(context, req.query),
    ),
    getHabits: handle((_req, context) => service.getHabits(context)),
    createHabit: handle((req, context) =>
      service.createHabit(context, req.body),
    ),
    updateHabit: handle((req, context) =>
      service.updateHabit(context, req.params.habitId, req.body),
    ),
    reorderHabits: handle((req, context) =>
      service.reorderHabits(context, req.body),
    ),
  };
};
