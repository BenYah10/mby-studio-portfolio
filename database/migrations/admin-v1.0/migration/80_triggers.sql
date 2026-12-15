-- R04 - CANDIDAT BLOQUE / NOT AUTHORIZED.
BEGIN;
DO $r04_block$ BEGIN RAISE EXCEPTION 'R04 not authorized; review and isolated recipe required'; END; $r04_block$;
--
-- Name: admin_sessions admin_clear_revoked_credentials; Type: TRIGGER; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE TRIGGER admin_clear_revoked_credentials BEFORE INSERT OR UPDATE ON mby_admin.admin_sessions FOR EACH ROW EXECUTE FUNCTION mby_admin.clear_revoked_session_credentials();


--
-- Name: admin_infrastructure_costs infrastructure_cost_history_guard; Type: TRIGGER; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE TRIGGER infrastructure_cost_history_guard BEFORE INSERT OR UPDATE ON mby_admin.admin_infrastructure_costs FOR EACH ROW EXECUTE FUNCTION mby_admin.enforce_infrastructure_cost_history();
ROLLBACK;
