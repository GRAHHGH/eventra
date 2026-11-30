// models/categoryModel.js
const pool = require('../config/database');

async function list() {
  const [rows] = await pool.query(
    `SELECT c.*, (SELECT COUNT(*) FROM events e WHERE e.category_id = c.category_id) AS event_count
       FROM categories c ORDER BY c.name`
  );
  return rows;
}
async function create({ name, description }) {
  const [r] = await pool.query('INSERT INTO categories (name, description) VALUES (?, ?)', [name, description || null]);
  return r.insertId;
}
async function update(id, { name, description }) {
  const [r] = await pool.query('UPDATE categories SET name = ?, description = ? WHERE category_id = ?', [name, description || null, id]);
  return r.affectedRows;
}
async function remove(id) {
  const [r] = await pool.query('DELETE FROM categories WHERE category_id = ?', [id]); // FK blocks it if events use it
  return r.affectedRows;
}

module.exports = { list, create, update, remove };
