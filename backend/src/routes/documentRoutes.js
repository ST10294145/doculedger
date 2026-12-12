import { Router } from 'express';
import multer from 'multer';
import crypto from 'crypto';
import { fileTypeFromBuffer } from 'file-type';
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

// "inv - 001" and "INV-001" both become "INV001", so formatting differences still match
export function normalizeInvoiceNumber(value) {
  return (value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

// Finds possible duplicates: same invoice number, or same vendor and amount
async function findDuplicates(doc) {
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

// Upload: only Admin, Reviewer, Manager and Finance. A Viewer gets a 403.
router.post(
  '/upload',
  requireAuth,
  requireRole('Admin', 'Reviewer', 'Manager', 'Finance'),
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

export default router;