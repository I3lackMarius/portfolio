import { adminOnly, protect } from './auth.js';
import { readGoogleSession } from '../controllers/googleAuthController.js';

// A Google owner cookie does not grant isAdmin and is not accepted by protect().
// Only the two personal-portal routes use this middleware.
export const createPortalProtect = ({ readSession = readGoogleSession, legacyProtect = protect } = {}) =>
  (req, res, next) => {
    const user = readSession(req);
    if (user) {
      req.user = user;
      req.authProvider = 'google';
      return next();
    }
    return legacyProtect(req, res, next);
  };

export const portalProtect = createPortalProtect();
export const portalOnly = (req, res, next) => {
  if (req.authProvider === 'google' && req.user?.portalAccess === true) return next();
  return adminOnly(req, res, next);
};

const statelessRoutes = new Set([
  '/api/auth/google-start', '/api/auth/google-callback',
  '/api/auth/google-status', '/api/auth/google-logout',
]);
// Avoid requiring a DB connection for Google redirects, cookies or anonymous
// reads. Legacy bearer authentication still goes through the DB-backed guard.
export const shouldConnectAuthDatabase = (req) => {
  const pathname = new URL(req.url, 'http://local.invalid').pathname.toLowerCase().replace(/\/$/, '');
  if (statelessRoutes.has(pathname)) return false;
  if (pathname === '/api/auth/me' || pathname === '/api/auth/private') {
    return Boolean(req.headers.authorization?.startsWith('Bearer ')) && !readGoogleSession(req);
  }
  return true;
};
