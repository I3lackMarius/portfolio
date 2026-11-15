import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import reactPlugin from "@vitejs/plugin-react";
import { createServer } from "vite";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
let vite;
let envDirectory;
let components;
let theme;
let tokens;

before(async () => {
  envDirectory = mkdtempSync(resolve(tmpdir(), "life2-p02-tests-"));
  vite = await createServer({
    appType: "custom",
    configFile: false,
    envDir: envDirectory,
    logLevel: "silent",
    plugins: [reactPlugin()],
    root: projectRoot,
    server: { middlewareMode: true },
  });
  components = await vite.ssrLoadModule("/src/life/components/index.js");
  theme = await vite.ssrLoadModule("/src/life/ThemeProvider.jsx");
  tokens = await vite.ssrLoadModule("/src/life/designTokens.js");
});

after(async () => {
  await vite?.close();
  if (envDirectory) rmSync(envDirectory, { recursive: true, force: true });
});

const render = (element) => renderToStaticMarkup(element);

test("exports approved module accents and rejects unknown module keys", () => {
  assert.deepEqual(tokens.getModuleTokens("finance"), {
    accent: "#17a6b9",
    soft: "#e4f7f9",
  });
  assert.throws(() => tokens.getModuleTokens("unknown"), RangeError);
});

test("LifeShell applies the selected theme tokens without global styling", () => {
  const markup = render(
    React.createElement(
      theme.ThemeProvider,
      { initialTheme: "dark" },
      React.createElement(theme.LifeShell, null, "Private preview"),
    ),
  );

  assert.match(markup, /data-theme="dark"/);
  assert.match(markup, /--life-canvas:#141420/);
  assert.match(markup, /Private preview/);
});

test("buttons and fields render semantic, labelled controls", () => {
  const markup = render(
    React.createElement(
      React.Fragment,
      null,
      React.createElement(
        components.Button,
        { variant: "secondary" },
        "Cancel",
      ),
      React.createElement(components.TextField, {
        error: "Required",
        label: "Example field",
        name: "example",
      }),
    ),
  );

  assert.match(markup, /type="button"/);
  assert.match(markup, /aria-invalid="true"/);
  assert.match(markup, /aria-describedby=/);
  assert.match(markup, /Required/);
});

test("progress bars clamp values and expose their accessible range", () => {
  const full = render(
    React.createElement(components.ProgressBar, {
      label: "Example progress",
      value: 150,
    }),
  );
  const empty = render(
    React.createElement(components.ProgressBar, {
      label: "Example progress",
      value: -10,
    }),
  );

  assert.match(full, /aria-valuenow="100"/);
  assert.match(full, /width:100%/);
  assert.match(empty, /aria-valuenow="0"/);
  assert.throws(
    () =>
      render(
        React.createElement(components.ProgressBar, {
          label: "Example progress",
          value: Number.NaN,
        }),
      ),
    TypeError,
  );
});

test("module cards and data tables preserve semantic structure", () => {
  const markup = render(
    React.createElement(
      React.Fragment,
      null,
      React.createElement(
        components.WidgetCard,
        { module: "health", title: "Example widget" },
        "Synthetic preview",
      ),
      React.createElement(components.DataTable, {
        caption: "Synthetic rows",
        columns: [{ key: "name", header: "Name" }],
        rows: [{ id: "sample-1", name: "Example row" }],
      }),
    ),
  );

  assert.match(markup, /data-module="health"/);
  assert.match(markup, /<article/);
  assert.match(markup, /<th scope="col">Name<\/th>/);
  assert.match(markup, /Example row/);
});

test("modal visibility follows its open state and uses dialog semantics", () => {
  const open = render(
    React.createElement(
      components.Modal,
      { open: true, title: "Preview dialog" },
      "Synthetic content",
    ),
  );
  const closed = render(
    React.createElement(
      components.Modal,
      { open: false, title: "Preview dialog" },
      "Synthetic content",
    ),
  );

  assert.match(open, /role="dialog"/);
  assert.match(open, /aria-modal="true"/);
  assert.match(open, /Preview dialog/);
  assert.equal(closed, "");
});
