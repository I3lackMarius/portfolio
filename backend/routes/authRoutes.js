import express from 'express';
import { createAuthController } from '../controllers/authController.js';
import { adminOnly, protect } from '../middleware/auth.js';

const router = express.Router();
const authController = createAuthController();

router.post('/register', authController.register);
router.post('/login', authController.login);
router.get('/me', protect, authController.currentUser);
router.get('/private', (req, res, next) => {
  // Do not store the private response, even if authentication or authorization fails.
  res.set('Cache-Control', 'private, no-store');
  res.vary('Authorization');
  return next();
}, protect, adminOnly, authController.privateArea);

export default router;
