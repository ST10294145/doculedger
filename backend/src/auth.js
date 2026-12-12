import jwt from 'jsonwebtoken';
import { pool } from './db.js';

// How long a login lasts, in hours. This is the ONLY place to change it.
export const SESSION_HOURS = 8;

// Makes the login token, valid for SESSION_HOURS
export function signToken(user) {
  return jwt.sign({ id: user.id }, process.env.JWT_SECRET, {
    expiresIn: `${SESSION_HOURS}h`,
  });
}

// Checks the login cookie and loads the user
export async function requireAuth(req, res, next) {
  const token = req.cookies.token;
  if (!token) return res.status(401).json({ error: 'Not logged in' });
  try {
    const { id } = jwt.verify(token, process.env.JWT_SECRET);
    const result = await pool.query(
      'select id, name, email, role from users where id = $1',
      [id]
    );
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