import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash, generateKeyPairSync } from 'node:crypto';
import express from 'express';
import jwt from 'jsonwebtoken';
import { OAuth2Client } from 'google-auth-library';
import { createGoogleAuthController, getGoogleConfig, googleAuthConstants, googleExchange, readGoogleSession, validateGoogleClaims } from './googleAuthController.js';
import { createAuthController } from './authController.js';
import { createPortalProtect, portalOnly, shouldConnectAuthDatabase } from '../middleware/portalAuth.js';
import { protect } from '../middleware/auth.js';

// Synthetic identity and keys only; the true owner email is never in the repo.
const config = {
  clientId: 'fixture-client.apps.googleusercontent.com',
  clientSecret: 'synthetic-client-secret',
  sessionSecret: 'synthetic-session-signing-secret-not-production',
  ownerEmail: 'fixture.owner@gmail.com',
  origin: 'https://www.negrumarius.com',
  redirectUri: 'https://www.negrumarius.com/api/auth/google-callback',
};
const claims = (nonce = 'fixture-nonce') => ({
  iss: 'https://accounts.google.com', aud: config.clientId,
  exp: Math.floor(Date.now() / 1000) + 600, email_verified: true,
  email: config.ownerEmail, sub: 'fixture-google-subject', nonce, name: 'Owner Fixture',
});
const { STATE_COOKIE, SESSION_COOKIE } = googleAuthConstants;
const setCookies = response => response.headers.getSetCookie();
const cookieValue = (cookie, name) => decodeURIComponent(cookie.slice(name.length + 1).split(';')[0]);
const sessionSet = response => setCookies(response).find(cookie => cookie.startsWith(SESSION_COOKIE + '=') && cookieValue(cookie, SESSION_COOKIE));
const cookiePair = cookie => cookie.split(';')[0];

const envKeys = ['GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','GOOGLE_SESSION_SECRET','GOOGLE_OWNER_EMAIL','JWT_SECRET'];
const withGoogleEnv = (overrides = {}) => {
  const old = Object.fromEntries(envKeys.map(key => [key, process.env[key]]));
  Object.assign(process.env, {
    GOOGLE_CLIENT_ID: config.clientId, GOOGLE_CLIENT_SECRET: config.clientSecret,
    GOOGLE_SESSION_SECRET: config.sessionSecret, GOOGLE_OWNER_EMAIL: config.ownerEmail,
    JWT_SECRET: 'separate-synthetic-legacy-signing-secret', ...overrides,
  });
  return () => { for (const [key, value] of Object.entries(old)) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  } };
};

test('Google login remains disabled until all server settings are valid and session key is separate', () => {
  const restore = withGoogleEnv();
  try {
    assert.equal(getGoogleConfig()?.ownerEmail, config.ownerEmail);
    process.env.GOOGLE_OWNER_EMAIL = config.ownerEmail + ',other@gmail.com';
    assert.equal(getGoogleConfig(), null);
    process.env.GOOGLE_OWNER_EMAIL = config.ownerEmail;
    process.env.GOOGLE_SESSION_SECRET = process.env.JWT_SECRET;
    assert.equal(getGoogleConfig(), null);
    process.env.GOOGLE_SESSION_SECRET = config.sessionSecret;
    delete process.env.GOOGLE_CLIENT_SECRET;
    assert.equal(getGoogleConfig(), null);
  } finally { restore(); }
});

test('only the single verified owner may enter; reject spoof, alias, bad issuer/audience/expiry/nonce', () => {
  const correct = claims();
  assert.deepEqual(validateGoogleClaims(correct, config, correct.nonce), {
    sub: correct.sub, email: config.ownerEmail, name: correct.name,
  });
  for (const changes of [
    { email: 'another@gmail.com' }, { email: 'fixture.owner+alias@gmail.com' },
    { email: 'fixtureowner@gmail.com' }, { email_verified: false }, { email_verified: 'true' },
    { iss: 'https://lookalike.invalid' }, { aud: 'wrong-audience.apps.googleusercontent.com' },
    { azp: 'another-client' }, { exp: Math.floor(Date.now() / 1000) - 1 },
    { exp: '9999999999' }, { nonce: 'another-nonce' }, { sub: '' },
  ]) assert.throws(() => validateGoogleClaims({ ...correct, ...changes }, config, correct.nonce), /Unverified Google identity/);
});

