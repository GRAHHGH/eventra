// routes/adminRoutes.js - everything here is ADMIN only
const express = require('express');
const admin = require('../controllers/adminController');
const { requireRole } = require('../middleware/auth');

const router = express.Router();
router.use('/admin', requireRole('admin')); // one guard protects every /admin/... route below

router.get('/admin/venues', admin.venues);
router.get('/admin/venues/new', admin.newVenue);
router.post('/admin/venues', admin.createVenue);
router.get('/admin/venues/:id/edit', admin.editVenue);
router.post('/admin/venues/:id', admin.updateVenue);
router.post('/admin/venues/:id/toggle', admin.toggleVenue);

router.get('/admin/categories', admin.categories);
router.post('/admin/categories', admin.createCategory);
router.post('/admin/categories/:id', admin.updateCategory);
router.post('/admin/categories/:id/delete', admin.deleteCategory);

router.get('/admin/users', admin.users);
router.get('/admin/users/new', admin.newUser);
router.post('/admin/users', admin.createUser);
router.post('/admin/users/:id/toggle', admin.toggleUser);

router.get('/admin/reservations', admin.reservations);
router.post('/admin/reservations/:id/review', admin.reviewReservation);

router.get('/admin/audit', admin.audit);
router.get('/admin/reports', admin.reports);
router.post('/admin/reports/refresh', admin.refreshReports);

module.exports = router;
