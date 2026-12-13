import { Router } from 'express';
import { z } from 'zod';
import PDFDocument from 'pdfkit';
import ExcelJS from 'exceljs';
import { pool } from '../db.js';
import { requireAuth } from '../auth.js';

const router = Router();

const round2 = (n) => Math.round(n * 100) / 100;

// Makes an error that carries an HTTP status code
function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

// A real calendar date written as YYYY-MM-DD
const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((s) => !Number.isNaN(Date.parse(s)));

// The filters every report understands (all optional)
const filterSchema = z.object({
  from: dateString.optional(),
  to: dateString.optional(),
  vendor: z.string().trim().max(200).optional(),
  type: z.enum(['invoice', 'credit_note']).optional(),
  status: z.enum(['All', 'Pending', 'Approved', 'Rejected']).optional(),
  minAmount: z.coerce.number().optional(),
  maxAmount: z.coerce.number().optional(),
});

// Turns the filters into SQL "where" text plus its values.
// Only fixed text goes into the SQL. User values always travel as $1, $2... parameters.
function buildWhere(f) {
  const where = [`d.status <> 'Draft'`]; // drafts are never reported
  const params = [];
  const add = (sql, value) => {
    params.push(value);
    where.push(sql.replace('?', `$${params.length}`));
  };
  if (f.from) add('d.invoice_date >= ?', f.from);
  if (f.to) add('d.invoice_date <= ?', f.to);
  if (f.vendor) add('d.vendor ilike ?', `%${f.vendor}%`);
  if (f.type) add('d.doc_type = ?', f.type);
  if (f.status !== 'All') add('d.status = ?', f.status);
  // Amount filters use the size of the amount, so a credit note of -425 matches "min 400"
  if (f.minAmount != null) add('abs(d.amount) >= ?', f.minAmount);
  if (f.maxAmount != null) add('abs(d.amount) <= ?', f.maxAmount);
  return { clause: where.join(' and '), params };
}

// Pieces of SQL shared by several reports. Credit notes are stored as negatives,
// so a plain sum() already subtracts them.
const INVOICES = `coalesce(sum(case when d.doc_type = 'invoice' then d.amount end), 0)::float8`;
const CREDITS = `coalesce(sum(case when d.doc_type = 'credit_note' then d.amount end), 0)::float8`;

// Each report says: its title, its columns and its SQL.
// "w" is an optional column width hint, used only by the PDF.
// To add a new report, add one entry here.
const REPORTS = {
  spend: {
    title: 'Spend summary',
    columns: [
      { key: 'month', label: 'Month', type: 'text' },
      { key: 'documents', label: 'Documents', type: 'number' },
      { key: 'invoices', label: 'Invoices', type: 'money' },
      { key: 'credit_notes', label: 'Credit notes', type: 'money' },
      { key: 'net_spend', label: 'Net spend', type: 'money' },
    ],
    sql: (where) => `
      select to_char(d.invoice_date, 'YYYY-MM') as month,
             count(*)::int as documents,
             ${INVOICES} as invoices,
             ${CREDITS} as credit_notes,
             coalesce(sum(d.amount), 0)::float8 as net_spend
      from documents d where ${where}
      group by 1 order by 1`,
  },

  vendors: {
    title: 'Vendor analysis',
    columns: [
      { key: 'vendor', label: 'Vendor', type: 'text', w: 3 },
      { key: 'documents', label: 'Documents', type: 'number' },
      { key: 'invoices', label: 'Invoices', type: 'money' },
      { key: 'credit_notes', label: 'Credit notes', type: 'money' },
      { key: 'net_spend', label: 'Net spend', type: 'money' },
      { key: 'share', label: 'Share of spend', type: 'percent' },
    ],
    sql: (where) => `
      select min(d.vendor) as vendor,
             count(*)::int as documents,
             ${INVOICES} as invoices,
             ${CREDITS} as credit_notes,
             coalesce(sum(d.amount), 0)::float8 as net_spend
      from documents d where ${where}
      group by lower(trim(d.vendor))
      order by sum(d.amount) desc`,
    // Adds each vendor's share of the total spend
    after: (rows) => {
      const total = rows.reduce((sum, r) => sum + r.net_spend, 0);
      return rows.map((r) => ({ ...r, share: total ? (r.net_spend / total) * 100 : 0 }));
    },
  },

  status: {
    title: 'Approval status',
    columns: [
      { key: 'label', label: 'Status', type: 'text' },
      { key: 'documents', label: 'Documents', type: 'number' },
      { key: 'net_amount', label: 'Net amount', type: 'money' },
    ],
    sql: (where) => `
      select case when d.status = 'Pending'
                  then 'Pending (stage ' || d.current_stage || ')'
                  else d.status end as label,
             count(*)::int as documents,
             coalesce(sum(d.amount), 0)::float8 as net_amount
      from documents d where ${where}
      group by 1 order by 1`,
  },

  vat: {
    title: 'Tax / VAT report',
    columns: [
      { key: 'month', label: 'Month', type: 'text' },
      { key: 'excl_vat', label: 'Total excl. VAT', type: 'money' },
      { key: 'vat_invoices', label: 'VAT on invoices', type: 'money' },
      { key: 'vat_credit_notes', label: 'VAT on credit notes', type: 'money' },
      { key: 'net_vat', label: 'Net VAT', type: 'money' },
      { key: 'incl_vat', label: 'Total incl. VAT', type: 'money' },
    ],
    sql: (where) => `
      select to_char(d.invoice_date, 'YYYY-MM') as month,
             coalesce(sum(d.amount - coalesce(d.vat_amount, 0)), 0)::float8 as excl_vat,
             coalesce(sum(case when d.doc_type = 'invoice' then d.vat_amount end), 0)::float8 as vat_invoices,
             coalesce(sum(case when d.doc_type = 'credit_note' then d.vat_amount end), 0)::float8 as vat_credit_notes,
             coalesce(sum(d.vat_amount), 0)::float8 as net_vat,
             coalesce(sum(d.amount), 0)::float8 as incl_vat
      from documents d where ${where}
      group by 1 order by 1`,
  },

  list: {
    title: 'Document list',
    columns: [
      { key: 'id', label: '#', type: 'text', w: 0.7 },
      { key: 'kind', label: 'Type', type: 'text', w: 1.3 },
      { key: 'vendor', label: 'Vendor', type: 'text', w: 3 },
      { key: 'invoice_number', label: 'Invoice no.', type: 'text', w: 1.6 },
      { key: 'invoice_date', label: 'Date', type: 'text', w: 1.4 },
      { key: 'status', label: 'Status', type: 'text', w: 1.2 },
      { key: 'vat_amount', label: 'VAT', type: 'money' },
      { key: 'amount', label: 'Amount', type: 'money' },
    ],
    sql: (where) => `
      select '#' || d.id as id,
             case when d.doc_type = 'credit_note' then 'Credit note' else 'Invoice' end as kind,
             d.vendor,
             d.invoice_number,
             to_char(d.invoice_date, 'YYYY-MM-DD') as invoice_date,
             d.status,
             coalesce(d.vat_amount, 0)::float8 as vat_amount,
             d.amount::float8 as amount
      from documents d where ${where}
      order by d.invoice_date desc, d.id desc`,
  },
};

