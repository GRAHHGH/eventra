// controllers/adminController.js - venues, categories, users, reservation review, audit log, reports
const bcrypt = require('bcrypt');
const Venue = require('../models/venueModel');
const Category = require('../models/categoryModel');
const User = require('../models/userModel');
const Reservation = require('../models/reservationModel');
const Report = require('../models/reportModel');
const { flash } = require('../middleware/auth');
const { friendly, tryAction } = require('../utils/dbErrors');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const str = (v) => String(v || '').trim();

/* ------------------------------ Venues ------------------------------ */
function readVenue(body) {
  const f = { name: str(body.name), address: str(body.address), city: str(body.city), capacity: Number(body.capacity) };
  const errors = [];
  if (!f.name || f.name.length > 100) errors.push('Venue name is required (max 100 characters).');
  if (!f.address || f.address.length > 200) errors.push('Address is required (max 200 characters).');
  if (!f.city || f.city.length > 80) errors.push('City is required (max 80 characters).');
  if (!Number.isInteger(f.capacity) || f.capacity < 1 || f.capacity > 100000) errors.push('Capacity must be a whole number between 1 and 100,000.');
  return { f, errors };
}

async function venues(req, res) {
  res.render('admin/venues', { title: 'Venues', venues: await Venue.list() });
}
function newVenue(req, res) {
  res.render('admin/venue_form', { title: 'New venue', venue: null, form: {}, errors: [] });
}
async function createVenue(req, res) {
  const { f, errors } = readVenue(req.body);
  const again = (errs, status) => res.status(status).render('admin/venue_form', { title: 'New venue', venue: null, form: f, errors: errs });
  if (errors.length) return again(errors, 400);
  try {
    await Venue.create(f);
  } catch (err) {
    const m = friendly(err); if (!m) throw err;
    return again([err.code === 'ER_DUP_ENTRY' ? 'A venue with that name already exists.' : m], 409);
  }
  flash(req, 'success', 'Venue created.');
  res.redirect('/admin/venues');
}
async function editVenue(req, res) {
  const venue = await Venue.get(req.params.id);
  if (!venue) return res.redirect('/admin/venues');
  res.render('admin/venue_form', { title: 'Edit venue', venue, form: venue, errors: [] });
}
async function updateVenue(req, res) {
  const venue = await Venue.get(req.params.id);
  if (!venue) return res.redirect('/admin/venues');
  const { f, errors } = readVenue(req.body);
  const again = (errs, status) => res.status(status).render('admin/venue_form', { title: 'Edit venue', venue, form: f, errors: errs });
  if (errors.length) return again(errors, 400);
  try {
    await Venue.update(venue.venue_id, f);
  } catch (err) {
    const m = friendly(err); if (!m) throw err;
    return again([err.code === 'ER_DUP_ENTRY' ? 'A venue with that name already exists.' : m], 409);
  }
  flash(req, 'success', 'Venue updated.');
  res.redirect('/admin/venues');
}
async function toggleVenue(req, res) {
  const venue = await Venue.get(req.params.id);
  if (venue) {
    await Venue.setActive(venue.venue_id, !venue.is_active);
    flash(req, 'success', `Venue ${venue.is_active ? 'deactivated' : 'activated'}.`);
  }
  res.redirect('/admin/venues');
}

/* ---------------------------- Categories ---------------------------- */
function readCategory(body) {
  const f = { name: str(body.name), description: str(body.description) };
  let error = null;
  if (!f.name || f.name.length > 60) error = 'Category name is required (max 60 characters).';
  else if (f.description.length > 255) error = 'Description must be 255 characters or fewer.';
  return { f, error };
}
async function categories(req, res) {
  res.render('admin/categories', { title: 'Categories', categories: await Category.list() });
}
async function createCategory(req, res) {
  const { f, error } = readCategory(req.body);
  if (error) { flash(req, 'error', error); return res.redirect('/admin/categories'); }
  await tryAction(req, res, '/admin/categories', async () => {
    await Category.create(f);
    flash(req, 'success', 'Category added.');
    res.redirect('/admin/categories');
  });
}
async function updateCategory(req, res) {
  const { f, error } = readCategory(req.body);
  if (error) { flash(req, 'error', error); return res.redirect('/admin/categories'); }
  await tryAction(req, res, '/admin/categories', async () => {
    await Category.update(req.params.id, f);
    flash(req, 'success', 'Category updated.');
    res.redirect('/admin/categories');
  });
}
async function deleteCategory(req, res) {
  await tryAction(req, res, '/admin/categories', async () => {
    await Category.remove(req.params.id);
    flash(req, 'success', 'Category deleted.');
    res.redirect('/admin/categories');
  });
}

