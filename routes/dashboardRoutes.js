// routes/dashboardRoutes.js - each dashboard is locked to its own role
const express = require('express');
const dash = require('../controllers/dashboardController');
const { requireLogin, requireRole } = require('../middleware/auth');

const router = express.Router();

router.get('/dashboard', requireLogin, dash.redirectByRole);
router.get('/admin/dashboard', requireRole('admin'), dash.admin);
router.get('/staff/dashboard', requireRole('staff'), dash.staff);
router.get('/participant/dashboard', requireRole('participant'), dash.participant);

module.exports = router;
