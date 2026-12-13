import { Link } from 'react-router-dom';
import { useAuth } from '../AuthContext';
import Layout from '../components/Layout';

export default function Dashboard() {
  const { user } = useAuth();

  // This only hides the link. The server also blocks Viewers from uploading.
  const canUpload = user.role !== 'Viewer';

  return (
    <Layout>
      <div className="card">
        <h2>Welcome, {user.name}</h2>
        <p>Your role is {user.role}.</p>
        <p>
          <Link to="/documents">View documents</Link>
        </p>
        {canUpload && (
          <p>
            <Link to="/upload">Upload a document</Link>
          </p>
        )}
      </div>
    </Layout>
  );
}