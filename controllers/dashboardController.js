// controllers/dashboardController.js - one dashboard per role, with REAL counts from MySQL
const pool = require('../config/database');

// /dashboard sends each person to the dashboard that matches their role
function redirectByRole(req, res) {
  res.redirect(`/${req.session.user.role}/dashboard`);
}

async function admin(req, res) {
  const [[stats]] = await pool.query(
    `SELECT
       (SELECT COUNT(*) FROM users)                                              AS users,
       (SELECT COUNT(*) FROM events)                                             AS events,
       (SELECT COUNT(*) FROM reservations WHERE status = 'pending')              AS pendingReservations,
       (SELECT COUNT(*) FROM registrations WHERE status IN ('confirmed','attended')) AS registrations`
  );
  res.render('admin/dashboard', { title: 'Admin dashboard', stats });
}

async function staff(req, res) {
  const uid = req.session.user.id;
  const [[stats]] = await pool.query(
    `SELECT
       (SELECT COUNT(*) FROM events WHERE created_by = ?)                              AS myEvents,
       (SELECT COUNT(*) FROM reservations WHERE requested_by = ? AND status = 'pending') AS myPending,
       (SELECT COUNT(*) FROM events WHERE status = 'published')                        AS publishedEvents`,
    [uid, uid]
  );
  res.render('staff/dashboard', { title: 'Staff dashboard', stats });
}

async function participant(req, res) {
  const uid = req.session.user.id;
  const [[stats]] = await pool.query(
    `SELECT
       (SELECT COUNT(*) FROM registrations WHERE user_id = ? AND status = 'confirmed')  AS myConfirmed,
       (SELECT COUNT(*) FROM registrations WHERE user_id = ? AND status = 'waitlisted') AS myWaitlisted,
       (SELECT COUNT(*) FROM events WHERE status = 'published'
                                      AND registration_deadline > NOW())                 AS openEvents`,
    [uid, uid]
  );
  res.render('participant/dashboard', { title: 'My dashboard', stats });
}

module.exports = { redirectByRole, admin, staff, participant };
