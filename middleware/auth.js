// middleware/auth.js
// Session-based authentication + role-based access control (RBAC).

// Makes the logged-in user and any one-time flash message available to every EJS view.
function attachLocals(req, res, next) {
  res.locals.user = req.session.user || null;
  res.locals.flash = req.session.flash || null;
  delete req.session.flash; // a flash message is shown only once
  next();
}

// Helper used by controllers: flash(req, 'success', 'Saved!')
function flash(req, type, message) {
  req.session.flash = { type, message };
}

// Must be logged in, otherwise go to /login
function requireLogin(req, res, next) {
  if (!req.session.user) {
    flash(req, 'error', 'Please log in to continue.');
    return res.redirect('/login');
  }
  next();
}

// Must be logged in AND have one of the allowed roles, otherwise 403
function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.session.user) {
      flash(req, 'error', 'Please log in to continue.');
      return res.redirect('/login');
    }
    if (!allowedRoles.includes(req.session.user.role)) {
      return res.status(403).render('error', {
        title: 'Access denied',
        code: 403,
        message: 'You do not have permission to view this page.',
      });
    }
    next();
  };
}

// Logged-in users should not see the login/register pages again
function redirectIfLoggedIn(req, res, next) {
  if (req.session.user) return res.redirect('/dashboard');
  next();
}

module.exports = { attachLocals, flash, requireLogin, requireRole, redirectIfLoggedIn };
