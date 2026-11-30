// routes/authRoutes.js
const express = require('express');
const auth = require('../controllers/authController');
const { redirectIfLoggedIn, requireLogin } = require('../middleware/auth');

const router = express.Router();

router.get('/login', redirectIfLoggedIn, auth.showLogin);
router.post('/login', redirectIfLoggedIn, auth.login);
router.get('/register', redirectIfLoggedIn, auth.showRegister);
router.post('/register', redirectIfLoggedIn, auth.register);
router.post('/logout', requireLogin, auth.logout); // POST so other sites cannot log you out via a link

module.exports = router;
