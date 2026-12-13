import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Layout from '../components/Layout';
import ReviewForm from '../components/ReviewForm';
import { api } from '../api';

// Fix a Draft or a Rejected document, then send it (back) into approval
export default function EditDocument() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [doc, setDoc] = useState(null);
  const [form, setForm] = useState(null);
  const [duplicates, setDuplicates] = useState([]);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  // Load the document and fill the form with its current values
  useEffect(() => {
    api(`/api/documents/${id}`)
      .then((data) => {
        if (!data.canEdit) {
          setLoadError('You cannot edit this document');
          return;
        }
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
      })
      .catch((err) => setLoadError(err.message));
  }, [id]);

  // Saves the corrected fields
  async function save() {
    const data = await api(`/api/documents/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    });
    setDuplicates(data.duplicates);
  }

  async function handleSave() {
    setError('');
    setMessage('');
    setBusy(true);
    try {
      await save();
      setMessage('Saved');
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }

  // Save, then send it into the approval workflow and go back to the document
  async function handleSubmit() {
    setError('');
    setMessage('');
    setBusy(true);
    try {
      await save();
      await api(`/api/documents/${id}/submit`, { method: 'POST' });
      navigate(`/documents/${id}`);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  if (loadError) {
    return (
      <Layout>
        <div className="card">
          <p className="msg-error">{loadError}</p>
          <Link to="/documents">Back to documents</Link>
        </div>
      </Layout>
    );
  }
  if (!doc) {
    return (
      <Layout>
        <p>Loading...</p>
      </Layout>
    );
  }

  const rejected = doc.status === 'Rejected';
  const fileUrl = `/api/documents/${doc.id}/file`;

  return (
    <Layout>
      <div className="card">
        <Link to={`/documents/${doc.id}`}>Back to document</Link>
        <h2>
          {rejected ? 'Fix and resubmit' : 'Edit draft'} #{doc.id}
        </h2>

        {rejected && <p className="msg-error">Rejected: {doc.rejection_reason}</p>}

        <ReviewForm form={form} setForm={setForm} duplicates={duplicates} />

        {error && <p className="msg-error">{error}</p>}
        {message && <p className="success">{message}</p>}
        <div className="row">
          <button className="secondary" disabled={busy} onClick={handleSave}>
            Save changes
          </button>
          <button disabled={busy} onClick={handleSubmit}>
            {rejected ? 'Resubmit for approval' : 'Submit for approval'}
          </button>
        </div>
      </div>

      <div className="card">
        <h3>Original file</h3>
        {doc.file_mime.startsWith('image/') ? (
          <img className="preview" src={fileUrl} alt={doc.file_name} />
        ) : (
          <iframe className="preview" src={fileUrl} title={doc.file_name} />
        )}
      </div>
    </Layout>
  );
}