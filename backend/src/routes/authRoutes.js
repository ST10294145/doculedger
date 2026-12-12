import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import { pool } from '../db.js';
import { signToken, requireAuth, SESSION_HOURS } from '../auth.js';

const router = Router();

// Limits login attempts to slow down password guessing
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts, try again later' },
});

// What the login form must send
const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

// How the login cookie behaves. Its lifetime comes from SESSION_HOURS in auth.js
const cookieOptions = {
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  maxAge: SESSION_HOURS * 60 * 60 * 1000,
};

// Log in: check the email and password, then set the login cookie
router.post('/login', loginLimiter, async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Enter a valid email and password' });
  }
  const { email, password } = parsed.data;

  const result = await pool.query('select * from users where email = $1', [
    email.toLowerCase(),
  ]);
  const user = result.rows[0];
  const ok = user && (await bcrypt.compare(password, user.password_hash));
  if (!ok) return res.status(401).json({ error: 'Wrong email or password' });

  res.cookie('token', signToken(user), cookieOptions);
  res.json({ id: user.id, name: user.name, email: user.email, role: user.role });
});

// Log out: remove the cookie
router.post('/logout', (req, res) => {
  res.clearCookie('token', cookieOptions);
  res.json({ ok: true });
});

// Who am I? Used by the page to stay logged in after a refresh
router.get('/me', requireAuth, (req, res) => {
  res.json(req.user);
});

export default router;