-- R04 - CANDIDAT BLOQUE / NOT AUTHORIZED.
BEGIN;
DO $r04_block$ BEGIN RAISE EXCEPTION 'R04 not authorized; review and isolated recipe required'; END; $r04_block$;
-- Create only new roles. Existing Production roles and memberships remain intact.
-- LOGIN provisioned separately; initially NOLOGIN, no password.
CREATE ROLE mby_admin_app NOLOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT -1;
CREATE ROLE mby_admin_login NOLOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 5;
CREATE ROLE mby_admin_owner NOLOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT -1;
-- Verify that postgres can administer the new roles in the actual Supabase environment.
-- Do not replay the supabase_admin grantor entries from TEST.
GRANT mby_admin_app TO mby_admin_login WITH ADMIN FALSE, INHERIT TRUE, SET FALSE;
GRANT mby_admin_owner TO postgres WITH ADMIN FALSE, INHERIT TRUE, SET TRUE;
-- No direct app/owner or login/owner membership.
ALTER DEFAULT PRIVILEGES FOR ROLE mby_admin_owner REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ROLLBACK;
