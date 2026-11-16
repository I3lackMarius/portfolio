import assert from 'node:assert/strict';
import test from 'node:test';
import { assertTaskDates, occurrenceDates, validateRecurrence, validateTaskChanges } from './tasks.js';

test('quick capture validates dates, independent due and planned days, and optional estimates', () => {
  assert.deepEqual(validateTaskChanges({ title: ' Task ' }, { creating: true }), { title: 'Task' });
  const task = validateTaskChanges({
    plannedDate: '2024-02-29',
    dueDate: '2024-03-31',
    estimatedMinutes: null,
  });
  assert.deepEqual(task, { plannedDate: '2024-02-29', dueDate: '2024-03-31', estimatedMinutes: null });
  assert.throws(() => validateTaskChanges({ dueDate: '2025-02-29' }));
  assert.throws(() => assertTaskDates({ dueTime: '00:00', dueDate: '2025-01-01', timezone: null }));
  assert.doesNotThrow(() => assertTaskDates({ dueTime: '00:00', dueDate: '2025-01-01', timezone: 'Europe/Rome' }));
  assert.throws(() => validateTaskChanges({ title: ' ', tenantId: 'other' }, { creating: true }));
});

test('monthly, quarterly and annual recurrences clamp month end without drifting', () => {
  const monthly = validateRecurrence({ frequency: 'monthly', startDate: '2024-01-31' });
  assert.deepEqual(occurrenceDates(monthly, '2024-02-01', '2024-04-30'), [
    '2024-02-29', '2024-03-31', '2024-04-30',
  ]);
  const quarterly = validateRecurrence({ frequency: 'quarterly', startDate: '2025-01-31' });
  assert.deepEqual(occurrenceDates(quarterly, '2025-01-01', '2025-08-01'), [
    '2025-01-31', '2025-04-30', '2025-07-31',
  ]);
  const yearly = validateRecurrence({ frequency: 'yearly', startDate: '2024-02-29' });
  assert.deepEqual(occurrenceDates(yearly, '2025-01-01', '2025-12-31'), ['2025-02-28']);
});

test('daily and weekly date-only recurrences do not drift over daylight-saving changes', () => {
  const daily = validateRecurrence({ frequency: 'daily', startDate: '2025-03-29', endDate: '2025-03-31' });
  assert.deepEqual(occurrenceDates(daily, '2025-03-28', '2025-04-01'), [
    '2025-03-29', '2025-03-30', '2025-03-31',
  ]);
  const weekly = validateRecurrence({ frequency: 'weekly', startDate: '2025-03-23' });
  assert.deepEqual(occurrenceDates(weekly, '2025-03-23', '2025-04-06'), [
    '2025-03-23', '2025-03-30', '2025-04-06',
  ]);
  assert.throws(() => occurrenceDates(daily, '2024-01-01', '2026-01-01'));
});
