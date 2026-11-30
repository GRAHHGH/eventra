// config/database.js
// Creates ONE shared connection pool. A pool keeps several connections open
// and reuses them, which is faster and safer than opening one per request.
// override:true makes .env win over any stale variables already in the shell.
require('dotenv').config({ override: true, quiet: true });
const mysql = require('mysql2/promise');

const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port: process.env.DB_PORT,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  waitForConnections: true,
  connectionLimit: 10,
  dateStrings: true, // DATETIME comes back as 'YYYY-MM-DD HH:MM:SS' (no timezone surprises)
});

// Runs fn(conn) on ONE connection after telling MySQL who the acting user is.
// The audit triggers read that value from @app_user_id.
pool.withActor = async function withActor(actorId, fn) {
  const conn = await pool.getConnection();
  try {
    await conn.query('SET @app_user_id = ?', [actorId || null]);
    return await fn(conn);
  } finally {
    await conn.query('SET @app_user_id = NULL').catch(() => {});
    conn.release();
  }
};

module.exports = pool;
