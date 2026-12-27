import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { featuredProjects } from "./featuredProjects.js";

test("portfolio only lists approved public feature builds in both languages", () => {
  const it = featuredProjects("it-IT");
  const en = featuredProjects("gb");
  assert.deepEqual(it.map((p) => p.id), ["diall"]);
  assert.deepEqual(it.map((p) => p.href), ["https://diall.eu/"]);
  assert.ok(it.every((p, i) => p.description !== en[i].description));
  assert.deepEqual(en.map((p) => p.id), ["diall"]);
  assert.ok(it.every((p) => existsSync(new URL("../../public" + p.image, import.meta.url))));
});

test("switching locale keeps the three public cards mounted with stable IDs", async () => {
  const { portfolioProjects } = await import("./featuredProjects.js");
  const { readFileSync } = await import("node:fs");
  const fallback = JSON.parse(readFileSync(new URL("./legacyProjects.json", import.meta.url), "utf8"));
  const english = portfolioProjects("gb", fallback.gb, fallback.gb);
  const italian = portfolioProjects("it", { ...fallback.it }, fallback.it);
  const back = portfolioProjects("gb", undefined, fallback.gb);
  assert.equal(english.length, 3);
  assert.deepEqual(english.map((p) => p.id), ["diall", "photocard", "project-invitation"]);
  assert.deepEqual(italian.map((p) => p.id), english.map((p) => p.id));
  assert.deepEqual(back, english);
  assert.notEqual(italian[0].description, english[0].description);
  assert.equal(italian[2].id, "project-invitation");
  assert.equal(italian[2].source_code_link, "https://www.linkedin.com/in/l3lackmarius/");
});
