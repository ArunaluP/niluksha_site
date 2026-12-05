-- 016: custom roles with permissions + branch scopes, users with several branches,
--      login lock after failed attempts.
--
-- Converts the old fixed roles so nobody loses access:
--   admin          → "Super Admin"   (every permission, every branch; cannot be edited)
--   call_center    → "Call Center"   (custom role, all branches)
--   branch_manager → "Branch Manager" (custom role, Branch-wise = the user's branch)
-- Run with: npm run db:migrate -- --apply   (makes a backup first)

CREATE TABLE roles (
  id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name            VARCHAR(80)  NOT NULL,
  is_super_admin  TINYINT(1)   NOT NULL DEFAULT 0,   -- every permission, every branch
  is_active       TINYINT(1)   NOT NULL DEFAULT 1,   -- disabled → its users cannot log in
  created_by      INT UNSIGNED NULL,
  created_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_roles_name (name)
) ENGINE=InnoDB;

-- One row per permission the role has. scope: NULL for company-wide permissions,
-- 'own' = the user's branches, 'all' = every branch, 'selected' = role_permission_branches.
CREATE TABLE role_permissions (
  role_id     INT UNSIGNED NOT NULL,
  permission  VARCHAR(40)  NOT NULL,
  scope       ENUM('own','all','selected') NULL,
  PRIMARY KEY (role_id, permission),
  CONSTRAINT fk_role_permissions_role FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE role_permission_branches (
  role_id     INT UNSIGNED NOT NULL,
  permission  VARCHAR(40)  NOT NULL,
  branch_id   INT UNSIGNED NOT NULL,
  PRIMARY KEY (role_id, permission, branch_id),
  KEY idx_rpb_branch (branch_id),
  CONSTRAINT fk_rpb_permission FOREIGN KEY (role_id, permission) REFERENCES role_permissions(role_id, permission) ON DELETE CASCADE,
  CONSTRAINT fk_rpb_branch FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- The branches a user works for (used by Branch-wise permissions).
CREATE TABLE user_branches (
  user_id    INT UNSIGNED NOT NULL,
  branch_id  INT UNSIGNED NOT NULL,
  PRIMARY KEY (user_id, branch_id),
  KEY idx_user_branches_branch (branch_id),
  CONSTRAINT fk_user_branches_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_user_branches_branch FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE CASCADE
) ENGINE=InnoDB;

INSERT INTO roles (id, name, is_super_admin) VALUES
  (1, 'Super Admin', 1),
  (2, 'Call Center', 0),
  (3, 'Branch Manager', 0);

-- Call Center: what it could do before, on all branches.
INSERT INTO role_permissions (role_id, permission, scope) VALUES
  (2, 'bookings.create', NULL), (2, 'bookings.callList', NULL),
  (2, 'bookings.view', 'all'), (2, 'bookings.assign', 'all'), (2, 'bookings.deliver', 'all'), (2, 'bookings.share', 'all'),
  (2, 'invoices.view', 'all'), (2, 'invoices.print', 'all'), (2, 'invoices.whatsapp', 'all'),
  (2, 'customers.view', NULL), (2, 'customers.manage', NULL),
  (2, 'employees.view', 'all'), (2, 'employees.print', 'all'),
  (2, 'reports.view', 'all'), (2, 'reports.export', 'all'), (2, 'reports.drive', 'all'),
  (2, 'hospitals.view', NULL), (2, 'branches.view', NULL), (2, 'packages.view', NULL);

-- Branch Manager: the same work for the user's own branch + employee registration and leave.
INSERT INTO role_permissions (role_id, permission, scope) VALUES
  (3, 'bookings.create', NULL), (3, 'bookings.callList', NULL),
  (3, 'bookings.view', 'own'), (3, 'bookings.assign', 'own'), (3, 'bookings.deliver', 'own'), (3, 'bookings.share', 'own'),
  (3, 'invoices.view', 'own'), (3, 'invoices.print', 'own'), (3, 'invoices.whatsapp', 'own'),
  (3, 'customers.view', NULL), (3, 'customers.manage', NULL),
  (3, 'employees.view', 'own'), (3, 'employees.register', 'own'), (3, 'employees.edit', 'own'),
  (3, 'employees.print', 'own'), (3, 'employees.leave', 'own'),
  (3, 'reports.view', 'own'), (3, 'reports.export', 'own'), (3, 'reports.drive', 'own'),
  (3, 'hospitals.view', NULL), (3, 'branches.view', NULL), (3, 'packages.view', NULL);

ALTER TABLE users
  ADD COLUMN role_id       INT UNSIGNED      NULL AFTER password_hash,
  ADD COLUMN failed_logins SMALLINT UNSIGNED NOT NULL DEFAULT 0 AFTER last_login_at,
  ADD COLUMN locked_until  DATETIME          NULL AFTER failed_logins;

UPDATE users SET role_id = CASE role WHEN 'admin' THEN 1 WHEN 'call_center' THEN 2 ELSE 3 END;
INSERT INTO user_branches (user_id, branch_id) SELECT id, branch_id FROM users WHERE branch_id IS NOT NULL;

ALTER TABLE users
  MODIFY COLUMN role_id INT UNSIGNED NOT NULL,
  ADD KEY idx_users_role (role_id),
  ADD CONSTRAINT fk_users_role FOREIGN KEY (role_id) REFERENCES roles(id);

ALTER TABLE users DROP FOREIGN KEY fk_users_branch;
ALTER TABLE users DROP INDEX idx_users_branch, DROP COLUMN branch_id, DROP COLUMN role;
