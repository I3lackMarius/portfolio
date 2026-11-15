import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import reactPlugin from "@vitejs/plugin-react";
import { createServer } from "vite";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
let vite;
let getModuleRouteState;
let envDirectory;

before(async () => {
  envDirectory = mkdtempSync(resolve(tmpdir(), "life2-p03-tests-"));
  vite = await createServer({
    appType: "custom",
    configFile: false,
    envDir: envDirectory,
    logLevel: "silent",
    plugins: [reactPlugin()],
    root: projectRoot,
    server: { middlewareMode: true },
  });
  ({ getModuleRouteState } = await vite.ssrLoadModule(
    "/src/life/PlatformShell.jsx",
  ));
});

after(async () => {
  await vite?.close();
  if (envDirectory) rmSync(envDirectory, { recursive: true, force: true });
});

test("module routes deny missing or unentitled modules", () => {
  assert.equal(getModuleRouteState(undefined, "finance"), "denied");
  assert.equal(getModuleRouteState([], "finance"), "denied");
  assert.equal(
    getModuleRouteState([{ key: "finance", entitled: false }], "finance"),
    "denied",
  );
});

test("entitlement does not expose an unimplemented module", () => {
  assert.equal(
    getModuleRouteState(
      [
        {
          key: "finance",
          entitled: true,
          implemented: false,
          available: false,
        },
      ],
      "finance",
    ),
    "not-implemented",
  );
});

test("only server context marked available exposes a module route", () => {
  const module = {
    key: "finance",
    entitled: true,
    implemented: true,
    available: true,
  };
  assert.equal(getModuleRouteState([module], "finance"), "available");
  assert.equal(
    getModuleRouteState([{ ...module, available: false }], "finance"),
    "not-implemented",
  );
});