test('real Google library verifies RSA signature using only the supplied synthetic public key', async () => {
  const pair = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const wrongPair = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const publicPem = pair.publicKey.export({ type: 'spki', format: 'pem' });
  const issue = (payload, key = pair.privateKey) => jwt.sign(payload, key, { algorithm: 'RS256', keyid: 'fixture-kid' });
  const run = async (idToken) => googleExchange(config, 'synthetic-code', 'synthetic-verifier', () => {
    const client = new OAuth2Client(config.clientId, config.clientSecret, config.redirectUri);
    client.getToken = async ({ code, codeVerifier }) => {
      assert.equal(code, 'synthetic-code'); assert.equal(codeVerifier, 'synthetic-verifier');
      return { tokens: { id_token: idToken, access_token: 'discarded-fixture-access-token' } };
    };
    client.getFederatedSignonCertsAsync = async () => ({ certs: { 'fixture-kid': publicPem } });
    return client;
  });
  const valid = claims();
  assert.equal((await run(issue(valid))).email, config.ownerEmail);
  await assert.rejects(run(issue(valid, wrongPair.privateKey)));
  await assert.rejects(run(issue({ ...valid, iss: 'https://forged.example.invalid' })));
  await assert.rejects(run(issue({ ...valid, aud: 'other.apps.googleusercontent.com' })));
  await assert.rejects(run(issue({ ...valid, exp: Math.floor(Date.now() / 1000) - 601 })));
  const forged = issue(valid).split('.');
  forged[1] = Buffer.from(JSON.stringify({ ...valid, email: 'other@gmail.com' })).toString('base64url');
  await assert.rejects(run(forged.join('.')));
});

