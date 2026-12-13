import { Link } from 'react-router-dom';
import { useAuth } from '../AuthContext';

// The top bar and page wrapper shared by every page after login
export default function Layout({ children }) {
  const { user, logout } = useAuth();

  // This only hides the link. The server also blocks Viewers from uploading.
  const canUpload = user.role !== 'Viewer';

  return (
    <div className="page">
      <div className="topbar">
        <div className="nav">
          <strong>DocuLedger</strong>
          <Link to="/">Home</Link>
          <Link to="/documents">Documents</Link>
          {canUpload && <Link to="/upload">Upload</Link>}
        </div>
        <div>
          <span className="muted">
            {user.name} ({user.role})
          </span>
          <button onClick={logout}>Log out</button>
        </div>
      </div>
      {children}
    </div>
  );
}