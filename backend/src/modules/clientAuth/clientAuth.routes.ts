import { Router } from 'express';
import { authenticateClient } from '../../middleware/auth.js';
import {
  createAvailabilityCheckLimiter,
  createLoginLimiter,
  createPasswordResetLimiter,
  createRegistrationLimiter,
} from '../../middleware/rateLimit.js';
import { validate } from '../../middleware/validate.js';
import {
  requestPasswordReset,
  resetPasswordWithToken,
  validatePasswordResetToken,
} from '../auth/passwordReset.service.js';
import {
  checkAvailabilityQuerySchema,
  clientLoginSchema,
  clientRegisterSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  resetPasswordTokenQuerySchema,
  type ClientLoginInput,
  type ClientRegisterInput,
  type ForgotPasswordInput,
  type ResetPasswordInput,
} from './clientAuth.schema.js';
import { checkClientAvailability, loginClient, registerClient } from './clientAuth.service.js';

export const clientAuthRouter = Router();

const clientLoginLimiter = createLoginLimiter();
const clientRegisterLimiter = createRegistrationLimiter();
const clientAvailabilityLimiter = createAvailabilityCheckLimiter();
const clientPasswordResetLimiter = createPasswordResetLimiter();

clientAuthRouter.get(
  '/check-availability',
  clientAvailabilityLimiter,
  validate({ query: checkAvailabilityQuerySchema }),
  async (req, res) => {
    const query = req.query as { email?: string; phone?: string; username?: string };
    const result = await checkClientAvailability(query);
    res.json(result);
  },
);

clientAuthRouter.post('/login', clientLoginLimiter, validate({ body: clientLoginSchema }), async (req, res) => {
  const { username, password } = req.body as ClientLoginInput;
  const result = await loginClient(username, password);
  res.json(result);
});

clientAuthRouter.post(
  '/register',
  clientRegisterLimiter,
  validate({ body: clientRegisterSchema }),
  async (req, res) => {
    const input = req.body as ClientRegisterInput;
    const result = await registerClient(input);
    res.status(201).json(result);
  },
);

clientAuthRouter.post(
  '/forgot-password',
  clientPasswordResetLimiter,
  validate({ body: forgotPasswordSchema }),
  async (req, res) => {
    const { email } = req.body as ForgotPasswordInput;
    const result = await requestPasswordReset('client', email);
    res.json(result);
  },
);

clientAuthRouter.get(
  '/reset-password/validate',
  validate({ query: resetPasswordTokenQuerySchema }),
  async (req, res) => {
    const { token } = req.query as { token: string };
    const result = await validatePasswordResetToken('client', token);
    res.json(result);
  },
);

clientAuthRouter.post(
  '/reset-password',
  clientPasswordResetLimiter,
  validate({ body: resetPasswordSchema }),
  async (req, res) => {
    const { token, newPassword } = req.body as ResetPasswordInput;
    const result = await resetPasswordWithToken('client', token, newPassword);
    res.json(result);
  },
);

clientAuthRouter.get('/me', authenticateClient, (req, res) => {
  res.json({ client: req.client });
});
