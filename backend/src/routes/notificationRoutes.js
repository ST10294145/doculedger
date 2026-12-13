import { Router } from 'express';
import { pool } from '../db.js';
import { requireAuth } from '../auth.js';

const router = Router();

// The 30 newest notifications for the logged-in user
router.get('/', requireAuth, async (req, res) => {
  const r = await pool.query(
    `select id, document_id, message, is_read, created_at
     from notifications where user_id = $1
     order by id desc limit 30`,
    [req.user.id]
  );
  res.json(r.rows);
});

// Mark all of this user's notifications as read
router.post('/read-all', requireAuth, async (req, res) => {
  await pool.query(
    'update notifications set is_read = true where user_id = $1 and is_read = false',
    [req.user.id]
  );
  res.json({ ok: true });
});

// Mark one notification as read (only if it belongs to this user)
router.post('/:id/read', requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'Bad id' });
  await pool.query(
    'update notifications set is_read = true where id = $1 and user_id = $2',
    [id, req.user.id]
  );
  res.json({ ok: true });
});

export default router;