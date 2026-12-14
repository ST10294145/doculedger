import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Layout from '../components/Layout';
import InsightsCard from '../components/InsightsCard';
import StatBlocks from '../components/StatBlocks';
import { BarChart, Donut, statusItems } from '../components/Charts';
import { useAuth } from '../AuthContext';
import { api } from '../api';

const ROLE_HINT = {
  Admin: 'You can upload, approve any stage, delete documents and see every report.',
  Viewer: 'You upload invoices and credit notes, and follow them through approval.',
  Reviewer: 'You approve or reject documents at stage 1.',
  Manager: 'You approve or reject documents at stage 2.',
  Finance: 'You give the final approval at stage 3.',
};

export default function Dashboard() {
  const { user } = useAuth();
  const [spend, setSpend] = useState(null);
  const [status, setStatus] = useState(null);
  const [vat, setVat] = useState(null);
  const [error, setError] = useState('');

  // The blocks and charts all come from the report routes
  useEffect(() => {
    Promise.all([api('/api/reports/spend'), api('/api/reports/status'), api('/api/reports/vat')])
      .then(([s, st, v]) => {
        setSpend(s);
        setStatus(st);
        setVat(v);
      })
      .catch((err) => setError(err.message));
  }, []);

  if (!spend || !status || !vat) {
    return (
      <Layout>
        <div className="card">
          <h2>Welcome, {user.name}</h2>
          {error ? <p className="msg-error">{error}</p> : <p className="hint">Loading your numbers...</p>}
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="card">
        <h2>Welcome, {user.name}</h2>
        <p className="hint">{ROLE_HINT[user.role]}</p>
      </div>

      <StatBlocks spend={spend} status={status} vat={vat} />

      <div className="grid-2">
        <div className="card">
          <h3>Net spend by month</h3>
          <BarChart items={spend.rows.map((r) => ({ label: r.month, value: r.net_spend }))} />
        </div>
        <div className="card">
          <h3>Documents by status</h3>
          <Donut items={statusItems(status.rows.map((r) => [r.label, r.documents]))} />
        </div>
      </div>

      <InsightsCard type="list" limit={2} title="AI insights">
        <p>
          <Link to="/insights">See all insights</Link>
        </p>
      </InsightsCard>
    </Layout>
  );
}