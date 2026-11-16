import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assertJournalDate,
  assertJournalHabitId,
  assertJournalTimeZone,
  getJournalDate,
  getMonthDateRange,
  normalizeJournalHabit,
  normalizeJournalEntry,
  normalizeJournalTargets,
} from './journal.js';

test('journal dates are calendar dates and reject rollover values', () => {
  assert.equal(assertJournalDate('2024-02-29'), '2024-02-29');
  assert.throws(() => assertJournalDate('2025-02-29'), TypeError);
  assert.throws(() => assertJournalDate('2024-2-09'), TypeError);
});

test('journal date keys respect IANA timezone boundaries', () => {
  const instant = new Date('2025-01-01T00:30:00.000Z');
  assert.equal(getJournalDate(instant, 'Europe/Rome'), '2025-01-01');
  assert.equal(getJournalDate(instant, 'America/Los_Angeles'), '2024-12-31');
  assert.throws(() => assertJournalTimeZone('Not/A-Timezone'), TypeError);
});

test('month ranges handle leap years', () => {
  assert.deepEqual(getMonthDateRange('2024-02'), {
    from: '2024-02-01',
    to: '2024-02-29',
  });
  assert.throws(() => getMonthDateRange('2024-13'), TypeError);
});

test('entry normalization rejects unknown fields and preserves partial semantics', () => {
  assert.throws(
    () => normalizeJournalEntry({ reflections: { private: 'bad' } }),
    TypeError,
  );
  assert.deepEqual(
    normalizeJournalEntry(
      { reflections: { gratitude: 'A small win' } },
      { partial: true },
    ),
    { reflections: { gratitude: 'A small win' } },
  );
  assert.throws(
    () =>
      normalizeJournalEntry({
        wellbeing: { sleepHours: 25 },
      }),
    TypeError,
  );
});

test('habit definitions validate names, weekly cadence, and stable identifiers', () => {
  assert.deepEqual(normalizeJournalHabit({ name: ' Walk ', frequencyPerWeek: 5 }), {
    name: 'Walk',
    frequencyPerWeek: 5,
    status: 'active',
  });
  assert.throws(
    () => normalizeJournalHabit({ name: '  ' }),
    TypeError,
  );
  assert.throws(
    () => normalizeJournalHabit({ name: 'Walk', frequencyPerWeek: 8 }),
    TypeError,
  );
  assert.throws(() => assertJournalHabitId('not-an-id'), TypeError);
});

test('wellbeing targets validate units and allow explicit disabling', () => {
  assert.deepEqual(normalizeJournalTargets({ steps: null }, { partial: true }), {
    steps: null,
  });
  assert.throws(
    () => normalizeJournalTargets({ steps: 4.5 }, { partial: true }),
    TypeError,
  );
  assert.throws(
    () => normalizeJournalTargets({ waterLiters: 31 }, { partial: true }),
    TypeError,
  );
});
