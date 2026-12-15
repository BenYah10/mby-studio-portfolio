-- R04 - CANDIDAT BLOQUE / NOT AUTHORIZED.
BEGIN;
DO $r04_block$ BEGIN RAISE EXCEPTION 'R04 not authorized; review and isolated recipe required'; END; $r04_block$;
--
-- Name: admin_audit_events; Type: TABLE; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE TABLE mby_admin.admin_audit_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    actor_id uuid,
    event_code text NOT NULL,
    object_type text,
    object_id uuid,
    outcome text NOT NULL,
    reason_code text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT admin_audit_events_event_code_check CHECK (((length(event_code) >= 1) AND (length(event_code) <= 100))),
    CONSTRAINT admin_audit_events_object_type_check CHECK ((length(object_type) <= 100)),
    CONSTRAINT admin_audit_events_outcome_check CHECK ((outcome = ANY (ARRAY['success'::text, 'denied'::text, 'failure'::text]))),
    CONSTRAINT admin_audit_events_reason_code_check CHECK ((length(reason_code) <= 100))
);



ALTER TABLE mby_admin.admin_audit_events OWNER TO mby_admin_owner;

--
-- Name: admin_infrastructure_costs; Type: TABLE; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE TABLE mby_admin.admin_infrastructure_costs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    service_id uuid NOT NULL,
    amount numeric(14,2),
    currency text DEFAULT 'CAD'::text NOT NULL,
    billing_frequency text NOT NULL,
    cost_nature text NOT NULL,
    effective_from timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    effective_until timestamp with time zone,
    renewal_on date,
    source_type text DEFAULT 'manual'::text NOT NULL,
    notes text,
    created_by uuid,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    change_reason text,
    change_comment text,
    CONSTRAINT infrastructure_cost_amount_check CHECK (((amount IS NULL) OR ((amount >= (0)::numeric) AND (amount <= (100000000)::numeric)))),
    CONSTRAINT infrastructure_cost_change_comment_check CHECK (((change_comment IS NULL) OR ((change_reason IS NOT NULL) AND (change_comment = btrim(change_comment)) AND ((char_length(change_comment) >= 1) AND (char_length(change_comment) <= 1000))))),
    CONSTRAINT infrastructure_cost_change_reason_check CHECK (((change_reason IS NULL) OR (change_reason = ANY (ARRAY['discount'::text, 'upgrade'::text, 'downgrade'::text, 'provider_increase'::text, 'promotion_ended'::text, 'correction'::text, 'other'::text])))),
    CONSTRAINT infrastructure_cost_currency_check CHECK ((currency = 'CAD'::text)),
    CONSTRAINT infrastructure_cost_dates_check CHECK ((isfinite(effective_from) AND ((effective_until IS NULL) OR (isfinite(effective_until) AND (effective_until > effective_from))))),
    CONSTRAINT infrastructure_cost_frequency_check CHECK ((billing_frequency = ANY (ARRAY['monthly'::text, 'annual'::text, 'one_time'::text]))),
    CONSTRAINT infrastructure_cost_nature_check CHECK ((cost_nature = ANY (ARRAY['fixed'::text, 'variable'::text, 'unconfirmed'::text]))),
    CONSTRAINT infrastructure_cost_notes_check CHECK (((notes IS NULL) OR (char_length(notes) <= 1000))),
    CONSTRAINT infrastructure_cost_other_reason_check CHECK (((change_reason IS DISTINCT FROM 'other'::text) OR ((change_comment IS NOT NULL) AND (char_length(change_comment) >= 10)))),
    CONSTRAINT infrastructure_cost_renewal_check CHECK (((renewal_on IS NULL) OR (isfinite(renewal_on) AND (billing_frequency <> 'one_time'::text)))),
    CONSTRAINT infrastructure_cost_source_check CHECK ((source_type = ANY (ARRAY['manual'::text, 'invoice'::text, 'initial_reference'::text, 'estimate'::text])))
);



ALTER TABLE mby_admin.admin_infrastructure_costs OWNER TO mby_admin_owner;

