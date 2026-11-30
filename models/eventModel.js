// models/eventModel.js
const pool = require('../config/database');

async function get(id) {
  const [rows] = await pool.query('SELECT * FROM v_event_details WHERE event_id = ?', [id]);
  return rows[0] || null;
}

// For staff/admin management screens. Staff see only their own events.
async function listManage(userId, isAdmin) {
  const [rows] = await pool.query(
    `SELECT d.*, CONCAT(u.first_name, ' ', u.last_name) AS creator_name
       FROM v_event_details d JOIN users u ON u.user_id = d.created_by
      ${isAdmin ? '' : 'WHERE d.created_by = ?'}
      ORDER BY d.start_datetime DESC`,
    isAdmin ? [] : [userId]
  );
  return rows;
}

// Public catalogue: published events that have not started yet
async function browse({ q, categoryId }) {
  const where = ["d.status = 'published'", 'd.start_datetime >= NOW()'];
  const params = [];
  if (q) { where.push('d.title LIKE ?'); params.push(`%${q}%`); }
  if (categoryId) { where.push('d.category_id = ?'); params.push(categoryId); }
  const [rows] = await pool.query(
    `SELECT d.* FROM v_event_details d WHERE ${where.join(' AND ')} ORDER BY d.start_datetime`, params);
  return rows;
}

async function create(actorId, e) {
  return pool.withActor(actorId, async (conn) => {
    const [r] = await conn.query(
      `INSERT INTO events (reservation_id, category_id, created_by, title, description, capacity, price, registration_deadline)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [e.reservationId, e.categoryId, actorId, e.title, e.description || null, e.capacity, e.price, e.deadline]
    );
    return r.insertId;
  });
}

async function update(actorId, id, e, allowPriceChange) {
  return pool.withActor(actorId, async (conn) => {
    const [r] = await conn.query(
      `UPDATE events
          SET category_id = ?, title = ?, description = ?, capacity = ?, registration_deadline = ?
              ${allowPriceChange ? ', price = ?' : ''}
        WHERE event_id = ? AND status IN ('draft', 'published')`,
      allowPriceChange
        ? [e.categoryId, e.title, e.description || null, e.capacity, e.deadline, e.price, id]
        : [e.categoryId, e.title, e.description || null, e.capacity, e.deadline, id]
    );
    return r.affectedRows;
  });
}

async function publish(actorId, id) {
  return pool.withActor(actorId, async (conn) => {
    const [r] = await conn.query("UPDATE events SET status = 'published' WHERE event_id = ? AND status = 'draft'", [id]);
    return r.affectedRows;
  });
}

// Only after the event has ended
async function complete(actorId, id) {
  return pool.withActor(actorId, async (conn) => {
    const [r] = await conn.query(
      `UPDATE events e JOIN reservations r ON r.reservation_id = e.reservation_id
          SET e.status = 'completed'
        WHERE e.event_id = ? AND e.status = 'published' AND r.end_datetime <= NOW()`, [id]);
    return r.affectedRows;
  });
}

function cancel(actorId, id) {
  return pool.withActor(actorId, (conn) => conn.query('CALL sp_cancel_event(?, ?)', [id, actorId]));
}

async function categories() {
  const [rows] = await pool.query('SELECT category_id, name FROM categories ORDER BY name');
  return rows;
}

module.exports = { get, listManage, browse, create, update, publish, complete, cancel, categories };
