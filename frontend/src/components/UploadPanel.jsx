import { useState } from 'react';
import { Link } from 'react-router-dom';
import ReviewForm from './ReviewForm';
import { api } from '../api';

// The upload box and review form. "onChange" tells the page to refresh its list.
export default function UploadPanel({ onChange }) {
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
      onChange(); // the new Draft now shows in the list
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
      onChange();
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
      onChange();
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

  if (submitted) {
    return (
      <div className="card">
        <h2>Submitted for approval</h2>
        <p className="success">Document #{doc.id} is now waiting for a Reviewer.</p>
        <div className="row">
          <button onClick={reset}>Upload another</button>
          <Link to={`/documents/${doc.id}`}>View document</Link>
        </div>
      </div>
    );
  }

  if (!doc) {
    return (
      <form className="card" onSubmit={handleUpload}>
        <h2>Upload a document</h2>
        <p className="muted">Invoices and credit notes only. PDF, PNG or JPG, max 4 MB.</p>
        <input
          type="file"
          accept=".pdf,.png,.jpg,.jpeg"
          onChange={(e) => setFile(e.target.files[0])}
        />
        {error && <p className="msg-error">{error}</p>}
        <button type="submit" disabled={busy}>
          {busy ? 'Reading document...' : 'Upload and extract'}
        </button>
      </form>
    );
  }

  return (
    <div className="card">
      <h2>Review the extracted details</h2>
      <p className="muted">
        File: {doc.file_name}. Check every field and correct anything wrong. Highlighted
        fields are ones the AI was unsure about.
      </p>

      <ReviewForm
        form={form}
        setForm={setForm}
        aiConfidence={doc.ai_confidence}
        duplicates={duplicates}
      />

      {error && <p className="msg-error">{error}</p>}
      {message && <p className="success">{message}</p>}
      <div className="row">
        <button className="secondary" onClick={handleSave}>Save changes</button>
        <button onClick={handleSubmit}>Submit for approval</button>
      </div>
    </div>
  );
}