--
-- Name: admin_infrastructure_expenses; Type: TABLE; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE TABLE mby_admin.admin_infrastructure_expenses (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    service_id uuid NOT NULL,
    amount numeric(14,2) NOT NULL,
    currency text DEFAULT 'CAD'::text NOT NULL,
    paid_on date NOT NULL,
    period_start date,
    period_end date,
    invoice_reference text,
    notes text,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT infrastructure_expense_amount_check CHECK (((amount >= 0.01) AND (amount <= (100000000)::numeric))),
    CONSTRAINT infrastructure_expense_currency_check CHECK ((currency = 'CAD'::text)),
    CONSTRAINT infrastructure_expense_dates_check CHECK ((isfinite(paid_on) AND (((period_start IS NULL) AND (period_end IS NULL)) OR ((period_start IS NOT NULL) AND (period_end IS NOT NULL) AND isfinite(period_start) AND isfinite(period_end) AND (period_end >= period_start))))),
    CONSTRAINT infrastructure_expense_invoice_check CHECK (((invoice_reference IS NULL) OR (char_length(invoice_reference) <= 150))),
    CONSTRAINT infrastructure_expense_notes_check CHECK (((notes IS NULL) OR (char_length(notes) <= 1000)))
);



ALTER TABLE mby_admin.admin_infrastructure_expenses OWNER TO mby_admin_owner;

--
-- Name: admin_infrastructure_services; Type: TABLE; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE TABLE mby_admin.admin_infrastructure_services (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    category text NOT NULL,
    provider text,
    environment text DEFAULT 'shared'::text NOT NULL,
    subscription_status text DEFAULT 'active'::text NOT NULL,
    technical_status text DEFAULT 'not_verified'::text NOT NULL,
    technical_verified_at timestamp with time zone,
    management_url text,
    notes text,
    started_on date,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    updated_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT infrastructure_service_category_check CHECK ((category = ANY (ARRAY['database'::text, 'hosting'::text, 'domain'::text, 'software'::text, 'artificial_intelligence'::text, 'security'::text, 'insurance'::text, 'accounting'::text, 'legal'::text, 'marketing'::text, 'hardware'::text, 'other'::text]))),
    CONSTRAINT infrastructure_service_environment_check CHECK ((environment = ANY (ARRAY['test'::text, 'preview'::text, 'production'::text, 'shared'::text, 'not_applicable'::text]))),
    CONSTRAINT infrastructure_service_name_check CHECK (((name = btrim(name)) AND ((char_length(name) >= 1) AND (char_length(name) <= 150)))),
    CONSTRAINT infrastructure_service_notes_check CHECK (((notes IS NULL) OR (char_length(notes) <= 1000))),
    CONSTRAINT infrastructure_service_provider_check CHECK (((provider IS NULL) OR ((char_length(provider) >= 1) AND (char_length(provider) <= 150)))),
    CONSTRAINT infrastructure_service_start_check CHECK (((started_on IS NULL) OR isfinite(started_on))),
    CONSTRAINT infrastructure_service_subscription_check CHECK ((subscription_status = ANY (ARRAY['active'::text, 'inactive'::text, 'planned'::text, 'completed'::text]))),
    CONSTRAINT infrastructure_service_technical_check CHECK ((technical_status = ANY (ARRAY['not_verified'::text, 'operational'::text, 'degraded'::text, 'unavailable'::text, 'not_applicable'::text]))),
    CONSTRAINT infrastructure_service_url_check CHECK (((management_url IS NULL) OR ((char_length(management_url) <= 500) AND (management_url ~ '^https://[A-Za-z0-9.-]+(/[A-Za-z0-9._~/-]*)?$'::text)))),
    CONSTRAINT infrastructure_service_verification_check CHECK ((((technical_status = ANY (ARRAY['not_verified'::text, 'not_applicable'::text])) AND (technical_verified_at IS NULL)) OR ((technical_status = ANY (ARRAY['operational'::text, 'degraded'::text, 'unavailable'::text])) AND (technical_verified_at IS NOT NULL) AND isfinite(technical_verified_at))))
);



ALTER TABLE mby_admin.admin_infrastructure_services OWNER TO mby_admin_owner;

