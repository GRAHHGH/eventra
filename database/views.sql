-- ============================================================================
-- EVENTRA - views.sql
-- Views hide complex joins behind a simple name. "Seats left" and similar
-- derived numbers live here instead of being stored (keeps tables in 3NF).
-- ============================================================================

-- Events with venue, schedule (from the reservation), category and live seat counts
CREATE OR REPLACE VIEW v_event_details AS
SELECT e.event_id, e.title, e.description, e.status, e.capacity, e.price,
       e.registration_deadline, e.created_by, e.created_at,
       c.category_id, c.name AS category_name,
       v.venue_id, v.name AS venue_name, v.address AS venue_address, v.city AS venue_city,
       r.reservation_id, r.start_datetime, r.end_datetime,
       COALESCE(s.taken, 0)      AS taken,
       COALESCE(s.waitlisted, 0) AS waitlisted,
       CAST(e.capacity AS SIGNED) - COALESCE(s.taken, 0) AS seats_left
  FROM events e
  JOIN categories   c ON c.category_id    = e.category_id
  JOIN reservations r ON r.reservation_id = e.reservation_id
  JOIN venues       v ON v.venue_id       = r.venue_id
  LEFT JOIN (
        SELECT event_id,
               CAST(SUM(status IN ('confirmed','attended')) AS SIGNED) AS taken,
               CAST(SUM(status = 'waitlisted') AS SIGNED)              AS waitlisted
          FROM registrations
         GROUP BY event_id
       ) s ON s.event_id = e.event_id;

-- One row per registration with participant, event, latest payment and waitlist position
CREATE OR REPLACE VIEW v_registration_details AS
SELECT rg.registration_id, rg.event_id, rg.user_id,
       rg.status AS reg_status, rg.registered_at, rg.cancelled_at, rg.checked_in_at,
       CONCAT(u.first_name, ' ', u.last_name) AS user_name, u.email AS user_email,
       ev.title AS event_title, ev.status AS event_status, ev.price,
       ev.venue_name, ev.start_datetime, ev.end_datetime,
       p.payment_id, p.status AS payment_status, p.amount AS payment_amount, p.method AS payment_method,
       CASE WHEN rg.status = 'waitlisted' THEN
         (SELECT CAST(COUNT(*) AS SIGNED) FROM registrations w
           WHERE w.event_id = rg.event_id AND w.status = 'waitlisted'
             AND (w.registered_at < rg.registered_at
                  OR (w.registered_at = rg.registered_at AND w.registration_id <= rg.registration_id)))
       END AS waitlist_position
  FROM registrations rg
  JOIN users u ON u.user_id = rg.user_id
  JOIN v_event_details ev ON ev.event_id = rg.event_id
  LEFT JOIN payments p ON p.payment_id =
       (SELECT MAX(p2.payment_id) FROM payments p2 WHERE p2.registration_id = rg.registration_id);

-- Venue reservations with who asked, who reviewed, and the event (if any)
CREATE OR REPLACE VIEW v_venue_schedule AS
SELECT r.reservation_id, r.venue_id, v.name AS venue_name, v.capacity AS venue_capacity,
       r.requested_by, CONCAT(rq.first_name, ' ', rq.last_name) AS requester_name,
       r.reviewed_by,  CONCAT(rv.first_name, ' ', rv.last_name) AS reviewer_name,
       r.start_datetime, r.end_datetime, r.status, r.purpose, r.created_at,
       e.event_id, e.title AS event_title, e.status AS event_status
  FROM reservations r
  JOIN venues v  ON v.venue_id = r.venue_id
  JOIN users rq  ON rq.user_id = r.requested_by
  LEFT JOIN users rv ON rv.user_id = r.reviewed_by
  LEFT JOIN events e ON e.reservation_id = r.reservation_id;
