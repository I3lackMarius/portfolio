import assert from 'node:assert/strict';
import test from 'node:test';
import { goalProgress, validateGoal } from './projects.js';

test('numeric goals handle zero targets, decreasing values, overshoot and missing measurements', () => {
  const goal = { measurement: 'numeric', initialValue: 10, targetValue: 0, currentValue: 4 };
  assert.deepEqual(goalProgress(goal), { percent: 60, remaining: 4 });
  assert.deepEqual(goalProgress({ ...goal, currentValue: -2 }), { percent: 100, remaining: 0 });
  assert.deepEqual(goalProgress({ ...goal, currentValue: null }), { percent: null, remaining: null });
  assert.deepEqual(goalProgress({ ...goal, initialValue: 0, currentValue: 0 }), { percent: 100, remaining: 0 });
  assert.deepEqual(goalProgress({ ...goal, initialValue: 0, currentValue: 1 }), { percent: null, remaining: null });
  assert.throws(() => validateGoal({ title: 'Goal', measurement: 'numeric', currentValue: '4' }, true));
});

test('milestone progress is unknown without linked milestones', () => {
  assert.deepEqual(goalProgress({ measurement: 'milestones' }), { percent: null, remaining: null });
  assert.deepEqual(goalProgress({ measurement: 'milestones' }, { total: 4, completed: 1 }), { percent: 25, remaining: 3 });
});
