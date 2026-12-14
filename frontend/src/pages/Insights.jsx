import { useEffect, useState } from 'react';
import Layout from '../components/Layout';
import InsightsCard from '../components/InsightsCard';
import StatBlocks from '../components/StatBlocks';
import { BarChart, HBars } from '../components/Charts';
import { api } from '../api';

// A page that shows the AI findings next to the numbers and charts they talk about
export default function Insights() {
  const [spend, setSpend] = useState(null);
  const [vendors, setVendors] = useState(null);
  const [status, setStatus] = useState(null);
  const [vat, setVat] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([
      api('/api/reports/spend'),
      api('/api/reports/vendors'),
      api('/api/reports/status'),
      api('/api/reports/vat'),
    ])
      .then(([s, ven, st, v]) => {
        setSpend(s);
        setVendors(ven);
        setStatus(st);
        setVat(v);
      })
      .catch((err) => setError(err.message));
  }, []);

  const ready = spend && vendors && status && vat;

  return (
    <Layout>
      <div className="card">
        <h2>AI insights</h2>
        <p className="hint">
          The AI reads every submitted document (drafts are never included) and points out trends,
          anything unusual, and what to do next. The server works out the totals. The AI only writes
          the sentences.
        </p>
      </div>

      {error && <p className="msg-error">{error}</p>}
      {ready && <StatBlocks spend={spend} status={status} vat={vat} />}

      <InsightsCard type="list" title="What the AI found" />

      {ready && (
        <div className="grid-2">
          <div className="card">
            <h3>Net spend by month</h3>
            <BarChart items={spend.rows.map((r) => ({ label: r.month, value: r.net_spend }))} />
          </div>
          <div className="card">
            <h3>Net spend by vendor</h3>
            <HBars items={vendors.rows.slice(0, 6).map((r) => ({ label: r.vendor, value: r.net_spend }))} />
          </div>
        </div>
      )}
    </Layout>
  );
}