import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../AuthContext';
import { dateTime } from '../format';

// The top bar (with the notification bell) and wrapper shared by every page
export default function Layout({ children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);

  // This only hides the link. The server also blocks Viewers from uploading.
  const canUpload = user.role !== 'Viewer';
  const unread = items.filter((n) => !n.is_read).length;

  const loadNotifications = useCallback(async () => {
    try {
      const res = await fetch('/api/notifications');
      if (res.ok) setItems(await res.json());
    } catch {
      // Network hiccup: we simply try again at the next check
    }
  }, []);

  // Load on page open, then check again every 30 seconds
  useEffect(() => {
    loadNotifications();
    const timer = setInterval(loadNotifications, 30000);
    return () => clearInterval(timer);
  }, [loadNotifications]);

  // Clicking a notification marks it read and opens its document
  async function openItem(n) {
    await fetch(`/api/notifications/${n.id}/read`, { method: 'POST' });
    setOpen(false);
    loadNotifications();
    navigate(`/documents/${n.document_id}`);
  }

  async function markAllRead() {
    await fetch('/api/notifications/read-all', { method: 'POST' });
    loadNotifications();
  }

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
          <div className="notif-wrap">
            <button onClick={() => setOpen(!open)}>Notifications ({unread})</button>
            {open && (
              <div className="notif-panel">
                {items.length === 0 && <p className="hint">No notifications yet.</p>}
                {items.length > 0 && (
                  <button className="secondary" onClick={markAllRead}>
                    Mark all as read
                  </button>
                )}
                {items.map((n) => (
                  <div
                    key={n.id}
                    className={`notif-item ${n.is_read ? '' : 'unread'}`}
                    onClick={() => openItem(n)}
                  >
                    {n.message}
                    <div className="hint">{dateTime(n.created_at)}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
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