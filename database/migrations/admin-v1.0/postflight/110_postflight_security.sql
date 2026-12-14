BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL search_path = pg_catalog, pg_temp;
SET LOCAL statement_timeout = '30s';
SET LOCAL lock_timeout = '3s';
-- Run before provisioning the login; not a dynamic authorization test.
DO $r04_post$
BEGIN
 IF (SELECT count(*) FROM pg_class WHERE relnamespace=to_regnamespace('mby_admin') AND relkind IN ('r','p'))<>17 OR EXISTS(SELECT 1 FROM unnest(ARRAY['mby_admin.admin_audit_events', 'mby_admin.admin_infrastructure_costs', 'mby_admin.admin_infrastructure_expenses', 'mby_admin.admin_infrastructure_services', 'mby_admin.admin_login_attempts', 'mby_admin.admin_mfa_approved_factors', 'mby_admin.admin_mfa_enrollment_authorizations', 'mby_admin.admin_mfa_sessions', 'mby_admin.admin_mfa_verification_attempts', 'mby_admin.admin_permissions', 'mby_admin.admin_preferences', 'mby_admin.admin_retention_decisions', 'mby_admin.admin_role_permissions', 'mby_admin.admin_roles', 'mby_admin.admin_sessions', 'mby_admin.admin_user_roles', 'mby_admin.admin_users']::text[]) v(name) WHERE to_regclass(v.name) IS NULL) THEN RAISE EXCEPTION 'Admin table inventory mismatch'; END IF;
 IF EXISTS (SELECT 1 FROM pg_class WHERE relnamespace=to_regnamespace('mby_admin') AND relkind IN ('r','p') AND (NOT relrowsecurity OR NOT relforcerowsecurity OR pg_get_userbyid(relowner)<>'mby_admin_owner')) THEN RAISE EXCEPTION 'Admin table owner/RLS mismatch'; END IF;
 IF (SELECT count(*) FROM pg_proc WHERE pronamespace=to_regnamespace('mby_admin') AND prokind='f')<>74 THEN RAISE EXCEPTION 'Admin function inventory mismatch'; END IF;
 IF EXISTS (SELECT 1 FROM (VALUES
('mby_admin.api_abort_admin_refresh(text,uuid,bigint)','mby_admin_owner',true,true),
('mby_admin.api_apply_admin_retention_decision(uuid,uuid,uuid,timestamp with time zone,text,text,text,timestamp with time zone,boolean,jsonb)','mby_admin_owner',true,true),
('mby_admin.api_authorize_admin_session(uuid,uuid,text)','mby_admin_owner',true,true),
('mby_admin.api_begin_mfa_session(uuid,uuid,text)','mby_admin_owner',true,true),
('mby_admin.api_bind_mfa_challenge(uuid,uuid,uuid,uuid)','mby_admin_owner',true,true),
('mby_admin.api_cancel_mfa_session(uuid,uuid)','mby_admin_owner',true,true),
('mby_admin.api_complete_admin_refresh(text,uuid,bigint,text)','mby_admin_owner',true,true),
('mby_admin.api_complete_mfa_verification(uuid,uuid,uuid)','mby_admin_owner',true,true),
('mby_admin.api_create_admin_session(uuid,uuid,uuid)','mby_admin_owner',true,true),
('mby_admin.api_fail_mfa_verification(uuid,uuid,uuid,boolean)','mby_admin_owner',true,true),
('mby_admin.api_get_admin_credentials(text)','mby_admin_owner',true,true),
('mby_admin.api_get_admin_history(uuid,uuid,text,text,text,timestamp with time zone,timestamp with time zone,integer,integer)','mby_admin_owner',true,true),
('mby_admin.api_get_admin_hold_summary(uuid,uuid)','mby_admin_owner',true,true),
('mby_admin.api_get_admin_infrastructure_detail(uuid,uuid,uuid)','mby_admin_owner',true,true),
('mby_admin.api_get_admin_infrastructure(uuid,uuid,text,text,text,integer,integer)','mby_admin_owner',true,true),
('mby_admin.api_get_admin_notifications(uuid,uuid,text,text,text,timestamp with time zone,timestamp with time zone,integer,integer)','mby_admin_owner',true,true),
('mby_admin.api_get_admin_retention_detail(uuid,uuid,uuid)','mby_admin_owner',true,true),
('mby_admin.api_get_admin_retention_jobs(uuid,uuid)','mby_admin_owner',true,true),
('mby_admin.api_get_admin_retention(uuid,uuid,text,integer,integer)','mby_admin_owner',true,true),
('mby_admin.api_get_admin_session(uuid,uuid)','mby_admin_owner',true,true),
('mby_admin.api_get_expected_mfa_factor(uuid,uuid)','mby_admin_owner',true,true),
('mby_admin.api_get_mfa_session(uuid,uuid)','mby_admin_owner',true,true),
('mby_admin.api_get_recommendation_detail(uuid,uuid,uuid)','mby_admin_owner',true,true),
('mby_admin.api_list_recommendations(uuid,uuid,text,text,text,integer,integer)','mby_admin_owner',true,true),
('mby_admin.api_moderate_recommendation(uuid,uuid,uuid,text,text,timestamp with time zone,boolean,jsonb,text,text)','postgres',true,true),
('mby_admin.api_preview_recommendation(uuid,uuid,uuid)','postgres',true,true),
('mby_admin.api_purge_admin_credentials()','mby_admin_owner',true,false),
('mby_admin.api_recommendation_summary(uuid,uuid)','mby_admin_owner',true,true),
('mby_admin.api_record_admin_infrastructure_expense(uuid,uuid,uuid,timestamp with time zone,uuid,numeric,date,date,date,text,text)','mby_admin_owner',true,true),
('mby_admin.api_register_mfa_factor(uuid,uuid,uuid)','mby_admin_owner',true,true),
('mby_admin.api_reserve_admin_refresh(text,bigint)','mby_admin_owner',true,true),
('mby_admin.api_reserve_mfa_enrollment(uuid,uuid)','mby_admin_owner',true,true),
('mby_admin.api_reserve_mfa_verification(uuid,uuid)','mby_admin_owner',true,true),
('mby_admin.api_revoke_admin_session_by_handle(text)','mby_admin_owner',true,true),
('mby_admin.api_revoke_admin_session(uuid,uuid,text)','mby_admin_owner',true,true),
('mby_admin.api_save_admin_infrastructure_charge(uuid,uuid,uuid,timestamp with time zone,text,text,text,text,numeric,text,text,date,date,text)','mby_admin_owner',true,true),
('mby_admin.api_search_admin_retention(uuid,uuid,text,integer,integer,text)','mby_admin_owner',true,true),
('mby_admin.api_set_admin_infrastructure_status(uuid,uuid,uuid,timestamp with time zone,text)','mby_admin_owner',true,true),
('mby_admin.api_store_admin_credentials(uuid,uuid,text,text)','mby_admin_owner',true,true),
('mby_admin.api_touch_admin_session(uuid,uuid)','mby_admin_owner',true,true),
('mby_admin.api_update_admin_infrastructure_pricing(uuid,uuid,uuid,timestamp with time zone,numeric,text,text,date,text,text)','mby_admin_owner',true,true),
('mby_admin.approve_mfa_factor_internal(uuid,uuid)','mby_admin_owner',true,false),
('mby_admin.approve_mfa_factor(uuid,uuid)','mby_admin_owner',true,false),
('mby_admin.assert_infrastructure_access(uuid,uuid,boolean)','mby_admin_owner',true,false),
('mby_admin.begin_mfa_session_internal(uuid,uuid,text)','mby_admin_owner',true,false),
('mby_admin.build_recommendation_preview(uuid)','postgres',false,false),
('mby_admin.check_login_attempt(text,text)','mby_admin_owner',true,true),
('mby_admin.clear_revoked_session_credentials()','mby_admin_owner',true,false),
('mby_admin.complete_mfa_session(uuid,uuid,uuid)','mby_admin_owner',true,false),
('mby_admin.consume_login_counter(text,text)','mby_admin_owner',true,false),
('mby_admin.consume_mfa_attempt(uuid,uuid)','mby_admin_owner',true,false),
('mby_admin.consume_mfa_enrollment_authorization(uuid,uuid,text)','mby_admin_owner',true,false),
('mby_admin.create_mfa_session(uuid,uuid,text)','mby_admin_owner',true,false),
('mby_admin.credential_session_is_live(uuid,uuid)','mby_admin_owner',true,false),
('mby_admin.enforce_infrastructure_cost_history()','mby_admin_owner',true,false),
('mby_admin.get_identity_eligibility(uuid)','mby_admin_owner',true,true),
('mby_admin.get_mfa_session_state(uuid,uuid)','mby_admin_owner',true,false),
('mby_admin.get_native_aal1_deadline(uuid,uuid)','postgres',true,false),
('mby_admin.get_preferences(uuid,uuid)','mby_admin_owner',true,false),
('mby_admin.has_native_mfa_factor(uuid)','postgres',true,false),
('mby_admin.has_permission(uuid,text)','mby_admin_owner',true,false),
('mby_admin.has_recent_mfa(uuid,uuid)','mby_admin_owner',true,false),
('mby_admin.inspect_mfa_recovery_state(uuid)','postgres',true,false),
('mby_admin.is_session_valid(uuid,uuid)','mby_admin_owner',true,false),
('mby_admin.issue_mfa_enrollment_authorization(uuid,text)','mby_admin_owner',true,false),
('mby_admin.purge_expired_login_attempts()','mby_admin_owner',true,false),
('mby_admin.register_pending_mfa_factor(uuid,uuid,uuid)','mby_admin_owner',true,false),
('mby_admin.revoke_mfa_session(uuid,uuid,text)','mby_admin_owner',true,false),
('mby_admin.save_preferences(uuid,uuid,text,text)','mby_admin_owner',true,false),
('mby_admin.verify_auth_mfa_binding(uuid,uuid,uuid)','postgres',true,false),
('mby_admin.verify_auth_totp_factor(uuid,uuid,text,timestamp with time zone)','postgres',true,false),
('mby_admin.verify_native_auth_session(uuid,uuid,text)','postgres',true,false),
('mby_admin.verify_native_mfa_challenge(uuid,uuid,uuid,boolean,timestamp with time zone,timestamp with time zone,timestamp with time zone)','postgres',true,false),
('mby_admin.write_audit_event(uuid,text,text,text,uuid,text)','mby_admin_owner',true,false)
 ) v(sig,owner_name,security_definer,app_execute) LEFT JOIN pg_proc f ON f.oid=to_regprocedure(v.sig) WHERE f.oid IS NULL OR pg_get_userbyid(f.proowner)<>v.owner_name OR f.prosecdef<>v.security_definer OR has_function_privilege('mby_admin_app',f.oid,'EXECUTE')<>v.app_execute OR has_function_privilege('mby_admin_login',f.oid,'EXECUTE')<>v.app_execute) THEN RAISE EXCEPTION 'Function identity/owner/ACL mismatch'; END IF;
 IF EXISTS (SELECT 1 FROM pg_proc f CROSS JOIN LATERAL aclexplode(coalesce(f.proacl,acldefault('f',f.proowner))) a WHERE (f.pronamespace=to_regnamespace('mby_admin') OR f.oid=to_regprocedure('mby_private.read_retention_job_metrics()')) AND a.grantee=0 AND a.privilege_type='EXECUTE') THEN RAISE EXCEPTION 'PUBLIC function execution exposed'; END IF;
 IF EXISTS (SELECT 1 FROM pg_proc f CROSS JOIN unnest(ARRAY['anon','authenticated','service_role']) r(name) WHERE (f.pronamespace=to_regnamespace('mby_admin') OR f.oid=to_regprocedure('mby_private.read_retention_job_metrics()')) AND has_function_privilege(r.name,f.oid,'EXECUTE')) THEN RAISE EXCEPTION 'Public service identity has function rights'; END IF;
 IF EXISTS (SELECT 1 FROM pg_proc WHERE pronamespace=to_regnamespace('mby_admin') AND prosecdef AND NOT EXISTS (SELECT 1 FROM unnest(proconfig) c WHERE c LIKE 'search_path=%')) THEN RAISE EXCEPTION 'SECURITY DEFINER search_path missing'; END IF;
 IF EXISTS (SELECT 1 FROM pg_class c CROSS JOIN unnest(ARRAY['mby_admin_app','mby_admin_login','anon','authenticated','service_role']) r(name) WHERE c.relnamespace=to_regnamespace('mby_admin') AND c.relkind IN ('r','p') AND (has_table_privilege(r.name,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR has_any_column_privilege(r.name,c.oid,'SELECT,INSERT,UPDATE,REFERENCES'))) THEN RAISE EXCEPTION 'Unexpected direct table or column access'; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_auth_members m JOIN pg_roles a ON a.oid=m.roleid JOIN pg_roles b ON b.oid=m.member WHERE a.rolname='mby_admin_app' AND b.rolname='mby_admin_login' AND m.inherit_option AND NOT m.set_option AND NOT m.admin_option) OR pg_has_role('mby_admin_login','mby_admin_app','SET') OR pg_has_role('mby_admin_login','mby_admin_owner','MEMBER') THEN RAISE EXCEPTION 'Admin membership mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('mby_admin_owner','mby_admin_app','mby_admin_login') AND (rolcanlogin OR rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication)) THEN RAISE EXCEPTION 'Admin role attributes unsafe'; END IF;
 IF NOT has_schema_privilege('mby_admin_login','mby_admin','USAGE') OR has_schema_privilege('mby_admin_login','mby_admin','CREATE') OR has_schema_privilege('mby_admin_owner','mby_admin','CREATE') OR has_schema_privilege('postgres','mby_admin','CREATE') THEN RAISE EXCEPTION 'Admin schema privilege mismatch'; END IF;
 IF EXISTS (SELECT 1 FROM unnest(ARRAY['anon','authenticated','service_role']) r(name) WHERE has_schema_privilege(r.name,'mby_admin','USAGE,CREATE')) THEN RAISE EXCEPTION 'Admin schema exposed'; END IF;
 IF (SELECT count(*) FROM pg_policy pol JOIN pg_class c ON c.oid=pol.polrelid WHERE c.relnamespace=to_regnamespace('mby_admin'))<>23 OR (SELECT count(*) FROM pg_trigger tr JOIN pg_class c ON c.oid=tr.tgrelid WHERE c.relnamespace=to_regnamespace('mby_admin') AND NOT tr.tgisinternal)<>2 THEN RAISE EXCEPTION 'Admin policy/trigger inventory mismatch'; END IF;
 IF EXISTS (SELECT 1 FROM pg_constraint WHERE connamespace=to_regnamespace('mby_admin') AND NOT convalidated) OR EXISTS(SELECT 1 FROM pg_index i JOIN pg_class c ON c.oid=i.indrelid WHERE c.relnamespace=to_regnamespace('mby_admin') AND (NOT i.indisvalid OR NOT i.indisready)) THEN RAISE EXCEPTION 'Invalid constraint or index'; END IF;
 IF (SELECT count(*) FROM pg_constraint WHERE connamespace=to_regnamespace('mby_admin') AND contype IN ('c','p','u','f'))<>121 OR (SELECT count(*) FROM pg_index i JOIN pg_class c ON c.oid=i.indrelid WHERE c.relnamespace=to_regnamespace('mby_admin'))<>47 THEN RAISE EXCEPTION 'Admin constraint/index inventory mismatch'; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('mby_private.read_retention_job_metrics()') AND prosecdef AND pg_get_userbyid(proowner)='postgres') OR NOT has_function_privilege('mby_admin_owner','mby_private.read_retention_job_metrics()','EXECUTE') OR has_function_privilege('mby_admin_app','mby_private.read_retention_job_metrics()','EXECUTE') OR has_function_privilege('mby_admin_login','mby_private.read_retention_job_metrics()','EXECUTE') THEN RAISE EXCEPTION 'Private monitoring owner/ACL mismatch'; END IF;
 IF (SELECT count(*) FROM pg_proc WHERE pronamespace=to_regnamespace('mby_private') AND prokind='f')<>19 OR to_regprocedure('mby_private.read_retention_job_metrics()') IS NULL THEN RAISE EXCEPTION 'Private function delta mismatch'; END IF;
END; $r04_post$;
SELECT 'admin function privilege inventory' AS control,jsonb_agg(jsonb_build_object('identity',p.oid::regprocedure::text,'owner',pg_get_userbyid(p.proowner),'security_definer',p.prosecdef,'app_execute',has_function_privilege('mby_admin_app',p.oid,'EXECUTE'),'login_execute',has_function_privilege('mby_admin_login',p.oid,'EXECUTE')) ORDER BY p.oid::regprocedure::text) AS result FROM pg_proc p WHERE p.pronamespace=to_regnamespace('mby_admin') AND p.prokind='f';
ROLLBACK;