--
-- Name: admin_login_attempts; Type: TABLE; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE TABLE mby_admin.admin_login_attempts (
    scope text NOT NULL,
    subject_hash text NOT NULL,
    attempt_count integer DEFAULT 1 NOT NULL,
    window_started_at timestamp with time zone NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    CONSTRAINT admin_login_attempts_count_check CHECK ((((scope = 'identity'::text) AND ((attempt_count >= 1) AND (attempt_count <= 5))) OR ((scope = 'network'::text) AND ((attempt_count >= 1) AND (attempt_count <= 10))))),
    CONSTRAINT admin_login_attempts_expiration_check CHECK ((expires_at = (window_started_at + '00:15:00'::interval))),
    CONSTRAINT admin_login_attempts_hash_check CHECK ((subject_hash ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT admin_login_attempts_scope_check CHECK ((scope = ANY (ARRAY['identity'::text, 'network'::text])))
);



ALTER TABLE mby_admin.admin_login_attempts OWNER TO mby_admin_owner;

--
-- Name: admin_mfa_approved_factors; Type: TABLE; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE TABLE mby_admin.admin_mfa_approved_factors (
    factor_id uuid NOT NULL,
    admin_user_id uuid NOT NULL,
    enrollment_session_id uuid NOT NULL,
    factor_type text DEFAULT 'totp'::text NOT NULL,
    approval_status text DEFAULT 'pending'::text NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    approved_at timestamp with time zone,
    revoked_at timestamp with time zone,
    CONSTRAINT admin_mfa_factors_approval_check CHECK (((approved_at IS NULL) OR (approved_at >= created_at))),
    CONSTRAINT admin_mfa_factors_revocation_check CHECK (((revoked_at IS NULL) OR ((revoked_at >= created_at) AND ((approved_at IS NULL) OR (revoked_at >= approved_at))))),
    CONSTRAINT admin_mfa_factors_state_check CHECK ((((approval_status = 'pending'::text) AND (approved_at IS NULL) AND (revoked_at IS NULL)) OR ((approval_status = 'approved'::text) AND (approved_at IS NOT NULL) AND (revoked_at IS NULL)) OR ((approval_status = 'revoked'::text) AND (revoked_at IS NOT NULL)))),
    CONSTRAINT admin_mfa_factors_status_check CHECK ((approval_status = ANY (ARRAY['pending'::text, 'approved'::text, 'revoked'::text]))),
    CONSTRAINT admin_mfa_factors_type_check CHECK ((factor_type = 'totp'::text))
);



ALTER TABLE mby_admin.admin_mfa_approved_factors OWNER TO mby_admin_owner;

--
-- Name: admin_mfa_enrollment_authorizations; Type: TABLE; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE TABLE mby_admin.admin_mfa_enrollment_authorizations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    admin_user_id uuid NOT NULL,
    authorization_hash text NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    consumed_at timestamp with time zone,
    consumed_by_session_id uuid,
    revoked_at timestamp with time zone,
    CONSTRAINT admin_mfa_enrollment_consumption_check CHECK ((((consumed_at IS NULL) AND (consumed_by_session_id IS NULL)) OR ((consumed_at IS NOT NULL) AND (consumed_by_session_id IS NOT NULL) AND (consumed_at >= created_at) AND (consumed_at <= expires_at)))),
    CONSTRAINT admin_mfa_enrollment_expiration_check CHECK (((expires_at > created_at) AND (expires_at <= (created_at + '00:10:00'::interval)))),
    CONSTRAINT admin_mfa_enrollment_hash_check CHECK ((authorization_hash ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT admin_mfa_enrollment_revocation_check CHECK (((revoked_at IS NULL) OR (revoked_at >= created_at))),
    CONSTRAINT admin_mfa_enrollment_terminal_state_check CHECK (((consumed_at IS NULL) OR (revoked_at IS NULL)))
);



ALTER TABLE mby_admin.admin_mfa_enrollment_authorizations OWNER TO mby_admin_owner;

--
-- Name: admin_mfa_sessions; Type: TABLE; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE TABLE mby_admin.admin_mfa_sessions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    admin_user_id uuid NOT NULL,
    auth_session_id uuid NOT NULL,
    purpose text NOT NULL,
    attempt_count integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    completed_at timestamp with time zone,
    revoked_at timestamp with time zone,
    revocation_reason text,
    enrollment_reserved_at timestamp with time zone,
    CONSTRAINT admin_mfa_enrollment_reservation_check CHECK (((enrollment_reserved_at IS NULL) OR ((purpose = 'initial_enrollment'::text) AND (enrollment_reserved_at >= created_at) AND (enrollment_reserved_at < expires_at)))),
    CONSTRAINT admin_mfa_sessions_attempts_check CHECK (((attempt_count >= 0) AND (attempt_count <= 5))),
    CONSTRAINT admin_mfa_sessions_completion_check CHECK (((completed_at IS NULL) OR ((completed_at >= created_at) AND (completed_at <= expires_at)))),
    CONSTRAINT admin_mfa_sessions_expiration_check CHECK (((expires_at > created_at) AND (expires_at <= (created_at + '00:05:00'::interval)))),
    CONSTRAINT admin_mfa_sessions_purpose_check CHECK ((purpose = ANY (ARRAY['initial_enrollment'::text, 'authentication'::text]))),
    CONSTRAINT admin_mfa_sessions_reason_check CHECK ((((revoked_at IS NULL) AND (revocation_reason IS NULL)) OR ((revoked_at IS NOT NULL) AND (revocation_reason IS NOT NULL) AND (revocation_reason = ANY (ARRAY['attempt_limit'::text, 'expired'::text, 'cancelled'::text, 'superseded'::text, 'auth_session_invalid'::text, 'security_policy'::text, 'maintenance'::text]))))),
    CONSTRAINT admin_mfa_sessions_revocation_check CHECK (((revoked_at IS NULL) OR (revoked_at >= created_at))),
    CONSTRAINT admin_mfa_sessions_terminal_state_check CHECK (((completed_at IS NULL) OR (revoked_at IS NULL)))
);



ALTER TABLE mby_admin.admin_mfa_sessions OWNER TO mby_admin_owner;

--
-- Name: admin_mfa_verification_attempts; Type: TABLE; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE TABLE mby_admin.admin_mfa_verification_attempts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    mfa_session_id uuid NOT NULL,
    factor_id uuid NOT NULL,
    attempt_number integer NOT NULL,
    challenge_id uuid,
    status text DEFAULT 'reserved'::text NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    challenge_bound_at timestamp with time zone,
    finished_at timestamp with time zone,
    CONSTRAINT admin_mfa_verification_challenge_check CHECK ((((challenge_id IS NULL) AND (challenge_bound_at IS NULL)) OR ((challenge_id IS NOT NULL) AND (challenge_bound_at IS NOT NULL) AND (challenge_bound_at >= created_at) AND (challenge_bound_at < expires_at)))),
    CONSTRAINT admin_mfa_verification_expiration_check CHECK (((expires_at > created_at) AND (expires_at <= (created_at + '00:01:00'::interval)))),
    CONSTRAINT admin_mfa_verification_finished_check CHECK (((finished_at IS NULL) OR ((finished_at >= created_at) AND ((challenge_bound_at IS NULL) OR (finished_at >= challenge_bound_at))))),
    CONSTRAINT admin_mfa_verification_number_check CHECK (((attempt_number >= 1) AND (attempt_number <= 5))),
    CONSTRAINT admin_mfa_verification_state_check CHECK ((((status = 'reserved'::text) AND (challenge_id IS NULL) AND (finished_at IS NULL)) OR ((status = 'challenge_bound'::text) AND (challenge_id IS NOT NULL) AND (finished_at IS NULL)) OR ((status = 'succeeded'::text) AND (challenge_id IS NOT NULL) AND (finished_at IS NOT NULL) AND (finished_at < expires_at)) OR ((status = ANY (ARRAY['failed'::text, 'cancelled'::text])) AND (finished_at IS NOT NULL)))),
    CONSTRAINT admin_mfa_verification_status_check CHECK ((status = ANY (ARRAY['reserved'::text, 'challenge_bound'::text, 'succeeded'::text, 'failed'::text, 'cancelled'::text])))
);



ALTER TABLE mby_admin.admin_mfa_verification_attempts OWNER TO mby_admin_owner;

--
-- Name: admin_permissions; Type: TABLE; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE TABLE mby_admin.admin_permissions (
    code text NOT NULL,
    description text NOT NULL
);



ALTER TABLE mby_admin.admin_permissions OWNER TO mby_admin_owner;

--
-- Name: admin_preferences; Type: TABLE; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE TABLE mby_admin.admin_preferences (
    admin_user_id uuid NOT NULL,
    language text DEFAULT 'fr'::text NOT NULL,
    timezone text DEFAULT 'America/Toronto'::text NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT admin_preferences_language_check CHECK ((language = ANY (ARRAY['fr'::text, 'en'::text]))),
    CONSTRAINT admin_preferences_timezone_check CHECK ((timezone = ANY (ARRAY['America/Toronto'::text, 'Europe/Paris'::text, 'Europe/Brussels'::text, 'Europe/London'::text, 'Africa/Casablanca'::text, 'Africa/Algiers'::text, 'Africa/Tunis'::text])))
);



ALTER TABLE mby_admin.admin_preferences OWNER TO mby_admin_owner;

--
-- Name: admin_retention_decisions; Type: TABLE; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE TABLE mby_admin.admin_retention_decisions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    submission_id uuid NOT NULL,
    actor_id uuid NOT NULL,
    action text NOT NULL,
    reason_code text NOT NULL,
    justification text NOT NULL,
    previous_legal_hold boolean NOT NULL,
    new_legal_hold boolean NOT NULL,
    retention_due_at timestamp with time zone NOT NULL,
    previous_review_due_at timestamp with time zone,
    new_review_due_at timestamp with time zone,
    hold_review_due_at timestamp with time zone,
    purge_risk_confirmed boolean DEFAULT false NOT NULL,
    review_checks jsonb,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT retention_decisions_action_check CHECK ((action = ANY (ARRAY['hold_activate'::text, 'hold_review'::text, 'hold_release'::text, 'publication_review'::text]))),
    CONSTRAINT retention_decisions_hold_review_check CHECK ((((action = ANY (ARRAY['hold_activate'::text, 'hold_review'::text])) AND (hold_review_due_at IS NOT NULL) AND isfinite(hold_review_due_at) AND (hold_review_due_at > created_at)) OR ((action = ANY (ARRAY['hold_release'::text, 'publication_review'::text])) AND (hold_review_due_at IS NULL)))),
    CONSTRAINT retention_decisions_hold_transition_check CHECK ((((action = 'hold_activate'::text) AND (previous_legal_hold IS FALSE) AND (new_legal_hold IS TRUE)) OR ((action = 'hold_review'::text) AND (previous_legal_hold IS TRUE) AND (new_legal_hold IS TRUE)) OR ((action = 'hold_release'::text) AND (previous_legal_hold IS TRUE) AND (new_legal_hold IS FALSE)) OR ((action = 'publication_review'::text) AND (previous_legal_hold = new_legal_hold)))),
    CONSTRAINT retention_decisions_justification_check CHECK (((char_length(btrim(justification)) >= 10) AND (char_length(btrim(justification)) <= 1000))),
    CONSTRAINT retention_decisions_publication_review_check CHECK ((((action = 'publication_review'::text) AND (previous_review_due_at IS NOT NULL) AND (new_review_due_at IS NOT NULL) AND isfinite(new_review_due_at) AND (new_review_due_at > created_at) AND (review_checks IS NOT NULL) AND (review_checks = '{"consentsApplicable": true, "noOutstandingAnomaly": true, "professionalRelevance": true, "noUnresolvedWithdrawal": true, "publishedDataAppropriate": true}'::jsonb)) OR ((action <> 'publication_review'::text) AND (review_checks IS NULL) AND (NOT (previous_review_due_at IS DISTINCT FROM new_review_due_at))))),
    CONSTRAINT retention_decisions_purge_confirmation_check CHECK (((action = 'hold_release'::text) OR (purge_risk_confirmed IS FALSE))),
    CONSTRAINT retention_decisions_reason_check CHECK ((((action = ANY (ARRAY['hold_activate'::text, 'hold_review'::text, 'hold_release'::text])) AND (reason_code = ANY (ARRAY['legal_dispute'::text, 'legal_obligation'::text, 'security_investigation'::text, 'consent_dispute'::text, 'privacy_request'::text, 'other_justified'::text]))) OR ((action = 'publication_review'::text) AND (reason_code = 'publication_maintained'::text))))
);



