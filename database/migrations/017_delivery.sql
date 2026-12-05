-- 017: delivery = the caregiver arrives and care starts.
--   - new status 'in_service' (some days delivered, not all yet)
--   - bookings.delivered_days (how many days are delivered) and started_at (the real start = first delivery)
--   - booking_days: one row per DELIVERED day, with the caregiver who worked it (employee reports count these)
-- Old delivered / invoiced bookings get all their days marked delivered.
-- Run with: npm run db:migrate -- --apply   (makes a backup first)

ALTER TABLE bookings
  MODIFY COLUMN status ENUM('pending','confirmed','ignored','assigned','in_service','delivered','invoice_printed') NOT NULL DEFAULT 'pending',
  ADD COLUMN delivered_days TINYINT UNSIGNED NOT NULL DEFAULT 0 AFTER days,
  ADD COLUMN started_at DATETIME NULL AFTER assigned_at;

-- the double-booking guard also counts bookings that are in service
ALTER TABLE bookings
  MODIFY COLUMN busy_employee_id INT UNSIGNED GENERATED ALWAYS AS (
    CASE WHEN status IN ('assigned','in_service','delivered','invoice_printed')
         THEN employee_id ELSE NULL END
  ) STORED;

ALTER TABLE booking_status_logs
  MODIFY COLUMN from_status ENUM('pending','confirmed','ignored','assigned','in_service','delivered','invoice_printed') NULL,
  MODIFY COLUMN to_status   ENUM('pending','confirmed','ignored','assigned','in_service','delivered','invoice_printed') NOT NULL;

CREATE TABLE booking_days (
  booking_id    INT UNSIGNED     NOT NULL,
  day_no        TINYINT UNSIGNED NOT NULL,      -- 1 = first day
  service_date  DATE             NOT NULL,
  employee_id   INT UNSIGNED     NULL,          -- the caregiver who worked this day
  delivered_at  DATETIME         NOT NULL,
  delivered_by  INT UNSIGNED     NULL,
  PRIMARY KEY (booking_id, day_no),
  KEY idx_booking_days_employee (employee_id, service_date),
  KEY idx_booking_days_date (service_date),
  CONSTRAINT fk_booking_days_booking  FOREIGN KEY (booking_id)   REFERENCES bookings(id) ON DELETE CASCADE,
  CONSTRAINT fk_booking_days_employee FOREIGN KEY (employee_id)  REFERENCES employees(id),
  CONSTRAINT fk_booking_days_user     FOREIGN KEY (delivered_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

INSERT INTO booking_days (booking_id, day_no, service_date, employee_id, delivered_at, delivered_by)
SELECT b.id, n.n, b.service_date + INTERVAL (n.n - 1) DAY, b.employee_id, COALESCE(b.delivered_at, b.updated_at), b.delivered_by
FROM bookings b
JOIN (SELECT 1 AS n UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4 UNION ALL SELECT 5 UNION ALL SELECT 6 UNION ALL SELECT 7 UNION ALL SELECT 8 UNION ALL SELECT 9 UNION ALL SELECT 10 UNION ALL SELECT 11 UNION ALL SELECT 12 UNION ALL SELECT 13 UNION ALL SELECT 14 UNION ALL SELECT 15 UNION ALL SELECT 16 UNION ALL SELECT 17 UNION ALL SELECT 18 UNION ALL SELECT 19 UNION ALL SELECT 20 UNION ALL SELECT 21 UNION ALL SELECT 22 UNION ALL SELECT 23 UNION ALL SELECT 24 UNION ALL SELECT 25 UNION ALL SELECT 26 UNION ALL SELECT 27 UNION ALL SELECT 28 UNION ALL SELECT 29 UNION ALL SELECT 30) n ON n.n <= b.days
WHERE b.status IN ('delivered','invoice_printed');

UPDATE bookings SET delivered_days = days WHERE status IN ('delivered','invoice_printed');