/* ------------------------------- Users ------------------------------- */
async function users(req, res) {
  res.render('admin/users', { title: 'Users', users: await User.listAll() });
}
function newUser(req, res) {
  res.render('admin/user_form', { title: 'New user', form: { roleName: 'staff' }, errors: [] });
}
async function createUser(req, res) {
  const f = {
    roleName: str(req.body.roleName), firstName: str(req.body.firstName), lastName: str(req.body.lastName),
    email: str(req.body.email).toLowerCase(), phone: str(req.body.phone),
  };
  const password = String(req.body.password || '');
  const errors = [];
  if (!['admin', 'staff', 'participant'].includes(f.roleName)) errors.push('Choose a valid role.');
  if (!f.firstName || !f.lastName || f.firstName.length > 60 || f.lastName.length > 60) errors.push('First and last name are required (max 60 characters each).');
  if (!EMAIL_RE.test(f.email) || f.email.length > 150) errors.push('Enter a valid email address.');
  if (f.phone && !/^[0-9+\-\s]{7,20}$/.test(f.phone)) errors.push('Phone number looks invalid.');
  if (password.length < 8 || password.length > 72 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    errors.push('Password must be 8-72 characters with a letter and a number.');
  }
  const again = (errs, status) => res.status(status).render('admin/user_form', { title: 'New user', form: f, errors: errs });
  if (errors.length) return again(errors, 400);
  try {
    await User.createUser({ ...f, passwordHash: await bcrypt.hash(password, 10) });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return again(['That email is already registered.'], 409);
    throw err;
  }
  flash(req, 'success', `${f.roleName} account created for ${f.email}.`);
  res.redirect('/admin/users');
}
async function toggleUser(req, res) {
  const id = Number(req.params.id);
  if (id === req.session.user.id) {
    flash(req, 'error', 'You cannot deactivate your own account.');
    return res.redirect('/admin/users');
  }
  const [target] = (await User.listAll()).filter((u) => u.user_id === id);
  if (target) {
    await User.setActive(id, !target.is_active);
    flash(req, 'success', `${target.email} ${target.is_active ? 'deactivated' : 'activated'}.`);
  }
  res.redirect('/admin/users');
}

/* ------------------------ Reservation review ------------------------ */
async function reservations(req, res) {
  const status = ['pending', 'approved', 'rejected', 'cancelled'].includes(req.query.status) ? req.query.status : '';
  res.render('admin/reservations', { title: 'Venue reservations', reservations: await Reservation.listAll(status), status });
}
async function reviewReservation(req, res) {
  const decision = req.body.decision === 'approve' ? 'approve' : 'reject';
  await tryAction(req, res, '/admin/reservations?status=pending', async () => {
    await Reservation.review(req.session.user.id, req.params.id, decision);
    flash(req, 'success', `Reservation ${decision === 'approve' ? 'approved' : 'rejected'}.`);
    res.redirect('/admin/reservations?status=pending');
  });
}

/* --------------------------- Audit & reports --------------------------- */
async function audit(req, res) {
  res.render('admin/audit', { title: 'Audit log', logs: await Report.auditLog(200) });
}
async function reports(req, res) {
  const [totals, perEvent, byCategory, byVenue, byMonth, last] = await Promise.all([
    Report.totals(), Report.perEvent(), Report.byCategory(), Report.byVenue(), Report.byMonth(), Report.lastRefresh(),
  ]);
  res.render('admin/reports', { title: 'Reports', totals, perEvent, byCategory, byVenue, byMonth, last });
}
async function refreshReports(req, res) {
  await Report.refresh();
  flash(req, 'success', 'Data mart refreshed from the latest data.');
  res.redirect('/admin/reports');
}

module.exports = {
  venues, newVenue, createVenue, editVenue, updateVenue, toggleVenue,
  categories, createCategory, updateCategory, deleteCategory,
  users, newUser, createUser, toggleUser,
  reservations, reviewReservation, audit, reports, refreshReports,
};
