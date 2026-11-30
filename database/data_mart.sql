-- ============================================================================
-- EVENTRA - data_mart.sql
-- Reporting data mart (STAR SCHEMA). Reports read these tables instead of the
-- busy transactional tables.
--
--          dim_date      dim_event
--              \          /
--            fact_registrations
--              /          \
--        dim_venue     dim_category
--
-- sp_refresh_data_mart() is the ETL step: it rebuilds everything from the
-- transactional tables inside one transaction.
-- ============================================================================
DROP TABLE IF EXISTS fact_registrations;
DROP TABLE IF EXISTS dim_event;
DROP TABLE IF EXISTS dim_date;
DROP TABLE IF EXISTS dim_venue;
DROP TABLE IF EXISTS dim_category;
DROP TABLE IF EXISTS etl_log;

CREATE TABLE dim_date (
  date_key     INT         NOT NULL,            -- 20261210 style
  full_date    DATE        NOT NULL,
  year_num     SMALLINT    NOT NULL,
  quarter_num  TINYINT     NOT NULL,
  month_num    TINYINT     NOT NULL,
  month_name   VARCHAR(12) NOT NULL,
  day_num      TINYINT     NOT NULL,
  weekday_name VARCHAR(12) NOT NULL,
  is_weekend   BOOLEAN     NOT NULL,
  PRIMARY KEY (date_key)
) ENGINE=InnoDB;

CREATE TABLE dim_category (
  category_key  INT          NOT NULL,
  category_name VARCHAR(60)  NOT NULL,
  PRIMARY KEY (category_key)
) ENGINE=InnoDB;

CREATE TABLE dim_venue (
  venue_key   INT          NOT NULL,
  venue_name  VARCHAR(100) NOT NULL,
  city        VARCHAR(80)  NOT NULL,
  capacity    INT          NOT NULL,
  PRIMARY KEY (venue_key)
) ENGINE=InnoDB;

CREATE TABLE dim_event (
  event_key       INT          NOT NULL,
  title           VARCHAR(150) NOT NULL,
  event_status    VARCHAR(20)  NOT NULL,
  price           DECIMAL(10,2) NOT NULL,
  capacity        INT          NOT NULL,
  start_date_key  INT          NOT NULL,
  venue_key       INT          NOT NULL,
  category_key    INT          NOT NULL,
  PRIMARY KEY (event_key),
  CONSTRAINT fk_dimevent_date     FOREIGN KEY (start_date_key) REFERENCES dim_date (date_key),
  CONSTRAINT fk_dimevent_venue    FOREIGN KEY (venue_key)      REFERENCES dim_venue (venue_key),
  CONSTRAINT fk_dimevent_category FOREIGN KEY (category_key)   REFERENCES dim_category (category_key)
) ENGINE=InnoDB;

CREATE TABLE fact_registrations (
  registration_key INT          NOT NULL,
  date_key         INT          NOT NULL,       -- date the person registered
  event_key        INT          NOT NULL,
  venue_key        INT          NOT NULL,
  category_key     INT          NOT NULL,
  reg_status       VARCHAR(20)  NOT NULL,
  is_active        TINYINT      NOT NULL,       -- confirmed or attended (holds a seat)
  is_attended      TINYINT      NOT NULL,
  is_waitlisted    TINYINT      NOT NULL,
  is_cancelled     TINYINT      NOT NULL,
  amount_paid      DECIMAL(10,2) NOT NULL DEFAULT 0,
  amount_refunded  DECIMAL(10,2) NOT NULL DEFAULT 0,
  PRIMARY KEY (registration_key),
  KEY idx_fact_event (event_key),
  KEY idx_fact_date (date_key),
  CONSTRAINT fk_fact_date     FOREIGN KEY (date_key)     REFERENCES dim_date (date_key),
  CONSTRAINT fk_fact_event    FOREIGN KEY (event_key)    REFERENCES dim_event (event_key),
  CONSTRAINT fk_fact_venue    FOREIGN KEY (venue_key)    REFERENCES dim_venue (venue_key),
  CONSTRAINT fk_fact_category FOREIGN KEY (category_key) REFERENCES dim_category (category_key)
) ENGINE=InnoDB;

CREATE TABLE etl_log (
  etl_id        INT       NOT NULL AUTO_INCREMENT,
  refreshed_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  fact_rows     INT       NOT NULL,
  PRIMARY KEY (etl_id)
) ENGINE=InnoDB;

DELIMITER $$

DROP PROCEDURE IF EXISTS sp_refresh_data_mart$$
CREATE PROCEDURE sp_refresh_data_mart()
BEGIN
  DECLARE v_rows INT;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  SET SESSION cte_max_recursion_depth = 5000;
  START TRANSACTION;

  -- empty children first (foreign keys)
  DELETE FROM fact_registrations;
  DELETE FROM dim_event;
  DELETE FROM dim_venue;
  DELETE FROM dim_category;
  DELETE FROM dim_date;

  -- dim_date: every day of 2025-2028
  INSERT INTO dim_date (date_key, full_date, year_num, quarter_num, month_num, month_name, day_num, weekday_name, is_weekend)
  WITH RECURSIVE d (dt) AS (
    SELECT DATE('2025-01-01')
    UNION ALL
    SELECT dt + INTERVAL 1 DAY FROM d WHERE dt < '2028-12-31'
  )
  SELECT CAST(DATE_FORMAT(dt, '%Y%m%d') AS UNSIGNED), dt, YEAR(dt), QUARTER(dt), MONTH(dt),
         MONTHNAME(dt), DAY(dt), DAYNAME(dt), DAYOFWEEK(dt) IN (1, 7)
    FROM d;

  INSERT INTO dim_category (category_key, category_name)
  SELECT category_id, name FROM categories;

  INSERT INTO dim_venue (venue_key, venue_name, city, capacity)
  SELECT venue_id, name, city, capacity FROM venues;

  INSERT INTO dim_event (event_key, title, event_status, price, capacity, start_date_key, venue_key, category_key)
  SELECT e.event_id, e.title, e.status, e.price, e.capacity,
         CAST(DATE_FORMAT(r.start_datetime, '%Y%m%d') AS UNSIGNED), r.venue_id, e.category_id
    FROM events e JOIN reservations r ON r.reservation_id = e.reservation_id;

  INSERT INTO fact_registrations
        (registration_key, date_key, event_key, venue_key, category_key, reg_status,
         is_active, is_attended, is_waitlisted, is_cancelled, amount_paid, amount_refunded)
  SELECT rg.registration_id,
         CAST(DATE_FORMAT(rg.registered_at, '%Y%m%d') AS UNSIGNED),
         e.event_id, r.venue_id, e.category_id, rg.status,
         rg.status IN ('confirmed', 'attended'),
         rg.status = 'attended',
         rg.status = 'waitlisted',
         rg.status = 'cancelled',
         COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.registration_id = rg.registration_id AND p.status = 'paid'), 0),
         COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.registration_id = rg.registration_id AND p.status = 'refunded'), 0)
    FROM registrations rg
    JOIN events e       ON e.event_id = rg.event_id
    JOIN reservations r ON r.reservation_id = e.reservation_id;

  SELECT COUNT(*) INTO v_rows FROM fact_registrations;
  INSERT INTO etl_log (fact_rows) VALUES (v_rows);

  COMMIT;
END$$

DELIMITER ;
