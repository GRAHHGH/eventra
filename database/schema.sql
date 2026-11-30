-- ============================================================================
-- EVENTRA - schema.sql
-- Event Registration and Reservation System (CS 213)
-- Engine: InnoDB (transactions + foreign keys)   Normal form: 3NF
-- Re-runnable: drops and recreates every table.
-- ============================================================================

SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS audit_logs;
DROP TABLE IF EXISTS payments;
DROP TABLE IF EXISTS registrations;
DROP TABLE IF EXISTS events;
DROP TABLE IF EXISTS reservations;
DROP TABLE IF EXISTS venues;
DROP TABLE IF EXISTS categories;
DROP TABLE IF EXISTS users;
DROP TABLE IF EXISTS roles;
SET FOREIGN_KEY_CHECKS = 1;

-- ---------------------------------------------------------------------------
-- roles: lookup table that drives role-based access control (RBAC)
-- ---------------------------------------------------------------------------
CREATE TABLE roles (
  role_id     TINYINT UNSIGNED NOT NULL AUTO_INCREMENT,
  role_name   VARCHAR(20)      NOT NULL,
  PRIMARY KEY (role_id),
  UNIQUE KEY uq_roles_name (role_name)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------------
-- users: admins, staff and participants share one table (role_id tells apart)
-- ---------------------------------------------------------------------------
CREATE TABLE users (
  user_id        INT UNSIGNED     NOT NULL AUTO_INCREMENT,
  role_id        TINYINT UNSIGNED NOT NULL,
  first_name     VARCHAR(60)      NOT NULL,
  last_name      VARCHAR(60)      NOT NULL,
  email          VARCHAR(150)     NOT NULL,
  password_hash  VARCHAR(100)     NOT NULL,           -- bcrypt hash, never plain text
  phone          VARCHAR(20)      NULL,
  is_active      BOOLEAN          NOT NULL DEFAULT TRUE,
  created_at     TIMESTAMP        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id),
  UNIQUE KEY uq_users_email (email),
  KEY idx_users_role (role_id),
  CONSTRAINT fk_users_role FOREIGN KEY (role_id) REFERENCES roles (role_id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------------
-- categories: event types (Seminar, Workshop, ...)
-- ---------------------------------------------------------------------------
CREATE TABLE categories (
  category_id  SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name         VARCHAR(60)       NOT NULL,
  description  VARCHAR(255)      NULL,
  PRIMARY KEY (category_id),
  UNIQUE KEY uq_categories_name (name)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------------
-- venues: physical places that can be reserved
-- ---------------------------------------------------------------------------
CREATE TABLE venues (
  venue_id   INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name       VARCHAR(100) NOT NULL,
  address    VARCHAR(200) NOT NULL,
  city       VARCHAR(80)  NOT NULL,
  capacity   INT UNSIGNED NOT NULL,
  is_active  BOOLEAN      NOT NULL DEFAULT TRUE,
  PRIMARY KEY (venue_id),
  UNIQUE KEY uq_venues_name (name),
  CONSTRAINT chk_venues_capacity CHECK (capacity > 0)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------------
-- reservations: a staff member books a venue for a time slot; admin approves.
-- Overlap prevention for APPROVED rows is enforced by a trigger (triggers.sql).
-- ---------------------------------------------------------------------------
CREATE TABLE reservations (
  reservation_id  INT UNSIGNED NOT NULL AUTO_INCREMENT,
  venue_id        INT UNSIGNED NOT NULL,
  requested_by    INT UNSIGNED NOT NULL,
  reviewed_by     INT UNSIGNED NULL,
  start_datetime  DATETIME     NOT NULL,
  end_datetime    DATETIME     NOT NULL,
  status          ENUM('pending','approved','rejected','cancelled') NOT NULL DEFAULT 'pending',
  purpose         VARCHAR(255) NULL,
  created_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (reservation_id),
  KEY idx_res_venue_time (venue_id, start_datetime, end_datetime),
  KEY idx_res_requested_by (requested_by),
  KEY idx_res_reviewed_by (reviewed_by),
  CONSTRAINT chk_res_dates CHECK (end_datetime > start_datetime),
  CONSTRAINT fk_res_venue     FOREIGN KEY (venue_id)     REFERENCES venues (venue_id),
  CONSTRAINT fk_res_requester FOREIGN KEY (requested_by) REFERENCES users (user_id),
  CONSTRAINT fk_res_reviewer  FOREIGN KEY (reviewed_by)  REFERENCES users (user_id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------------
-- events: an event takes place inside ONE reservation (venue + time come from it)
-- ---------------------------------------------------------------------------
CREATE TABLE events (
  event_id               INT UNSIGNED      NOT NULL AUTO_INCREMENT,
  reservation_id         INT UNSIGNED      NOT NULL,
  category_id            SMALLINT UNSIGNED NOT NULL,
  created_by             INT UNSIGNED      NOT NULL,
  title                  VARCHAR(150)      NOT NULL,
  description            TEXT              NULL,
  capacity               INT UNSIGNED      NOT NULL,
  price                  DECIMAL(10,2)     NOT NULL DEFAULT 0.00,
  registration_deadline  DATETIME          NOT NULL,
  status                 ENUM('draft','published','cancelled','completed') NOT NULL DEFAULT 'draft',
  created_at             TIMESTAMP         NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (event_id),
  UNIQUE KEY uq_events_reservation (reservation_id),   -- one event per reservation
  KEY idx_events_category (category_id),
  KEY idx_events_created_by (created_by),
  KEY idx_events_status (status),
  CONSTRAINT chk_events_capacity CHECK (capacity > 0),
  CONSTRAINT chk_events_price    CHECK (price >= 0),
  CONSTRAINT fk_events_reservation FOREIGN KEY (reservation_id) REFERENCES reservations (reservation_id),
  CONSTRAINT fk_events_category    FOREIGN KEY (category_id)    REFERENCES categories (category_id),
  CONSTRAINT fk_events_creator     FOREIGN KEY (created_by)     REFERENCES users (user_id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------------
-- registrations: a participant signs up for an event.
-- 'waitlisted' is just a status; queue order = registered_at.
-- ---------------------------------------------------------------------------
CREATE TABLE registrations (
  registration_id  INT UNSIGNED NOT NULL AUTO_INCREMENT,
  event_id         INT UNSIGNED NOT NULL,
  user_id          INT UNSIGNED NOT NULL,
  status           ENUM('confirmed','waitlisted','cancelled','attended') NOT NULL DEFAULT 'confirmed',
  registered_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  cancelled_at     DATETIME     NULL,
  checked_in_at    DATETIME     NULL,
  checked_in_by    INT UNSIGNED NULL,
  PRIMARY KEY (registration_id),
  UNIQUE KEY uq_reg_event_user (event_id, user_id),    -- no duplicate sign-ups
  KEY idx_reg_user (user_id),
  KEY idx_reg_event_status (event_id, status),
  KEY idx_reg_checked_in_by (checked_in_by),
  CONSTRAINT fk_reg_event   FOREIGN KEY (event_id)      REFERENCES events (event_id),
  CONSTRAINT fk_reg_user    FOREIGN KEY (user_id)       REFERENCES users (user_id),
  CONSTRAINT fk_reg_checker FOREIGN KEY (checked_in_by) REFERENCES users (user_id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------------
-- payments: money paid for a registration (a registration may have several
-- rows, e.g. a failed attempt, then a paid one, then a refund)
-- ---------------------------------------------------------------------------
CREATE TABLE payments (
  payment_id       INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  registration_id  INT UNSIGNED  NOT NULL,
  amount           DECIMAL(10,2) NOT NULL,
  method           ENUM('cash','gcash','card','bank_transfer') NOT NULL,
  status           ENUM('pending','paid','failed','refunded')  NOT NULL DEFAULT 'pending',
  reference_no     VARCHAR(40)   NULL,
  paid_at          DATETIME      NULL,
  created_at       TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (payment_id),
  UNIQUE KEY uq_payments_reference (reference_no),
  KEY idx_payments_registration (registration_id),
  KEY idx_payments_status (status),
  CONSTRAINT chk_payments_amount CHECK (amount > 0),
  CONSTRAINT fk_payments_registration FOREIGN KEY (registration_id) REFERENCES registrations (registration_id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------------
-- audit_logs: who did what (filled by triggers / the app)
-- ---------------------------------------------------------------------------
CREATE TABLE audit_logs (
  log_id      BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id     INT UNSIGNED    NULL,
  action      VARCHAR(40)     NOT NULL,
  table_name  VARCHAR(40)     NOT NULL,
  record_id   INT UNSIGNED    NULL,
  details     VARCHAR(255)    NULL,
  created_at  TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (log_id),
  KEY idx_audit_user (user_id),
  KEY idx_audit_table_record (table_name, record_id),
  CONSTRAINT fk_audit_user FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE SET NULL
) ENGINE=InnoDB;
