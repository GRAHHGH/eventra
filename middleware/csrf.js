// middleware/csrf.js
// CSRF protection: every form carries a secret token that is also stored in the
// session. A malicious site cannot read it, so forged POST requests are rejected.
const crypto = require('crypto');

function csrf(req, res, next) {
  if (!req.session.csrfToken) {
    req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  }
  res.locals.csrfToken = req.session.csrfToken;

  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();

  const sent = Buffer.from(String((req.body && req.body._csrf) || ''));
  const expected = Buffer.from(req.session.csrfToken);
  const valid = sent.length === expected.length && crypto.timingSafeEqual(sent, expected);

  if (!valid) {
    return res.status(403).render('error', {
      title: 'Invalid request',
      code: 403,
      message: 'Your form expired or was invalid. Go back, refresh the page and try again.',
    });
  }
  next();
}

module.exports = csrf;
