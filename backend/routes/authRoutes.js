import express from 'express';
import { createAuthController } from '../controllers/authController.js';
import { portalOnly, portalProtect } from '../middleware/portalAuth.js';
import { createGoogleAuthController } from '../controllers/googleAuthController.js';

const router = express.Router();
const authController = createAuthController();
const googleController = createGoogleAuthController();

router.post('/register', authController.register);
router.post('/login', authController.login);
router.get('/google-status', googleController.status);
router.get('/google-start', googleController.start);
router.get('/google-callback', googleController.callback);
router.post('/google-logout', googleController.logout);
const noStoreAuthResponse = (_req, res, next) => {
  // Do not store private data, even if authorization fails.
  res.set('Cache-Control', 'private, no-store');
  res.vary('Authorization');
  res.vary('Cookie');
  return next();
};
router.get('/me', noStoreAuthResponse, portalProtect, authController.currentUser);
router.get('/private', noStoreAuthResponse, portalProtect, portalOnly, authController.privateArea);

export default router;
