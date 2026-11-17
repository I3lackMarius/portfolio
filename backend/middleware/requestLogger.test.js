import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import express from 'express';
import { requestLogger } from './requestLogger.js';

test('request logs contain route templates but not request data', async () => {
  const entries = [];
  const app = express();
  app.use(requestLogger({ write: (entry) => entries.push(entry) }));
  app.use(express.json());
  const router = express.Router();
  router.post('/records/:id', (_req, res) => res.status(204).end());
  app.use('/api', router);

  const server = createServer(app);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const response = await fetch(`${base}/api/records/synthetic-private-path?note=synthetic-private-query`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie: 'session=synthetic-private-cookie',
      },
      body: JSON.stringify({ note: 'synthetic-private-body' }),
    });
    assert.equal(response.status, 204);
    assert.equal((await fetch(`${base}/unknown/synthetic-private-unmatched`)).status, 404);
    assert.equal(entries.length, 2);
    assert.match(entries[0], /^POST \/records\/:id 204 /);
    assert.match(entries[1], /^GET \[unmatched\] 404 /);
    assert.doesNotMatch(entries.join(''), /synthetic-private/);
  } finally {
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});
