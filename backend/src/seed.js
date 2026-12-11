import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { pool } from './db.js';

const password = 'DocuLedger#2026';

const users = [
  ['Admin User', 'admin@doculedger.test', 'Admin'],
  ['Reviewer User', 'reviewer@doculedger.test', 'Reviewer'],
  ['Manager User', 'manager@doculedger.test', 'Manager'],
  ['Finance User', 'finance@doculedger.test', 'Finance'],
  ['Viewer User', 'viewer@doculedger.test', 'Viewer'],
];

const hash = await bcrypt.hash(password, 10);

for (const [name, email, role] of users) {
  await pool.query(
    `insert into users (name, email, password_hash, role)
     values ($1, $2, $3, $4)
     on conflict (email) do nothing`,
    [name, email, hash, role]
  );
  console.log(`Seeded ${role}: ${email}`);
}

await pool.end();