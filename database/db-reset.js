// database/db-reset.js
// One command to rebuild the whole database:   npm run db:reset
// Order matters: tables -> sample data -> views -> procedures -> triggers -> data mart.
// (Triggers are installed AFTER the seed so the sample data loads without audit noise.)
// It understands "DELIMITER $$" lines, which the mysql2 driver does not.
require('dotenv').config({ override: true, quiet: true });
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const buildSeed = require('./build-seed');

const FILES = ['schema.sql', 'seed.sql', 'views.sql', 'procedures.sql', 'triggers.sql', 'data_mart.sql'];

function splitStatements(sql) {
  const statements = [];
  let delimiter = ';';
  let buffer = [];
  for (const line of sql.split(/\r?\n/)) {
    const t = line.trim();
    if (/^DELIMITER\s+/i.test(t)) { delimiter = t.split(/\s+/)[1]; continue; }
    if (t === '' || t.startsWith('--')) continue;
    buffer.push(line);
    if (t.endsWith(delimiter)) {
      const stmt = buffer.join('\n').trim().slice(0, -delimiter.length).trim();
      if (stmt) statements.push(stmt);
      buffer = [];
    }
  }
  return statements;
}

(async () => {
  if (process.env.NODE_ENV === 'production') throw new Error('db:reset is disabled in production');
  await buildSeed(); // fresh bcrypt hashes
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST, port: process.env.DB_PORT,
    user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: process.env.DB_NAME,
  });
  for (const file of FILES) {
    const statements = splitStatements(fs.readFileSync(path.join(__dirname, file), 'utf8'));
    for (const stmt of statements) await conn.query(stmt);
    console.log(`ok  ${file} (${statements.length} statements)`);
  }
  await conn.query('CALL sp_refresh_data_mart()');
  console.log('ok  data mart refreshed');
  await conn.end();
})().catch((err) => { console.error('FAILED:', err.message); process.exit(1); });
