import { useEffect, useRef, useState } from 'react';
import { api } from '../api';

const GROUPS = [
  { key: 'trends', title: 'Trends' },
  { key: 'anomalies', title: 'Anomalies' },
  { key: 'insights', title: 'Spending insights' },
];

// Shows the AI findings for a report. It loads by itself, and again whenever
// the report type or the filters (the "query" text) change.
// Props: type = which report, query = the filters as "a=1&b=2",
//        limit = max items per list (for small cards), children = extra content at the bottom
export default function InsightsCard({ type = 'list', query = '', limit, title = 'AI insights', children }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const forceNew = useRef(false); // true after the person clicks Refresh

  useEffect(() => {
    let cancelled = false; // ignore answers that arrive after we moved on
    setLoading(true);
    setError('');
    setData(null);
    // The short wait means we do not call the AI while someone is still typing a filter
    const timer = setTimeout(() => {
      const params = new URLSearchParams(query);
      if (forceNew.current) params.set('refresh', '1');
      forceNew.current = false;
      api(`/api/insights/${type}?${params}`)
        .then((result) => {
          if (!cancelled) setData(result);
        })
        .catch((err) => {
          if (!cancelled) setError(err.message);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 800);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [type, query, tick]);

  function refresh() {
    forceNew.current = true;
    setTick((t) => t + 1);
  }

  return (
    <div className="card">
      <div className="page-head">
        <h3>{title}</h3>
        <button className="secondary" onClick={refresh} disabled={loading}>
          {loading ? 'Thinking...' : 'Refresh'}
        </button>
      </div>

      {loading && <p className="hint">The AI is reading your numbers...</p>}
      {error && <p className="msg-error">{error}</p>}

      {data && (
        <>
          <div className="insight-grid">
            {GROUPS.map((group) => {
              const list = limit ? data[group.key].slice(0, limit) : data[group.key];
              if (list.length === 0) return null;
              return (
                <div className="insight-block" key={group.key}>
                  <h4>{group.title}</h4>
                  <ul>
                    {list.map((text, i) => (
                      <li key={i}>{text}</li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
                    {data.model && (
            <p className="hint">Written by AI. Always check the numbers.</p>
          )}
        </>
      )}
      {children}
    </div>
  );
}