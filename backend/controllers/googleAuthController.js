import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { OAuth2Client } from 'google-auth-library';

// Keep Google authentication independent of the legacy admin credential store.
// This session is valid only for the personal portal, not for DB/admin APIs.
const ORIGIN = 'https://www.negrumarius.com';
const STATE_COOKIE = '__Host-portfolioOAuth';
const SESSION_COOKIE = '__Host-portfolioGoogle';
const STATE_SECONDS = 300;
const SESSION_SECONDS = 8 * 60 * 60;
const COOKIE_OPTIONS = { httpOnly: true, secure: true, sameSite: 'lax', path: '/' };
const ISSUER = 'portfolio-google';
const STATE_AUDIENCE = 'portfolio-oauth-callback';
const SESSION_AUDIENCE = 'portfolio-personal-area';
const SESSION_SCOPE = 'personal-portal';

export const getGoogleConfig = () => {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  const sessionSecret = process.env.GOOGLE_SESSION_SECRET;
  const ownerEmail = process.env.GOOGLE_OWNER_EMAIL?.trim().toLowerCase();
  if (
    !clientId || !/^[a-zA-Z0-9._-]+\.apps\.googleusercontent\.com$/.test(clientId) ||
    !clientSecret || !sessionSecret || Buffer.byteLength(sessionSecret) < 32 ||
    sessionSecret === process.env.JWT_SECRET ||
    !ownerEmail || !/^[^\s@,;]+@gmail\.com$/.test(ownerEmail)
  ) return null;
  return {
    origin: ORIGIN,
    redirectUri: ORIGIN + '/api/auth/google-callback',
    clientId, clientSecret, sessionSecret, ownerEmail,
  };
};

const randomValue = () => randomBytes(32).toString('base64url');
const keyFor = (config, purpose) => createHmac('sha256', config.sessionSecret).update(purpose).digest();
const compare = (left, right) => {
  if (typeof left !== 'string' || typeof right !== 'string') return false;
  const a = Buffer.from(left); const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
};
const getCookie = (req, name) => {
  const values = (req.headers.cookie || '').split(';').map(part => part.trim())
    .filter(part => part.startsWith(name + '='));
  if (values.length !== 1) return null;
  try { return decodeURIComponent(values[0].slice(name.length + 1)); } catch { return null; }
};
const privateResponse = (res) => {
  res.set('Cache-Control', 'private, no-store');
  res.set('Pragma', 'no-cache');
  res.set('Referrer-Policy', 'no-referrer');
  res.set('X-Robots-Tag', 'noindex, nofollow');
  res.vary('Cookie');
};
const canonicalHost = (req, config) => compare(req.get('host')?.toLowerCase(), new URL(config.origin).host.toLowerCase());

export const validateGoogleClaims = (payload, config, nonce, now = Math.floor(Date.now() / 1000)) => {
  if (
    !payload ||
    !['accounts.google.com', 'https://accounts.google.com'].includes(payload.iss) ||
    payload.aud !== config.clientId ||
    (payload.azp !== undefined && payload.azp !== config.clientId) ||
    !Number.isInteger(payload.exp) || payload.exp <= now ||
    payload.email_verified !== true ||
    !compare(payload.nonce, nonce) ||
    typeof payload.email !== 'string' || payload.email.toLowerCase() !== config.ownerEmail ||
    typeof payload.sub !== 'string' || payload.sub.length < 1 || payload.sub.length > 255 ||
    /[\u0000-\u001f\u007f]/.test(payload.sub)
  ) throw new Error('Unverified Google identity');
  return {
    sub: payload.sub,
    email: config.ownerEmail,
    name: typeof payload.name === 'string' ? payload.name.trim().slice(0, 100) : 'Owner',
  };
};

// Google's library verifies the ID-token signature using Google's public keys,
// issuer, audience and lifetime; the signed claims are checked again above.
export const googleExchange = async (
  config, code, codeVerifier,
  clientFactory = (cfg) => new OAuth2Client(cfg.clientId, cfg.clientSecret, cfg.redirectUri),
) => {
  const oauth = clientFactory(config);
  const { tokens } = await oauth.getToken({ code, codeVerifier, redirect_uri: config.redirectUri });
  if (!tokens.id_token) throw new Error('Missing Google ID token');
  const ticket = await oauth.verifyIdToken({ idToken: tokens.id_token, audience: config.clientId });
  // Access and refresh tokens are deliberately neither returned nor retained.
  return ticket.getPayload();
};

