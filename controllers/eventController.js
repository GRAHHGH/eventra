// controllers/eventController.js
//  - /manage/events...  : staff (own events) and admin (all events)
//  - /events...         : the public catalogue for everybody who is logged in
const Event = require('../models/eventModel');
const Reservation = require('../models/reservationModel');
const Registration = require('../models/registrationModel');
const { flash } = require('../middleware/auth');
const { fromInput, nowSql } = require('../utils/format');
const { friendly, tryAction } = require('../utils/dbErrors');

const isAdmin = (req) => req.session.user.role === 'admin';
const canManage = (req, ev) => isAdmin(req) || ev.created_by === req.session.user.id;

/* ------------------------------ Manage ------------------------------ */
async function manageList(req, res) {
  res.render('manage/events', {
    title: 'Events',
    events: await Event.listManage(req.session.user.id, isAdmin(req)),
    now: nowSql(),
  });
}

async function renderForm(req, res, status, { event, form, errors }) {
  res.status(status).render('manage/event_form', {
    title: event ? 'Edit event' : 'New event',
    event,
    form,
    errors,
    categories: await Event.categories(),
    reservations: event ? [] : await Reservation.listFreeApproved(req.session.user.id, isAdmin(req)),
  });
}

function newForm(req, res) { return renderForm(req, res, 200, { event: null, form: { price: 0 }, errors: [] }); }

// Reads and validates the event form. `reservation` supplies the venue size and start time.
function readEvent(body, reservation, locked) {
  const f = {
    reservationId: Number(body.reservationId),
    categoryId: Number(body.categoryId),
    title: String(body.title || '').trim(),
    description: String(body.description || '').trim(),
    capacity: Number(body.capacity),
    price: Number(body.price === '' || body.price === undefined ? 0 : body.price),
    deadlineInput: body.deadline || '',
  };
  f.deadline = fromInput(f.deadlineInput);
  const errors = [];
  if (!Number.isInteger(f.categoryId) || f.categoryId < 1) errors.push('Choose a category.');
  if (!f.title || f.title.length > 150) errors.push('Title is required (max 150 characters).');
  if (f.description.length > 5000) errors.push('Description is too long.');
  if (!Number.isInteger(f.capacity) || f.capacity < 1) errors.push('Capacity must be a whole number of at least 1.');
  else if (reservation && f.capacity > reservation.venue_capacity) errors.push(`Capacity cannot exceed the venue capacity (${reservation.venue_capacity}).`);
  if (!locked && (!Number.isFinite(f.price) || f.price < 0 || f.price > 1000000)) errors.push('Price must be 0 or more.');
  if (!f.deadline) errors.push('A registration deadline is required.');
  else if (reservation && f.deadline > reservation.start_datetime) errors.push('The registration deadline must be before the event starts.');
  return { f, errors };
}

async function create(req, res) {
  const reservations = await Reservation.listFreeApproved(req.session.user.id, isAdmin(req));
  const reservation = reservations.find((r) => r.reservation_id === Number(req.body.reservationId));
  const { f, errors } = readEvent(req.body, reservation, false);
  if (!reservation) errors.unshift('Choose one of your approved reservations.');
  const form = { ...f, deadline: f.deadlineInput };
  if (errors.length) return renderForm(req, res, 400, { event: null, form, errors });
  try {
    await Event.create(req.session.user.id, f);
  } catch (err) {
    const m = friendly(err); if (!m) throw err;
    return renderForm(req, res, 400, { event: null, form, errors: [m] });
  }
  flash(req, 'success', 'Event created as a draft. Publish it when it is ready.');
  res.redirect('/manage/events');
}

async function editForm(req, res) {
  const ev = await Event.get(req.params.id);
  if (!ev || !canManage(req, ev)) { flash(req, 'error', 'Event not found.'); return res.redirect('/manage/events'); }
  if (!['draft', 'published'].includes(ev.status)) { flash(req, 'error', 'Finished or cancelled events cannot be edited.'); return res.redirect('/manage/events'); }
  return renderForm(req, res, 200, { event: ev, form: { ...ev, deadline: ev.registration_deadline }, errors: [] });
}

