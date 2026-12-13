import { Link } from 'react-router-dom';
import { useAuth } from '../AuthContext';
import Layout from '../components/Layout';

export default function Dashboard() {
  const { user } = useAuth();

  return (
    <Layout>
      <div className="card">
        <h2>Welcome, {user.name}</h2>
        <p>Your role is {user.role}.</p>
        <p>
          <Link to="/documents">View and upload documents</Link>
        </p>
      </div>
    </Layout>
  );
}