// models/userModel.js - all SQL about users. Every value goes through a ? placeholder
// (parameterized query) so user input can never be executed as SQL.
const pool = require('../config/database');

// Login lookup: joins roles so we get the role name in one query
async function findByEmail(email) {
  const [rows] = await pool.query(
    `SELECT u.user_id, u.first_name, u.last_name, u.email, u.password_hash,
            u.is_active, r.role_name
       FROM users u
       JOIN roles r ON r.role_id = u.role_id
      WHERE u.email = ?`,
    [email]
  );
  return rows[0] || null;
}

// INSERT ... SELECT looks up the role_id from the role name for us.
async function createUser({ roleName, firstName, lastName, email, phone, passwordHash }) {
  const [result] = await pool.query(
    `INSERT INTO users (role_id, first_name, last_name, email, phone, password_hash)
     SELECT role_id, ?, ?, ?, ?, ? FROM roles WHERE role_name = ?`,
    [firstName, lastName, email, phone || null, passwordHash, roleName]
  );
  if (result.affectedRows === 0) throw new Error('Unknown role: ' + roleName);
  return result.insertId;
}

// Public sign-up always creates a PARTICIPANT; staff/admin are created by an admin.
function createParticipant(data) {
  return createUser({ ...data, roleName: 'participant' });
}

async function listAll() {
  const [rows] = await pool.query(
    `SELECT u.user_id, u.first_name, u.last_name, u.email, u.phone, u.is_active, u.created_at, r.role_name
       FROM users u JOIN roles r ON r.role_id = u.role_id
      ORDER BY FIELD(r.role_name, 'admin', 'staff', 'participant'), u.last_name, u.first_name`
  );
  return rows;
}

async function setActive(userId, isActive) {
  const [r] = await pool.query('UPDATE users SET is_active = ? WHERE user_id = ?', [isActive, userId]);
  return r.affectedRows;
}

module.exports = { findByEmail, createUser, createParticipant, listAll, setActive };
