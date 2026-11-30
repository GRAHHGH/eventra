// controllers/reservationController.js - STAFF request and cancel venue reservations
const Reservation = require('../models/reservationModel');
const Venue = require('../models/venueModel');
const { flash } = require('../middleware/auth');
const { fromInput, nowSql } = require('../utils/format');
const { friendly, tryAction } = require('../utils/dbErrors');

async function list(req, res) {
  res.render('staff/reservations', {
    title: 'My reservations',
    reservations: await Reservation.listByRequester(req.session.user.id),
  });
}

async function renderForm(res, status, form, errors) {
  res.status(status).render('staff/reservation_form', {
    title: 'Request a venue', venues: await Venue.listActive(), form, errors,
  });
}

function newForm(req, res) { return renderForm(res, 200, {}, []); }

async function create(req, res) {
  const f = { venueId: Number(req.body.venueId), start: req.body.start || '', end: req.body.end || '', purpose: String(req.body.purpose || '').trim() };
  const start = fromInput(f.start);
  const end = fromInput(f.end);
  const errors = [];
  if (!Number.isInteger(f.venueId) || f.venueId < 1) errors.push('Choose a venue.');
  if (!start || !end) errors.push('Start and end date/time are required.');
  else {
    if (start < nowSql()) errors.push('The start time must be in the future.');
    if (end <= start) errors.push('The end time must be after the start time.');
  }
  if (f.purpose.length > 255) errors.push('Purpose must be 255 characters or fewer.');
  if (errors.length) return renderForm(res, 400, f, errors);

  try {
    await Reservation.create(req.session.user.id, { venueId: f.venueId, start, end, purpose: f.purpose });
  } catch (err) {
    const m = friendly(err); if (!m) throw err;
    return renderForm(res, 400, f, [m]);
  }
  flash(req, 'success', 'Reservation requested. An admin will review it.');
  res.redirect('/staff/reservations');
}

async function cancel(req, res) {
  const r = await Reservation.get(req.params.id);
  if (!r || r.requested_by !== req.session.user.id) {
    flash(req, 'error', 'Reservation not found.');
    return res.redirect('/staff/reservations');
  }
  await tryAction(req, res, '/staff/reservations', async () => {
    const changed = await Reservation.cancel(req.session.user.id, r.reservation_id);
    flash(req, changed ? 'success' : 'error',
      changed ? 'Reservation cancelled.' : 'This reservation cannot be cancelled (it may already have a live event - cancel the event instead).');
    res.redirect('/staff/reservations');
  });
}

module.exports = { list, newForm, create, cancel };
