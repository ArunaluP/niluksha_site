-- =====================================================================
-- Migration 018: company logo (Settings) for the employee ID card
--   mysql> SOURCE D:/Niluksha_system/database/migrations/018_company_logo.sql;
-- Run ONCE, after 017.  (or: npm run db:migrate -- --apply)
--
-- app_images  images the company uploads in Settings (key 'logo'), kept in
--             MySQL so backups include them
-- =====================================================================
USE care_booking;

CREATE TABLE app_images (
  image_key   VARCHAR(30)  NOT NULL PRIMARY KEY,   -- 'logo'
  mime        VARCHAR(20)  NOT NULL,
  data        MEDIUMBLOB   NOT NULL,
  updated_by  INT UNSIGNED NULL,
  updated_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_app_images_user FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;
