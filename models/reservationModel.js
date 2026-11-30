// models/reservationModel.js
const pool = require('../config/database');

// status = '' means all
async function listAll(status) {
  const where = status ? 'WHERE status = ?' : '';
  const [rows] = await pool.query(
    `SELECT * FROM v_venue_schedule ${where}
      ORDER BY FIELD(status, 'pending', 'approved', 'rejected', 'cancelled'), start_datetime DESC`,
    status ? [status] : []
  );
  return rows;
}
async function listByRequester(userId) {
  const [rows] = await pool.query(
    'SELECT * FROM v_venue_schedule WHERE requested_by = ? ORDER BY start_datetime DESC', [userId]);
  return rows;
}
async function get(id) {
  const [rows] = await pool.query('SELECT * FROM v_venue_schedule WHERE reservation_id = ?', [id]);
  return rows[0] || null;
}

async function create(actorId, { venueId, start, end, purpose }) {
  return pool.withActor(actorId, async (conn) => {
    const [r] = await conn.query(
      `INSERT INTO reservations (venue_id, requested_by, start_datetime, end_datetime, purpose)
       VALUES (?, ?, ?, ?, ?)`,
      [venueId, actorId, start, end, purpose || null]
    );
    return r.insertId;
  });
}

// Staff cancels their own reservation (only if no live event is attached)
async function cancel(actorId, id) {
  return pool.withActor(actorId, async (conn) => {
    const [r] = await conn.query(
      `UPDATE reservations r
          SET r.status = 'cancelled'
        WHERE r.reservation_id = ? AND r.status IN ('pending', 'approved')
          AND NOT EXISTS (SELECT 1 FROM events e WHERE e.reservation_id = r.reservation_id AND e.status <> 'cancelled')`,
      [id]
    );
    return r.affectedRows;
  });
}

// Admin approves/rejects through the stored procedure (transaction + venue lock)
async function review(adminId, id, decision) {
  return pool.withActor(adminId, (conn) => conn.query('CALL sp_review_reservation(?, ?, ?)', [id, adminId, decision]));
}

// Approved, future reservations that do not have an event yet (for the "new event" form)
async function listFreeApproved(userId, isAdmin) {
  const [rows] = await pool.query(
    `SELECT s.reservation_id, s.venue_id, s.venue_name, s.venue_capacity, s.start_datetime, s.end_datetime, s.purpose
       FROM v_venue_schedule s
      WHERE s.status = 'approved' AND s.event_id IS NULL AND s.end_datetime > NOW()
        ${isAdmin ? '' : 'AND s.requested_by = ?'}
      ORDER BY s.start_datetime`,
    isAdmin ? [] : [userId]
  );
  return rows;
}

module.exports = { listAll, listByRequester, get, create, cancel, review, listFreeApproved };
