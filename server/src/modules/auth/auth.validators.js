import { z } from 'zod';
import { PASSWORD_MAX_LENGTH } from '../../services/password.service.js';

const email = z
  .string()
  .trim()
  .min(1, 'Enter your email address.')
  .max(254)
  .pipe(z.email('Enter a valid email address.'));
// Length and strength rules are checked by the password policy, which gives friendlier messages.
const newPassword = z.string().max(PASSWORD_MAX_LENGTH, `Use at most ${PASSWORD_MAX_LENGTH} characters.`);

export const loginSchema = {
  body: z.object({
    email,
    password: z.string().min(1, 'Enter your password.').max(PASSWORD_MAX_LENGTH),
  }),
};

export const activateSchema = {
  body: z.object({
    token: z.string().min(20, 'This activation link is not complete.').max(200),
    password: newPassword,
  }),
};

export const forgotPasswordSchema = {
  body: z.object({ email }),
};

export const resetPasswordSchema = {
  body: z.object({
    token: z.string().min(20, 'This reset link is not complete.').max(200),
    password: newPassword,
  }),
};

export const changePasswordSchema = {
  body: z.object({
    currentPassword: z.string().min(1, 'Enter your current password.').max(PASSWORD_MAX_LENGTH),
    newPassword,
  }),
};

export const reauthSchema = {
  body: z.object({ password: z.string().min(1, 'Enter your password.').max(PASSWORD_MAX_LENGTH) }),
};

export const sessionIdSchema = {
  params: z.object({ id: z.coerce.number().int().positive() }),
};

// Two-step sign-in (5D-1): a 6-digit code or a recovery code such as ABCDE-FGHJK.
const code = z.string().trim().min(1, 'Enter the code.').max(20, 'This code is too long.');

export const mfaVerifySchema = {
  body: z.object({ challenge: z.string().min(20).max(300), code }).strict(),
};

export const mfaCodeSchema = {
  body: z.object({ code }).strict(),
};
