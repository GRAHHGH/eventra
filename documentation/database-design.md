# EVENTRA - Database Design Notes (CS 213)

Reference for the technical documentation and the defense. Every claim below is
backed by a file in `database/` and was tested (see "Evidence").

## 1. Normalization (3NF)
| Rule | How EVENTRA satisfies it |
|---|---|
| 1NF - atomic values, no repeating groups | One value per column; registrations, payments and reservations are separate rows, never comma lists. |
| 2NF - no partial dependency on part of a key | Every table has a single-column surrogate primary key; `registrations` also has the candidate key `(event_id, user_id)` and its other columns depend on the whole row. |
| 3NF - no transitive dependency | Venue, time and category facts are stored once. An event's venue and times come from its `reservation` (not copied into `events`); category and role names live in lookup tables; "seats left", "taken" and "waitlist position" are **derived in views**, never stored. |

## 2. Entities and relationships (see `documentation/erd.html`)
roles 1-N users - users 1-N reservations (requester, reviewer) - venues 1-N reservations -
reservations 1-0..1 events - categories 1-N events - events 1-N registrations - users 1-N registrations -
registrations 1-N payments - users 0..1-N audit_logs.

## 3. Integrity constraints
- **Primary / unique keys:** `users.email`, `venues.name`, `categories.name`, `(event_id, user_id)`, `events.reservation_id`, `payments.reference_no`.
- **Foreign keys (InnoDB, RESTRICT):** deleting a venue/event/user that is referenced is refused. `audit_logs.user_id` is `ON DELETE SET NULL`.
- **CHECK constraints:** `capacity > 0`, `price >= 0`, `amount > 0`, `end_datetime > start_datetime`.
- **ENUMs** for statuses and payment methods.

## 4. ACID transactions (`database/procedures.sql`)
| Procedure | Atomic unit of work |
|---|---|
| `sp_register_for_event` | validate event -> count seats -> insert/reactivate registration -> create pending payment |
| `sp_cancel_registration` | cancel -> refund/fail payments -> promote earliest waitlisted -> create their payment |
| `sp_cancel_event` | refund payments -> cancel registrations -> cancel event -> free the venue reservation |
| `sp_review_reservation` | lock reservation + venue -> approve/reject (trigger checks overlap) |
| `sp_check_in` | verify event published -> mark attended |
Each has `START TRANSACTION`, an `EXIT HANDLER FOR SQLEXCEPTION` that does `ROLLBACK` + `RESIGNAL`, and a `COMMIT`.

## 5. Concurrency control
`SELECT ... FOR UPDATE` on the **event row** (row-level pessimistic lock, InnoDB) serializes simultaneous
registrations, cancellations and cancels for the same event. Lock order is fixed (event row, then registration
rows) to avoid deadlocks. The reservation review also locks the **venue row**.
**Evidence:** 12 parallel registrations for 1 remaining seat -> exactly 1 confirmed, 11 waitlisted, 0 deadlocks,
repeated 3 times (`race test`).

## 6. Triggers (`database/triggers.sql`)
- Overlap prevention: no two APPROVED reservations for one venue may overlap (BEFORE INSERT/UPDATE).
- Event capacity cannot exceed venue capacity (BEFORE INSERT/UPDATE).
- Audit trail: AFTER INSERT/UPDATE on registrations, reservations, events and payments write to `audit_logs`,
  using the session variable `@app_user_id` to record who acted.

## 7. Views (`database/views.sql`)
`v_event_details` (events + venue + schedule + live seat counts), `v_registration_details`
(registration + user + payment + waitlist position), `v_venue_schedule` (reservations + people + event).

## 8. Data mart (`database/data_mart.sql`) - star schema
Fact: `fact_registrations` (measures: is_active, is_attended, is_waitlisted, is_cancelled, amount_paid, amount_refunded).
Dimensions: `dim_date`, `dim_event`, `dim_venue`, `dim_category`. ETL: `sp_refresh_data_mart()` rebuilds it in one
transaction and logs to `etl_log`. The Reports page reads ONLY the mart.

## 9. Security
Parameterized queries everywhere (`?` placeholders, no string-built SQL); bcrypt (cost 10) password hashes;
server-side sessions (httpOnly, SameSite=Lax, 1 h); session id regenerated at login; CSRF token on every POST;
RBAC middleware per route (`requireRole`); uniform login error (no user enumeration); output escaped by EJS (XSS).

## 10. Evidence (tests run against the live app)
- 90 end-to-end checks (roles, reservations, events, waitlist, payments, check-in, admin CRUD, audit, reports): 90/90 pass.
- Constraint tests: duplicate key, CHECK and FK violations are all rejected.
- Concurrency race test: 3/3 pass.
