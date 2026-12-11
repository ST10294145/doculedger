import jwt from 'jsonwebtoken';
import { pool } from './db.js';

export function signToken(user) {
  return jwt.sign({ id: user.id }, process.env.JWT_SECRET, { expiresIn: '8h' });
}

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

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'You do not have permission' });
    }
    next();
  };
}