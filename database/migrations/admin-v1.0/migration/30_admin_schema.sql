-- R04 - CANDIDAT BLOQUE / NOT AUTHORIZED.
BEGIN;
DO $r04_block$ BEGIN RAISE EXCEPTION 'R04 not authorized; review and isolated recipe required'; END; $r04_block$;
CREATE SCHEMA mby_admin AUTHORIZATION mby_admin_owner;
REVOKE ALL ON SCHEMA mby_admin FROM PUBLIC, anon, authenticated, service_role;
-- Owner CREATE retained only during the single atomic structure migration.
-- Application USAGE granted in 90 only after all objects and protections are installed.
ROLLBACK;
