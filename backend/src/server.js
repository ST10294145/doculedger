import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { pool } from './db.js';
import authRoutes from './routes/authRoutes.js';

const app = express();
app.set('trust proxy', 1);
app.use(helmet());
app.use(express.json());
app.use(cookieParser());

app.get('/api/health', async (req, res) => {
  try {
    const result = await pool.query('select now()');
    res.json({ ok: true, time: result.rows[0].now });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.use('/api/auth', authRoutes);

const port = process.env.PORT || 4000;
app.listen(port, () => console.log(`API running on port ${port}`));