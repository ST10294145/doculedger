import { Fragment } from 'react';
import { money } from '../format';

// AI confidence below this gets a warning
const LOW = 0.7;

// The details shown. "conf" is the matching key in the AI confidence data.
// To show another detail, add one line here.
const FIELDS = [
  { key: 'vendor', label: 'Vendor', conf: 'vendor' },
  { key: 'invoice_number', label: 'Invoice number', conf: 'invoice_number' },
  { key: 'invoice_date', label: 'Date', conf: 'invoice_date' },
  { key: 'vat_amount', label: 'VAT amount', conf: 'vat_amount', isMoney: true },
  { key: 'amount', label: 'Total amount (incl. VAT)', conf: 'total_amount', isMoney: true },
];

const isEmpty = (value) => value === null || value === undefined || value === '';

// Shows what the AI read from the document. This is read-only: nobody edits these details.
export default function ReviewForm({ doc, duplicates }) {
  // Did the AI miss this one, or was it unsure?
  function needsCheck(field) {
    const c = doc.ai_confidence?.[field.conf];
    return (c != null && c < LOW) || isEmpty(doc[field.key]);
  }

  function show(field) {
    const value = doc[field.key];
    if (isEmpty(value)) return 'Not found';
    return field.isMoney ? money(Number(value)) : value;
  }

  return (
    <>
      {duplicates.length > 0 && (
        <div className="warn">
          <strong>Possible duplicate</strong>
          {duplicates.map((d) => (
            <p key={d.id}>
              #{d.id} {d.vendor} {d.invoice_number} ({d.amount}), {d.status}: {d.reason}
            </p>
          ))}
        </div>
      )}

      <div className="detail-grid">
        <span className="muted">Document type</span>
        <span>{doc.doc_type === 'credit_note' ? 'Credit note' : 'Invoice'}</span>

        {FIELDS.map((f) => (
          <Fragment key={f.key}>
            <span className="muted">{f.label}</span>
            <span className={needsCheck(f) ? 'low' : ''}>
              {show(f)}
              {needsCheck(f) && <span className="hint"> The AI was not sure about this one</span>}
            </span>
          </Fragment>
        ))}
      </div>

      {doc.doc_type === 'credit_note' && (
        <p className="muted">Credit notes are saved as negative amounts.</p>
      )}
    </>
  );
}