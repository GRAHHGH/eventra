// controllers/registrationController.js - PARTICIPANT registers, cancels, pays
const Registration = require('../models/registrationModel');
const { flash } = require('../middleware/auth');
const { tryAction } = require('../utils/dbErrors');

async function mine(req, res) {
  res.render('participant/registrations', {
    title: 'My registrations',
    registrations: await Registration.listByUser(req.session.user.id),
  });
}

async function register(req, res) {
  const eventId = Number(req.params.id);
  const back = `/events/${eventId}`;
  await tryAction(req, res, back, async () => {
    const result = await Registration.register(req.session.user.id, eventId);
    flash(req, 'success', result === 'confirmed'
      ? 'You are registered! Your seat is confirmed.'
      : 'The event is full, so you were added to the waitlist. We will confirm you if a seat opens up.');
    res.redirect('/participant/registrations');
  });
}

async function cancel(req, res) {
  const reg = await Registration.get(req.params.id);
  // A participant may only cancel THEIR OWN registration
  if (!reg || reg.user_id !== req.session.user.id) {
    flash(req, 'error', 'Registration not found.');
    return res.redirect('/participant/registrations');
  }
  await tryAction(req, res, '/participant/registrations', async () => {
    await Registration.cancel(req.session.user.id, reg.registration_id);
    flash(req, 'success', 'Registration cancelled.' + (reg.payment_status === 'paid' ? ' Your payment was refunded.' : ''));
    res.redirect('/participant/registrations');
  });
}

async function pay(req, res) {
  const method = ['cash', 'gcash', 'card', 'bank_transfer'].includes(req.body.method) ? req.body.method : null;
  if (!method) {
    flash(req, 'error', 'Choose a payment method.');
    return res.redirect('/participant/registrations');
  }
  const changed = await Registration.pay(req.session.user.id, Number(req.params.id), method);
  flash(req, changed ? 'success' : 'error', changed ? 'Payment recorded. Thank you!' : 'Nothing to pay for that registration.');
  res.redirect('/participant/registrations');
}

module.exports = { mine, register, cancel, pay };
