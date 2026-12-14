-- R04 - CANDIDAT BLOQUE / NOT AUTHORIZED.
BEGIN;
DO $r04_block$ BEGIN RAISE EXCEPTION 'R04 not authorized; review and isolated recipe required'; END; $r04_block$;
-- Deliberately no DML. Requires approved independent identity provisioning: create Auth user via supported admin interface, verify UUID, register inactive owner, issue one-time enrollment authorization, complete native TOTP, verify role and MFA, provision dedicated server login separately.
-- Exact workflow and SQL still require review of application code and source functions.
ROLLBACK;
