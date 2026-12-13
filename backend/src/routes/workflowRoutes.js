import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db.js';
import { requireAuth, requireRole } from '../auth.js';
import { findDuplicates } from './documentRoutes.js';

const router = Router();

// Which roles may act at each approval stage (Admin can act at any stage)
const STAGE_ROLES = {
  1: ['Reviewer', 'Admin'],
  2: ['Manager', 'Admin'],
  3: ['Finance', 'Admin'],
};

// Everyone who can approve something (Viewers can only look)
const APPROVER_ROLES = ['Admin', 'Reviewer', 'Manager', 'Finance'];

const approveSchema = z.object({ comment: z.string().trim().max(500).optional() });
const rejectSchema = z.object({ reason: z.string().trim().min(3).max(500) });

// Loads one document (without the file itself) plus the uploader's name.
// Drafts are private: only the uploader and Admin can see them.
async function loadDoc(req, res) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    res.status(404).json({ error: 'Document not found' });
    return null;
  }
  const r = await pool.query(
    `select d.id, d.doc_type, d.status, d.current_stage, d.uploaded_by, d.file_name,
            d.file_mime, d.file_size, d.vendor, d.invoice_number, d.invoice_number_normalized,
            d.invoice_date, d.vat_amount, d.amount, d.ai_model, d.rejection_reason,
            d.created_at, d.updated_at, u.name as uploaded_by_name
     from documents d join users u on u.id = d.uploaded_by
     where d.id = $1`,
    [id]
  );
  const doc = r.rows[0];
  const hidden =
    doc &&
    doc.status === 'Draft' &&
    doc.uploaded_by !== req.user.id &&
    req.user.role !== 'Admin';
  if (!doc || hidden) {
    res.status(404).json({ error: 'Document not found' });
    return null;
  }
  return doc;
}

// Admin can delete anything. The uploader can delete their own Draft or Rejected document.
function canDelete(doc, user) {
  if (user.role === 'Admin') return true;
  return doc.uploaded_by === user.id && ['Draft', 'Rejected'].includes(doc.status);
}

// Can this user approve or reject this document right now?
async function checkCanAct(doc, user) {
  if (doc.status !== 'Pending') {
    return { ok: false, reason: 'This document is not waiting for approval' };
  }
  const allowed = STAGE_ROLES[doc.current_stage];
  if (!allowed.includes(user.role)) {
    return { ok: false, reason: `Waiting for ${allowed.join(' or ')}` };
  }
  // Only count approvals made since the last submit or resubmit
  const before = await pool.query(
    `select 1 from audit_log
     where document_id = $1 and user_id = $2 and action = 'approved'
       and id > coalesce((select max(id) from audit_log
                          where document_id = $1
                          and action in ('submitted', 'resubmitted')), 0)
     limit 1`,
    [doc.id, user.id]
  );
  // Admin is exempt: Admin has full control and may approve every stage
  if (user.role !== 'Admin' && before.rows.length > 0) {
    return { ok: false, reason: 'You already approved this document at another stage' };
  }
  return { ok: true };
}

// List all documents (Viewers included). Other people's drafts stay hidden.
router.get('/', requireAuth, async (req, res) => {
  const r = await pool.query(
    `select d.id, d.doc_type, d.status, d.current_stage, d.vendor, d.invoice_number,
            d.invoice_date, d.vat_amount, d.amount, d.created_at,
            u.name as uploaded_by_name
     from documents d join users u on u.id = d.uploaded_by
     where d.status <> 'Draft' or d.uploaded_by = $1 or $2::text = 'Admin'
     order by d.id desc`,
    [req.user.id, req.user.role]
  );
  res.json(r.rows);
});

// One document with its audit trail, duplicate warnings and what this user can do
router.get('/:id', requireAuth, async (req, res) => {
  const doc = await loadDoc(req, res);
  if (!doc) return;

  const audit = await pool.query(
    `select a.id, a.action, a.stage, a.comment, a.created_at, u.name, u.role
     from audit_log a join users u on u.id = a.user_id
     where a.document_id = $1 order by a.id`,
    [doc.id]
  );
  const duplicates = await findDuplicates(doc);
  const check = await checkCanAct(doc, req.user);
  const canEdit =
    (doc.uploaded_by === req.user.id || req.user.role === 'Admin') &&
    ['Draft', 'Rejected'].includes(doc.status);

  res.json({
    document: doc,
    audit: audit.rows,
    duplicates,
    canAct: check.ok,
    canActReason: check.reason || null,
    canEdit,
    canDelete: canDelete(doc, req.user),
  });
});

