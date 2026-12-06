import { z } from 'zod';

export const loginBodySchema = z.object({
  username: z.string().trim().min(1, 'Username is required'),
  password: z.string().min(1, 'Password is required'),
});

export const changeStaffPasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters').max(128),
});

export const updateStaffProfileSchema = z.object({
  email: z.string().trim().email('Valid email is required').max(255),
});

export const forgotPasswordSchema = z.object({
  email: z
    .string()
    .trim()
    .email('Valid email is required')
    .max(255)
    .refine((val) => !/\s/.test(val), 'Email cannot contain spaces'),
});

export const resetPasswordTokenQuerySchema = z.object({
  token: z.string().trim().min(1, 'Reset token is required').max(256),
});

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(1, 'Reset token is required').max(256),
  newPassword: z.string().min(8, 'Password must be at least 8 characters').max(128),
});

export type LoginInput = z.infer<typeof loginBodySchema>;
export type ChangeStaffPasswordInput = z.infer<typeof changeStaffPasswordSchema>;
export type UpdateStaffProfileInput = z.infer<typeof updateStaffProfileSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
