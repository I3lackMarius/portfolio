export const SHARED_METRIC_FIELDS = Object.freeze([
  'sleepHours',
  'waterLiters',
  'steps',
  'workoutMinutes',
  'energy',
  'mood',
]);

const valueFor = (entry, field) =>
  field === 'mood' ? entry?.mood ?? [] : entry?.wellbeing?.[field] ?? null;

export const sharedMetricChanges = (previous, next, fields, source, version, at) => {
  const provenance = {};
  const events = [];
  for (const field of fields) {
    const oldValue = valueFor(previous, field);
    const value = valueFor(next, field);
    if (JSON.stringify(oldValue) === JSON.stringify(value)) continue;
    provenance[`sharedMetricProvenance.${field}`] = { source, version, at };
    events.push({ field, value, source, version, at });
  }
  return { provenance, events };
};
