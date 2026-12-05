-- =====================================================================
-- Migration 019: images of the documents handed over at registration
--   mysql> SOURCE D:/Niluksha_system/database/migrations/019_employee_documents.sql;
-- Run ONCE, after 018.  (or: npm run db:migrate -- --apply)
--
-- employee_documents  up to 5 images per document (NIC copy, police
--                     certificate, …), kept in MySQL like the employee photo
--                     so backups include them. A document is ticked while it
--                     has at least one image.
-- =====================================================================
USE care_booking;

CREATE TABLE employee_documents (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  employee_id  INT UNSIGNED NOT NULL,
  doc_key      VARCHAR(30)  NOT NULL,              -- docNicCopy, docPoliceCertificate, …
  mime         VARCHAR(20)  NOT NULL,
  data         MEDIUMBLOB   NOT NULL,
  uploaded_by  INT UNSIGNED NULL,
  created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_employee_documents_employee (employee_id, doc_key),
  CONSTRAINT fk_employee_documents_employee FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE,
  CONSTRAINT fk_employee_documents_user FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;
