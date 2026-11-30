# EVENTRA - PROJECT STATE

**Status: FEATURE-COMPLETE** (all planned phases built and tested). Remaining: written documentation (.docx) and defense deck (.pptx) - see "Not done".
**OS:** Windows 11 (PowerShell)  |  **Rendering:** EJS  |  **Project root:** C:\dev\eventra (old copy at Desktop\code_jaryl is obsolete)
**Stack:** Node.js v26.13.1, Express 5, express-session, bcrypt, dotenv, mysql2 (raw SQL, no ORM), MySQL 8.4.9 InnoDB

## Run
- `.\start.ps1` (MySQL + app + browser)   `.\stop.ps1`   `npm run db:reset` (rebuild DB with seed data; ERASES data)
- MySQL is a plain process (datadir C:\dev\mysql-data), not a Windows service. start.ps1 handles it after reboot.
- Demo logins: header of database/seed.template.sql. .env holds DB password + session secret (git-ignored).
- dotenv uses override:true so .env always wins over stale shell variables.

## Database (database/)
schema.sql (9 tables) -> seed.sql (generated from seed.template.sql by build-seed.js) -> views.sql (3 views) ->
procedures.sql (sp_register_for_event, sp_cancel_registration, sp_cancel_event, sp_review_reservation, sp_check_in) ->
triggers.sql (venue overlap, event<=venue capacity, audit on registrations/reservations/events/payments) ->
data_mart.sql (star schema + sp_refresh_data_mart). db-reset.js runs them all in order (understands DELIMITER).

## App
- middleware/: auth.js (flash, requireLogin, requireRole), csrf.js
- models/: user, venue, category, reservation, event, registration, report (all SQL, parameterized)
- controllers/: auth, dashboard, admin, reservation, event, registration
- routes/: authRoutes, dashboardRoutes, adminRoutes (/admin/*), eventRoutes (/staff/reservations, /manage/*, /events, /participant/*)
- utils/: format.js (dates, pesos), dbErrors.js (friendly DB error messages)
- views/: partials (role sidebar, footer + confirm modal), auth, admin, staff, manage, events, participant; public/css, public/js/app.js

## Features by role
- Admin: venues CRUD(+deactivate), categories CRUD, users (create admin/staff/participant, activate/deactivate), approve/reject reservations, all events, reports (data mart), audit log
- Staff: request/cancel venue reservations, create/edit/publish/complete/cancel own events, attendee list, check-in
- Participant: browse/search events, register or join waitlist, pay (simulated), cancel (refund + waitlist promotion), my registrations

## Verified
- 90/90 end-to-end checks (scratchpad e2e.ps1): RBAC, validation, overlap trigger, capacity rules, waitlist promotion, payments/refunds, check-in, admin CRUD, audit, reports, CSRF.
- Race test: 12 parallel registrations for 1 seat -> 1 confirmed, 11 waitlisted, 0 deadlocks (3/3 runs).
- Constraint tests (unique/CHECK/FK) all reject bad data.

## Docs
- README.md, documentation/database-design.md (normalization, ACID, concurrency, triggers, mart, security, evidence), documentation/erd.html (Crow's Foot ERD + star schema; serve over http to render)

## Not done / ideas
- .docx technical documentation and .pptx defense deck (can be generated from database-design.md + ERDs)
- Login rate limiting / lockout; persistent session store (sessions are in memory: restart logs everyone out)
- Real payment gateway (payments are simulated); email notifications; automated test suite in repo (tests currently live in scratchpad)
