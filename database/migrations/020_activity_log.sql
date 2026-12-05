-- =====================================================================
-- Migration 020: Activity log — who did what, in which module, and when
--   mysql> SOURCE D:/Niluksha_system/database/migrations/020_activity_log.sql;
-- Run ONCE, after 019.  (or: npm run db:migrate -- --apply)
--
-- activity_logs  one row per action: logins (ok / failed), every create,
--                edit, delete and status change, prints, WhatsApp sends and
--                exports. Keeps a copy of the user's name so the row still
--                reads correctly after the user is renamed or removed.
--                `changes` holds what was edited: [{field,label,from,to}].
-- =====================================================================
USE care_booking;

CREATE TABLE activity_logs (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  user_id      INT UNSIGNED NULL,
  user_name    VARCHAR(120) NULL,                  -- copy at the time of the action
  user_email   VARCHAR(190) NULL,                  -- also the e-mail typed on a failed login
  module       VARCHAR(30)  NOT NULL,              -- bookings, invoices, employees, auth, …
  action       VARCHAR(60)  NOT NULL,              -- bookings.assign, auth.login, …
  result       ENUM('ok','failed','denied') NOT NULL DEFAULT 'ok',
  summary      VARCHAR(500) NOT NULL,
  entity_type  VARCHAR(30)  NULL,
  entity_id    INT UNSIGNED NULL,
  entity_ref   VARCHAR(60)  NULL,                  -- BK-2026-00017, EMP-0012, …
  changes      JSON         NULL,
  error        VARCHAR(255) NULL,
  branch_id    INT UNSIGNED NULL,
  ip           VARCHAR(45)  NULL,
  user_agent   VARCHAR(255) NULL,
  KEY idx_activity_created (created_at),
  KEY idx_activity_module (module, created_at),
  KEY idx_activity_user (user_id, created_at),
  KEY idx_activity_branch (branch_id, created_at),
  KEY idx_activity_entity (entity_type, entity_id),
  CONSTRAINT fk_activity_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_activity_branch FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE SET NULL
) ENGINE=InnoDB;
