import jwt from 'jsonwebtoken';
import { pool } from './db.js';

// How long a login lasts, in hours. This is the ONLY place to change it.
export const SESSION_HOURS = 1;

// One person per account at a time. Set to false to allow shared logins.
export const SINGLE_SESSION = true;

// An account counts as "in use" if its person did something in the last few minutes.
// The page checks for notifications every 15 seconds, which keeps an open tab "active".
export const ACTIVE_MINUTES = 2;

// Makes the login token, valid for SESSION_HOURS. "sid" is this login's own session id.
export function signToken(user, sessionId) {
  return jwt.sign({ id: user.id, sid: sessionId }, process.env.JWT_SECRET, {
    expiresIn: `${SESSION_HOURS}h`,
  });
}

// Reads a login token. Gives { id, sid } or null if it is missing, fake or expired.
export function readToken(token) {
  if (!token) return null;
  try {
    return jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return null;
  }
}

// Checks the login cookie and loads the user
export async function requireAuth(req, res, next) {
  const payload = readToken(req.cookies.token);
  if (!payload) return res.status(401).json({ error: 'Not logged in' });
  try {
    // With single session on, the token must match the account's current session.
    // The same query also marks the user as active right now.
    const result = SINGLE_SESSION
      ? await pool.query(
          `update users set last_seen = now()
           where id = $1 and session_id = $2
           returning id, name, email, role`,
          [payload.id, payload.sid ?? null]
        )
      : await pool.query('select id, name, email, role from users where id = $1', [
          payload.id,
        ]);
    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Not logged in' });
    }
    req.user = result.rows[0];
    next();
  } catch {
    res.status(401).json({ error: 'Not logged in' });
  }
}

// Blocks users whose role is not in the allowed list
export function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'You do not have permission' });
    }
    next();
  };
}