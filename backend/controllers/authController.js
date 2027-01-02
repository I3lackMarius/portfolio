import jwt from 'jsonwebtoken';
import User from '../models/User.js';

// A portal link must be an HTTPS address on the dedicated Home Assistant host.
// This is configuration, never a proxy or a credential. Fail closed if absent or invalid.
export const getHomeAssistantUrl = (value) => {
  try {
    const url = new URL(value);
    if (
      url.protocol !== 'https:' ||
      !(/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.negrumarius\.com$/).test(url.hostname) ||
      url.hostname === 'www.negrumarius.com' ||
      url.port || url.username || url.password || url.search || url.hash
    ) return null;
    return url.href;
  } catch {
    return null;
  }
};

const isConfiguredOwner = (user, configuredEmail) =>
  typeof user?.email === 'string' &&
  typeof configuredEmail === 'string' &&
  configuredEmail.trim().length > 0 &&
  user.email.trim().toLowerCase() === configuredEmail.trim().toLowerCase();

const publicUser = (user) => ({
  _id: String(user._id),
  name: user.name,
  email: user.email,
  isAdmin: Boolean(user.isAdmin),
});

export const createAuthController = ({
  UserModel = User,
  getConfiguredHomeAssistantUrl = () => process.env.HOME_ASSISTANT_URL,
  getConfiguredOwnerEmail = () => process.env.HOME_ASSISTANT_OWNER_EMAIL,
  signToken = (userId) => {
    if (!process.env.JWT_SECRET) {
      throw new Error('JWT_SECRET is required for authentication');
    }

    return jwt.sign({ id: userId }, process.env.JWT_SECRET, {
      expiresIn: '1d',
    });
  },
} = {}) => ({
  login: async (req, res, next) => {
    const { email, password } = req.body ?? {};

    if (
      typeof email !== 'string' ||
      typeof password !== 'string' ||
      !email.trim() ||
      !password
    ) {
      return res.status(400).json({ message: 'Email and password are required' });
    }

    try {
      const user = await UserModel.findOne({
        email: email.trim().toLowerCase(),
      }).select('+password');

      if (!user || !(await user.matchPassword(password))) {
        return res
          .status(401)
          .json({ message: 'Invalid credentials', code: 'INVALID_CREDENTIALS' });
      }

      return res.json({
        ...publicUser(user),
        token: signToken(user._id),
      });
    } catch (error) {
      return next(error);
    }
  },
  register: (_req, res) =>
    res.status(403).json({ message: 'Public registration is disabled' }),
  currentUser: (req, res) => res.json({
    ...publicUser(req.user),
    ...(req.authProvider === 'google' ? { authProvider: 'google', portalAccess: true } : {}),
  }),
  privateArea: (req, res) =>
    res.json({
      message: 'Private area access granted',
      user: { name: req.user.name },
      homeAssistant: {
        url: isConfiguredOwner(req.user, getConfiguredOwnerEmail())
          ? getHomeAssistantUrl(getConfiguredHomeAssistantUrl())
          : null,
      },
    }),
});
