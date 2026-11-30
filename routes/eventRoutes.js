// routes/eventRoutes.js - reservations (staff), event management (staff + admin),
// the event catalogue (everyone) and participant registrations
const express = require('express');
const reservations = require('../controllers/reservationController');
const events = require('../controllers/eventController');
const registrations = require('../controllers/registrationController');
const { requireLogin, requireRole } = require('../middleware/auth');

const router = express.Router();

// Staff: request / cancel venue reservations
router.get('/staff/reservations', requireRole('staff'), reservations.list);
router.get('/staff/reservations/new', requireRole('staff'), reservations.newForm);
router.post('/staff/reservations', requireRole('staff'), reservations.create);
router.post('/staff/reservations/:id/cancel', requireRole('staff'), reservations.cancel);

// Staff (own events) and admin (all events): manage events and attendees
const manager = requireRole('staff', 'admin');
router.get('/manage/events', manager, events.manageList);
router.get('/manage/events/new', manager, events.newForm);
router.post('/manage/events', manager, events.create);
router.get('/manage/events/:id/edit', manager, events.editForm);
router.post('/manage/events/:id', manager, events.update);
router.post('/manage/events/:id/status', manager, events.changeStatus);
router.get('/manage/events/:id/attendees', manager, events.attendees);
router.post('/manage/registrations/:id/checkin', manager, events.checkIn);

// Everyone logged in can browse; only participants can register
router.get('/events', requireLogin, events.browse);
router.get('/events/:id', requireLogin, events.detail);
router.post('/events/:id/register', requireRole('participant'), registrations.register);

router.get('/participant/registrations', requireRole('participant'), registrations.mine);
router.post('/participant/registrations/:id/cancel', requireRole('participant'), registrations.cancel);
router.post('/participant/registrations/:id/pay', requireRole('participant'), registrations.pay);

module.exports = router;
