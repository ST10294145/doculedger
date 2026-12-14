import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../AuthContext';
import { dateTime } from '../format';

// Remembers which notifications we have already seen, so a popup shows only once.
// It lives outside the component because Layout is created again on every page change.
let seenIds = null;

// The top bar (with the notification bell), the popups and the wrapper shared by every page
export default function Layout({ children }) {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);
  const [toasts, setToasts] = useState([]); // the popups on screen

  const unread = items.filter((n) => !n.is_read).length;

  const dismissToast = useCallback((id) => {
    setToasts((list) => list.filter((t) => t.id !== id));
  }, []);

  // Shows a popup for 8 seconds
  const showToast = useCallback(
    (toast) => {
      setToasts((list) => [...list.filter((t) => t.id !== toast.id), toast]);
      setTimeout(() => dismissToast(toast.id), 8000);
    },
    [dismissToast]
  );

  const loadNotifications = useCallback(async () => {
    try {
      const res = await fetch('/api/notifications');
      if (!res.ok) return;
      const data = await res.json();
      setItems(data);

      const unreadItems = data.filter((n) => !n.is_read);
      if (seenIds === null) {
        // First check after the site opens: one popup that sums up what is waiting
        if (unreadItems.length > 0) {
          showToast({
            id: 'summary',
            message: `You have ${unreadItems.length} unread notification${unreadItems.length === 1 ? '' : 's'}.`,
          });
        }
      } else {
        // Later checks: a popup for each new unread notification (at most 3 at once)
        unreadItems
          .filter((n) => !seenIds.has(n.id))
          .slice(0, 3)
          .forEach((n) => showToast({ id: n.id, message: n.message, document_id: n.document_id }));
      }
      seenIds = new Set(data.map((n) => n.id));
    } catch {
      // Network hiccup: we simply try again at the next check
    }
  }, [showToast]);

  // Load on page open, then check again every 15 seconds
  useEffect(() => {
    loadNotifications();
    const timer = setInterval(loadNotifications, 15000);
    return () => clearInterval(timer);
  }, [loadNotifications]);

  // Clicking a notification marks it read and opens its document
  async function openItem(n) {
    await fetch(`/api/notifications/${n.id}/read`, { method: 'POST' });
    setOpen(false);
    loadNotifications();
    navigate(`/documents/${n.document_id}`);
  }

  // Clicking a popup opens the document (or the bell list, for the "you have N unread" popup)
  async function openToast(t) {
    dismissToast(t.id);
    if (!t.document_id) {
      setOpen(true);
      return;
    }
    await fetch(`/api/notifications/${t.id}/read`, { method: 'POST' });
    loadNotifications();
    navigate(`/documents/${t.document_id}`);
  }

  async function markAllRead() {
    await fetch('/api/notifications/read-all', { method: 'POST' });
    loadNotifications();
  }

  // Forget what we have seen, so the next person to log in starts fresh
  function handleLogout() {
    seenIds = null;
    logout();
  }

  return (
    <div className="page">
      <div className="topbar">
        <div className="nav">
          <strong>DocuLedger</strong>
          <Link to="/">Home</Link>
          <Link to="/documents">Documents</Link>
          <Link to="/reports">Reports</Link>
          <Link to="/insights">Insights</Link>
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
          <button onClick={handleLogout}>Log out</button>
        </div>
      </div>

      {/* Popups for new notifications */}
      <div className="toasts">
        {toasts.map((t) => (
          <div className="toast" key={t.id} onClick={() => openToast(t)}>
            <div>{t.message}</div>
            <button
              className="toast-close"
              aria-label="Close"
              onClick={(e) => {
                e.stopPropagation(); // do not also open the document
                dismissToast(t.id);
              }}
            >
              ×
            </button>
          </div>
        ))}
      </div>

      {children}
    </div>
  );
}