// The original uploaded file, shown inside the page
router.get('/:id/file', requireAuth, async (req, res) => {
  const doc = await loadDoc(req, res);
  if (!doc) return;
  const r = await pool.query(
    'select file_data, file_mime, file_name from documents where id = $1',
    [doc.id]
  );
  const f = r.rows[0];
  // Helmet's default content policy stops Chrome from showing PDFs in a frame.
  // This is safe here: the type was checked on upload and "nosniff" stays on.
  res.removeHeader('Content-Security-Policy');
  res.setHeader('Content-Type', f.file_mime);
  res.setHeader(
    'Content-Disposition',
    `inline; filename*=UTF-8''${encodeURIComponent(f.file_name)}`
  );
  res.send(f.file_data);
});

// Approve at the current stage
router.post('/:id/approve', requireAuth, requireRole(...APPROVER_ROLES), async (req, res) => {
  const doc = await loadDoc(req, res);
  if (!doc) return;
  const check = await checkCanAct(doc, req.user);
  if (!check.ok) return res.status(403).json({ error: check.reason });

  const parsed = approveSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: 'Comment is too long' });

  const stage = doc.current_stage;
  const isFinal = stage === 3;

  // The "where" makes sure two people can't act on the same stage at once
  const updated = await pool.query(
    `update documents set current_stage = $1, status = $2, updated_at = now()
     where id = $3 and status = 'Pending' and current_stage = $4`,
    [isFinal ? 3 : stage + 1, isFinal ? 'Approved' : 'Pending', doc.id, stage]
  );
  if (updated.rowCount === 0) {
    return res.status(409).json({ error: 'This document was just updated, please refresh' });
  }

  await pool.query(
    `insert into audit_log (document_id, user_id, action, stage, comment)
     values ($1, $2, 'approved', $3, $4)`,
    [doc.id, req.user.id, stage, parsed.data.comment || null]
  );

  if (isFinal) {
    // Fully approved: tell the uploader
    await pool.query(
      'insert into notifications (user_id, document_id, message) values ($1, $2, $3)',
      [doc.uploaded_by, doc.id, `Document #${doc.id} was fully approved`]
    );
  } else {
    // Tell everyone who can act at the next stage
    await pool.query(
      `insert into notifications (user_id, document_id, message)
       select id, $1, $2 from users where role = any($3)`,
      [doc.id, `Document #${doc.id} is waiting for your approval`, STAGE_ROLES[stage + 1]]
    );
  }
  res.json({ ok: true });
});

// Reject: a reason is required, and the document goes back to the uploader
router.post('/:id/reject', requireAuth, requireRole(...APPROVER_ROLES), async (req, res) => {
  const doc = await loadDoc(req, res);
  if (!doc) return;
  const check = await checkCanAct(doc, req.user);
  if (!check.ok) return res.status(403).json({ error: check.reason });

  const parsed = rejectSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res.status(400).json({ error: 'A reason is required to reject (at least 3 characters)' });
  }
  const reason = parsed.data.reason;

  const updated = await pool.query(
    `update documents set status = 'Rejected', rejection_reason = $1, updated_at = now()
     where id = $2 and status = 'Pending' and current_stage = $3`,
    [reason, doc.id, doc.current_stage]
  );
  if (updated.rowCount === 0) {
    return res.status(409).json({ error: 'This document was just updated, please refresh' });
  }

  await pool.query(
    `insert into audit_log (document_id, user_id, action, stage, comment)
     values ($1, $2, 'rejected', $3, $4)`,
    [doc.id, req.user.id, doc.current_stage, reason]
  );
  await pool.query(
    'insert into notifications (user_id, document_id, message) values ($1, $2, $3)',
    [doc.uploaded_by, doc.id, `Document #${doc.id} was rejected: ${reason}`]
  );
  res.json({ ok: true });
});

// Delete a document and everything linked to it, in one safe step
router.delete('/:id', requireAuth, async (req, res) => {
  const doc = await loadDoc(req, res);
  if (!doc) return;
  if (!canDelete(doc, req.user)) {
    return res.status(403).json({ error: 'You do not have permission to delete this document' });
  }

  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query('delete from notifications where document_id = $1', [doc.id]);
    await client.query('delete from audit_log where document_id = $1', [doc.id]);
    await client.query('delete from documents where id = $1', [doc.id]);
    await client.query('commit');
  } catch (err) {
    await client.query('rollback'); // undo everything if any step failed
    throw err;
  } finally {
    client.release();
  }
  console.log(`Document ${doc.id} deleted by user ${req.user.id}`);
  res.json({ ok: true });
});

export default router;