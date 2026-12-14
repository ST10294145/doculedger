import { money } from '../format';

// Colours used by the charts (same green as the buttons)
export const GREEN = '#22c55e';
export const STATUS_COLORS = { Approved: '#22c55e', Pending: '#f59e0b', Rejected: '#ef4444' };

// Short money for small spaces: R 16,2k
function short(n) {
  const a = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (a >= 1000000) return `${sign}R ${(a / 1000000).toFixed(1).replace('.', ',')}m`;
  if (a >= 1000) return `${sign}R ${(a / 1000).toFixed(1).replace('.', ',')}k`;
  return `${sign}R ${Math.round(a)}`;
}

// Turns [["Pending (stage 1)", 2], ["Approved", 1]] into donut slices.
// All "Pending (stage N)" rows are joined into one "Pending" slice.
export function statusItems(entries) {
  const totals = {};
  for (const [status, count] of entries) {
    const name = status.startsWith('Pending') ? 'Pending' : status;
    totals[name] = (totals[name] || 0) + count;
  }
  return ['Approved', 'Pending', 'Rejected']
    .filter((name) => totals[name])
    .map((name) => ({ label: name, value: totals[name], color: STATUS_COLORS[name] }));
}

// Upright bars, one per item: items = [{ label, value }]. Negative values are red.
export function BarChart({ items }) {
  if (items.length === 0) return <p className="hint">No data yet.</p>;
  const max = Math.max(...items.map((i) => Math.abs(i.value)), 1);
  return (
    <div className="bars">
      {items.map((i) => (
        <div className="bar-col" key={i.label} title={`${i.label}: ${money(i.value)}`}>
          <div className="bar-value">{short(i.value)}</div>
          <div className="bar-track">
            <div
              className="bar-fill"
              style={{ height: `${(Math.abs(i.value) / max) * 100}%`, background: i.value < 0 ? '#ef4444' : GREEN }}
            />
          </div>
          <div className="bar-label">{i.label}</div>
        </div>
      ))}
    </div>
  );
}

// Sideways bars, good for long names: items = [{ label, value }]
export function HBars({ items }) {
  if (items.length === 0) return <p className="hint">No data yet.</p>;
  const max = Math.max(...items.map((i) => Math.abs(i.value)), 1);
  return (
    <div>
      {items.map((i) => (
        <div className="hbar" key={i.label}>
          <div className="hbar-head">
            <span>{i.label}</span>
            <span>{money(i.value)}</span>
          </div>
          <div className="hbar-track">
            <div className="hbar-fill" style={{ width: `${(Math.abs(i.value) / max) * 100}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

// Ring chart: items = [{ label, value, color }]
export function Donut({ items, centerLabel = 'documents' }) {
  const total = items.reduce((sum, i) => sum + i.value, 0);
  if (!total) return <p className="hint">No data yet.</p>;

  const radius = 40;
  const circle = 2 * Math.PI * radius;
  let used = 0; // how much of the ring is already drawn
  const slices = items.map((i) => {
    const length = (i.value / total) * circle;
    const slice = (
      <circle
        key={i.label}
        cx="50"
        cy="50"
        r={radius}
        fill="none"
        stroke={i.color}
        strokeWidth="14"
        strokeDasharray={`${length} ${circle - length}`}
        strokeDashoffset={-used}
      />
    );
    used += length;
    return slice;
  });

  return (
    <div className="donut">
      <svg viewBox="0 0 100 100" width="150" height="150" role="img" aria-label={`${total} ${centerLabel}`}>
        <g transform="rotate(-90 50 50)">{slices}</g>
        <text x="50" y="52" textAnchor="middle" className="donut-total">{total}</text>
        <text x="50" y="63" textAnchor="middle" className="donut-sub">{centerLabel}</text>
      </svg>
      <ul className="legend">
        {items.map((i) => (
          <li key={i.label}>
            <span className="dot" style={{ background: i.color }} />
            {i.label}: <strong>{i.value}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}