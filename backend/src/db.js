import 'dotenv/config';
import pg from 'pg';

// Return dates as plain text like "2026-12-01" so they never shift by a day
pg.types.setTypeParser(1082, (value) => value);

export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});