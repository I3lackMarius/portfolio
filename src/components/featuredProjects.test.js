import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { featuredProjects } from "./featuredProjects.js";

test("portfolio lists the three builds in both languages without preview links", () => {
  const it = featuredProjects("it-IT");
  const en = featuredProjects("gb");
  assert.deepEqual(it.map((p) => p.id), ["diall", "celona", "scada"]);
  assert.deepEqual(it.map((p) => p.href), ["https://diall.eu/", undefined, undefined]);
  assert.ok(it.every((p, i) => p.description !== en[i].description));
  assert.ok(it.slice(1).every((p) => p.status));
  assert.ok(it.every((p) => existsSync(new URL("../../public" + p.image, import.meta.url))));
});
