-- ============================================================================
-- EVENTRA - triggers.sql
-- Triggers enforce rules INSIDE the database, so they hold no matter which
-- program (or manual SQL) changes the data.
--   1. A venue cannot have two overlapping APPROVED reservations.
--   2. An event cannot be larger than its venue.
--   3. Audit trail: important changes are written to audit_logs.
-- The acting user is passed through the session variable @app_user_id.
-- ============================================================================
DELIMITER $$

-- 1. Overlap prevention ------------------------------------------------------
DROP TRIGGER IF EXISTS trg_res_no_overlap_ins$$
CREATE TRIGGER trg_res_no_overlap_ins BEFORE INSERT ON reservations
FOR EACH ROW
BEGIN
  IF NEW.status = 'approved' AND EXISTS (
       SELECT 1 FROM reservations r
        WHERE r.venue_id = NEW.venue_id AND r.status = 'approved'
          AND r.start_datetime < NEW.end_datetime AND r.end_datetime > NEW.start_datetime) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'This venue is already booked for an overlapping time.';
  END IF;
END$$

DROP TRIGGER IF EXISTS trg_res_no_overlap_upd$$
CREATE TRIGGER trg_res_no_overlap_upd BEFORE UPDATE ON reservations
FOR EACH ROW
BEGIN
  IF NEW.status = 'approved' AND EXISTS (
       SELECT 1 FROM reservations r
        WHERE r.venue_id = NEW.venue_id AND r.status = 'approved'
          AND r.reservation_id <> NEW.reservation_id
          AND r.start_datetime < NEW.end_datetime AND r.end_datetime > NEW.start_datetime) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'This venue is already booked for an overlapping time.';
  END IF;
END$$

-- 2. Event size vs venue size --------------------------------------------------
DROP TRIGGER IF EXISTS trg_events_capacity_ins$$
CREATE TRIGGER trg_events_capacity_ins BEFORE INSERT ON events
FOR EACH ROW
BEGIN
  DECLARE v_cap INT UNSIGNED;
  SELECT v.capacity INTO v_cap
    FROM reservations r JOIN venues v ON v.venue_id = r.venue_id
   WHERE r.reservation_id = NEW.reservation_id;
  IF v_cap IS NOT NULL AND NEW.capacity > v_cap THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Event capacity cannot exceed the venue capacity.';
  END IF;
END$$

DROP TRIGGER IF EXISTS trg_events_capacity_upd$$
CREATE TRIGGER trg_events_capacity_upd BEFORE UPDATE ON events
FOR EACH ROW
BEGIN
  DECLARE v_cap INT UNSIGNED;
  SELECT v.capacity INTO v_cap
    FROM reservations r JOIN venues v ON v.venue_id = r.venue_id
   WHERE r.reservation_id = NEW.reservation_id;
  IF v_cap IS NOT NULL AND NEW.capacity > v_cap THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Event capacity cannot exceed the venue capacity.';
  END IF;
END$$

-- 3. Audit trail -----------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_reg_audit_ins$$
CREATE TRIGGER trg_reg_audit_ins AFTER INSERT ON registrations
FOR EACH ROW
BEGIN
  INSERT INTO audit_logs (user_id, action, table_name, record_id, details)
  VALUES (@app_user_id, CONCAT('registration_', NEW.status), 'registrations', NEW.registration_id,
          CONCAT('event ', NEW.event_id, ', user ', NEW.user_id));
END$$

DROP TRIGGER IF EXISTS trg_reg_audit_upd$$
CREATE TRIGGER trg_reg_audit_upd AFTER UPDATE ON registrations
FOR EACH ROW
BEGIN
  IF OLD.status <> NEW.status THEN
    INSERT INTO audit_logs (user_id, action, table_name, record_id, details)
    VALUES (@app_user_id, CONCAT('registration_', NEW.status), 'registrations', NEW.registration_id,
            CONCAT('event ', NEW.event_id, ', user ', NEW.user_id, ', was ', OLD.status));
  END IF;
END$$

DROP TRIGGER IF EXISTS trg_res_audit_ins$$
CREATE TRIGGER trg_res_audit_ins AFTER INSERT ON reservations
FOR EACH ROW
BEGIN
  INSERT INTO audit_logs (user_id, action, table_name, record_id, details)
  VALUES (@app_user_id, 'reservation_requested', 'reservations', NEW.reservation_id,
          CONCAT('venue ', NEW.venue_id, ', ', NEW.start_datetime));
END$$

DROP TRIGGER IF EXISTS trg_res_audit_upd$$
CREATE TRIGGER trg_res_audit_upd AFTER UPDATE ON reservations
FOR EACH ROW
BEGIN
  IF OLD.status <> NEW.status THEN
    INSERT INTO audit_logs (user_id, action, table_name, record_id, details)
    VALUES (@app_user_id, CONCAT('reservation_', NEW.status), 'reservations', NEW.reservation_id,
            CONCAT('was ', OLD.status));
  END IF;
END$$

DROP TRIGGER IF EXISTS trg_evt_audit_ins$$
CREATE TRIGGER trg_evt_audit_ins AFTER INSERT ON events
FOR EACH ROW
BEGIN
  INSERT INTO audit_logs (user_id, action, table_name, record_id, details)
  VALUES (@app_user_id, 'event_created', 'events', NEW.event_id, LEFT(NEW.title, 200));
END$$

DROP TRIGGER IF EXISTS trg_evt_audit_upd$$
CREATE TRIGGER trg_evt_audit_upd AFTER UPDATE ON events
FOR EACH ROW
BEGIN
  IF OLD.status <> NEW.status THEN
    INSERT INTO audit_logs (user_id, action, table_name, record_id, details)
    VALUES (@app_user_id, CONCAT('event_', NEW.status), 'events', NEW.event_id,
            CONCAT(LEFT(NEW.title, 150), ', was ', OLD.status));
  END IF;
END$$

DROP TRIGGER IF EXISTS trg_pay_audit_upd$$
CREATE TRIGGER trg_pay_audit_upd AFTER UPDATE ON payments
FOR EACH ROW
BEGIN
  IF OLD.status <> NEW.status THEN
    INSERT INTO audit_logs (user_id, action, table_name, record_id, details)
    VALUES (@app_user_id, CONCAT('payment_', NEW.status), 'payments', NEW.payment_id,
            CONCAT('registration ', NEW.registration_id, ', amount ', NEW.amount));
  END IF;
END$$

DELIMITER ;