async function update(req, res) {
  const ev = await Event.get(req.params.id);
  if (!ev || !canManage(req, ev)) { flash(req, 'error', 'Event not found.'); return res.redirect('/manage/events'); }
  // Price can only change while nobody holds a seat (otherwise payments would not match)
  const priceLocked = ev.taken > 0 || ev.waitlisted > 0;
  const { f, errors } = readEvent(req.body, { venue_capacity: (await Reservation.get(ev.reservation_id)).venue_capacity, start_datetime: ev.start_datetime }, priceLocked);
  if (f.capacity < ev.taken) errors.push(`Capacity cannot be lower than the ${ev.taken} seats already taken.`);
  const form = { ...ev, ...f, deadline: f.deadlineInput };
  if (errors.length) return renderForm(req, res, 400, { event: ev, form, errors });
  try {
    await Event.update(req.session.user.id, ev.event_id, f, !priceLocked);
  } catch (err) {
    const m = friendly(err); if (!m) throw err;
    return renderForm(req, res, 400, { event: ev, form, errors: [m] });
  }
  flash(req, 'success', 'Event updated.');
  res.redirect('/manage/events');
}

async function changeStatus(req, res) {
  const ev = await Event.get(req.params.id);
  if (!ev || !canManage(req, ev)) { flash(req, 'error', 'Event not found.'); return res.redirect('/manage/events'); }
  const actor = req.session.user.id;
  const action = req.body.action;
  await tryAction(req, res, '/manage/events', async () => {
    let ok = true;
    let msg = '';
    if (action === 'publish') { ok = await Event.publish(actor, ev.event_id); msg = 'Event published. Participants can now register.'; }
    else if (action === 'complete') { ok = await Event.complete(actor, ev.event_id); msg = 'Event marked as completed.'; }
    else if (action === 'cancel') { await Event.cancel(actor, ev.event_id); msg = 'Event cancelled. Registrations were cancelled and payments refunded.'; }
    else { ok = false; }
    flash(req, ok ? 'success' : 'error', ok ? msg : 'That action is not possible right now (an event can only be completed after it ends).');
    res.redirect('/manage/events');
  });
}

async function attendees(req, res) {
  const ev = await Event.get(req.params.id);
  if (!ev || !canManage(req, ev)) { flash(req, 'error', 'Event not found.'); return res.redirect('/manage/events'); }
  res.render('manage/attendees', { title: 'Attendees', event: ev, registrations: await Registration.listByEvent(ev.event_id) });
}

async function checkIn(req, res) {
  const reg = await Registration.get(req.params.id);
  const ev = reg && (await Event.get(reg.event_id));
  if (!reg || !canManage(req, ev)) { flash(req, 'error', 'Registration not found.'); return res.redirect('/manage/events'); }
  const back = `/manage/events/${reg.event_id}/attendees`;
  await tryAction(req, res, back, async () => {
    await Registration.checkIn(req.session.user.id, reg.registration_id);
    flash(req, 'success', `${reg.user_name} checked in.`);
    res.redirect(back);
  });
}

/* ---------------------- Catalogue (everyone) ---------------------- */
async function browse(req, res) {
  const q = String(req.query.q || '').trim().slice(0, 100);
  const categoryId = Number(req.query.category) || 0;
  res.render('events/browse', {
    title: 'Browse events',
    events: await Event.browse({ q, categoryId }),
    categories: await Event.categories(),
    q, categoryId,
  });
}

async function detail(req, res) {
  const ev = await Event.get(req.params.id);
  const me = req.session.user;
  let registration = null;
  if (ev && me.role === 'participant') registration = await Registration.findForUserEvent(me.id, ev.event_id);
  // Participants see published events, or any event they have a registration for
  const visible = ev && (me.role !== 'participant' || ev.status === 'published' || registration);
  if (!visible) {
    return res.status(404).render('error', { title: 'Event not found', code: 404, message: 'That event does not exist or is not open.' });
  }
  res.render('events/detail', { title: ev.title, event: ev, registration, now: nowSql() });
}

module.exports = {
  manageList, newForm, create, editForm, update, changeStatus, attendees, checkIn,
  browse, detail,
};
