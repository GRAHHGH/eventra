-- ============================================================================
-- EVENTRA - procedures.sql
-- Stored procedures = business operations that must be ATOMIC (ACID).
-- Each one runs in a transaction. SELECT ... FOR UPDATE locks the event row, so
-- two people racing for the LAST seat are processed one after the other
-- (concurrency control): one gets the seat, the other goes to the waitlist.
-- Lock order is always: event row first, then registration rows (avoids deadlocks).
-- ============================================================================
DELIMITER $$

-- Register a participant (confirmed if seats remain, otherwise waitlisted) -------
DROP PROCEDURE IF EXISTS sp_register_for_event$$
CREATE PROCEDURE sp_register_for_event(IN p_event_id INT UNSIGNED, IN p_user_id INT UNSIGNED, OUT p_result VARCHAR(20))
BEGIN
  DECLARE v_status VARCHAR(20);
  DECLARE v_capacity INT UNSIGNED;
  DECLARE v_deadline DATETIME;
  DECLARE v_price DECIMAL(10,2);
  DECLARE v_taken INT;
  DECLARE v_reg_id INT UNSIGNED;
  DECLARE v_reg_status VARCHAR(20);
  DECLARE v_new_status VARCHAR(20);
  DECLARE v_pay_id INT UNSIGNED;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  SET @app_user_id = p_user_id;
  START TRANSACTION;

  SELECT status, capacity, registration_deadline, price
    INTO v_status, v_capacity, v_deadline, v_price
    FROM events WHERE event_id = p_event_id FOR UPDATE;   -- the lock that serializes sign-ups

  IF v_status IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Event not found.';
  END IF;
  IF v_status <> 'published' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'This event is not open for registration.';
  END IF;
  IF v_deadline < NOW() THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'The registration deadline has passed.';
  END IF;

  SELECT registration_id, status INTO v_reg_id, v_reg_status
    FROM registrations WHERE event_id = p_event_id AND user_id = p_user_id FOR UPDATE;

  IF v_reg_status IN ('confirmed', 'waitlisted', 'attended') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'You are already registered for this event.';
  END IF;

  SELECT COUNT(*) INTO v_taken FROM registrations
   WHERE event_id = p_event_id AND status IN ('confirmed', 'attended');

  SET v_new_status = IF(v_taken < v_capacity, 'confirmed', 'waitlisted');

  IF v_reg_id IS NULL THEN
    INSERT INTO registrations (event_id, user_id, status) VALUES (p_event_id, p_user_id, v_new_status);
    SET v_reg_id = LAST_INSERT_ID();
  ELSE  -- re-registering after an earlier cancellation
    UPDATE registrations
       SET status = v_new_status, registered_at = NOW(), cancelled_at = NULL
     WHERE registration_id = v_reg_id;
  END IF;

  IF v_new_status = 'confirmed' AND v_price > 0 THEN
    INSERT INTO payments (registration_id, amount, method, status)
    VALUES (v_reg_id, v_price, 'cash', 'pending');
    SET v_pay_id = LAST_INSERT_ID();
    UPDATE payments SET reference_no = CONCAT('PM-', LPAD(v_pay_id, 5, '0')) WHERE payment_id = v_pay_id;
  END IF;

  COMMIT;
  SET p_result = v_new_status;
END$$

-- Cancel a registration; refund payment; promote the next waitlisted person -------
DROP PROCEDURE IF EXISTS sp_cancel_registration$$
CREATE PROCEDURE sp_cancel_registration(IN p_reg_id INT UNSIGNED, IN p_actor_id INT UNSIGNED, OUT p_promoted_user INT)
BEGIN
  DECLARE v_event_id INT UNSIGNED;
  DECLARE v_ev_status VARCHAR(20);
  DECLARE v_price DECIMAL(10,2);
  DECLARE v_status VARCHAR(20);
  DECLARE v_next_reg INT UNSIGNED;
  DECLARE v_next_user INT UNSIGNED;
  DECLARE v_pay_id INT UNSIGNED;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  SET @app_user_id = p_actor_id;
  SET p_promoted_user = NULL;
  START TRANSACTION;

  SELECT event_id INTO v_event_id FROM registrations WHERE registration_id = p_reg_id;
  IF v_event_id IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Registration not found.';
  END IF;

  SELECT status, price INTO v_ev_status, v_price FROM events WHERE event_id = v_event_id FOR UPDATE;
  SELECT status INTO v_status FROM registrations WHERE registration_id = p_reg_id FOR UPDATE;

  IF v_status NOT IN ('confirmed', 'waitlisted') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Only active registrations can be cancelled.';
  END IF;

  UPDATE registrations SET status = 'cancelled', cancelled_at = NOW() WHERE registration_id = p_reg_id;
  UPDATE payments SET status = 'refunded' WHERE registration_id = p_reg_id AND status = 'paid';
  UPDATE payments SET status = 'failed'   WHERE registration_id = p_reg_id AND status = 'pending';

  -- A freed seat goes to the longest-waiting person
  IF v_status = 'confirmed' AND v_ev_status = 'published' THEN
    SELECT registration_id, user_id INTO v_next_reg, v_next_user
      FROM registrations
     WHERE event_id = v_event_id AND status = 'waitlisted'
     ORDER BY registered_at, registration_id
     LIMIT 1 FOR UPDATE;

    IF v_next_reg IS NOT NULL THEN
      UPDATE registrations SET status = 'confirmed' WHERE registration_id = v_next_reg;
      IF v_price > 0 THEN
        INSERT INTO payments (registration_id, amount, method, status)
        VALUES (v_next_reg, v_price, 'cash', 'pending');
        SET v_pay_id = LAST_INSERT_ID();
        UPDATE payments SET reference_no = CONCAT('PM-', LPAD(v_pay_id, 5, '0')) WHERE payment_id = v_pay_id;
      END IF;
      SET p_promoted_user = v_next_user;
    END IF;
  END IF;

  COMMIT;
