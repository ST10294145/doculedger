// Load the values from the .env file (database string, JWT secret)
import 'dotenv/config';
import documentRoutes from './routes/documentRoutes.js';
import workflowRoutes from './routes/workflowRoutes.js';
import notificationRoutes from './routes/notificationRoutes.js';
import reportRoutes from './routes/reportRoutes.js';
import insightRoutes from './routes/insightRoutes.js';

// Tools for building file paths
import path from 'path';
import { fileURLToPath } from 'url';

// Express builds the server. Helmet adds security headers.
// cookie-parser lets us read the login cookie.
import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';

// Our own files: the database connection and the login routes
import { pool } from './db.js';
import authRoutes from './routes/authRoutes.js';

// This file's folder, used below to find the React build
const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Create the server
const app = express();

// On Render the app sits behind a proxy, so we have to trust it.
// Without this, secure cookies and rate limiting misbehave.
app.set('trust proxy', 1);

// Add protective HTTP headers to every response
app.use(helmet());

// Let the server read JSON sent in requests (like the login form)
app.use(express.json());

// Let the server read cookies (this is how we see who is logged in)
app.use(cookieParser());

// Quick check that the server is running and can reach the database
app.get('/api/health', async (req, res) => {
  try {
    const result = await pool.query('select now()');
    res.json({ ok: true, time: result.rows[0].now });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// All login routes start with /api/auth (login, logout, me)
app.use('/api/auth', authRoutes);

// All document routes start with /api/documents (upload for now)
app.use('/api/documents', documentRoutes);
app.use('/api/documents', workflowRoutes);
app.use('/api/notifications', notificationRoutes); 
app.use('/api/reports', reportRoutes);
app.use('/api/insights', insightRoutes);
// Any other /api path doesn't exist: reply with JSON, not a web page
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

// Where the built React site lives (made by "npm run build" in frontend)
const distPath = path.join(__dirname, '../../frontend/dist');

// Serve the built files (the page, scripts and styles)
app.use(express.static(distPath));

// For every other address, send the React app.
// React then decides which page to show (login, dashboard, etc.).
app.use((req, res) => res.sendFile(path.join(distPath, 'index.html')));

// Start the server. Render gives us the port, and locally we use 4000.
const port = process.env.PORT || 4000;
app.listen(port, () => console.log(`API running on port ${port}`));