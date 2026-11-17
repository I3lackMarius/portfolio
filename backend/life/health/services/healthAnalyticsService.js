import { assertJournalDate, getJournalDate } from '../../journal/domain/journal.js';
import JournalEntry from '../../journal/models/journalEntrySchema.js';
import { journalService } from '../../journal/services/journalService.js';
import HealthBodyMeasurement from '../models/healthBodyMeasurement.js';
import HealthGoal from '../models/healthGoal.js';
import { HealthWorkoutSession } from '../models/fitnessModels.js';
import { fitnessService } from './fitnessService.js';
import { healthFoundationService, healthScope } from './healthFoundationService.js';
import { nutritionService } from './nutritionService.js';
import { sharedMetricsService } from './sharedMetricsService.js';

const mean = (values) => ({
  value: values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length * 10000) / 10000 : null,
  samples: values.length,
});
const range = (query) => {
  if (!query || Object.keys(query).some((key) => !['tenantId', 'from', 'to'].includes(key))) throw new TypeError('Invalid Health analytics period.');
  const from = assertJournalDate(query.from);
  const to = assertJournalDate(query.to);
  if (from > to || Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`) >= 366 * 86400000) {
    throw new TypeError('Health analytics period must not exceed 366 days.');
  }
  return { from, to };
};

export const healthAnalyticsService = {
  async summarize(context, query) {
    const { from, to } = range(query);
    const scope = healthScope(context);
    const [journal, measurements, latestWeight, workouts, nutrition, activeGoals] = await Promise.all([
      JournalEntry.find({ ...scope, journalDate: { $gte: from, $lte: to } })
        .select('journalDate wellbeing').sort({ journalDate: 1 }).limit(5001).lean(),
      HealthBodyMeasurement.find({ ...scope, date: { $gte: from, $lte: to }, deletedAt: null, weightKg: { $ne: null } })
        .select('date recordedAt weightKg').sort({ date: 1, recordedAt: 1, _id: 1 }).limit(5001).lean(),
      HealthBodyMeasurement.findOne({ ...scope, deletedAt: null, weightKg: { $ne: null } })
        .select('date recordedAt weightKg').sort({ date: -1, recordedAt: -1, _id: -1 }).lean(),
      fitnessService.progression(context, { from, to }),
      nutritionService.statistics(context, { from, to }),
      HealthGoal.countDocuments({ ...scope, status: 'active' }),
    ]);
    if (journal.length > 5000 || measurements.length > 5000) throw new TypeError('Too many Health records for this period.');
    const weights = measurements.map((item) => item.weightKg);
    const metrics = Object.fromEntries(['sleepHours', 'waterLiters', 'steps', 'workoutMinutes'].map((field) => [
      field, mean(journal.map((entry) => entry.wellbeing?.[field]).filter((value) => value != null)),
    ]));
    const nutrientMeans = Object.fromEntries(['calories', 'protein', 'carbohydrates', 'fat', 'fiber'].map((field) => {
      const observed = nutrition.days.map((day) => day.totals[field]).filter((value) => value.value != null);
      return [field, { ...mean(observed.map((value) => value.value)), partialDays: observed.filter((value) => !value.complete).length }];
    }));
    return {
      from, to,
      body: {
        latestWeight: latestWeight ? { date: latestWeight.date, weightKg: latestWeight.weightKg } : null,
        meanWeight: mean(weights),
        changeKg: weights.length >= 2 ? Math.round((weights.at(-1) - weights[0]) * 10000) / 10000 : null,
        readings: measurements.map(({ date, weightKg }) => ({ date, weightKg })),
      },
      workouts,
      nutrition: { recordedDays: nutrition.days.length, mealCount: nutrition.days.reduce((total, day) => total + day.mealCount, 0), averages: nutrientMeans },
      shared: metrics,
      activeGoals,
    };
  },
  async overview(context, query) {
    if (!query || Object.keys(query).some((key) => !['tenantId', 'asOf'].includes(key))) throw new TypeError('Invalid Health Overview query.');
    const profile = await healthFoundationService.getProfile(context);
    const today = query.asOf ? assertJournalDate(query.asOf) : getJournalDate(new Date(), profile.timezone);
    const day = new Date(`${today}T00:00:00Z`);
    const monday = new Date(day.getTime() - ((day.getUTCDay() + 6) % 7) * 86400000).toISOString().slice(0, 10);
    const [shared, settings, workout, recent, meals, nutritionTargets] = await Promise.all([
      sharedMetricsService.get(context, today),
      journalService.getSettings(context),
      fitnessService.progression(context, { from: monday, to: today }),
      HealthWorkoutSession.find({
        ...healthScope(context), date: { $lte: today }, status: 'completed', deletedAt: null,
      }).select('date type durationMinutes').sort({ date: -1, createdAt: -1, _id: -1 }).limit(3).lean(),
      nutritionService.daily(context, today),
      nutritionService.getTargets(context),
    ]);
    return {
      date: today, timezone: profile.timezone,
      shared: {
        wellbeing: Object.fromEntries(['waterLiters', 'sleepHours', 'steps', 'workoutMinutes'].map((field) => [field, shared.wellbeing[field]])),
        targets: settings.targets,
      },
      workout: {
        from: monday, completedSessions: workout.completedSessions,
        recent: recent.map(({ date, type, durationMinutes }) => ({ date, type, durationMinutes })),
      },
      nutrition: {
        mealCount: meals.meals.length,
        calories: meals.totals.calories, protein: meals.totals.protein,
        targets: { calories: nutritionTargets.nutrients.calories, protein: nutritionTargets.nutrients.protein },
      },
    };
  },
};
