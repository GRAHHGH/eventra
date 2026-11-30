// controllers/authController.js - register, login, logout
const bcrypt = require('bcrypt');
const User = require('../models/userModel');
const { flash } = require('../middleware/auth');

const SALT_ROUNDS = 10;
// Used when the email does not exist, so a failed login takes the same time
// either way (prevents attackers from discovering which emails are registered).
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', SALT_ROUNDS);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function showLogin(req, res) {
  res.render('auth/login', { title: 'Log in', form: {} });
}

function showRegister(req, res) {
  res.render('auth/register', { title: 'Create account', form: {}, errors: [] });
}

async function login(req, res) {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');

  const user = email ? await User.findByEmail(email) : null;
  const ok = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);

  if (!user || !ok) {
    return res.status(401).render('auth/login', {
      title: 'Log in',
      form: { email },
      flash: { type: 'error', message: 'Invalid email or password.' },
    });
  }
  if (!user.is_active) {
    return res.status(403).render('auth/login', {
      title: 'Log in',
      form: { email },
      flash: { type: 'error', message: 'This account is deactivated. Contact an administrator.' },
    });
  }

  // regenerate() issues a NEW session id after login (blocks session fixation attacks)
  req.session.regenerate((err) => {
    if (err) throw err;
    req.session.user = {
      id: user.user_id,
      firstName: user.first_name,
      lastName: user.last_name,
      role: user.role_name,
    };
    flash(req, 'success', `Welcome back, ${user.first_name}!`);
    // Go straight to the role's dashboard: an extra redirect hop would use up the flash message
    req.session.save(() => res.redirect(`/${user.role_name}/dashboard`));
  });
}

async function register(req, res) {
  const form = {
    firstName: String(req.body.firstName || '').trim(),
    lastName: String(req.body.lastName || '').trim(),
    email: String(req.body.email || '').trim().toLowerCase(),
    phone: String(req.body.phone || '').trim(),
  };
  const password = String(req.body.password || '');
  const confirm = String(req.body.confirmPassword || '');

  const errors = [];
  if (!form.firstName || !form.lastName) errors.push('First and last name are required.');
  if (form.firstName.length > 60 || form.lastName.length > 60) errors.push('Names must be 60 characters or fewer.');
  if (!EMAIL_RE.test(form.email) || form.email.length > 150) errors.push('Enter a valid email address.');
  if (form.phone && !/^[0-9+\-\s]{7,20}$/.test(form.phone)) errors.push('Phone number looks invalid.');
  if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    errors.push('Password must be at least 8 characters and contain a letter and a number.');
  }
  if (password.length > 72) errors.push('Password must be 72 characters or fewer.'); // bcrypt limit
  if (password !== confirm) errors.push('Passwords do not match.');

  if (errors.length) {
    return res.status(400).render('auth/register', { title: 'Create account', form, errors });
  }

  try {
    const hash = await bcrypt.hash(password, SALT_ROUNDS);
    await User.createParticipant({ ...form, passwordHash: hash });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).render('auth/register', {
        title: 'Create account',
        form,
        errors: ['That email is already registered.'],
      });
    }
    throw err;
  }

  flash(req, 'success', 'Account created. You can now log in.');
  res.redirect('/login');
}

function logout(req, res) {
  req.session.destroy(() => {
    res.clearCookie('connect.sid');
    res.redirect('/login');
  });
}

module.exports = { showLogin, showRegister, login, register, logout };
