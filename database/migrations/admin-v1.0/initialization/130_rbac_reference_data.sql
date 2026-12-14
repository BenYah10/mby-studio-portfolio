-- R04 - CANDIDAT BLOQUE / NOT AUTHORIZED.
BEGIN;
DO $r04_block$ BEGIN RAISE EXCEPTION 'R04 not authorized; review and isolated recipe required'; END; $r04_block$;
-- Initialisation indépendante. Tables must be empty. No TEST identities.
DO $seed$ BEGIN
 IF current_user <> 'postgres' OR to_regnamespace('mby_admin') IS NULL THEN RAISE EXCEPTION 'Invalid context'; END IF;
 IF EXISTS(SELECT 1 FROM mby_admin.admin_roles) OR EXISTS(SELECT 1 FROM mby_admin.admin_permissions) OR EXISTS(SELECT 1 FROM mby_admin.admin_role_permissions) THEN RAISE EXCEPTION 'RBAC already initialized; do not overwrite'; END IF;
END; $seed$;
INSERT INTO mby_admin.admin_roles (code, description) VALUES
('contact_manager', 'Professional contact manager'),
('observer', 'Restricted aggregate observer'),
('owner', 'Authorized administrative owner'),
('reviewer', 'Professional recommendation reviewer');
INSERT INTO mby_admin.admin_permissions (code, description) VALUES
('administrators.manage', 'Manage administrators'),
('budget.manage', 'Manage infrastructure budget'),
('contacts.manage', 'Manage professional contacts'),
('contacts.read', 'Read professional contacts'),
('contacts.reply', 'Reply to professional contacts'),
('dashboard.read', 'Read dashboard aggregates'),
('history.read', 'Read administrative history'),
('infrastructure.read', 'Read infrastructure inventory'),
('preferences.manage_self', 'Manage own preferences'),
('recommendations.approve', 'Approve recommendations'),
('recommendations.publish', 'Publish recommendations'),
('recommendations.read', 'Read recommendations'),
('recommendations.reject', 'Reject recommendations'),
('recommendations.review', 'Review recommendations'),
('recommendations.withdraw', 'Withdraw publications'),
('retention.manage', 'Manage retention operations'),
('retention.read', 'Read retention policies, deadlines and purge history'),
('security.manage', 'Manage administrative security');
INSERT INTO mby_admin.admin_role_permissions (role_code, permission_code) VALUES
('contact_manager', 'contacts.manage'),
('contact_manager', 'contacts.read'),
('contact_manager', 'contacts.reply'),
('contact_manager', 'dashboard.read'),
('contact_manager', 'preferences.manage_self'),
('observer', 'dashboard.read'),
('observer', 'preferences.manage_self'),
('owner', 'administrators.manage'),
('owner', 'budget.manage'),
('owner', 'contacts.manage'),
('owner', 'contacts.read'),
('owner', 'contacts.reply'),
('owner', 'dashboard.read'),
('owner', 'history.read'),
('owner', 'infrastructure.read'),
('owner', 'preferences.manage_self'),
('owner', 'recommendations.approve'),
('owner', 'recommendations.publish'),
('owner', 'recommendations.read'),
('owner', 'recommendations.reject'),
('owner', 'recommendations.review'),
('owner', 'recommendations.withdraw'),
('owner', 'retention.manage'),
('owner', 'retention.read'),
('owner', 'security.manage'),
('reviewer', 'dashboard.read'),
('reviewer', 'preferences.manage_self'),
('reviewer', 'recommendations.approve'),
('reviewer', 'recommendations.read'),
('reviewer', 'recommendations.reject'),
('reviewer', 'recommendations.review');
DO $seed_verify$ BEGIN IF (SELECT count(*) FROM mby_admin.admin_roles)<>4 OR (SELECT count(*) FROM mby_admin.admin_permissions)<>18 OR (SELECT count(*) FROM mby_admin.admin_role_permissions)<>31 THEN RAISE EXCEPTION 'RBAC mismatch'; END IF; END; $seed_verify$;
ROLLBACK;
