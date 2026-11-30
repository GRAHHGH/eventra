// utils/format.js - small helpers for dates and money (exposed to every EJS view)
function fmtDateTime(v) {
  if (!v) return '-';
  const d = new Date(String(v).replace(' ', 'T'));
  return d.toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' });
}
function fmtDate(v) {
  if (!v) return '-';
  return new Date(String(v).replace(' ', 'T')).toLocaleDateString('en-PH', { dateStyle: 'medium' });
}
function peso(v) {
  return '₱' + Number(v || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function price(v) { return Number(v) === 0 ? 'Free' : peso(v); }
// 'YYYY-MM-DD HH:MM:SS' -> value for <input type="datetime-local">
function toInput(v) { return v ? String(v).slice(0, 16).replace(' ', 'T') : ''; }
// 'YYYY-MM-DDTHH:MM' -> MySQL DATETIME string (null when malformed)
function fromInput(s) {
  s = String(s || '');
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s) ? s.replace('T', ' ') + ':00' : null;
}
function nowSql() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}
module.exports = { fmtDateTime, fmtDate, peso, price, toInput, fromInput, nowSql };
