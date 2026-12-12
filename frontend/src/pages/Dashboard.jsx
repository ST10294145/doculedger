import { Link } from 'react-router-dom';
import { useAuth } from '../AuthContext';

export default function Dashboard() {
  const { user, logout } = useAuth();

  // This only hides the link. The server also blocks Viewers from uploading.
  const canUpload = user.role !== 'Viewer';

  return (
    <div className="page">
      <div className="topbar">
        <strong>DocuLedger</strong>
        <div>
          <span className="muted">
            {user.name} ({user.role})
          </span>
          <button onClick={logout}>Log out</button>
        </div>
      </div>
      <div className="card">
        <h2>Welcome, {user.name}</h2>
        <p>Your role is {user.role}.</p>
        {canUpload && <Link to="/upload">Upload a document</Link>}
      </div>
    </div>
  );
}