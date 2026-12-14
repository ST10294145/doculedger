import { useEffect, useState } from 'react';
import Layout from '../components/Layout';
import { api } from '../api';
import { money } from '../format';

const TABS = [
  { type: 'spend', label: 'Spend summary' },
  { type: 'vendors', label: 'Vendor analysis' },
  { type: 'status', label: 'Approval status' },
  { type: 'vat', label: 'Tax / VAT' },
  { type: 'list', label: 'Document list' },
];

// "All" statuses and "All types" are the starting point, so nothing is hidden
const EMPTY = { from: '', to: '', vendor: '', type: '', status: 'All', minAmount: '', maxAmount: '' };

// Turns the filter boxes into "?from=...&status=..." and leaves out the empty ones
function toParams(filters) {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => {
    if (value !== '') params.set(key, value);
  });
  return params;
}

// Shows one table cell in the right format
function formatCell(value, type) {
  if (value == null) return '';
  if (type === 'money') return money(value);
  if (type === 'percent') return `${value}%`;
  return value;
}

// The three lists of AI findings
const INSIGHT_GROUPS = [
  { key: 'trends', title: 'Trends' },
  { key: 'anomalies', title: 'Anomalies' },
  { key: 'insights', title: 'Spending insights' },
];

export default function Reports() {
  const [type, setType] = useState('spend');
  const [filters, setFilters] = useState(EMPTY);
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [insights, setInsights] = useState(null);
  const [insightsLoading, setInsightsLoading] = useState(false);
  const [insightsError, setInsightsError] = useState('');

  // Re-runs the report whenever the tab or any filter changes.
  // The short wait means it does not search on every single key press.
  useEffect(() => {
    let cancelled = false; // ignore answers that arrive after we moved on
    setLoading(true);
    setInsights(null); // old AI findings no longer match the table
    setInsightsError('');
    const timer = setTimeout(() => {
      api(`/api/reports/${type}?${toParams(filters)}`)
        .then((data) => {
          if (!cancelled) {
            setReport(data);
            setError('');
          }
        })
        .catch((err) => {
          if (!cancelled) setError(err.message);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [type, filters]);

  function change(key, value) {
    setFilters({ ...filters, [key]: value });
  }

  function chooseTab(newType) {
    setReport(null); // clear the old table so tabs never show each other's data
    setType(newType);
  }

  // Downloads the report on screen as a file, using the same filters
  function download(format) {
    const params = toParams(filters);
    params.set('format', format);
    window.location.href = `/api/reports/${type}/export?${params}`;
  }

  // Asks the AI to comment on the report on screen
  async function getInsights() {
    setInsightsLoading(true);
    setInsightsError('');
    try {
      setInsights(await api(`/api/insights/${type}?${toParams(filters)}`));
    } catch (err) {
      setInsightsError(err.message);
    } finally {
      setInsightsLoading(false);
    }
  }

  return (
    <Layout>
      <div className="card">
        <h2>Reports</h2>
        <div className="row">
          {TABS.map((t) => (
            <button
              key={t.type}
              className={t.type === type ? '' : 'secondary'}
              onClick={() => chooseTab(t.type)}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="filters">
          <div>
            <label>From (invoice date)</label>
            <input type="date" value={filters.from} onChange={(e) => change('from', e.target.value)} />
          </div>
          <div>
            <label>To (invoice date)</label>
            <input type="date" value={filters.to} onChange={(e) => change('to', e.target.value)} />
          </div>
          <div>
            <label>Vendor name</label>
            <input
              value={filters.vendor}
              onChange={(e) => change('vendor', e.target.value)}
              placeholder="Part of the name"
            />
          </div>
          <div>
            <label>Type</label>
            <select value={filters.type} onChange={(e) => change('type', e.target.value)}>
              <option value="">All types</option>
              <option value="invoice">Invoices only</option>
              <option value="credit_note">Credit notes only</option>
            </select>
          </div>
          <div>
            <label>Status</label>
            <select value={filters.status} onChange={(e) => change('status', e.target.value)}>
              <option value="All">All statuses</option>
              <option value="Pending">Pending</option>
              <option value="Approved">Approved</option>
              <option value="Rejected">Rejected</option>
            </select>
          </div>
          <div>
            <label>Min amount</label>
            <input
              type="number"
              value={filters.minAmount}
              onChange={(e) => change('minAmount', e.target.value)}
            />
          </div>
          <div>
            <label>Max amount</label>
            <input
              type="number"
              value={filters.maxAmount}
              onChange={(e) => change('maxAmount', e.target.value)}
            />
          </div>
        </div>
        <div className="row">
          <button className="secondary" onClick={() => setFilters(EMPTY)}>
            Clear filters
          </button>
          <button onClick={() => download('pdf')}>Download PDF</button>
          <button onClick={() => download('xlsx')}>Download Excel</button>
          <button onClick={getInsights} disabled={insightsLoading}>
            {insightsLoading ? 'Thinking...' : 'AI insights'}
          </button>
        </div>
      </div>

      {(insights || insightsError || insightsLoading) && (
        <div className="card">
          <h3>AI insights</h3>
          {insightsLoading && <p className="hint">The AI is reading this report...</p>}
          {insightsError && <p className="msg-error">{insightsError}</p>}
          {insights && (
            <>
              {INSIGHT_GROUPS.map((group) =>
                insights[group.key].length > 0 ? (
                  <div key={group.key}>
                    <h4>{group.title}</h4>
                    <ul>
                      {insights[group.key].map((text, i) => (
                        <li key={i}>{text}</li>
                      ))}
                    </ul>
                  </div>
                ) : null
              )}
              <p className="hint">
                Written by AI from the table below{insights.model ? ` (${insights.model})` : ''}.
                Always check the numbers.
              </p>
            </>
          )}
        </div>
      )}

      <div className="card">
        {error && <p className="msg-error">{error}</p>}
        {loading && !report && <p>Loading...</p>}

        {report && (
          <>
            <h3>{report.title}</h3>
            <p className="hint">
              Status: {report.filters.status === 'All' ? 'all submitted documents' : report.filters.status}.
              Drafts are never included. Credit notes count as negative amounts, so they reduce
              every total.
            </p>

            {report.rows.length === 0 ? (
              <p className="hint">No documents match these filters.</p>
            ) : (
              <table className="docs">
                <thead>
                  <tr>
                    {report.columns.map((c) => (
                      <th key={c.key} className={c.type === 'text' ? '' : 'num'}>
                        {c.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {report.rows.map((row, i) => (
                    <tr key={i}>
                      {report.columns.map((c) => (
                        <td key={c.key} className={c.type === 'text' ? '' : 'num'}>
                          {formatCell(row[c.key], c.type)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    {report.columns.map((c) => (
                      <td key={c.key} className={c.type === 'text' ? '' : 'num'}>
                        {formatCell(report.totals[c.key], c.type)}
                      </td>
                    ))}
                  </tr>
                </tfoot>
              </table>
            )}
          </>
        )}
      </div>
    </Layout>
  );
}