END$$

-- Cancel a whole event: cancel registrations, refund payments, free the venue slot -
DROP PROCEDURE IF EXISTS sp_cancel_event$$
CREATE PROCEDURE sp_cancel_event(IN p_event_id INT UNSIGNED, IN p_actor_id INT UNSIGNED)
BEGIN
  DECLARE v_status VARCHAR(20);
  DECLARE v_res_id INT UNSIGNED;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  SET @app_user_id = p_actor_id;
  START TRANSACTION;

  SELECT status, reservation_id INTO v_status, v_res_id FROM events WHERE event_id = p_event_id FOR UPDATE;
  IF v_status IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Event not found.';
  END IF;
  IF v_status IN ('cancelled', 'completed') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'This event is already finished or cancelled.';
  END IF;

  UPDATE payments p JOIN registrations r ON r.registration_id = p.registration_id
     SET p.status = 'refunded' WHERE r.event_id = p_event_id AND p.status = 'paid';
  UPDATE payments p JOIN registrations r ON r.registration_id = p.registration_id
     SET p.status = 'failed' WHERE r.event_id = p_event_id AND p.status = 'pending';
  UPDATE registrations SET status = 'cancelled', cancelled_at = NOW()
   WHERE event_id = p_event_id AND status IN ('confirmed', 'waitlisted');
  UPDATE events SET status = 'cancelled' WHERE event_id = p_event_id;
  UPDATE reservations SET status = 'cancelled' WHERE reservation_id = v_res_id;

  COMMIT;
END$$

-- Admin approves or rejects a venue reservation ------------------------------------
DROP PROCEDURE IF EXISTS sp_review_reservation$$
CREATE PROCEDURE sp_review_reservation(IN p_res_id INT UNSIGNED, IN p_admin_id INT UNSIGNED, IN p_decision VARCHAR(10))
BEGIN
  DECLARE v_status VARCHAR(20);
  DECLARE v_venue INT UNSIGNED;
  DECLARE v_start DATETIME;
  DECLARE v_active BOOLEAN;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  SET @app_user_id = p_admin_id;
  START TRANSACTION;

  SELECT status, venue_id, start_datetime INTO v_status, v_venue, v_start
    FROM reservations WHERE reservation_id = p_res_id FOR UPDATE;
  IF v_status IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Reservation not found.';
  END IF;
  IF v_status <> 'pending' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Only pending reservations can be reviewed.';
  END IF;

  -- Lock the venue row so two admins approving at once are handled one after the other
  SELECT is_active INTO v_active FROM venues WHERE venue_id = v_venue FOR UPDATE;

  IF p_decision = 'approve' THEN
    IF v_active = FALSE THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'This venue is deactivated and cannot be approved.';
    END IF;
    IF v_start < NOW() THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'This reservation starts in the past.';
    END IF;
    UPDATE reservations SET status = 'approved', reviewed_by = p_admin_id WHERE reservation_id = p_res_id;
  ELSEIF p_decision = 'reject' THEN
    UPDATE reservations SET status = 'rejected', reviewed_by = p_admin_id WHERE reservation_id = p_res_id;
  ELSE
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Invalid decision.';
  END IF;

  COMMIT;
END$$

-- Staff checks a confirmed participant in at the door ----------------------------------
DROP PROCEDURE IF EXISTS sp_check_in$$
CREATE PROCEDURE sp_check_in(IN p_reg_id INT UNSIGNED, IN p_staff_id INT UNSIGNED)
BEGIN
  DECLARE v_event_id INT UNSIGNED;
  DECLARE v_ev_status VARCHAR(20);
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  SET @app_user_id = p_staff_id;
  START TRANSACTION;

  SELECT event_id INTO v_event_id FROM registrations WHERE registration_id = p_reg_id;
  IF v_event_id IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Registration not found.';
  END IF;
  SELECT status INTO v_ev_status FROM events WHERE event_id = v_event_id FOR UPDATE;
  IF v_ev_status <> 'published' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Check-in is only possible for published events.';
  END IF;

  UPDATE registrations
     SET status = 'attended', checked_in_at = NOW(), checked_in_by = p_staff_id
   WHERE registration_id = p_reg_id AND status = 'confirmed';
  IF ROW_COUNT() = 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Only confirmed registrations can be checked in.';
  END IF;

  COMMIT;
END$$

DELIMITER ;