// A "Total" row: adds up every number, money and percent column
function makeTotals(columns, rows) {
  const totals = { [columns[0].key]: 'Total' };
  for (const c of columns.slice(1)) {
    if (c.type === 'text') continue;
    totals[c.key] = round2(rows.reduce((sum, r) => sum + (r[c.key] || 0), 0));
  }
  return totals;
}

// Runs one report. The screen and both exports all use this one function.
export async function runReport(type, query) {
  const report = REPORTS[type];
  if (!report) throw httpError(404, 'Unknown report');

  // Empty filter boxes arrive as "", so drop them before checking
  const cleaned = Object.fromEntries(Object.entries(query).filter(([, v]) => v !== ''));
  const parsed = filterSchema.safeParse(cleaned);
  if (!parsed.success) throw httpError(400, 'Please check the filters');

  const filters = { ...parsed.data, status: parsed.data.status ?? 'All' };
  const { clause, params } = buildWhere(filters);
  const result = await pool.query(report.sql(clause), params);

  let rows = report.after ? report.after(result.rows) : result.rows;
  // Round money and percent values to 2 decimals
  rows = rows.map((r) => {
    const row = { ...r };
    for (const c of report.columns) {
      if (c.type === 'money' || c.type === 'percent') row[c.key] = round2(row[c.key]);
    }
    return row;
  });

  return {
    type,
    title: report.title,
    filters,
    columns: report.columns,
    rows,
    totals: makeTotals(report.columns, rows),
  };
}

// ---------- Export helpers ----------

// One line that says which filters were used, printed at the top of each file
function describeFilters(f) {
  const parts = [`Status: ${f.status === 'All' ? 'all submitted documents' : f.status}`];
  if (f.type) parts.push(`Type: ${f.type === 'invoice' ? 'invoices only' : 'credit notes only'}`);
  if (f.vendor) parts.push(`Vendor contains "${f.vendor}"`);
  if (f.from) parts.push(`From ${f.from}`);
  if (f.to) parts.push(`To ${f.to}`);
  if (f.minAmount != null) parts.push(`Min amount ${f.minAmount}`);
  if (f.maxAmount != null) parts.push(`Max amount ${f.maxAmount}`);
  return parts.join(' | ');
}

// Money as plain text for the PDF, like "R 2 530,00" or "-R 425,50"
function pdfMoney(n) {
  const sign = n < 0 ? '-' : '';
  const [whole, cents] = Math.abs(n).toFixed(2).split('.');
  return `${sign}R ${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')},${cents}`;
}

