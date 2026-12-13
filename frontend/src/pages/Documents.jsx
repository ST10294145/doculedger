import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../AuthContext';
import Layout from '../components/Layout';
import UploadPanel from '../components/UploadPanel';
import { money } from '../format';

// Who a Pending document is waiting for, by stage (Admin can act at any stage)
const STAGE_NAMES = { 1: 'Reviewer', 2: 'Manager', 3: 'Finance' };

export default function Documents() {
  const { user } = useAuth();
  const [docs, setDocs] = useState([]);
  const [status, setStatus] = useState('All');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  // Only Admin and Viewer see the upload box. The server enforces this too.
  const canUpload = ['Admin', 'Viewer'].includes(user.role);

  // Loads the list. The upload box calls this again when something changes.
  const loadDocs = useCallback(async () => {
    try {
      const res = await fetch('/api/documents');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load documents');
      setDocs(data);
      setError('');
    } catch (err) {
      setError(err.message);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadDocs();
  }, [loadDocs]);

  // The status filter works on the list we already loaded
  const shown = status === 'All' ? docs : docs.filter((d) => d.status === status);

  return (
    <Layout>
      {canUpload && <UploadPanel onChange={loadDocs} />}

      <div className="card">
        <div className="row">
          <h2>Documents</h2>
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option>All</option>
            <option>Draft</option>
            <option>Pending</option>
            <option>Approved</option>
            <option>Rejected</option>
          </select>
        </div>

        {loading && <p>Loading...</p>}
        {error && <p className="msg-error">{error}</p>}
        {!loading && !error && shown.length === 0 && <p className="hint">No documents found.</p>}

        {shown.length > 0 && (
          <table className="docs">
            <thead>
              <tr>
                <th>#</th>
                <th>Type</th>
                <th>Vendor</th>
                <th>Invoice no.</th>
                <th>Date</th>
                <th>Amount</th>
                <th>Status</th>
                <th>Uploaded by</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((d) => (
                // Clicking anywhere on the row opens the document
                <tr
                  key={d.id}
                  className="clickable"
                  onClick={() => navigate(`/documents/${d.id}`)}
                >
                  <td>
                    {/* stopPropagation stops the row and the link both firing */}
                    <Link to={`/documents/${d.id}`} onClick={(e) => e.stopPropagation()}>
                      #{d.id}
                    </Link>
                  </td>
                  <td>{d.doc_type === 'credit_note' ? 'Credit note' : 'Invoice'}</td>
                  <td>{d.vendor}</td>
                  <td>{d.invoice_number}</td>
                  <td>{d.invoice_date}</td>
                  <td>{money(d.amount)}</td>
                  <td>
                    <span className={`badge ${d.status}`}>{d.status}</span>
                    {d.status === 'Pending' && (
                      <div className="hint">Waiting for {STAGE_NAMES[d.current_stage]}</div>
                    )}
                  </td>
                  <td>{d.uploaded_by_name}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </Layout>
  );
}