test('authorization flow binds state and PKCE to browser, issues scoped HttpOnly owner cookie, denies other emails and unrelated admin access', async (t) => {
  const localConfig = { ...config };
  let exchangeCalls = 0;
  const usedCodes = new Set();
  let variant = {};
  let expectedNonce;
  let expectedChallenge;
  const auth = createGoogleAuthController({ getConfig: () => localConfig, exchange: async (_cfg, code, verifier) => {
    exchangeCalls++;
    assert.equal(createHash('sha256').update(verifier).digest('base64url'), expectedChallenge);
    if (usedCodes.has(code)) throw new Error('one-time code already used');
    usedCodes.add(code);
    return { ...claims(expectedNonce), ...variant };
  } });
  const portal = createPortalProtect({ readSession: req => readGoogleSession(req, localConfig) });
  const controller = createAuthController({
    getConfiguredOwnerEmail: () => localConfig.ownerEmail,
    getConfiguredHomeAssistantUrl: () => 'https://portal-test.negrumarius.com/',
  });
  const restore = withGoogleEnv();
  const app = express();
  app.get('/api/auth/google-start', auth.start);
  app.get('/api/auth/google-callback', auth.callback);
  app.get('/api/auth/google-status', auth.status);
  app.post('/api/auth/google-logout', auth.logout);
  app.get('/api/auth/me', portal, controller.currentUser);
  app.get('/api/auth/private', portal, portalOnly, controller.privateArea);
  app.get('/legacy-admin-only', protect, (_req, res) => res.status(200).end());
  const server = app.listen(0, '127.0.0.1');
  t.after(() => { restore(); return new Promise(resolve => server.close(resolve)); });
  await new Promise(resolve => server.once('listening', resolve));
  localConfig.origin = 'http://127.0.0.1:' + server.address().port;
  localConfig.redirectUri = localConfig.origin + '/api/auth/google-callback';
  const request = (path, options = {}) => fetch(localConfig.origin + path, { redirect: 'manual', ...options });
  const start = async () => {
    const res = await request('/api/auth/google-start');
    assert.equal(res.status, 303);
    const url = new URL(res.headers.get('location'));
    assert.equal(url.origin, 'https://accounts.google.com');
    assert.equal(url.searchParams.get('redirect_uri'), localConfig.redirectUri);
    assert.equal(url.searchParams.get('scope'), 'openid email profile');
    assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
    assert.equal(url.searchParams.get('response_type'), 'code');
    assert.equal(url.searchParams.has('client_secret'), false);
    assert.equal(url.searchParams.has('code_verifier'), false);
    const cookie = setCookies(res).find(c => c.startsWith(STATE_COOKIE + '='));
    assert.match(cookie, /HttpOnly/i); assert.match(cookie, /Secure/i); assert.match(cookie, /SameSite=Lax/i);
    assert.match(cookie, /Path=\//); assert.doesNotMatch(cookie, /Domain=/i);
    expectedNonce = url.searchParams.get('nonce'); expectedChallenge = url.searchParams.get('code_challenge');
    assert.ok(expectedNonce); assert.ok(expectedChallenge);
    return { cookie: cookiePair(cookie), state: url.searchParams.get('state') };
  };
  const callback = (ctx, code, state = ctx.state, email = config.ownerEmail) => request(
    '/api/auth/google-callback?' + new URLSearchParams({ code, state, email }),
    { headers: { Cookie: ctx.cookie } },
  );
  assert.deepEqual(await (await request('/api/auth/google-status')).json(), { available: true });
  let ctx = await start();
  let res = await callback(ctx, 'wrong-state', 'attacker-state');
  assert.equal(res.headers.get('location'), '/login?google=denied');
  assert.equal(exchangeCalls, 0); assert.equal(sessionSet(res), undefined);
  res = await request('/api/auth/google-callback?code=missing-cookie&state=' + ctx.state);
  assert.equal(res.headers.get('location'), '/login?google=denied'); assert.equal(exchangeCalls, 0);
  ctx = await start(); variant = { email: 'another@gmail.com' };
  res = await callback(ctx, 'other-account', ctx.state, config.ownerEmail);
  assert.equal(res.headers.get('location'), '/login?google=denied'); assert.equal(sessionSet(res), undefined);
  ctx = await start(); variant = { nonce: 'spoofed' };
  res = await callback(ctx, 'wrong-nonce'); assert.equal(res.headers.get('location'), '/login?google=denied');
  ctx = await start(); variant = { email_verified: false };
  res = await callback(ctx, 'unverified-email'); assert.equal(res.headers.get('location'), '/login?google=denied');
  ctx = await start(); variant = {};
  res = await callback(ctx, 'owner-code', ctx.state, 'client-spoof@example.invalid');
  assert.equal(res.status, 303); assert.equal(res.headers.get('location'), '/private');
  const session = sessionSet(res); assert.ok(session);
  assert.match(session, /HttpOnly/i); assert.match(session, /Secure/i); assert.match(session, /SameSite=Lax/i);
  assert.match(session, /Path=\//); assert.doesNotMatch(session, /Domain=/i);
  assert.match(res.headers.get('cache-control'), /no-store/);
  const headers = { Cookie: cookiePair(session) };
  const me = await (await request('/api/auth/me', { headers })).json();
  assert.equal(me.email, config.ownerEmail); assert.equal(me.isAdmin, false);
  assert.equal(me.portalAccess, true); assert.equal(me.authProvider, 'google'); assert.equal(me.token, undefined);
  const area = await (await request('/api/auth/private', { headers })).json();
  assert.equal(area.homeAssistant.url, 'https://portal-test.negrumarius.com/');
  assert.equal((await request('/legacy-admin-only', { headers })).status, 401);
  assert.equal((await request('/legacy-admin-only', { headers: { Authorization: 'Bearer ' + cookieValue(session, SESSION_COOKIE) } })).status, 401);
  assert.equal((await callback(ctx, 'owner-code')).headers.get('location'), '/login?google=denied');
  assert.equal((await request('/api/auth/google-logout', { method: 'POST', headers: { ...headers, Origin: 'https://evil.invalid' } })).status, 403);
  const out = await request('/api/auth/google-logout', { method: 'POST', headers: { ...headers, Origin: localConfig.origin } });
  assert.equal(out.status, 204);
  assert.ok(setCookies(out).some(c => c.startsWith(SESSION_COOKIE + '=;')));
  assert.equal((await request('/api/auth/private')).status, 401);
  localConfig.ownerEmail = 'different@gmail.com';
  assert.equal((await request('/api/auth/private', { headers })).status, 401);
});

test('the Vercel auth adapter skips DB connection only for stateless Google or anonymous reads', () => {
  for (const path of ['google-start','google-callback','google-status','google-logout','me','private']) {
    assert.equal(shouldConnectAuthDatabase({ url: '/api/auth/' + path + '?state=fixture', headers: {} }), false);
  }
  for (const path of ['me','private','login']) assert.equal(shouldConnectAuthDatabase({ url: '/api/auth/' + path, headers: { authorization: 'Bearer legacy-fixture' } }), true);
});
