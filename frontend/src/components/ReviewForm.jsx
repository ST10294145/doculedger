// AI confidence below this gets highlighted for the user to double check
const LOW = 0.7;

// The form fields. "conf" is the matching key in the AI confidence data.
// To add a new field to the form, add one line here.
const FIELDS = [
  { key: 'vendor', label: 'Vendor', type: 'text', conf: 'vendor' },
  { key: 'invoice_number', label: 'Invoice number', type: 'text', conf: 'invoice_number' },
  { key: 'invoice_date', label: 'Date', type: 'date', conf: 'invoice_date' },
  { key: 'vat_amount', label: 'VAT amount', type: 'number', conf: 'vat_amount' },
  { key: 'amount', label: 'Total amount (incl. VAT)', type: 'number', conf: 'total_amount' },
];

// The fields people check and correct. Used when uploading and when editing.
export default function ReviewForm({ form, setForm, aiConfidence, duplicates }) {
  // Is this field uncertain (low AI confidence) or empty?
  function needsCheck(field) {
    const c = aiConfidence?.[field.conf];
    return (c != null && c < LOW) || form[field.key] === '';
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

      <label>Document type</label>
      <select
        value={form.doc_type}
        onChange={(e) => setForm({ ...form, doc_type: e.target.value })}
      >
        <option value="invoice">Invoice</option>
        <option value="credit_note">Credit note</option>
      </select>

      {FIELDS.map((f) => (
        <div key={f.key}>
          <label>{f.label}</label>
          <input
            type={f.type}
            step="0.01"
            className={needsCheck(f) ? 'low' : ''}
            value={form[f.key]}
            onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
          />
          {needsCheck(f) && <span className="hint">Please check this field</span>}
        </div>
      ))}

      {form.doc_type === 'credit_note' && (
        <p className="muted">Credit notes are saved as negative amounts.</p>
      )}
    </>
  );
}