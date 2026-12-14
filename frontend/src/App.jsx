import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './AuthContext';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Documents from './pages/Documents';
import DocumentDetail from './pages/DocumentDetail';
import EditDocument from './pages/EditDocument';
import Reports from './pages/Reports';
import Insights from './pages/Insights';

// Sends logged-out visitors to the login page
function Protected({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <p>Loading...</p>;
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/" element={<Protected><Dashboard /></Protected>} />
      <Route path="/documents" element={<Protected><Documents /></Protected>} />
      <Route path="/documents/:id" element={<Protected><DocumentDetail /></Protected>} />
      <Route path="/documents/:id/edit" element={<Protected><EditDocument /></Protected>} />
      <Route path="/reports" element={<Protected><Reports /></Protected>} />
      <Route path="/insights" element={<Protected><Insights /></Protected>} />
      {/* Old address: uploading now lives on the Documents page */}
      <Route path="/upload" element={<Navigate to="/documents" replace />} />
    </Routes>
  );
}