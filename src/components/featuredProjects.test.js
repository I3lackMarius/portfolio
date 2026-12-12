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

test("switching locale keeps all six cards mounted with stable IDs", async () => {
  const { portfolioProjects } = await import("./featuredProjects.js");
  const { readFileSync } = await import("node:fs");
  const fallback = JSON.parse(readFileSync(new URL("./legacyProjects.json", import.meta.url), "utf8"));
  const english = portfolioProjects("gb", fallback.gb, fallback.gb);
  const italian = portfolioProjects("it", { ...fallback.it }, fallback.it);
  const back = portfolioProjects("gb", undefined, fallback.gb);
  assert.equal(english.length, 6);
  assert.deepEqual(italian.map((p) => p.id), english.map((p) => p.id));
  assert.deepEqual(back, english);
  assert.notEqual(italian[3].name, english[3].name);
  assert.equal(italian[5].id, "project-invitation");
  assert.equal(italian[5].source_code_link, "https://www.linkedin.com/in/l3lackmarius/");
});
