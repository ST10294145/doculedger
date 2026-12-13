import { Router } from 'express';
import multer from 'multer';
import crypto from 'crypto';
import { fileTypeFromBuffer } from 'file-type';
import { z } from 'zod';
import { pool } from '../db.js';
import { requireAuth, requireRole } from '../auth.js';
import { extractFromFile } from '../ai.js';

const router = Router();

// Max file size is 4 MB. Files are kept in memory, then saved in the database.
const MAX_SIZE = 4 * 1024 * 1024;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_SIZE, files: 1 },
});

// Only these real file types are accepted
const ALLOWED = ['application/pdf', 'image/png', 'image/jpeg'];

// Only Admin and Viewer may upload. Approvers (Reviewer, Manager, Finance) never upload,
// so nobody can approve a document they submitted themselves.
const UPLOAD_ROLES = ['Admin', 'Viewer'];

// "inv - 001" and "INV-001" both become "INV001", so formatting differences still match
export function normalizeInvoiceNumber(value) {
  return (value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

// Finds possible duplicates: same invoice number, or same vendor and amount
export async function findDuplicates(doc) {
  const found = [];
  if (doc.invoice_number_normalized) {
    const r = await pool.query(
      `select id, vendor, invoice_number, amount, status from documents
       where invoice_number_normalized = $1 and id <> $2`,
      [doc.invoice_number_normalized, doc.id]
    );
    r.rows.forEach((d) => found.push({ ...d, reason: 'Same invoice number' }));
  }
  if (doc.vendor && doc.amount != null) {
    const r = await pool.query(
      `select id, vendor, invoice_number, amount, status from documents
       where lower(trim(vendor)) = lower(trim($1)) and amount = $2 and id <> $3`,
      [doc.vendor, doc.amount, doc.id]
    );
    r.rows.forEach((d) => {
      if (!found.some((f) => f.id === d.id)) {
        found.push({ ...d, reason: 'Same vendor and amount' });
      }
    });
  }
  return found;
}

// Runs multer and turns its errors into friendly messages
function handleUpload(req, res, next) {
  upload.single('file')(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ error: 'File is too large (max 4 MB)' });
    }
    res.status(400).json({ error: 'Upload failed' });
  });
}

// Upload: only Admin and Viewer. Reviewer, Manager and Finance get a 403.
router.post(
  '/upload',
  requireAuth,
  requireRole(...UPLOAD_ROLES),
  handleUpload,
  async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'Choose a file to upload' });

    // Check the real file type from its content, not the file name
    const type = await fileTypeFromBuffer(req.file.buffer);
    if (!type || !ALLOWED.includes(type.mime)) {
      return res.status(415).json({ error: 'Only PDF, PNG or JPG files are allowed' });
    }

    // Same file uploaded before? Stop here.
    const hash = crypto.createHash('sha256').update(req.file.buffer).digest('hex');
    const sameFile = await pool.query(
      'select id from documents where file_hash = $1 limit 1',
      [hash]
    );
    if (sameFile.rows.length > 0) {
      return res.status(409).json({
        error: 'This exact file has already been uploaded',
        existingId: sameFile.rows[0].id,
      });
    }

    // Read the document with AI
    let ai;
    try {
      ai = await extractFromFile(req.file.buffer, type.mime);
    } catch (err) {
      console.error('Extraction failed:', err.message);
      return res.status(502).json({ error: 'AI could not read the file, please try again' });
    }
    const d = ai.data;
    if (!d.is_invoice_or_credit_note) {
      return res.status(422).json({ error: 'This does not look like an invoice or credit note' });
    }

    // Credit notes are stored as negative amounts so they reduce every total
    const docType = d.doc_type || 'invoice';
    const sign = docType === 'credit_note' ? -1 : 1;
    const amount = d.total_amount == null ? null : sign * Math.abs(d.total_amount);
    const vat = d.vat_amount == null ? null : sign * Math.abs(d.vat_amount);
    const date = /^\d{4}-\d{2}-\d{2}$/.test(d.invoice_date || '') ? d.invoice_date : null;

    const saved = await pool.query(
      `insert into documents
        (doc_type, status, uploaded_by, file_name, file_mime, file_size, file_hash, file_data,
         vendor, invoice_number, invoice_number_normalized, invoice_date, vat_amount, amount,
         ai_model, ai_confidence, ai_input_tokens, ai_output_tokens)
       values ($1,'Draft',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
       returning id, doc_type, status, vendor, invoice_number, invoice_number_normalized,
                 invoice_date, vat_amount, amount, ai_confidence, file_name`,
      [
        docType, req.user.id, req.file.originalname, type.mime, req.file.size, hash,
        req.file.buffer, d.vendor || null, d.invoice_number || null,
        normalizeInvoiceNumber(d.invoice_number), date, vat, amount, ai.model,
        JSON.stringify(d.confidence || {}), ai.inputTokens, ai.outputTokens,
      ]
    );
    const doc = saved.rows[0];

    // Record the upload in the audit trail
    await pool.query(
      `insert into audit_log (document_id, user_id, action) values ($1, $2, 'uploaded')`,
      [doc.id, req.user.id]
    );

    const duplicates = await findDuplicates(doc);
    res.status(201).json({ document: doc, duplicates });
  }
);