function pdfCell(value, column) {
  if (value == null || value === '') return '';
  if (column.type === 'money') return pdfMoney(value);
  if (column.type === 'percent') return `${value}%`;
  return String(value);
}

// Builds the Excel file. Money cells are real numbers, so Excel can add and sort them.
async function sendExcel(res, report, name) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(report.title.slice(0, 31));

  ws.addRow([report.title]).font = { bold: true, size: 14 };
  ws.addRow([describeFilters(report.filters)]);
  ws.addRow([`Created ${new Date().toLocaleString('en-ZA')}. Credit notes are negative and reduce totals.`]);
  ws.addRow([]);

  const header = ws.addRow(report.columns.map((c) => c.label));
  header.font = { bold: true };
  for (const row of report.rows) ws.addRow(report.columns.map((c) => row[c.key]));
  const total = ws.addRow(report.columns.map((c) => report.totals[c.key] ?? ''));
  total.font = { bold: true };

  // Column widths and number formats for the table rows
  report.columns.forEach((c, i) => {
    ws.getColumn(i + 1).width = c.type === 'text' ? 28 : 18;
    let format = null;
    if (c.type === 'money') format = '"R" #,##0.00;[Red]-"R" #,##0.00';
    if (c.type === 'percent') format = '0.00"%"';
    if (!format) return;
    for (let r = header.number + 1; r <= total.number; r++) {
      ws.getRow(r).getCell(i + 1).numFmt = format;
    }
  });

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${name}.xlsx"`);
  await wb.xlsx.write(res);
  res.end();
}

// Builds the PDF: a title, the filters used, then the table on landscape pages
function sendPdf(res, report, name) {
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 40 });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${name}.pdf"`);
  doc.pipe(res);

  doc.font('Helvetica-Bold').fontSize(18).text(report.title);
  doc.font('Helvetica').fontSize(9).moveDown(0.3).text(describeFilters(report.filters));
  doc.text(`Created ${new Date().toLocaleString('en-ZA')}. Credit notes are negative and reduce totals.`);
  doc.moveDown();

  if (report.rows.length === 0) {
    doc.fontSize(11).text('No documents match these filters.');
    doc.end();
    return;
  }

  // Column widths: text columns get more room than number columns
  const weight = (c) => c.w ?? (c.type === 'text' ? 2 : 1.3);
  const weightSum = report.columns.reduce((sum, c) => sum + weight(c), 0);
  const left = doc.page.margins.left;
  const usable = doc.page.width - left - doc.page.margins.right;
  const widths = report.columns.map((c) => (weight(c) / weightSum) * usable);
  const xs = widths.map((_, i) => left + widths.slice(0, i).reduce((sum, w) => sum + w, 0));
  const rowH = 20;
  let y = doc.y;

  // Draws one table row at the current y position
  function drawRow(values, bold) {
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(9);
    values.forEach((v, i) => {
      doc.text(v, xs[i] + 3, y + 5, {
        width: widths[i] - 6,
        height: rowH - 5,
        ellipsis: true,
        align: report.columns[i].type === 'text' ? 'left' : 'right',
      });
    });
    doc.moveTo(left, y + rowH).lineTo(left + usable, y + rowH).strokeColor('#cccccc').stroke();
    y += rowH;
  }

  // Starts a new page when the next row would not fit
  function newPageIfFull() {
    if (y + rowH > doc.page.maxY()) {
      doc.addPage();
      y = doc.page.margins.top;
      return true;
    }
    return false;
  }

  const headerValues = report.columns.map((c) => c.label);
  drawRow(headerValues, true);
  for (const row of report.rows) {
    if (newPageIfFull()) drawRow(headerValues, true); // repeat the header on each page
    drawRow(report.columns.map((c) => pdfCell(row[c.key], c)), false);
  }
  newPageIfFull();
  drawRow(report.columns.map((c) => pdfCell(report.totals[c.key], c)), true);
  doc.end();
}

// ---------- Routes ----------

// Download a report as a file: /api/reports/spend/export?format=pdf&status=Approved ...
router.get('/:type/export', requireAuth, async (req, res) => {
  try {
    const format = req.query.format;
    if (!['pdf', 'xlsx'].includes(format)) throw httpError(400, 'Choose pdf or xlsx');
    const report = await runReport(req.params.type, req.query);

    const day = new Date().toISOString().slice(0, 10);
    const name = `${report.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${day}`;
    if (format === 'xlsx') await sendExcel(res, report, name);
    else sendPdf(res, report, name);
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    throw err;
  }
});

// Every logged-in role can read reports
router.get('/:type', requireAuth, async (req, res) => {
  try {
    res.json(await runReport(req.params.type, req.query));
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    throw err;
  }
});

export default router;