// server.js - application entry point
require('dotenv').config({ override: true, quiet: true }); // .env wins over stale shell variables
const path = require('path');
const express = require('express');
const session = require('express-session');

const { attachLocals } = require('./middleware/auth');
const csrf = require('./middleware/csrf');
const format = require('./utils/format');
const authRoutes = require('./routes/authRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const adminRoutes = require('./routes/adminRoutes');
const eventRoutes = require('./routes/eventRoutes');

const app = express();

// View engine: EJS templates live in /views
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// Parse form bodies and serve static files from /public
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Sessions: the browser keeps only a random id cookie; the data stays on the server
app.use(
  session({
    name: 'connect.sid',
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,   // JavaScript in the page cannot read the cookie
      sameSite: 'lax',  // not sent on cross-site POSTs
      maxAge: 1000 * 60 * 60, // 1 hour
    },
  })
);

// Order matters: flash/user locals -> CSRF check -> routes
app.use(attachLocals);
app.use((req, res, next) => {
  Object.assign(res.locals, format); // fmtDateTime, peso, price, toInput ... usable in every view
  res.locals.currentPath = req.path;
  next();
});
app.use(csrf);

app.get('/', (req, res) => res.redirect(req.session.user ? '/dashboard' : '/login'));
app.use(authRoutes);
app.use(dashboardRoutes);
app.use(adminRoutes);
app.use(eventRoutes);

// 404 for anything unmatched
app.use((req, res) => {
  res.status(404).render('error', { title: 'Page not found', code: 404, message: 'That page does not exist.' });
});

// Central error handler (Express 5 forwards async errors here automatically)
app.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) return next(err);
  res.status(500).render('error', { title: 'Server error', code: 500, message: 'Something went wrong on our side.' });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`EVENTRA running at http://localhost:${PORT}`));
