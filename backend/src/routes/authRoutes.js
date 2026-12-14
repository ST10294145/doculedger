import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import { pool } from '../db.js';
import {
  signToken, readToken, requireAuth,
  SESSION_HOURS, SINGLE_SESSION, ACTIVE_MINUTES,
} from '../auth.js';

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

  // One person per account. Only someone with the right password gets to see this message.
  const sessionId = crypto.randomUUID();
  if (SINGLE_SESSION) {
    // Someone logging in again from the browser that already holds this account's session is fine
    const own = readToken(req.cookies.token);
    const ownSession = own && own.id === user.id ? own.sid ?? null : null;

    // One query decides: take the account only if nobody is using it,
    // so two logins at the same moment cannot both get in
    const claimed = await pool.query(
      `update users set session_id = $1, last_seen = now()
       where id = $2
         and (session_id is null
              or last_seen is null
              or last_seen < now() - $3::int * interval '1 minute'
              or session_id = $4)
       returning id`,
      [sessionId, user.id, ACTIVE_MINUTES, ownSession]
    );
    if (claimed.rows.length === 0) {
      return res.status(409).json({
        error: 'This account is already in use by someone else. Try again in a couple of minutes.',
      });
    }
  }

  res.cookie('token', signToken(user, sessionId), cookieOptions);
  res.json({ id: user.id, name: user.name, email: user.email, role: user.role });
});

// Log out: free the account so someone else can log in, then remove the cookie
router.post('/logout', async (req, res) => {
  const payload = readToken(req.cookies.token);
  if (SINGLE_SESSION && payload) {
    try {
      await pool.query(
        'update users set session_id = null, last_seen = null where id = $1 and session_id = $2',
        [payload.id, payload.sid ?? null]
      );
    } catch (err) {
      console.error('Logout cleanup failed:', err.message);
    }
  }
  res.clearCookie('token', cookieOptions);
  res.json({ ok: true });
});

// Who am I? Used by the page to stay logged in after a refresh
router.get('/me', requireAuth, (req, res) => {
  res.json(req.user);
});

export default router;