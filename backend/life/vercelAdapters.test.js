import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';
import finance from './finance/routes/financeRoutes.js';
import journal from './journal/routes/journalRoutes.js';
import productivity from './productivity/routes/productivityRoutes.js';
import health from './health/routes/healthRoutes.js';
import life from './routes/lifeRoutes.js';
import financeHandler from './vercelFinanceHandler.js';
import journalHandler from './vercelJournalHandler.js';
import productivityHandler from './vercelProductivityHandler.js';
import healthHandler from './vercelHealthHandler.js';

const adapterRoot = fileURLToPath(new URL('../../api/life/v1/', import.meta.url));

const adapterPatterns = async (directory) => {
  const entries = await readdir(directory, { withFileTypes: true, recursive: true });
  return entries.filter((entry) => entry.isFile() && entry.name.endsWith('.js')).map((entry) => {
    const relative = path.relative(directory, path.join(entry.parentPath, entry.name));
    const parts = relative.slice(0, -3).split(path.sep);
    if (parts.at(-1) === 'index') parts.pop();
    return parts;
  });
};

const matches = (route, adapter) =>
  route.length === adapter.length && route.every((segment, index) => {
    const dynamicAdapter = /^\[[^/]+\]$/.test(adapter[index]);
    return segment.startsWith(':') ? dynamicAdapter : segment === adapter[index] || dynamicAdapter;
  });

test('every Life module Express route has a corresponding Vercel adapter', async () => {
  const adapters = await adapterPatterns(adapterRoot);
  const missing = [];
  for (const [prefix, router] of Object.entries({ '': life, finance, journal, productivity, health })) {
    for (const layer of router.stack) {
      if (!layer.route) continue;
      const route = [prefix, ...layer.route.path.split('/')].filter(Boolean);
      if (!adapters.some((adapter) => matches(route, adapter))) missing.push(`/${route.join('/')}`);
    }
  }
  assert.deepEqual([...new Set(missing)], []);
});

test('module adapters export their shared Express-backed handler', async () => {
  const handlers = { finance: financeHandler, journal: journalHandler, productivity: productivityHandler, health: healthHandler };
  const entries = await readdir(adapterRoot, { withFileTypes: true, recursive: true });
  for (const entry of entries.filter((item) => item.isFile() && item.name.endsWith('.js'))) {
    const file = path.join(entry.parentPath, entry.name);
    const [moduleKey] = path.relative(adapterRoot, file).split(path.sep);
    if (!Object.hasOwn(handlers, moduleKey)) continue;
    const adapter = await import(pathToFileURL(file).href);
    assert.equal(adapter.default, handlers[moduleKey], path.relative(adapterRoot, file));
  }
});
