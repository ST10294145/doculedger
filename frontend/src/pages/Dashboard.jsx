import { useAuth } from '../AuthContext';

export default function Dashboard() {
  const { user, logout } = useAuth();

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
      </div>
    </div>
  );
}