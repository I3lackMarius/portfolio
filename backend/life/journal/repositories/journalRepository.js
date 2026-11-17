import JournalEntry from '../models/journalEntrySchema.js';
import JournalProfile from '../models/journalProfileSchema.js';

const journalRepository = {
  createEntry: async (entry) => new JournalEntry(entry).save(),

  findEntryByDate: ({ tenantId, userId, journalDate }) =>
    JournalEntry.findOne({ tenantId, userId, journalDate }),

  updateEntryIfVersion: ({
    tenantId,
    userId,
    journalDate,
    version,
    changes,
    metricEvents,
  }) =>
    JournalEntry.findOneAndUpdate(
      { tenantId, userId, journalDate, version },
      {
        $set: changes,
        $inc: { version: 1 },
        ...(metricEvents?.length
          ? { $push: { sharedMetricEvents: { $each: metricEvents } } }
          : {}),
      },
      { new: true, runValidators: true },
    ),

  updateEntryStatusIfVersion: ({
    tenantId,
    userId,
    journalDate,
    version,
    status,
  }) =>
    JournalEntry.findOneAndUpdate(
      { tenantId, userId, journalDate, version },
      { $set: { status }, $inc: { version: 1 } },
      { new: true, runValidators: true },
    ),

  listEntries: ({ tenantId, userId, from, to, before, limit }) => {
    const filter = { tenantId, userId };
    if (from || to || before) {
      filter.journalDate = {};
      if (from) filter.journalDate.$gte = from;
      if (to) filter.journalDate.$lte = to;
      if (before) filter.journalDate.$lt = before;
    }
    return JournalEntry.find(filter)
      .select('journalDate timezone status version createdAt updatedAt')
      .sort({ journalDate: -1 })
      .limit(limit + 1)
      .lean();
  },

  calendarEntries: ({ tenantId, userId, from, to }) =>
    JournalEntry.find({
      tenantId,
      userId,
      journalDate: { $gte: from, $lte: to },
    })
      .select('journalDate status version')
      .sort({ journalDate: 1 })
      .lean(),

  entriesForPeriod: ({ tenantId, userId, from, to }) =>
    JournalEntry.find({
      tenantId,
      userId,
      journalDate: { $gte: from, $lte: to },
    })
      .select('journalDate status habitResponses wellbeing mood')
      .sort({ journalDate: 1 })
      .lean(),

  searchEntries: ({ tenantId, userId, query, from, to, limit }) => {
    const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const filter = {
      tenantId,
      userId,
      $or: [
        { notes: { $regex: escaped, $options: 'i' } },
        { healthNotes: { $regex: escaped, $options: 'i' } },
        { 'reflections.success': { $regex: escaped, $options: 'i' } },
        { 'reflections.difficulty': { $regex: escaped, $options: 'i' } },
        { 'reflections.lesson': { $regex: escaped, $options: 'i' } },
        { 'reflections.gratitude': { $regex: escaped, $options: 'i' } },
        { 'reflections.tomorrowFocus': { $regex: escaped, $options: 'i' } },
        { 'story.whatHappened': { $regex: escaped, $options: 'i' } },
        { 'story.howIFelt': { $regex: escaped, $options: 'i' } },
        { 'story.thoughtToKeep': { $regex: escaped, $options: 'i' } },
      ],
    };
    if (from || to) {
      filter.journalDate = {};
      if (from) filter.journalDate.$gte = from;
      if (to) filter.journalDate.$lte = to;
    }
    return JournalEntry.find(filter)
      .select('journalDate status version')
      .sort({ journalDate: -1 })
      .limit(limit + 1)
      .lean();
  },

  findProfile: ({ tenantId, userId }) =>
    JournalProfile.findOne({ tenantId, userId }),

  createProfile: (profile) => new JournalProfile(profile).save(),

  updateProfileIfVersion: ({ tenantId, userId, version, changes }) =>
    JournalProfile.findOneAndUpdate(
      { tenantId, userId, version },
      { $set: changes, $inc: { version: 1 } },
      { new: true, runValidators: true },
    ),
};

export default journalRepository;