export const readGoogleSession = (req, config = getGoogleConfig()) => {
  if (!config || !compare(req.headers.host?.toLowerCase(), new URL(config.origin).host.toLowerCase())) return null;
  const token = getCookie(req, SESSION_COOKIE);
  if (!token) return null;
  try {
    const claims = jwt.verify(token, keyFor(config, 'portal-session-v1'), {
      issuer: ISSUER, audience: SESSION_AUDIENCE, algorithms: ['HS256'],
    });
    if (
      !claims || claims.scope !== SESSION_SCOPE || claims.email !== config.ownerEmail ||
      typeof claims.sub !== 'string' || !claims.sub || !Number.isInteger(claims.exp)
    ) return null;
    return {
      _id: 'google:' + claims.sub,
      email: claims.email,
      name: typeof claims.name === 'string' ? claims.name : 'Owner',
      isAdmin: false,
      portalAccess: true,
    };
  } catch { return null; }
};

export const createGoogleAuthController = ({ getConfig = getGoogleConfig, exchange = googleExchange } = {}) => ({
  status: (_req, res) => {
    privateResponse(res);
    return res.json({ available: Boolean(getConfig()) });
  },
  start: (req, res) => {
    privateResponse(res);
    const config = getConfig();
    if (!config) return res.redirect(303, '/login?google=unavailable');
    if (!canonicalHost(req, config)) return res.redirect(303, config.origin + '/api/auth/google-start');
    const state = randomValue(); const nonce = randomValue(); const verifier = randomValue();
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    const transaction = jwt.sign({ state, nonce, verifier, purpose: 'google-oauth' }, keyFor(config, 'oauth-state-v1'), {
      issuer: ISSUER, audience: STATE_AUDIENCE, algorithm: 'HS256', expiresIn: STATE_SECONDS,
    });
    res.cookie(STATE_COOKIE, transaction, { ...COOKIE_OPTIONS, maxAge: STATE_SECONDS * 1000 });
    const authorization = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    authorization.search = new URLSearchParams({
      client_id: config.clientId, redirect_uri: config.redirectUri,
      response_type: 'code', scope: 'openid email profile', access_type: 'online',
      prompt: 'select_account', state, nonce, code_challenge: challenge, code_challenge_method: 'S256',
    }).toString();
    return res.redirect(303, authorization.href);
  },
  callback: async (req, res) => {
    privateResponse(res);
    const config = getConfig();
    // Consume this browser's pending authorization on every callback.
    res.clearCookie(STATE_COOKIE, COOKIE_OPTIONS);
    if (!config || !canonicalHost(req, config)) return res.redirect(303, '/login?google=unavailable');
    let boundTransaction = false;
    try {
      const transaction = jwt.verify(getCookie(req, STATE_COOKIE) || '', keyFor(config, 'oauth-state-v1'), {
        issuer: ISSUER, audience: STATE_AUDIENCE, algorithms: ['HS256'],
      });
      if (
        transaction.purpose !== 'google-oauth' || !compare(req.query.state, transaction.state) ||
        typeof req.query.code !== 'string' || !req.query.code || req.query.code.length > 4096 ||
        typeof transaction.verifier !== 'string' || typeof transaction.nonce !== 'string' || req.query.error
      ) throw new Error('Invalid OAuth transaction');
      boundTransaction = true;
      const payload = await exchange(config, req.query.code, transaction.verifier);
      const identity = validateGoogleClaims(payload, config, transaction.nonce);
      const session = jwt.sign({ scope: SESSION_SCOPE, email: identity.email, name: identity.name }, keyFor(config, 'portal-session-v1'), {
        subject: identity.sub, issuer: ISSUER, audience: SESSION_AUDIENCE, algorithm: 'HS256', expiresIn: SESSION_SECONDS,
      });
      res.cookie(SESSION_COOKIE, session, { ...COOKIE_OPTIONS, maxAge: SESSION_SECONDS * 1000 });
      return res.redirect(303, '/private');
    } catch {
      if (boundTransaction) res.clearCookie(SESSION_COOKIE, COOKIE_OPTIONS);
      // Never log provider errors, authorization codes, tokens or identity claims.
      return res.redirect(303, '/login?google=denied');
    }
  },
  logout: (req, res) => {
    privateResponse(res);
    const origin = getConfig()?.origin || ORIGIN;
    if (!compare(req.get('origin'), origin) || !compare(req.get('host')?.toLowerCase(), new URL(origin).host.toLowerCase())) {
      return res.status(403).json({ message: 'Invalid request origin' });
    }
    res.clearCookie(SESSION_COOKIE, COOKIE_OPTIONS);
    res.clearCookie(STATE_COOKIE, COOKIE_OPTIONS);
    return res.status(204).end();
  },
});

export const googleAuthConstants = Object.freeze({ STATE_COOKIE, SESSION_COOKIE, STATE_SECONDS, SESSION_SECONDS });
