import { test } from "node:test";
import assert from "node:assert/strict";
import { networkBudget, nextFrameStep } from "./networkBudget.js";

test("network caps pixels and points on high-resolution and touch screens", () => {
  const desktop = networkBudget(3840, 2160, false);
  assert.ok(desktop.width * desktop.height <= 2_850_000);
  assert.ok(desktop.count <= 64);
  const legion = networkBudget(1821, 1464, false);
  assert.deepEqual([legion.width, legion.height], [1821, 1464]);
  const phone = networkBudget(430, 932, true);
  assert.ok(phone.width * phone.height <= 850_000);
  assert.ok(phone.count <= 28);
  assert.equal(phone.width, 430);
});

test("network limits painting frequency and motion after an interrupted frame", () => {
  assert.equal(nextFrameStep(120, null, false), 0);
  assert.equal(nextFrameStep(120, 104, false), null);
  assert.equal(nextFrameStep(140, 104, false), 0.036);
  assert.equal(nextFrameStep(140, 104, true), null);
  assert.equal(nextFrameStep(1000, 104, true), 0.065);
});
