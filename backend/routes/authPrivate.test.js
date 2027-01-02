import assert from 'node:assert/strict';
import test from 'node:test';
import jwt from 'jsonwebtoken';
import app from '../app.js';
import User from '../models/User.js';
import { getHomeAssistantUrl } from '../controllers/authController.js';

const syntheticKey = 'synthetic-home-portal-unit-test-key-not-production';
const homeUrl = 'https://portal-test.negrumarius.com/casa-3d/casa-3d';

test('validates the dedicated HTTPS destination without accepting credentials or unrelated origins', () => {
  assert.equal(getHomeAssistantUrl(homeUrl), homeUrl);
  assert.equal(getHomeAssistantUrl('https://portal-test.negrumarius.com'), 'https://portal-test.negrumarius.com/');
  for (const invalid of [undefined, '', 'not a URL', 'javascript:alert(1)', 'http://portal-test.negrumarius.com', 'https://portal-test.negrumarius.com.evil.invalid/', 'https://evil.invalid/', 'https://negrumarius.com/', 'https://www.negrumarius.com/', 'https://portal-test.negrumarius.com:8443/', 'https://user:pass@portal-test.negrumarius.com/', homeUrl + '?token=private', homeUrl + '#token']) {
    assert.equal(getHomeAssistantUrl(invalid), null, String(invalid));
  }
});

test('private route verifies live admin identity, fails closed, and never caches the destination', async (t) => {
  // In-process Express HTTP test; injected database fake and synthetic JWTs.
  const previous = { JWT_SECRET: process.env.JWT_SECRET, HOME_ASSISTANT_URL: process.env.HOME_ASSISTANT_URL, HOME_ASSISTANT_OWNER_EMAIL: process.env.HOME_ASSISTANT_OWNER_EMAIL, findById: User.findById };
  process.env.JWT_SECRET = syntheticKey;
  process.env.HOME_ASSISTANT_URL = homeUrl;
  process.env.HOME_ASSISTANT_OWNER_EMAIL = ' Owner@Example.invalid ';
  User.findById = (id) => ({
    select: async () => ({ owner: { name: 'Owner Fixture', email: 'owner@example.invalid', isAdmin: true }, otherAdmin: { name: 'Other Fixture', email: 'other@example.invalid', isAdmin: true }, visitor: { name: 'Visitor Fixture', email: 'visitor@example.invalid', isAdmin: false } })[id] || null,
  });
  const server = app.listen(0, '127.0.0.1');
  t.after(() => {
    User.findById = previous.findById;
    for (const key of ['JWT_SECRET', 'HOME_ASSISTANT_URL', 'HOME_ASSISTANT_OWNER_EMAIL']) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
    return new Promise((resolve) => server.close(resolve));
  });
  await new Promise((resolve, reject) => {
    if (server.listening) return resolve();
    server.once('listening', resolve);
    server.once('error', reject);
  });
  const path = 'http://127.0.0.1:' + server.address().port + '/api/auth/private';
  const request = async (token) => {
    const response = await fetch(path, { headers: token ? { Authorization: 'Bearer ' + token } : {} });
    assert.match(response.headers.get('cache-control'), /no-store/);
    assert.match(response.headers.get('vary'), /Authorization/i);
    return { status: response.status, body: await response.json() };
  };
  const sign = (id, extra = {}) => jwt.sign({ id, ...extra }, syntheticKey, { expiresIn: '10m' });
  for (const [token, expected] of [[undefined, 401], ['untrusted', 401], [sign('revoked'), 401], [sign('visitor', { isAdmin: true }), 403]]) {
    const result = await request(token);
    assert.equal(result.status, expected);
    assert.equal(result.body.homeAssistant, undefined);
    assert.doesNotMatch(JSON.stringify(result.body), /portal-test.negrumarius.com/);
  }
  const verified = await request(sign('owner'));
  assert.equal(verified.status, 200);
  assert.deepEqual(verified.body.homeAssistant, { url: homeUrl });
  assert.deepEqual((await request(sign('otherAdmin'))).body.homeAssistant, { url: null });
  delete process.env.HOME_ASSISTANT_OWNER_EMAIL;
  assert.deepEqual((await request(sign('owner'))).body.homeAssistant, { url: null });
  process.env.HOME_ASSISTANT_OWNER_EMAIL = 'owner@example.invalid';
  delete process.env.HOME_ASSISTANT_URL;
  assert.deepEqual((await request(sign('owner'))).body.homeAssistant, { url: null });
  process.env.HOME_ASSISTANT_URL = 'https://not-our-home.invalid/';
  assert.deepEqual((await request(sign('owner'))).body.homeAssistant, { url: null });
});
