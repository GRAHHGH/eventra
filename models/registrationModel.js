// models/registrationModel.js
const pool = require('../config/database');

async function get(id) {
  const [rows] = await pool.query('SELECT * FROM v_registration_details WHERE registration_id = ?', [id]);
  return rows[0] || null;
}
async function findForUserEvent(userId, eventId) {
  const [rows] = await pool.query(
    'SELECT * FROM v_registration_details WHERE user_id = ? AND event_id = ?', [userId, eventId]);
  return rows[0] || null;
}
async function listByUser(userId) {
  const [rows] = await pool.query(
    'SELECT * FROM v_registration_details WHERE user_id = ? ORDER BY start_datetime DESC', [userId]);
  return rows;
}
async function listByEvent(eventId) {
  const [rows] = await pool.query(
    `SELECT * FROM v_registration_details WHERE event_id = ?
      ORDER BY FIELD(reg_status, 'attended', 'confirmed', 'waitlisted', 'cancelled'), registered_at`, [eventId]);
  return rows;
}

// All three below call stored procedures: the whole operation is one transaction.
async function register(userId, eventId) {
  return pool.withActor(userId, async (conn) => {
    await conn.query('CALL sp_register_for_event(?, ?, @result)', [eventId, userId]);
    const [[row]] = await conn.query('SELECT @result AS result');
    return row.result; // 'confirmed' or 'waitlisted'
  });
}
async function cancel(actorId, registrationId) {
  return pool.withActor(actorId, async (conn) => {
    await conn.query('CALL sp_cancel_registration(?, ?, @promoted)', [registrationId, actorId]);
    const [[row]] = await conn.query('SELECT @promoted AS promoted');
    return row.promoted; // user_id promoted from the waitlist, or null
  });
}
async function checkIn(staffId, registrationId) {
  return pool.withActor(staffId, (conn) => conn.query('CALL sp_check_in(?, ?)', [registrationId, staffId]));
}

// Participant pays a pending payment (simulated: no real payment gateway)
async function pay(userId, registrationId, method) {
  return pool.withActor(userId, async (conn) => {
    const [r] = await conn.query(
      `UPDATE payments p JOIN registrations r ON r.registration_id = p.registration_id
          SET p.status = 'paid', p.method = ?, p.paid_at = NOW()
        WHERE p.registration_id = ? AND r.user_id = ? AND r.status = 'confirmed' AND p.status = 'pending'`,
      [method, registrationId, userId]
    );
    return r.affectedRows;
  });
}

module.exports = { get, findForUserEvent, listByUser, listByEvent, register, cancel, checkIn, pay };
