# EVENTRA - Event Registration and Reservation System

CS 213 project. Node.js + Express + EJS + MySQL (raw parameterized SQL, no ORM).

## Run it (Windows PowerShell)
```powershell
cd C:\dev\eventra
.\start.ps1      # starts MySQL + the app and opens http://localhost:3000
.\stop.ps1       # stops both cleanly
```
Rebuild the database with fresh sample data at any time (this ERASES current data):
```powershell
npm run db:reset
```
Demo logins are listed at the top of `database/seed.template.sql`.

## Roles
| Role | Can do |
|---|---|
| **Admin** | venues, categories, users (create staff/admin), approve/reject venue reservations, all events, reports, audit log |
| **Staff** | request venues, create/edit/publish/cancel own events, view attendees, check people in |
| **Participant** | browse events, register or join the waitlist, pay, cancel, see own registrations |

## Layout
```
config/       database pool           middleware/  auth, RBAC, CSRF
models/       all SQL                 controllers/ request handling
routes/       URL -> controller       views/       EJS pages (+ partials)
database/     schema, seed, views, procedures, triggers, data mart, db-reset.js
documentation/ erd.html, database-design.md
```
Design notes for the defense: `documentation/database-design.md`.

## Setup on another computer
1. Install Node.js and MySQL 8.x.
2. In MySQL, create a database and a user for it, for example `eventra`.
3. Copy `.env.example` to `.env` and fill in your MySQL user, password and a long random `SESSION_SECRET`.
4. `npm install`
5. `npm run db:reset` (creates all tables, sample data, views, procedures, triggers and the data mart)
6. `npm start`, then open http://localhost:3000

`start.ps1` / `stop.ps1` are convenience scripts for the author's Windows setup (MySQL paths are hard-coded); on another PC just run MySQL normally and use `npm start`.

Documents: `documentation/EVENTRA_Technical_Documentation.docx`, `documentation/EVENTRA_Defense.pptx`, `documentation/database-design.md`, `documentation/erd.html`.
