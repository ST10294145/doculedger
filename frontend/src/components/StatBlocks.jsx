import { Link } from 'react-router-dom';
import { useAuth } from '../AuthContext';
import { money } from '../format';

// Which approval stage each role works on (Admin can work on all of them)
const ROLE_STAGE = { Reviewer: 1, Manager: 2, Finance: 3 };

// The five number blocks: waiting, approved, rejected, net spend, net VAT.
// spend, status and vat are the answers from the three report routes.
export default function StatBlocks({ spend, status, vat }) {
  const { user } = useAuth();

  // Add up the document counts for the status rows that match
  const count = (test) =>
    status.rows.filter((r) => test(r.label)).reduce((sum, r) => sum + r.documents, 0);
  const approved = count((l) => l === 'Approved');
  const rejected = count((l) => l === 'Rejected');
  const pending = count((l) => l.startsWith('Pending'));

  // The "waiting" block depends on the role
  const stage = ROLE_STAGE[user.role];
  let waiting = pending;
  let waitingLabel = 'Waiting for approval';
  if (stage) {
    waiting = count((l) => l === `Pending (stage ${stage})`);
    waitingLabel = `Waiting for you (stage ${stage})`;
  } else if (user.role === 'Admin') {
    waitingLabel = 'Pending, all stages';
  }

  return (
    <div className="stats">
      <div className="stat">
        <div className="label">{waitingLabel}</div>
        <div className="value amber">{waiting}</div>
        <Link to="/documents">Open documents</Link>
      </div>
      <div className="stat">
        <div className="label">Approved</div>
        <div className="value good">{approved}</div>
        <Link to="/documents">View list</Link>
      </div>
      <div className="stat">
        <div className="label">Rejected</div>
        <div className="value bad">{rejected}</div>
        <Link to="/documents">View list</Link>
      </div>
      <div className="stat">
        <div className="label">Net spend</div>
        <div className="value">{money(spend.totals.net_spend)}</div>
        <Link to="/reports">Spend report</Link>
      </div>
      <div className="stat">
        <div className="label">Net VAT</div>
        <div className="value">{money(vat.totals.net_vat)}</div>
        <Link to="/reports">VAT report</Link>
      </div>
    </div>
  );
}