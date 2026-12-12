import { useState } from 'react';
import { Link } from 'react-router-dom';

// AI confidence below this gets highlighted for the user to double check
const LOW = 0.7;

// The form fields. "conf" is the matching key in the AI confidence data.
const FIELDS = [
  { key: 'vendor', label: 'Vendor', type: 'text', conf: 'vendor' },
  { key: 'invoice_number', label: 'Invoice number', type: 'text', conf: 'invoice_number' },
  { key: 'invoice_date', label: 'Date', type: 'date', conf: 'invoice_date' },
  { key: 'vat_amount', label: 'VAT amount', type: 'number', conf: 'vat_amount' },
  { key: 'amount', label: 'Total amount (incl. VAT)', type: 'number', conf: 'total_amount' },
];

// Small helper: calls the API and returns the JSON, or throws the error message
async function api(url, options) {
  const res = await fetch(url, options);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Something went wrong');
  return data;
}

export default function Upload() {
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [doc, setDoc] = useState(null); // the saved draft
  const [form, setForm] = useState(null); // the editable fields
  const [duplicates, setDuplicates] = useState([]);
  const [message, setMessage] = useState('');
  const [submitted, setSubmitted] = useState(false);

  // Step 1: send the file to the server, which reads it with AI
  async function handleUpload(e) {
    e.preventDefault();
    setError('');
    if (!file) return setError('Choose a file first');
    if (file.size > 4 * 1024 * 1024) return setError('File is too large (max 4 MB)');

    setBusy(true);
    try {
      const body = new FormData();
      body.append('file', file);
      const data = await api('/api/documents/upload', { method: 'POST', body });
      const d = data.document;
      setDoc(d);
      setDuplicates(data.duplicates);
      setForm({
        doc_type: d.doc_type,
        vendor: d.vendor || '',
        invoice_number: d.invoice_number || '',
        invoice_date: d.invoice_date || '',
        vat_amount: d.vat_amount ?? '',
        amount: d.amount ?? '',
      });
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }

  // Step 2: save the corrected fields
  async function save() {
    const data = await api(`/api/documents/${doc.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    });
    setDuplicates(data.duplicates);
    return data;
  }

  async function handleSave() {
    setError('');
    setMessage('');
    try {
      await save();
      setMessage('Saved');
    } catch (err) {
      setError(err.message);
    }
  }

  // Step 3: save, then send it into the approval workflow
  async function handleSubmit() {
    setError('');
    setMessage('');
    try {
      await save();
      await api(`/api/documents/${doc.id}/submit`, { method: 'POST' });
      setSubmitted(true);
    } catch (err) {
      setError(err.message);
    }
  }

  // Back to the start, ready for another file
  function reset() {
    setFile(null);
    setDoc(null);
    setForm(null);
    setDuplicates([]);
    setMessage('');
    setSubmitted(false);
    setError('');
  }

  // Is this field uncertain (low AI confidence) or empty?
  function needsCheck(field) {
    const c = doc?.ai_confidence?.[field.conf];
    return (c != null && c < LOW) || form[field.key] === '';
  }

  return (
    <div className="page">
      <p>
        <Link to="/">← Back to dashboard</Link>
      </p>

      {submitted ? (
        <div className="card">
          <h2 className="success">Submitted for approval</h2>
          <p>Document #{doc.id} is now waiting for a Reviewer.</p>
          <button onClick={reset}>Upload another</button>
        </div>
      ) : !doc ? (
        <form className="card" onSubmit={handleUpload}>
          <h2>Upload a document</h2>
          <p className="muted">Invoices and credit notes only. PDF, PNG or JPG, max 4 MB.</p>
          <input
            type="file"
            accept=".pdf,.png,.jpg,.jpeg"
            onChange={(e) => setFile(e.target.files[0])}
          />
          {error && <p className="error">{error}</p>}
          <button type="submit" disabled={busy}>
            {busy ? 'Reading document...' : 'Upload and extract'}
          </button>
        </form>
      ) : (
        <div className="card">
          <h2>Review the extracted details</h2>
          <p className="muted">
            File: {doc.file_name}. Check every field and correct anything wrong. Highlighted
            fields are ones the AI was unsure about.
          </p>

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

          {error && <p className="error">{error}</p>}
          {message && <p className="success">{message}</p>}
          <div className="row">
            <button className="secondary" onClick={handleSave}>Save changes</button>
            <button onClick={handleSubmit}>Submit for approval</button>
          </div>
        </div>
      )}
    </div>
  );
}