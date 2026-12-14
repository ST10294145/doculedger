import { useEffect, useState } from 'react';
import Layout from '../components/Layout';
import { BarChart, HBars, Donut, statusItems } from '../components/Charts';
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

// The chart above the table. Each report shows the chart that suits it best.
function ReportChart({ report }) {
  const { type, rows } = report;
  if (rows.length === 0) return null;

  let title;
  let chart;
  if (type === 'spend') {
    title = 'Net spend by month';
    chart = <BarChart items={rows.map((r) => ({ label: r.month, value: r.net_spend }))} />;
  } else if (type === 'vat') {
    title = 'Net VAT by month';
    chart = <BarChart items={rows.map((r) => ({ label: r.month, value: r.net_vat }))} />;
  } else if (type === 'vendors') {
    title = 'Net spend by vendor';
    chart = <HBars items={rows.slice(0, 8).map((r) => ({ label: r.vendor, value: r.net_spend }))} />;
  } else if (type === 'status') {
    title = 'Documents by status';
    chart = <Donut items={statusItems(rows.map((r) => [r.label, r.documents]))} />;
  } else {
    // Document list: count the documents in each status
    title = 'Documents by status';
    chart = <Donut items={statusItems(rows.map((r) => [r.status, 1]))} />;
  }

  return (
    <div className="card">
      <h3>{title}</h3>
      {chart}
    </div>
  );
}

export default function Reports() {
  const [type, setType] = useState('spend');
  const [filters, setFilters] = useState(EMPTY);
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  // Re-runs the report whenever the tab or any filter changes.
  // The short wait means it does not search on every single key press.
  useEffect(() => {
    let cancelled = false; // ignore answers that arrive after we moved on
    setLoading(true);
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

  return (
    <Layout>
      <div className="card">
        <div className="page-head">
          <h2>Reports</h2>
          <div className="row">
            <button onClick={() => download('pdf')}>Download PDF</button>
            <button onClick={() => download('xlsx')}>Download Excel</button>
          </div>
        </div>
        

        <div className="tabs">
          {TABS.map((t) => (
            <button
              key={t.type}
              className={t.type === type ? 'tab active' : 'tab'}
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
        <button className="secondary" onClick={() => setFilters(EMPTY)}>
          Clear filters
        </button>
      </div>

      {error && <p className="msg-error">{error}</p>}
      {loading && !report && <p>Loading...</p>}

      {report && <ReportChart report={report} />}

      {report && (
        <div className="card">
          <h3>{report.title}</h3>
          <p className="hint">
            Status: {report.filters.status === 'All' ? 'all submitted documents' : report.filters.status}.
            Drafts are never included. Credit notes count as negative amounts, so they reduce
            every total.
          </p>

          {report.rows.length === 0 ? (
            <p className="hint">No documents match these filters.</p>
          ) : (
            <div className="table-scroll">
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
            </div>
          )}
        </div>
      )}
    </Layout>
  );
}