// What the review form must send back
const editSchema = z.object({
  doc_type: z.enum(['invoice', 'credit_note']),
  vendor: z.string().trim().min(1).max(200),
  invoice_number: z.string().trim().min(1).max(100),
  invoice_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  vat_amount: z.coerce.number(),
  amount: z.coerce.number(),
});

// Loads a document this user may change: their own (or any, for Admin),
// and only while it is a Draft or Rejected
async function loadEditable(req, res) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    res.status(404).json({ error: 'Document not found' });
    return null;
  }
  const r = await pool.query(
    'select id, uploaded_by, status from documents where id = $1',
    [id]
  );
  const doc = r.rows[0];
  if (!doc) {
    res.status(404).json({ error: 'Document not found' });
    return null;
  }
  if (doc.uploaded_by !== req.user.id && req.user.role !== 'Admin') {
    res.status(403).json({ error: 'You do not have permission' });
    return null;
  }
  if (!['Draft', 'Rejected'].includes(doc.status)) {
    res.status(409).json({ error: 'This document can no longer be edited' });
    return null;
  }
  return doc;
}

// Save the corrected fields
router.put('/:id', requireAuth, requireRole(...UPLOAD_ROLES), async (req, res) => {
  const doc = await loadEditable(req, res);
  if (!doc) return;

  const parsed = editSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Please fill in every field correctly' });
  }
  const f = parsed.data;

  // Credit notes are always stored as negative amounts
  const sign = f.doc_type === 'credit_note' ? -1 : 1;
  const updated = await pool.query(
    `update documents set doc_type = $1, vendor = $2, invoice_number = $3,
       invoice_number_normalized = $4, invoice_date = $5, vat_amount = $6,
       amount = $7, updated_at = now()
     where id = $8
     returning id, doc_type, status, vendor, invoice_number, invoice_number_normalized,
               invoice_date, vat_amount, amount`,
    [
      f.doc_type, f.vendor, f.invoice_number, normalizeInvoiceNumber(f.invoice_number),
      f.invoice_date, sign * Math.abs(f.vat_amount), sign * Math.abs(f.amount), doc.id,
    ]
  );
  const duplicates = await findDuplicates(updated.rows[0]);
  res.json({ document: updated.rows[0], duplicates });
});

// Submit for approval: starts the 3-step workflow at stage 1
router.post('/:id/submit', requireAuth, requireRole(...UPLOAD_ROLES), async (req, res) => {
  const doc = await loadEditable(req, res);
  if (!doc) return;

  const check = await pool.query(
    'select vendor, invoice_number, invoice_date, amount from documents where id = $1',
    [doc.id]
  );
  const d = check.rows[0];
  if (!d.vendor || !d.invoice_number || !d.invoice_date || d.amount == null) {
    return res.status(400).json({ error: 'Save all the fields before submitting' });
  }

  const action = doc.status === 'Rejected' ? 'resubmitted' : 'submitted';
  await pool.query(
    `update documents set status = 'Pending', current_stage = 1,
       rejection_reason = null, updated_at = now() where id = $1`,
    [doc.id]
  );
  await pool.query(
    'insert into audit_log (document_id, user_id, action) values ($1, $2, $3)',
    [doc.id, req.user.id, action]
  );
  // Tell every Reviewer a document is waiting for them
  await pool.query(
    `insert into notifications (user_id, document_id, message)
     select id, $1, $2 from users where role = 'Reviewer'`,
    [doc.id, `Document #${doc.id} is waiting for your review`]
  );
  res.json({ ok: true });
});

export default router;