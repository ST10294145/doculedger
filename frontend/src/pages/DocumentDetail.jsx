import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Layout from '../components/Layout';
import { money, dateTime } from '../format';

const STEPS = [
  { stage: 1, label: 'Reviewer' },
  { stage: 2, label: 'Manager' },
  { stage: 3, label: 'Finance' },
];

// Plain-English text for each audit log action
const ACTION_TEXT = {
  uploaded: 'Uploaded the document',
  submitted: 'Submitted for approval',
  approved: 'Approved',
  rejected: 'Rejected',
  resubmitted: 'Resubmitted after changes',
};

// Decides the colour of each step in the progress bar
function stepClass(doc, stage) {
  if (doc.status === 'Approved') return 'done';
  if (doc.status === 'Pending' || doc.status === 'Rejected') {
    if (stage < doc.current_stage) return 'done';
    if (stage === doc.current_stage) return doc.status === 'Rejected' ? 'rejected' : 'current';
  }
  return '';
}

export default function DocumentDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [comment, setComment] = useState('');
  const [reason, setReason] = useState('');
  const [rejecting, setRejecting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  // Loads the document, its audit trail and what this user may do
  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/documents/${id}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Could not load this document');
      setData(body);
      setLoadError('');
    } catch (err) {
      setLoadError(err.message);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  // Sends an approve or reject request, then reloads the page data
  async function act(action, body) {
    setBusy(true);
    setActionError('');
    try {
      const res = await fetch(`/api/documents/${id}/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(result.error || 'Something went wrong');
      setComment('');
      setReason('');
      setRejecting(false);
      await load();
    } catch (err) {
      setActionError(err.message);
    } finally {
      setBusy(false);
    }
  }

  // Deletes the document, then goes back to the list
  async function removeDocument() {
    setBusy(true);
    setActionError('');
    try {
      const res = await fetch(`/api/documents/${id}`, { method: 'DELETE' });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(result.error || 'Could not delete this document');
      navigate('/documents');
    } catch (err) {
      setActionError(err.message);
      setConfirmDelete(false);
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
  if (!data) {
    return (
      <Layout>
        <p>Loading...</p>
      </Layout>
    );
  }

  const { document: doc, audit, duplicates, canAct, canActReason } = data;
  const isImage = doc.file_mime.startsWith('image/');
  const fileUrl = `/api/documents/${doc.id}/file`;

  return (
    <Layout>
      <div className="card">
        <Link to="/documents">Back to documents</Link>
        <h2>
          Document #{doc.id} <span className={`badge ${doc.status}`}>{doc.status}</span>
        </h2>

        <div className="steps">
          {STEPS.map((s) => {
            const cls = stepClass(doc, s.stage);
            return (
              <div key={s.stage} className={`step ${cls}`}>
                {cls === 'done' ? '✓ ' : ''}Stage {s.stage}: {s.label}
              </div>
            );
          })}
        </div>

        {doc.status === 'Rejected' && (
          <p className="msg-error">Rejected: {doc.rejection_reason}</p>
        )}

        {duplicates.length > 0 && (
          <div className="warn">
            <strong>Possible duplicate</strong>
            <ul>
              {duplicates.map((d) => (
                <li key={d.id}>
                  <Link to={`/documents/${d.id}`}>Document #{d.id}</Link>
                  {d.reason ? `: ${d.reason}` : ''}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="card">
        <h3>Details</h3>
        <div className="detail-grid">
          <span className="muted">Type</span>
          <span>{doc.doc_type === 'credit_note' ? 'Credit note' : 'Invoice'}</span>
          <span className="muted">Vendor</span>
          <span>{doc.vendor}</span>
          <span className="muted">Invoice number</span>
          <span>{doc.invoice_number}</span>
          <span className="muted">Invoice date</span>
          <span>{doc.invoice_date}</span>
          <span className="muted">VAT</span>
          <span>{money(doc.vat_amount)}</span>
          <span className="muted">Total</span>
          <span>{money(doc.amount)}</span>
          <span className="muted">Uploaded by</span>
          <span>{doc.uploaded_by_name}</span>
          <span className="muted">Uploaded on</span>
          <span>{dateTime(doc.created_at)}</span>
        </div>
      </div>

      <div className="card">
        <h3>Your action</h3>
        {actionError && <p className="msg-error">{actionError}</p>}

        {canAct ? (
          <>
            <input
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Comment (optional)"
              maxLength={500}
            />
            <div className="row">
              <button disabled={busy} onClick={() => act('approve', { comment })}>
                Approve
              </button>
              <button className="secondary" disabled={busy} onClick={() => setRejecting(true)}>
                Reject
              </button>
            </div>

            {rejecting && (
              <>
                <textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Reason for rejecting (required)"
                  maxLength={500}
                  rows={3}
                />
                <div className="row">
                  <button disabled={busy || reason.trim().length < 3} onClick={() => act('reject', { reason })}>
                    Confirm reject
                  </button>
                  <button className="secondary" onClick={() => setRejecting(false)}>
                    Cancel
                  </button>
                </div>
              </>
            )}
          </>
        ) : (
          <p className="hint">{canActReason}</p>
        )}

                {data.canEdit && doc.status === 'Rejected' && (
          <p className="hint">
            The details cannot be edited. If something was wrong, delete this document and upload
            a corrected file. Otherwise you can resubmit it as it is.
          </p>
        )}

        {(data.canEdit || data.canDelete) && (
          <div className="row">
            {data.canEdit && (
              <button disabled={busy} onClick={() => act('submit', {})}>
                {doc.status === 'Rejected' ? 'Resubmit as it is' : 'Submit for approval'}
              </button>
            )}
            {data.canDelete && !confirmDelete && (
              <button className="secondary" onClick={() => setConfirmDelete(true)}>
                Delete document
              </button>
            )}
          </div>
        )}

        {data.canDelete && confirmDelete && (
          <div className="msg-error">
            <p>Delete document #{doc.id}? This cannot be undone.</p>
            <div className="row">
              <button disabled={busy} onClick={removeDocument}>
                Yes, delete
              </button>
              <button className="secondary" onClick={() => setConfirmDelete(false)}>
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="card">
        <h3>Audit trail</h3>
        <ul className="audit">
          {audit.map((a) => (
            <li key={a.id}>
              <strong>{a.name}</strong> ({a.role}): {ACTION_TEXT[a.action] || a.action}
              {a.stage ? ` at stage ${a.stage}` : ''}
              <div className="hint">{dateTime(a.created_at)}</div>
              {a.comment && <div>"{a.comment}"</div>}
            </li>
          ))}
        </ul>
      </div>

      <div className="card">
        <h3>Original file</h3>
        {isImage ? (
          <img className="preview" src={fileUrl} alt={doc.file_name} />
        ) : (
          <iframe className="preview" src={fileUrl} title={doc.file_name} />
        )}
      </div>
    </Layout>
  );
}