ALTER TABLE mby_admin.admin_retention_decisions OWNER TO mby_admin_owner;

--
-- Name: admin_role_permissions; Type: TABLE; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE TABLE mby_admin.admin_role_permissions (
    role_code text NOT NULL,
    permission_code text NOT NULL
);



ALTER TABLE mby_admin.admin_role_permissions OWNER TO mby_admin_owner;

--
-- Name: admin_roles; Type: TABLE; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE TABLE mby_admin.admin_roles (
    code text NOT NULL,
    description text NOT NULL,
    CONSTRAINT admin_roles_code_check CHECK ((code = ANY (ARRAY['owner'::text, 'reviewer'::text, 'contact_manager'::text, 'observer'::text])))
);



ALTER TABLE mby_admin.admin_roles OWNER TO mby_admin_owner;

--
-- Name: admin_sessions; Type: TABLE; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE TABLE mby_admin.admin_sessions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    admin_user_id uuid NOT NULL,
    auth_session_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    last_activity_at timestamp with time zone DEFAULT now() NOT NULL,
    last_mfa_at timestamp with time zone NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    revoked_at timestamp with time zone,
    revocation_reason text,
    credential_handle_hash text,
    credential_ciphertext text,
    credential_version bigint,
    credential_refresh_id uuid,
    credential_refresh_started_at timestamp with time zone,
    CONSTRAINT admin_credential_ciphertext_check CHECK (((credential_ciphertext IS NULL) OR (((octet_length(credential_ciphertext) >= 45) AND (octet_length(credential_ciphertext) <= 65536)) AND (credential_ciphertext ~ '^v1[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]+$'::text)))),
    CONSTRAINT admin_credential_handle_check CHECK (((credential_handle_hash IS NULL) OR (credential_handle_hash ~ '^[0-9a-f]{64}$'::text))),
    CONSTRAINT admin_credential_refresh_check CHECK ((((credential_refresh_id IS NULL) AND (credential_refresh_started_at IS NULL)) OR ((credential_refresh_id IS NOT NULL) AND (credential_refresh_started_at IS NOT NULL) AND (credential_handle_hash IS NOT NULL) AND (credential_ciphertext IS NOT NULL) AND (credential_version IS NOT NULL) AND (revoked_at IS NULL) AND (credential_refresh_started_at >= created_at) AND (credential_refresh_started_at < expires_at)))),
    CONSTRAINT admin_credential_state_check CHECK ((((credential_handle_hash IS NULL) AND (credential_ciphertext IS NULL) AND (credential_version IS NULL)) OR ((credential_handle_hash IS NOT NULL) AND (credential_ciphertext IS NOT NULL) AND (credential_version IS NOT NULL) AND (credential_version >= 1) AND (revoked_at IS NULL)))),
    CONSTRAINT admin_sessions_check CHECK (((expires_at > created_at) AND (expires_at <= (created_at + '08:00:00'::interval)))),
    CONSTRAINT admin_sessions_check1 CHECK ((last_activity_at >= created_at)),
    CONSTRAINT admin_sessions_check2 CHECK ((last_mfa_at >= created_at)),
    CONSTRAINT admin_sessions_check3 CHECK (((revoked_at IS NULL) OR (revoked_at >= created_at)))
);



ALTER TABLE mby_admin.admin_sessions OWNER TO mby_admin_owner;

--
-- Name: admin_user_roles; Type: TABLE; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE TABLE mby_admin.admin_user_roles (
    admin_user_id uuid NOT NULL,
    role_code text NOT NULL,
    assigned_at timestamp with time zone DEFAULT now() NOT NULL
);



ALTER TABLE mby_admin.admin_user_roles OWNER TO mby_admin_owner;

--
-- Name: admin_users; Type: TABLE; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE TABLE mby_admin.admin_users (
    id uuid NOT NULL,
    is_active boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    disabled_at timestamp with time zone,
    CONSTRAINT admin_users_check CHECK (((NOT is_active) OR (disabled_at IS NULL)))
);



ALTER TABLE mby_admin.admin_users OWNER TO mby_admin_owner;
ROLLBACK;
