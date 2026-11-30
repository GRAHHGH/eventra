// models/reportModel.js - reports read the DATA MART (star schema), not the busy tables
const pool = require('../config/database');

async function refresh() {
  await pool.query('CALL sp_refresh_data_mart()');
}

async function lastRefresh() {
  const [rows] = await pool.query('SELECT refreshed_at, fact_rows FROM etl_log ORDER BY etl_id DESC LIMIT 1');
  return rows[0] || null;
}

async function totals() {
  const [[row]] = await pool.query(
    `SELECT COUNT(*) AS registrations,
            CAST(COALESCE(SUM(is_active), 0) AS SIGNED)     AS active,
            CAST(COALESCE(SUM(is_attended), 0) AS SIGNED)   AS attended,
            CAST(COALESCE(SUM(is_waitlisted), 0) AS SIGNED) AS waitlisted,
            CAST(COALESCE(SUM(is_cancelled), 0) AS SIGNED)  AS cancelled,
            COALESCE(SUM(amount_paid), 0)     AS revenue,
            COALESCE(SUM(amount_refunded), 0) AS refunded
       FROM fact_registrations`);
  return row;
}

async function perEvent() {
  const [rows] = await pool.query(
    `SELECT e.event_key, e.title, e.event_status, e.capacity, e.start_date_key, v.venue_name, c.category_name,
            CAST(COALESCE(SUM(f.is_active), 0) AS SIGNED)     AS active,
            CAST(COALESCE(SUM(f.is_attended), 0) AS SIGNED)   AS attended,
            CAST(COALESCE(SUM(f.is_waitlisted), 0) AS SIGNED) AS waitlisted,
            COALESCE(SUM(f.amount_paid), 0) AS revenue,
            ROUND(100 * COALESCE(SUM(f.is_active), 0) / e.capacity, 1) AS fill_pct
       FROM dim_event e
       JOIN dim_venue v    ON v.venue_key    = e.venue_key
       JOIN dim_category c ON c.category_key = e.category_key
       LEFT JOIN fact_registrations f ON f.event_key = e.event_key
      GROUP BY e.event_key, e.title, e.event_status, e.capacity, e.start_date_key, v.venue_name, c.category_name
      ORDER BY e.start_date_key DESC`);
  return rows;
}

async function byCategory() {
  const [rows] = await pool.query(
    `SELECT c.category_name,
            COUNT(DISTINCT f.event_key) AS events,
            CAST(COALESCE(SUM(f.is_active), 0) AS SIGNED) AS active,
            COALESCE(SUM(f.amount_paid), 0) AS revenue
       FROM dim_category c LEFT JOIN fact_registrations f ON f.category_key = c.category_key
      GROUP BY c.category_key, c.category_name ORDER BY revenue DESC, active DESC`);
  return rows;
}

async function byVenue() {
  const [rows] = await pool.query(
    `SELECT v.venue_name, v.city,
            COUNT(DISTINCT f.event_key) AS events,
            CAST(COALESCE(SUM(f.is_active), 0) AS SIGNED) AS active,
            COALESCE(SUM(f.amount_paid), 0) AS revenue
       FROM dim_venue v LEFT JOIN fact_registrations f ON f.venue_key = v.venue_key
      GROUP BY v.venue_key, v.venue_name, v.city ORDER BY active DESC`);
  return rows;
}

async function byMonth() {
  const [rows] = await pool.query(
    `SELECT d.year_num, d.month_num, d.month_name, COUNT(*) AS registrations
       FROM fact_registrations f JOIN dim_date d ON d.date_key = f.date_key
      GROUP BY d.year_num, d.month_num, d.month_name ORDER BY d.year_num, d.month_num`);
  return rows;
}

async function auditLog(limit = 200) {
  const [rows] = await pool.query(
    `SELECT a.log_id, a.action, a.table_name, a.record_id, a.details, a.created_at,
            CONCAT(u.first_name, ' ', u.last_name) AS user_name
       FROM audit_logs a LEFT JOIN users u ON u.user_id = a.user_id
      ORDER BY a.log_id DESC LIMIT ?`, [limit]);
  return rows;
}

module.exports = { refresh, lastRefresh, totals, perEvent, byCategory, byVenue, byMonth, auditLog };
