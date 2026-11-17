import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveInterval, resolveLocalTime } from './planning.js';

test('local times reject DST gaps and require an explicit choice for repeated times', () => {
  assert.throws(() => resolveLocalTime('2025-03-30', '02:30', 'Europe/Rome'), RangeError);
  assert.throws(() => resolveLocalTime('2025-10-26', '02:30', 'Europe/Rome'), RangeError);
  const first = resolveLocalTime('2025-10-26', '02:30', 'Europe/Rome', 'earlier');
  const second = resolveLocalTime('2025-10-26', '02:30', 'Europe/Rome', 'later');
  assert.equal(first.ambiguous, true);
  assert.equal(second.instant - first.instant, 3_600_000);
  assert.throws(() => resolveLocalTime('2025-01-01', '10:00', '+01:00'), TypeError);
});

test('intervals measure elapsed time across DST and midnight', () => {
  assert.equal(resolveInterval({
    date: '2025-03-30', startTime: '01:30', endTime: '03:30', timezone: 'Europe/Rome',
  }).minutes, 60);
  assert.equal(resolveInterval({
    date: '2025-01-01', endDate: '2025-01-02', startTime: '23:30', endTime: '00:30', timezone: 'Europe/Rome',
  }).minutes, 60);
  assert.throws(() => resolveInterval({
    date: '2025-01-01', startTime: '13:00', endTime: '12:00', timezone: 'Europe/Rome',
  }), RangeError);
});
