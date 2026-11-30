// models/venueModel.js
const pool = require('../config/database');

async function list() {
  const [rows] = await pool.query(
    `SELECT v.*, (SELECT COUNT(*) FROM reservations r WHERE r.venue_id = v.venue_id) AS reservation_count
       FROM venues v ORDER BY v.name`
  );
  return rows;
}
async function listActive() {
  const [rows] = await pool.query('SELECT venue_id, name, city, capacity FROM venues WHERE is_active = TRUE ORDER BY name');
  return rows;
}
async function get(id) {
  const [rows] = await pool.query('SELECT * FROM venues WHERE venue_id = ?', [id]);
  return rows[0] || null;
}
async function create({ name, address, city, capacity }) {
  const [r] = await pool.query('INSERT INTO venues (name, address, city, capacity) VALUES (?, ?, ?, ?)', [name, address, city, capacity]);
  return r.insertId;
}
async function update(id, { name, address, city, capacity }) {
  const [r] = await pool.query('UPDATE venues SET name = ?, address = ?, city = ?, capacity = ? WHERE venue_id = ?', [name, address, city, capacity, id]);
  return r.affectedRows;
}
async function setActive(id, isActive) {
  const [r] = await pool.query('UPDATE venues SET is_active = ? WHERE venue_id = ?', [isActive, id]);
  return r.affectedRows;
}

module.exports = { list, listActive, get, create, update, setActive };
