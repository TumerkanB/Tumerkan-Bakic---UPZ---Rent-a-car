import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { authenticate } from '../../middleware/auth.js';
import { createPasswordResetLimiter } from '../../middleware/rateLimit.js';
import { validate } from '../../middleware/validate.js';
import {
  changeStaffPasswordSchema,
  forgotPasswordSchema,
  loginBodySchema,
  resetPasswordSchema,
  resetPasswordTokenQuerySchema,
  updateStaffProfileSchema,
  type ChangeStaffPasswordInput,
  type ForgotPasswordInput,
  type LoginInput,
  type ResetPasswordInput,
  type UpdateStaffProfileInput,
} from './auth.schema.js';
import { changeStaffPassword, loginUser, updateStaffProfile } from './auth.service.js';
import {
  requestPasswordReset,
  resetPasswordWithToken,
  validatePasswordResetToken,
} from './passwordReset.service.js';

export const authRouter = Router();

const passwordResetLimiter = createPasswordResetLimiter();

const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { code: 'RATE_LIMITED', message: 'Too many login attempts, please try again later' } },
});

authRouter.post('/login', loginRateLimiter, validate({ body: loginBodySchema }), async (req, res) => {
  const { username, password } = req.body as LoginInput;
  const result = await loginUser(username, password);
  res.json(result);
});

authRouter.post(
  '/forgot-password',
  passwordResetLimiter,
  validate({ body: forgotPasswordSchema }),
  async (req, res) => {
    const { email } = req.body as ForgotPasswordInput;
    const result = await requestPasswordReset('staff', email);
    res.json(result);
  },
);

authRouter.get(
  '/reset-password/validate',
  validate({ query: resetPasswordTokenQuerySchema }),
  async (req, res) => {
    const { token } = req.query as { token: string };
    const result = await validatePasswordResetToken('staff', token);
    res.json(result);
  },
);

authRouter.post(
  '/reset-password',
  passwordResetLimiter,
  validate({ body: resetPasswordSchema }),
  async (req, res) => {
    const { token, newPassword } = req.body as ResetPasswordInput;
    const result = await resetPasswordWithToken('staff', token, newPassword);
    res.json(result);
  },
);

authRouter.post(
  '/change-password',
  authenticate,
  validate({ body: changeStaffPasswordSchema }),
  async (req, res) => {
    const { currentPassword, newPassword } = req.body as ChangeStaffPasswordInput;
    const result = await changeStaffPassword(req.user!.userID, currentPassword, newPassword);
    res.json(result);
  },
);

authRouter.get('/me', authenticate, (req, res) => {
  res.json({ user: req.user });
});

authRouter.patch(
  '/profile',
  authenticate,
  validate({ body: updateStaffProfileSchema }),
  async (req, res) => {
    const { email } = req.body as UpdateStaffProfileInput;
    const result = await updateStaffProfile(req.user!.userID, email);
    res.json(result);
  },
);
