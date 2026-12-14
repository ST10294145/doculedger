import { useState } from 'react';
import { Link } from 'react-router-dom';
import ReviewForm from './ReviewForm';
import { api } from '../api';

// The upload box and the read-only review. "onChange" tells the page to refresh its list.
export default function UploadPanel({ onChange }) {
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [doc, setDoc] = useState(null); // the saved draft, with the details the AI read
  const [duplicates, setDuplicates] = useState([]);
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
      setDoc(data.document);
      setDuplicates(data.duplicates);
      onChange(); // the new Draft now shows in the list
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }

  // Step 2: send it into the approval workflow
  async function handleSubmit() {
    setError('');
    setBusy(true);
    try {
      await api(`/api/documents/${doc.id}/submit`, { method: 'POST' });
      setSubmitted(true);
      onChange();
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }

  // Back to the start, ready for another file
  function reset() {
    setFile(null);
    setDoc(null);
    setDuplicates([]);
    setSubmitted(false);
    setError('');
  }

  // The AI read something wrong? Delete this draft and start again with a clearer file
  async function handleDiscard() {
    setError('');
    setBusy(true);
    try {
      const res = await fetch(`/api/documents/${doc.id}`, { method: 'DELETE' });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(result.error || 'Could not discard this upload');
      reset();
      onChange();
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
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

  // The AI must have found every main detail, because nobody can fill in the gaps
  const missing = !doc.vendor || !doc.invoice_number || !doc.invoice_date || doc.amount == null;

  return (
    <div className="card">
      <h2>Details read from the document</h2>
      <p className="muted">
        File: {doc.file_name}. The AI read these details and they cannot be edited. If something
        looks wrong, discard this upload and try a clearer file.
      </p>

      <ReviewForm doc={doc} duplicates={duplicates} />

      {missing && (
        <p className="msg-error">
          The AI could not read every detail, so this cannot be submitted. Discard it and upload a
          clearer file.
        </p>
      )}
      {error && <p className="msg-error">{error}</p>}
      <div className="row">
        <button disabled={busy || missing} onClick={handleSubmit}>
          Submit for approval
        </button>
        <button className="secondary" disabled={busy} onClick={handleDiscard}>
          Discard and upload again
        </button>
      </div>
    </div>
  );
}