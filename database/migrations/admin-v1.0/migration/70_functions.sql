-- R04 - CANDIDAT BLOQUE / NOT AUTHORIZED.
BEGIN;
DO $r04_block$ BEGIN RAISE EXCEPTION 'R04 not authorized; review and isolated recipe required'; END; $r04_block$;
-- Source archive uses check_function_bodies=false for forward references.
-- Mandatory R04 isolated compilation/runtime tests; never proof of valid dependencies.
SET LOCAL check_function_bodies = false;
-- Name: read_retention_job_metrics(); Type: FUNCTION; Schema: mby_private; Owner: postgres
--

CREATE FUNCTION mby_private.read_retention_job_metrics() RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    SET "TimeZone" TO 'UTC'
    AS $$

DECLARE
    v_now timestamptz := CURRENT_TIMESTAMP;
    v_result jsonb;

BEGIN

    -- Runtime Production environment guard.

    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        WHERE c.conrelid =
            'mby_private.recommendation_submissions'::regclass
          AND c.conname = 'recommendation_submissions_production_only_check'
          AND c.contype = 'c'
          AND c.convalidated IS TRUE
          AND lower(
              regexp_replace(
                  pg_get_expr(c.conbin, c.conrelid),
                  '[[:space:]()]',
                  '',
                  'g'
              )
          ) = 'is_testisfalse'
    ) THEN
        RAISE EXCEPTION
            'Monitoring environment unavailable'
            USING ERRCODE = '42501';
    END IF;

    WITH

    -- Explicit allowlist.
    -- Missing jobs remain visible as missing.

    expected_jobs AS (

        SELECT *
        FROM (
            VALUES
                (

                    'mby-retention-daily-purge',
                    'recommendation_purge'
                ),
                (

                    'mby-retention-cron-history-cleanup',
                    'cron_history_cleanup'
                ),
                (

                    'mby-privacy-retention-daily',
                    'privacy_retention'
                ),
                (

                    'mby-admin-login-attempts-purge',
                    'login_attempt_cleanup'
                ),
                (

                    'mby-admin-session-credentials-purge',
                    'session_credentials_cleanup'
                )
        ) AS x(
            job_name,
            category
        )

    ),

    configured_jobs AS (

        SELECT
            j.jobid AS job_id,
            e.job_name,
            e.category,

            j.jobid IS NOT NULL AS present,
            COALESCE(j.active, false) AS active,

            j.schedule

        FROM expected_jobs e

        LEFT JOIN cron.job j
            ON j.jobname = e.job_name
           AND j.username = 'postgres'
           AND j.database = current_database()

    ),

    execution_summary AS (

        SELECT

            j.job_name,

            COUNT(d.runid) AS executions,

            COUNT(d.runid) FILTER (
                WHERE d.status = 'succeeded'
            ) AS succeeded,

            COUNT(d.runid) FILTER (
                WHERE d.status = 'failed'
            ) AS failed,

            COUNT(d.runid) FILTER (
                WHERE d.status IN (
                    'starting',
                    'connecting',
                    'sending',
                    'running'
                )
            ) AS in_progress,

            COUNT(d.runid) FILTER (
                WHERE d.status IS NULL
                   OR d.status NOT IN (
                        'succeeded',
                        'failed',
                        'starting',
                        'connecting',
                        'sending',
                        'running'
                   )
            ) AS other_status,

            MIN(d.start_time)
                AS earliest_recorded_start,

            MAX(d.end_time) FILTER (
                WHERE d.status = 'succeeded'
            ) AS last_success_at,

            MAX(d.end_time) FILTER (
                WHERE d.status = 'failed'
            ) AS last_failure_at

        FROM configured_jobs j

        LEFT JOIN cron.job_run_details d
            ON j.present IS TRUE
           AND d.jobid = j.job_id
           AND d.username = 'postgres'
           AND d.start_time >=
               v_now - interval '30 days'

        GROUP BY j.job_name

    ),

    job_metrics AS (

        SELECT

            j.*,

            s.executions,
            s.succeeded,
            s.failed,
            s.in_progress,
            s.other_status,

            s.earliest_recorded_start,
            s.last_success_at,
            s.last_failure_at,

            latest.start_time AS last_started_at,
            latest.end_time AS last_finished_at,

            CASE

                WHEN latest.runid IS NULL
                    THEN NULL

                WHEN latest.status IN (
                    'succeeded',
                    'failed',
                    'starting',
                    'connecting',
                    'sending',
                    'running'
                )
                    THEN latest.status

                ELSE 'other'

            END AS last_status,

            CASE

                WHEN latest.end_time IS NOT NULL
                 AND latest.start_time IS NOT NULL
                 AND latest.end_time >= latest.start_time

                THEN round(
                    extract(
                        epoch FROM (
                            latest.end_time -
                            latest.start_time
                        )
                    ) * 1000
                )::bigint

                ELSE NULL

            END AS last_duration_ms

        FROM configured_jobs j

        INNER JOIN execution_summary s
            ON s.job_name = j.job_name

        LEFT JOIN LATERAL (

            SELECT
                d.runid,
                d.status,
                d.start_time,
                d.end_time

            FROM cron.job_run_details d

            WHERE j.present IS TRUE
              AND d.jobid = j.job_id
              AND d.username = 'postgres'

            ORDER BY
                d.start_time DESC NULLS LAST,
                d.runid DESC

            LIMIT 1

        ) latest ON true

    )

    SELECT jsonb_build_object(

        'environment', 'production',

        'asOf', v_now,

        'cronTimezone',
            COALESCE(
                NULLIF(
                    current_setting(
                        'cron.timezone',
                        true
                    ),
                    ''
                ),
                'unknown'
            ),

        'historyWindowDays', 30,

        'summary',
        jsonb_build_object(

            'expectedJobs',
                COUNT(*),

            'configuredJobs',
                COUNT(*) FILTER (
                    WHERE present
                ),

            'activeJobs',
                COUNT(*) FILTER (
                    WHERE present AND active
                ),

            'inactiveJobs',
                COUNT(*) FILTER (
                    WHERE present AND NOT active
                ),

            'missingJobs',
                COUNT(*) FILTER (
                    WHERE NOT present
                ),

            'executionsRecorded',
                COALESCE(SUM(executions), 0),

            'successfulExecutions',
                COALESCE(SUM(succeeded), 0),

            'failedExecutions',
                COALESCE(SUM(failed), 0),

            'inProgressExecutions',
                COALESCE(SUM(in_progress), 0),

            'otherExecutions',
                COALESCE(SUM(other_status), 0)

        ),

        'items',

        COALESCE(

            jsonb_agg(

                jsonb_build_object(

                    'jobId', job_id,
                    'jobName', job_name,
                    'category', category,

                    'present', present,
                    'active', active,

                    'schedule', schedule,

                    'executionsRecorded', executions,
                    'successfulExecutions', succeeded,
                    'failedExecutions', failed,
                    'inProgressExecutions', in_progress,
                    'otherExecutions', other_status,

                    'earliestRecordedStart',
                        earliest_recorded_start,

                    'lastStartedAt', last_started_at,
                    'lastFinishedAt', last_finished_at,
                    'lastStatus', last_status,
                    'lastDurationMs', last_duration_ms,

                    'lastSuccessAt', last_success_at,
                    'lastFailureAt', last_failure_at

                )

                ORDER BY job_name

            ),

            '[]'::jsonb

        )

    )
    INTO v_result
    FROM job_metrics;

    RETURN v_result;

END;
$$;


REVOKE ALL ON FUNCTION mby_private.read_retention_job_metrics() FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_private.read_retention_job_metrics() OWNER TO postgres;

--
-- Name: FUNCTION read_retention_job_metrics(); Type: ACL; Schema: mby_private; Owner: postgres
--

REVOKE ALL ON FUNCTION mby_private.read_retention_job_metrics() FROM PUBLIC;
GRANT ALL ON FUNCTION mby_private.read_retention_job_metrics() TO mby_admin_owner;


--
-- Name: api_abort_admin_refresh(text, uuid, bigint); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.api_abort_admin_refresh(p_handle_hash text, p_refresh_id uuid, p_expected_version bigint) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$

DECLARE

    v_admin_id uuid;
    v_session mby_admin.admin_sessions%ROWTYPE;

BEGIN

    IF p_handle_hash IS NULL
       OR p_handle_hash !~ '^[0-9a-f]{64}$'
       OR p_refresh_id IS NULL
       OR p_expected_version IS NULL
       OR p_expected_version < 1
    THEN
        RETURN false;
    END IF;

    SELECT s.admin_user_id
    INTO v_admin_id
    FROM mby_admin.admin_sessions s
    WHERE s.credential_handle_hash = p_handle_hash;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    PERFORM 1
    FROM mby_admin.admin_users
    WHERE id = v_admin_id
    FOR UPDATE;

    SELECT s.*
    INTO v_session
    FROM mby_admin.admin_sessions s
    WHERE s.admin_user_id = v_admin_id
      AND s.credential_handle_hash = p_handle_hash
      AND s.revoked_at IS NULL
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    IF v_session.credential_refresh_id
       IS DISTINCT FROM p_refresh_id

       OR v_session.credential_version
          IS DISTINCT FROM p_expected_version
    THEN
        RETURN false;
    END IF;

    RETURN mby_admin.api_revoke_admin_session(
        v_session.admin_user_id,
        v_session.auth_session_id,
        'security_policy'
    );

END;

$_$;


REVOKE ALL ON FUNCTION mby_admin.api_abort_admin_refresh(p_handle_hash text, p_refresh_id uuid, p_expected_version bigint) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.api_abort_admin_refresh(p_handle_hash text, p_refresh_id uuid, p_expected_version bigint) OWNER TO mby_admin_owner;

--

-- Name: api_apply_admin_retention_decision(uuid, uuid, uuid, timestamp with time zone, text, text, text, timestamp with time zone, boolean, jsonb); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.api_apply_admin_retention_decision(p_admin_user_id uuid, p_auth_session_id uuid, p_submission_id uuid, p_expected_updated_at timestamp with time zone, p_action text, p_reason_code text, p_justification text, p_hold_review_due_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_purge_risk_confirmed boolean DEFAULT false, p_review_checks jsonb DEFAULT NULL::jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    SET "TimeZone" TO 'UTC'
    AS $$

DECLARE

    v_before record;
    v_after record;

    v_now timestamptz;

    v_new_hold boolean;
    v_new_review timestamptz;
    v_hold_review timestamptz;

    v_publication_exists boolean;
    v_publication_protected boolean;
    v_purge_risk boolean := false;

    v_justification text;

    v_denial text;
    v_decision_id uuid;
    v_audit_id uuid;

    v_expected_checks jsonb := '{
        "professionalRelevance": true,
        "consentsApplicable": true,
        "noUnresolvedWithdrawal": true,
        "publishedDataAppropriate": true,
        "noOutstandingAnomaly": true
    }'::jsonb;

BEGIN

    -- --------------------------------------------------------
    -- BR-RET-07: RBAC, AAL2 and recent MFA
    -- --------------------------------------------------------

    IF mby_admin.api_authorize_admin_session(
        p_admin_user_id,
        p_auth_session_id,
        'retention.manage'
    ) IS DISTINCT FROM true THEN

        RAISE EXCEPTION 'Access denied'
            USING ERRCODE = '42501';

    END IF;

    -- --------------------------------------------------------
    -- Runtime Production isolation
    -- --------------------------------------------------------

    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        WHERE c.conrelid =
            'mby_private.recommendation_submissions'::regclass
          AND c.conname = 'recommendation_submissions_production_only_check'
          AND c.contype = 'c'
          AND c.convalidated
          AND lower(
              regexp_replace(
                  pg_get_expr(c.conbin, c.conrelid),
                  '[[:space:]()]',
                  '',
                  'g'
              )
          ) = 'is_testisfalse'
    ) THEN
        RAISE EXCEPTION 'Production isolation unavailable'
            USING ERRCODE = '42501';
    END IF;

    -- --------------------------------------------------------
    -- Strict request validation
    -- BR-RET-01 and BR-RET-06
    -- --------------------------------------------------------

    v_justification := btrim(p_justification);

    IF p_submission_id IS NULL
       OR p_expected_updated_at IS NULL
       OR NOT isfinite(p_expected_updated_at)
       OR p_action IS NULL
       OR p_action NOT IN (
           'hold_activate',
           'hold_review',
           'hold_release',
           'publication_review'
       )
       OR p_reason_code IS NULL
       OR v_justification IS NULL
       OR char_length(v_justification)
           NOT BETWEEN 10 AND 1000
       OR p_purge_risk_confirmed IS NULL
    THEN

        v_denial := 'invalid_request';

    ELSIF p_action IN (
        'hold_activate',
        'hold_review',
        'hold_release'
    ) AND p_reason_code NOT IN (
        'legal_dispute',
        'legal_obligation',
        'security_investigation',
        'consent_dispute',
        'privacy_request',
        'other_justified'
    ) THEN

        v_denial := 'invalid_reason';

    ELSIF p_action = 'publication_review'
          AND p_reason_code <> 'publication_maintained'
    THEN

        v_denial := 'invalid_reason';

    ELSIF p_action NOT IN (
        'hold_activate',
        'hold_review'
    ) AND p_hold_review_due_at IS NOT NULL
    THEN

        v_denial := 'unexpected_hold_review_date';

    ELSIF p_action <> 'publication_review'
          AND p_review_checks IS NOT NULL
    THEN

        v_denial := 'unexpected_review_checks';

    ELSIF p_action <> 'hold_release'
          AND p_purge_risk_confirmed
    THEN

        v_denial := 'unexpected_purge_confirmation';

    END IF;

    -- --------------------------------------------------------
    -- Coordinate with the existing scheduled purge batch.
    --
    -- Same advisory lock as purge_expired_recommendations().
    -- Never invoke the purge function here.
    -- --------------------------------------------------------

    IF v_denial IS NULL THEN

        IF NOT pg_try_advisory_xact_lock(6070906) THEN
            v_denial := 'retention_busy';
        END IF;

    END IF;

    -- --------------------------------------------------------
    -- Lock the current dossier.
    -- Reject stale client data and concurrent changes.
    -- --------------------------------------------------------

    IF v_denial IS NULL THEN

        SELECT
            s.id,
            s.submission_status,
            s.legal_hold,
            s.retention_due_at,
            s.review_due_at,
            s.updated_at

        INTO v_before

        FROM mby_private.recommendation_submissions s

        WHERE s.id = p_submission_id
          AND s.is_test IS FALSE

        FOR UPDATE;

        IF NOT FOUND THEN

            v_denial := 'submission_not_found';

        ELSIF v_before.updated_at
            IS DISTINCT FROM p_expected_updated_at
        THEN

            v_denial := 'stale_submission';

        END IF;

    END IF;

    -- --------------------------------------------------------
    -- Recheck security after lock acquisition.
    -- Add a wall-clock check to the existing authorization.
    -- --------------------------------------------------------

    v_now := clock_timestamp();

    IF mby_admin.api_authorize_admin_session(
        p_admin_user_id,
        p_auth_session_id,
        'retention.manage'
    ) IS DISTINCT FROM true

    OR NOT EXISTS (
        SELECT 1
        FROM mby_admin.admin_sessions s
        WHERE s.admin_user_id = p_admin_user_id
          AND s.auth_session_id = p_auth_session_id
          AND s.revoked_at IS NULL
          AND s.expires_at > v_now
          AND s.last_activity_at >
              v_now - interval '15 minutes'
          AND s.last_mfa_at <= v_now
          AND s.last_mfa_at >
              v_now - interval '5 minutes'
    ) THEN

        RAISE EXCEPTION 'Access denied'
            USING ERRCODE = '42501';

    END IF;

    -- --------------------------------------------------------
    -- Evaluate current publication and protection state
    -- --------------------------------------------------------

    IF v_denial IS NULL THEN

        SELECT EXISTS (
            SELECT 1
            FROM mby_private.published_recommendations p
            WHERE p.submission_id = p_submission_id
              AND p.publication_status = 'published'
        )
        INTO v_publication_exists;

        v_publication_protected :=
            v_before.submission_status = 'published'
            OR v_publication_exists;

        v_new_hold := v_before.legal_hold;

        v_new_review := v_before.review_due_at;

        -- ----------------------------------------------------
        -- Activate or review a legal hold
        -- BR-RET-02 and BR-RET-03
        -- ----------------------------------------------------

        IF p_action IN (
            'hold_activate',
            'hold_review'
        ) THEN

            IF p_action = 'hold_activate'
               AND v_before.legal_hold
            THEN

                v_denial := 'hold_already_active';

            ELSIF p_action = 'hold_review'
                  AND NOT v_before.legal_hold
            THEN

                v_denial := 'hold_not_active';

            ELSE

                v_new_hold := true;

                v_hold_review := COALESCE(
                    p_hold_review_due_at,
                    v_now + interval '90 days'
                );

                IF NOT isfinite(v_hold_review)
                   OR v_hold_review <= v_now
                THEN
                    v_denial := 'invalid_hold_review_date';
                END IF;

            END IF;

        -- ----------------------------------------------------
        -- Release a legal hold
        -- BR-RET-03 and BR-RET-04
        -- ----------------------------------------------------

        ELSIF p_action = 'hold_release' THEN

            IF NOT v_before.legal_hold THEN

                v_denial := 'hold_not_active';

            ELSE

                v_purge_risk :=
                    NOT v_publication_protected
                    AND v_before.retention_due_at <= v_now;

                IF v_purge_risk
                   AND NOT p_purge_risk_confirmed
                THEN

                    v_denial :=
                        'purge_risk_confirmation_required';

                ELSE

                    v_new_hold := false;

                END IF;

            END IF;

        -- ----------------------------------------------------
        -- Annual publication review
        -- BR-RET-05
        -- ----------------------------------------------------

        ELSIF p_action = 'publication_review' THEN

            IF v_before.submission_status <> 'published'
               OR NOT v_publication_exists
               OR v_before.review_due_at IS NULL
            THEN

                v_denial := 'publication_not_active';

            ELSIF p_review_checks
                  IS DISTINCT FROM v_expected_checks
            THEN

                v_denial := 'review_checks_incomplete';

            ELSE

                v_new_review :=
                    v_now + interval '1 year';

            END IF;

        END IF;

    END IF;

    -- --------------------------------------------------------
    -- Persist expected business refusals.
    --
    -- Return a structured denial instead of raising an error
    -- that would roll back the audit event.
    -- --------------------------------------------------------

    IF v_denial IS NOT NULL THEN

        v_audit_id := mby_admin.write_audit_event(
            p_admin_user_id,
            'retention.decision_denied',
            'denied',
            'recommendation',
            p_submission_id,
            v_denial
        );

        RETURN jsonb_build_object(
            'environment', 'production',
            'ok', false,
            'code', v_denial,
            'auditId', v_audit_id
        );

    END IF;

    -- --------------------------------------------------------
    -- Apply only the permitted changes.
    --
    -- A fresh updated_at also changes the concurrency token
    -- for a hold review that leaves legal_hold unchanged.
    -- --------------------------------------------------------

    UPDATE mby_private.recommendation_submissions s

    SET
        legal_hold = v_new_hold,

        review_due_at = v_new_review,

        updated_at = greatest(
            clock_timestamp(),
            v_before.updated_at + interval '1 microsecond'
        )

    WHERE s.id = p_submission_id
      AND s.is_test IS FALSE
      AND s.updated_at = p_expected_updated_at

    RETURNING

        s.id,
        s.submission_status,
        s.legal_hold,
        s.retention_due_at,
        s.review_due_at,
        s.updated_at

    INTO v_after;

    IF NOT FOUND THEN

        RAISE EXCEPTION 'Concurrent lifecycle modification'
            USING ERRCODE = '40001';

    END IF;

    -- --------------------------------------------------------
    -- Verify resulting state after trigger execution.
    -- Roll back on any unexpected change.
    -- --------------------------------------------------------

    IF v_after.submission_status
        IS DISTINCT FROM v_before.submission_status

    OR v_after.retention_due_at
        IS DISTINCT FROM v_before.retention_due_at

    OR v_after.legal_hold
        IS DISTINCT FROM v_new_hold

    OR v_after.review_due_at
        IS DISTINCT FROM v_new_review

    THEN

        RAISE EXCEPTION
            'Unexpected lifecycle mutation';

    END IF;

    -- --------------------------------------------------------
    -- Append the detailed business decision.
    -- --------------------------------------------------------

    INSERT INTO mby_admin.admin_retention_decisions (

        submission_id,
        actor_id,
        action,
        reason_code,
        justification,

        previous_legal_hold,
        new_legal_hold,

        retention_due_at,

        previous_review_due_at,
        new_review_due_at,

        hold_review_due_at,
        purge_risk_confirmed,
        review_checks,
        created_at

    )
    VALUES (

        p_submission_id,
        p_admin_user_id,
        p_action,
        p_reason_code,
        v_justification,

        v_before.legal_hold,
        v_after.legal_hold,

        v_before.retention_due_at,

        v_before.review_due_at,
        v_after.review_due_at,

        v_hold_review,
        p_purge_risk_confirmed,
        p_review_checks,
        v_now

    )
    RETURNING id INTO v_decision_id;

    -- --------------------------------------------------------
    -- BR-RET-07: atomic administrative audit.
    -- Never copy free-text justification to general audit.
    -- --------------------------------------------------------

    v_audit_id := mby_admin.write_audit_event(
        p_admin_user_id,
        'retention.' || p_action,
        'success',
        'recommendation',
        p_submission_id,
        p_reason_code
    );

    RETURN jsonb_build_object(

        'environment', 'production',

        'ok', true,

        'decisionId', v_decision_id,

        'auditId', v_audit_id,

        'submissionId', p_submission_id,

        'action', p_action,

        'legalHold', v_after.legal_hold,

        'retentionDueAt', v_after.retention_due_at,

        'reviewDueAt', v_after.review_due_at,

        'holdReviewDueAt', v_hold_review,

        'updatedAt', v_after.updated_at,

        'purgeEligibleAfterDecision', (
            NOT v_after.legal_hold
            AND NOT v_publication_protected
            AND v_after.retention_due_at <= clock_timestamp()
        )

    );

END;
$$;


REVOKE ALL ON FUNCTION mby_admin.api_apply_admin_retention_decision(p_admin_user_id uuid, p_auth_session_id uuid, p_submission_id uuid, p_expected_updated_at timestamp with time zone, p_action text, p_reason_code text, p_justification text, p_hold_review_due_at timestamp with time zone, p_purge_risk_confirmed boolean, p_review_checks jsonb) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.api_apply_admin_retention_decision(p_admin_user_id uuid, p_auth_session_id uuid, p_submission_id uuid, p_expected_updated_at timestamp with time zone, p_action text, p_reason_code text, p_justification text, p_hold_review_due_at timestamp with time zone, p_purge_risk_confirmed boolean, p_review_checks jsonb) OWNER TO mby_admin_owner;

--

-- Name: api_authorize_admin_session(uuid, uuid, text); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.api_authorize_admin_session(p_admin_user_id uuid, p_auth_session_id uuid, p_permission text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$

    SELECT

        mby_admin.is_session_valid(
            p_admin_user_id,
            p_auth_session_id
        )

        AND mby_admin.has_permission(
            p_admin_user_id,
            p_permission
        )

        AND CASE

            WHEN p_permission IN (
                'dashboard.read',
                'recommendations.read',
                'contacts.read',
                'infrastructure.read',
                'history.read',
                'retention.read',
                'preferences.manage_self'
            )

            THEN true

            ELSE mby_admin.has_recent_mfa(
                p_admin_user_id,
                p_auth_session_id
            )

        END;

$$;


REVOKE ALL ON FUNCTION mby_admin.api_authorize_admin_session(p_admin_user_id uuid, p_auth_session_id uuid, p_permission text) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.api_authorize_admin_session(p_admin_user_id uuid, p_auth_session_id uuid, p_permission text) OWNER TO mby_admin_owner;

--

-- Name: api_begin_mfa_session(uuid, uuid, text); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.api_begin_mfa_session(p_admin_user_id uuid, p_auth_session_id uuid, p_authorization_hash text DEFAULT NULL::text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE
    v_eligibility text;
    v_counter_hash text;
BEGIN

    IF p_admin_user_id IS NULL
       OR p_auth_session_id IS NULL
    THEN
        RETURN 'denied';
    END IF;

    PERFORM 1
    FROM mby_admin.admin_users
    WHERE id = p_admin_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN 'denied';
    END IF;

    IF NOT mby_admin.verify_native_auth_session(
        p_admin_user_id,
        p_auth_session_id,
        'aal1'
    ) THEN
        RETURN 'denied';
    END IF;

    v_eligibility :=
        mby_admin.get_identity_eligibility(
            p_admin_user_id
        );

    IF v_eligibility = 'pending_mfa' THEN

        -- Separate namespace from primary login counters.
        -- Counter is tied to the administrator,
        -- not to an individual native Auth session.

        v_counter_hash := encode(
            sha256(
                convert_to(
                    'mby:admin:mfa:enrollment:v1:'
                    || p_admin_user_id::text,
                    'UTF8'
                )
            ),
            'hex'
        );

        IF mby_admin.consume_login_counter(
            'identity',
            v_counter_hash
        ) IS DISTINCT FROM true THEN

            PERFORM mby_admin.write_audit_event(
                p_admin_user_id,
                'mfa.enrollment.rate_limited',
                'denied',
                'admin_user',
                p_admin_user_id,
                'attempt_limit'
            );

            RETURN 'rate_limited';

        END IF;

    ELSIF v_eligibility IS DISTINCT FROM 'active' THEN

        RETURN 'denied';

    END IF;

    RETURN mby_admin.begin_mfa_session_internal(
        p_admin_user_id,
        p_auth_session_id,
        p_authorization_hash
    );

END;
$$;


REVOKE ALL ON FUNCTION mby_admin.api_begin_mfa_session(p_admin_user_id uuid, p_auth_session_id uuid, p_authorization_hash text) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.api_begin_mfa_session(p_admin_user_id uuid, p_auth_session_id uuid, p_authorization_hash text) OWNER TO mby_admin_owner;

--

-- Name: api_bind_mfa_challenge(uuid, uuid, uuid, uuid); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.api_bind_mfa_challenge(p_admin_user_id uuid, p_auth_session_id uuid, p_operation_id uuid, p_challenge_id uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE
    v_session mby_admin.admin_mfa_sessions%ROWTYPE;
    v_operation
        mby_admin.admin_mfa_verification_attempts%ROWTYPE;
    v_now timestamptz;
BEGIN

    IF p_admin_user_id IS NULL
       OR p_auth_session_id IS NULL
       OR p_operation_id IS NULL
       OR p_challenge_id IS NULL
    THEN
        RETURN false;
    END IF;

    PERFORM 1
    FROM mby_admin.admin_users
    WHERE id = p_admin_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    SELECT *
    INTO v_session
    FROM mby_admin.admin_mfa_sessions
    WHERE admin_user_id = p_admin_user_id
      AND auth_session_id = p_auth_session_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    SELECT *
    INTO v_operation
    FROM mby_admin.admin_mfa_verification_attempts
    WHERE id = p_operation_id
      AND mfa_session_id = v_session.id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    v_now := clock_timestamp();

    IF v_session.revoked_at IS NOT NULL
       OR v_session.completed_at IS NOT NULL
       OR v_session.expires_at <= v_now
       OR v_operation.status <> 'reserved'
       OR v_operation.expires_at <= v_now
    THEN
        RETURN false;
    END IF;

    IF mby_admin.api_get_expected_mfa_factor(
        p_admin_user_id,
        p_auth_session_id
    ) IS DISTINCT FROM v_operation.factor_id
    THEN
        RETURN false;
    END IF;

    IF EXISTS (
        SELECT 1
        FROM mby_admin.admin_mfa_verification_attempts
        WHERE challenge_id = p_challenge_id
    ) THEN
        RETURN false;
    END IF;

    IF NOT mby_admin.verify_native_mfa_challenge(
        p_admin_user_id,
        v_operation.factor_id,
        p_challenge_id,
        false,
        v_operation.created_at,
        NULL,
        v_operation.expires_at
    ) THEN
        RETURN false;
    END IF;

    v_now := clock_timestamp();

    IF v_operation.expires_at <= v_now
       OR v_session.expires_at <= v_now
    THEN
        RETURN false;
    END IF;

    UPDATE mby_admin.admin_mfa_verification_attempts
    SET
        challenge_id = p_challenge_id,
        challenge_bound_at = v_now,
        status = 'challenge_bound'
    WHERE id = v_operation.id;

    PERFORM mby_admin.write_audit_event(
        p_admin_user_id,
        'mfa.verification.challenge_bound',
        'success',
        'mfa_verification',
        v_operation.id,
        NULL
    );

    RETURN true;

END;
$$;


REVOKE ALL ON FUNCTION mby_admin.api_bind_mfa_challenge(p_admin_user_id uuid, p_auth_session_id uuid, p_operation_id uuid, p_challenge_id uuid) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.api_bind_mfa_challenge(p_admin_user_id uuid, p_auth_session_id uuid, p_operation_id uuid, p_challenge_id uuid) OWNER TO mby_admin_owner;

--

-- Name: api_cancel_mfa_session(uuid, uuid); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.api_cancel_mfa_session(p_admin_user_id uuid, p_auth_session_id uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE
    v_session mby_admin.admin_mfa_sessions%ROWTYPE;
    v_now timestamptz;
BEGIN

    IF p_admin_user_id IS NULL
       OR p_auth_session_id IS NULL
    THEN
        RETURN false;
    END IF;

    PERFORM 1
    FROM mby_admin.admin_users
    WHERE id = p_admin_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    SELECT *
    INTO v_session
    FROM mby_admin.admin_mfa_sessions
    WHERE admin_user_id = p_admin_user_id
      AND auth_session_id = p_auth_session_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    IF NOT (
        mby_admin.verify_native_auth_session(
            p_admin_user_id,
            p_auth_session_id,
            'aal1'
        )
        OR
        mby_admin.verify_native_auth_session(
            p_admin_user_id,
            p_auth_session_id,
            'aal2'
        )
    ) THEN
        RETURN false;
    END IF;

    IF v_session.completed_at IS NOT NULL THEN
        RETURN false;
    END IF;

    v_now := clock_timestamp();

    UPDATE mby_admin.admin_mfa_verification_attempts
    SET
        status = 'cancelled',
        finished_at = v_now
    WHERE mfa_session_id = v_session.id
      AND status IN (
          'reserved',
          'challenge_bound'
      );

    IF v_session.revoked_at IS NOT NULL THEN
        RETURN true;
    END IF;

    IF mby_admin.revoke_mfa_session(
        p_admin_user_id,
        p_auth_session_id,
        'cancelled'
    ) IS DISTINCT FROM true THEN

        RAISE EXCEPTION
            'MFA cancellation consistency failure'
            USING ERRCODE = 'P0001';

    END IF;

    RETURN true;

END;
$$;


REVOKE ALL ON FUNCTION mby_admin.api_cancel_mfa_session(p_admin_user_id uuid, p_auth_session_id uuid) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.api_cancel_mfa_session(p_admin_user_id uuid, p_auth_session_id uuid) OWNER TO mby_admin_owner;

--

-- Name: api_complete_admin_refresh(text, uuid, bigint, text); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.api_complete_admin_refresh(p_handle_hash text, p_refresh_id uuid, p_expected_version bigint, p_ciphertext text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$

DECLARE

    v_admin_id uuid;
    v_session mby_admin.admin_sessions%ROWTYPE;
    v_now timestamptz;

BEGIN

    IF p_handle_hash IS NULL
       OR p_handle_hash !~ '^[0-9a-f]{64}$'
       OR p_refresh_id IS NULL
       OR p_expected_version IS NULL
       OR p_expected_version < 1
       OR p_expected_version >= 2147483647
       OR p_ciphertext IS NULL
       OR octet_length(p_ciphertext)
          NOT BETWEEN 45 AND 65536
       OR p_ciphertext !~
          '^v1[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]+$'
    THEN
        RETURN false;
    END IF;

    SELECT s.admin_user_id
    INTO v_admin_id
    FROM mby_admin.admin_sessions s
    WHERE s.credential_handle_hash = p_handle_hash;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    PERFORM 1
    FROM mby_admin.admin_users
    WHERE id = v_admin_id
    FOR UPDATE;

    SELECT s.*
    INTO v_session
    FROM mby_admin.admin_sessions s
    WHERE s.admin_user_id = v_admin_id
      AND s.credential_handle_hash = p_handle_hash
      AND s.revoked_at IS NULL
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    IF v_session.credential_refresh_id
       IS DISTINCT FROM p_refresh_id

       OR v_session.credential_version
          IS DISTINCT FROM p_expected_version
    THEN
        RETURN false;
    END IF;

    IF NOT mby_admin.credential_session_is_live(
        v_session.admin_user_id,
        v_session.auth_session_id
    ) THEN

        PERFORM mby_admin.api_revoke_admin_session(
            v_session.admin_user_id,
            v_session.auth_session_id,
            'auth_session_invalid'
        );

        RETURN false;

    END IF;

    v_now := clock_timestamp();

    IF v_session.credential_refresh_started_at
       <= v_now - interval '30 seconds'
    THEN

        PERFORM mby_admin.api_revoke_admin_session(
            v_session.admin_user_id,
            v_session.auth_session_id,
            'security_policy'
        );

        RETURN false;

    END IF;

    -- A new AES-GCM envelope must be provided.

    IF p_ciphertext = v_session.credential_ciphertext THEN
        RETURN false;
    END IF;

    UPDATE mby_admin.admin_sessions

    SET
        credential_ciphertext = p_ciphertext,
        credential_version = p_expected_version + 1,
        credential_refresh_id = NULL,
        credential_refresh_started_at = NULL

    WHERE id = v_session.id
      AND revoked_at IS NULL
      AND credential_version = p_expected_version
      AND credential_refresh_id = p_refresh_id

      AND credential_refresh_started_at >
          v_now - interval '30 seconds'

      AND expires_at > v_now
      AND last_activity_at >
          v_now - interval '15 minutes';

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    PERFORM mby_admin.write_audit_event(
        v_session.admin_user_id,
        'admin.credentials.rotated',
        'success',
        'admin_session',
        v_session.id,
        NULL
    );

    RETURN true;

END;

$_$;


REVOKE ALL ON FUNCTION mby_admin.api_complete_admin_refresh(p_handle_hash text, p_refresh_id uuid, p_expected_version bigint, p_ciphertext text) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.api_complete_admin_refresh(p_handle_hash text, p_refresh_id uuid, p_expected_version bigint, p_ciphertext text) OWNER TO mby_admin_owner;

--

-- Name: api_complete_mfa_verification(uuid, uuid, uuid); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.api_complete_mfa_verification(p_admin_user_id uuid, p_auth_session_id uuid, p_operation_id uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE
    v_session mby_admin.admin_mfa_sessions%ROWTYPE;
    v_operation
        mby_admin.admin_mfa_verification_attempts%ROWTYPE;
    v_now timestamptz;
BEGIN

    IF p_admin_user_id IS NULL
       OR p_auth_session_id IS NULL
       OR p_operation_id IS NULL
    THEN
        RETURN false;
    END IF;

    PERFORM 1
    FROM mby_admin.admin_users
    WHERE id = p_admin_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    SELECT *
    INTO v_session
    FROM mby_admin.admin_mfa_sessions
    WHERE admin_user_id = p_admin_user_id
      AND auth_session_id = p_auth_session_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    SELECT *
    INTO v_operation
    FROM mby_admin.admin_mfa_verification_attempts
    WHERE id = p_operation_id
      AND mfa_session_id = v_session.id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    v_now := clock_timestamp();

    IF v_session.revoked_at IS NOT NULL
       OR v_session.completed_at IS NOT NULL
       OR v_session.expires_at <= v_now
       OR v_operation.status <> 'challenge_bound'
       OR v_operation.challenge_id IS NULL
       OR v_operation.expires_at <= v_now
       OR v_operation.attempt_number <>
          v_session.attempt_count
    THEN
        RETURN false;
    END IF;

    -- Require the exact live native AAL2 session.

    IF NOT mby_admin.verify_native_auth_session(
        p_admin_user_id,
        p_auth_session_id,
        'aal2'
    ) THEN
        RETURN false;
    END IF;

    -- Require exact identity, session and factor binding.

    IF NOT mby_admin.verify_auth_mfa_binding(
        p_admin_user_id,
        p_auth_session_id,
        v_operation.factor_id
    ) THEN
        RETURN false;
    END IF;

    -- Require the exact challenge to have been verified
    -- after the application recorded its binding.

    IF NOT mby_admin.verify_native_mfa_challenge(
        p_admin_user_id,
        v_operation.factor_id,
        v_operation.challenge_id,
        true,
        v_operation.created_at,
        v_operation.challenge_bound_at,
        v_operation.expires_at
    ) THEN
        RETURN false;
    END IF;

    -- Complete both registries in the same transaction.

    IF mby_admin.complete_mfa_session(
        p_admin_user_id,
        p_auth_session_id,
        v_operation.factor_id
    ) IS DISTINCT FROM true THEN
        RETURN false;
    END IF;

    v_now := clock_timestamp();

    IF v_operation.expires_at <= v_now
       OR v_session.expires_at <= v_now
    THEN

        -- Roll back the session completion too.

        RAISE EXCEPTION
            'MFA verification expired during completion'
            USING ERRCODE = 'P0001';

    END IF;

    UPDATE mby_admin.admin_mfa_verification_attempts
    SET
        status = 'succeeded',
        finished_at = v_now
    WHERE id = v_operation.id;

    PERFORM mby_admin.write_audit_event(
        p_admin_user_id,
        'mfa.verification.succeeded',
        'success',
        'mfa_verification',
        v_operation.id,
        NULL
    );

    RETURN true;

END;
$$;


REVOKE ALL ON FUNCTION mby_admin.api_complete_mfa_verification(p_admin_user_id uuid, p_auth_session_id uuid, p_operation_id uuid) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.api_complete_mfa_verification(p_admin_user_id uuid, p_auth_session_id uuid, p_operation_id uuid) OWNER TO mby_admin_owner;

--

-- Name: api_create_admin_session(uuid, uuid, uuid); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.api_create_admin_session(p_admin_user_id uuid, p_auth_session_id uuid, p_operation_id uuid) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$

DECLARE

    v_now timestamptz;
    v_mfa_at timestamptz;
    v_factor_id uuid;
    v_session_id uuid;
    v_previous record;

BEGIN

    IF p_admin_user_id IS NULL
       OR p_auth_session_id IS NULL
       OR p_operation_id IS NULL
    THEN
        RETURN 'denied';
    END IF;

    -- Consistent locking order:
    -- administrator before administrative session.

    PERFORM 1
    FROM mby_admin.admin_users
    WHERE id = p_admin_user_id
      AND is_active
      AND disabled_at IS NULL
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN 'denied';
    END IF;

    IF mby_admin.get_identity_eligibility(
        p_admin_user_id
    ) IS DISTINCT FROM 'active' THEN
        RETURN 'denied';
    END IF;

    v_now := clock_timestamp();

    -- Require a completed regular authentication.
    -- Initial enrollment can never create a dashboard session.

    SELECT
        v.challenge_bound_at,
        v.factor_id

    INTO
        v_mfa_at,
        v_factor_id

    FROM mby_admin.admin_mfa_sessions m

    JOIN mby_admin.admin_mfa_verification_attempts v
      ON v.mfa_session_id = m.id

    JOIN mby_admin.admin_mfa_approved_factors f
      ON f.factor_id = v.factor_id
     AND f.admin_user_id = m.admin_user_id

    WHERE m.admin_user_id = p_admin_user_id
      AND m.auth_session_id = p_auth_session_id
      AND m.purpose = 'authentication'
      AND m.completed_at IS NOT NULL
      AND m.revoked_at IS NULL
      AND m.completed_at <= v_now

      AND v.id = p_operation_id
      AND v.status = 'succeeded'
      AND v.attempt_number = m.attempt_count
      AND v.challenge_id IS NOT NULL
      AND v.challenge_bound_at IS NOT NULL
      AND v.finished_at IS NOT NULL
      AND v.finished_at <= v_now
      AND v.finished_at >
          v_now - interval '60 seconds'

      AND f.approval_status = 'approved'
      AND f.revoked_at IS NULL;

    IF NOT FOUND THEN
        RETURN 'denied';
    END IF;

    IF v_mfa_at > v_now
       OR v_mfa_at <= v_now - interval '5 minutes'
    THEN
        RETURN 'denied';
    END IF;

    IF NOT mby_admin.verify_native_auth_session(
        p_admin_user_id,
        p_auth_session_id,
        'aal2'
    ) THEN
        RETURN 'denied';
    END IF;

    IF NOT mby_admin.verify_auth_mfa_binding(
        p_admin_user_id,
        p_auth_session_id,
        v_factor_id
    ) THEN
        RETURN 'denied';
    END IF;

    -- Never reuse a previously registered native session,
    -- including revoked or expired sessions.

    IF EXISTS (
        SELECT 1
        FROM mby_admin.admin_sessions
        WHERE auth_session_id = p_auth_session_id
    ) THEN
        RETURN 'already_used';
    END IF;

    -- Reject a second still-valid administrative session.
    -- Revoke only sessions that are no longer valid.

    FOR v_previous IN

        SELECT id, auth_session_id
        FROM mby_admin.admin_sessions
        WHERE admin_user_id = p_admin_user_id
          AND revoked_at IS NULL
        FOR UPDATE

    LOOP

        IF mby_admin.is_session_valid(
            p_admin_user_id,
            v_previous.auth_session_id
        ) THEN

            PERFORM mby_admin.write_audit_event(
                p_admin_user_id,
                'admin.session.creation.denied',
                'denied',
                'admin_session',
                v_previous.id,
                'active_session_exists'
            );

            RETURN 'active_session_exists';

        END IF;

        UPDATE mby_admin.admin_sessions
        SET
            revoked_at = clock_timestamp(),
            revocation_reason = 'session_invalid'
        WHERE id = v_previous.id
          AND revoked_at IS NULL;

        PERFORM mby_admin.write_audit_event(
            p_admin_user_id,
            'admin.session.revoked',
            'success',
            'admin_session',
            v_previous.id,
            'session_invalid'
        );

    END LOOP;

    v_now := clock_timestamp();

    -- Recheck freshness before creating the session.

    IF v_mfa_at <= v_now - interval '5 minutes'
    THEN
        RETURN 'denied';
    END IF;

    -- Anchor the session conservatively to the recorded
    -- challenge binding, before native TOTP verification.
    -- A delayed response cannot extend the eight-hour limit.

    INSERT INTO mby_admin.admin_sessions (
        admin_user_id,
        auth_session_id,
        created_at,
        last_activity_at,
        last_mfa_at,
        expires_at
    )
    VALUES (
        p_admin_user_id,
        p_auth_session_id,
        v_mfa_at,
        v_now,
        v_mfa_at,
        v_mfa_at + interval '8 hours'
    )
    RETURNING id INTO v_session_id;

    PERFORM mby_admin.write_audit_event(
        p_admin_user_id,
        'admin.session.created',
        'success',
        'admin_session',
        v_session_id,
        NULL
    );

    RETURN 'created';

END;

$$;


REVOKE ALL ON FUNCTION mby_admin.api_create_admin_session(p_admin_user_id uuid, p_auth_session_id uuid, p_operation_id uuid) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.api_create_admin_session(p_admin_user_id uuid, p_auth_session_id uuid, p_operation_id uuid) OWNER TO mby_admin_owner;

--

-- Name: api_fail_mfa_verification(uuid, uuid, uuid, boolean); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.api_fail_mfa_verification(p_admin_user_id uuid, p_auth_session_id uuid, p_operation_id uuid, p_uncertain boolean DEFAULT true) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE
    v_session mby_admin.admin_mfa_sessions%ROWTYPE;
    v_operation
        mby_admin.admin_mfa_verification_attempts%ROWTYPE;
    v_now timestamptz;
    v_restart_required boolean;
BEGIN

    IF p_admin_user_id IS NULL
       OR p_auth_session_id IS NULL
       OR p_operation_id IS NULL
    THEN
        RETURN false;
    END IF;

    PERFORM 1
    FROM mby_admin.admin_users
    WHERE id = p_admin_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    SELECT *
    INTO v_session
    FROM mby_admin.admin_mfa_sessions
    WHERE admin_user_id = p_admin_user_id
      AND auth_session_id = p_auth_session_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    SELECT *
    INTO v_operation
    FROM mby_admin.admin_mfa_verification_attempts
    WHERE id = p_operation_id
      AND mfa_session_id = v_session.id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    IF v_operation.status NOT IN (
        'reserved', 'challenge_bound'
    ) THEN
        RETURN false;
    END IF;

    v_now := clock_timestamp();

    v_restart_required :=
        p_uncertain IS DISTINCT FROM false

        OR v_session.revoked_at IS NOT NULL

        OR v_session.completed_at IS NOT NULL

        OR v_session.expires_at <= v_now

        OR v_operation.expires_at <= v_now

        OR NOT mby_admin.verify_native_auth_session(
            p_admin_user_id,
            p_auth_session_id,
            'aal1'
        );

    -- A normal rejection can be retried only if
    -- the native challenge remains unverified.

    IF NOT v_restart_required
       AND v_operation.status = 'challenge_bound'
    THEN

        IF NOT mby_admin.verify_native_mfa_challenge(
            p_admin_user_id,
            v_operation.factor_id,
            v_operation.challenge_id,
            false,
            v_operation.created_at,
            NULL,
            v_operation.expires_at
        ) THEN
            v_restart_required := true;
        END IF;

    END IF;

    UPDATE mby_admin.admin_mfa_verification_attempts
    SET
        status = CASE
            WHEN v_restart_required THEN 'cancelled'
            ELSE 'failed'
        END,
        finished_at = clock_timestamp()
    WHERE id = v_operation.id;

    IF v_restart_required THEN

        PERFORM mby_admin.revoke_mfa_session(
            p_admin_user_id,
            p_auth_session_id,
            'security_policy'
        );

    END IF;

    PERFORM mby_admin.write_audit_event(
        p_admin_user_id,
        'mfa.verification.failed',
        'failure',
        'mfa_verification',
        v_operation.id,
        CASE
            WHEN v_restart_required
                THEN 'restart_required'
            ELSE 'verification_failed'
        END
    );

    RETURN true;

END;
$$;


REVOKE ALL ON FUNCTION mby_admin.api_fail_mfa_verification(p_admin_user_id uuid, p_auth_session_id uuid, p_operation_id uuid, p_uncertain boolean) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.api_fail_mfa_verification(p_admin_user_id uuid, p_auth_session_id uuid, p_operation_id uuid, p_uncertain boolean) OWNER TO mby_admin_owner;

--

-- Name: api_get_admin_credentials(text); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.api_get_admin_credentials(p_handle_hash text) RETURNS TABLE(result_code text, admin_user_id uuid, auth_session_id uuid, session_id uuid, credential_ciphertext text, credential_version bigint, expires_at timestamp with time zone, idle_expires_at timestamp with time zone)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$

DECLARE

    v_admin_id uuid;
    v_session mby_admin.admin_sessions%ROWTYPE;
    v_now timestamptz;

BEGIN

    IF p_handle_hash IS NULL
       OR p_handle_hash !~ '^[0-9a-f]{64}$'
    THEN
        RETURN QUERY SELECT
            'denied'::text,
            NULL::uuid,
            NULL::uuid,
            NULL::uuid,
            NULL::text,
            NULL::bigint,
            NULL::timestamptz,
            NULL::timestamptz;

        RETURN;
    END IF;

    SELECT s.admin_user_id
    INTO v_admin_id
    FROM mby_admin.admin_sessions s
    WHERE s.credential_handle_hash = p_handle_hash;

    IF NOT FOUND THEN
        RETURN QUERY SELECT
            'denied'::text,
            NULL::uuid,
            NULL::uuid,
            NULL::uuid,
            NULL::text,
            NULL::bigint,
            NULL::timestamptz,
            NULL::timestamptz;

        RETURN;
    END IF;

    PERFORM 1
    FROM mby_admin.admin_users u
    WHERE u.id = v_admin_id
    FOR UPDATE;

    SELECT s.*
    INTO v_session
    FROM mby_admin.admin_sessions s
    WHERE s.admin_user_id = v_admin_id
      AND s.credential_handle_hash = p_handle_hash
      AND s.revoked_at IS NULL
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN QUERY SELECT
            'denied'::text,
            NULL::uuid,
            NULL::uuid,
            NULL::uuid,
            NULL::text,
            NULL::bigint,
            NULL::timestamptz,
            NULL::timestamptz;

        RETURN;
    END IF;

    IF NOT mby_admin.credential_session_is_live(
        v_session.admin_user_id,
        v_session.auth_session_id
    ) THEN

        PERFORM mby_admin.api_revoke_admin_session(
            v_session.admin_user_id,
            v_session.auth_session_id,
            'auth_session_invalid'
        );

        RETURN QUERY SELECT
            'denied'::text,
            NULL::uuid,
            NULL::uuid,
            NULL::uuid,
            NULL::text,
            NULL::bigint,
            NULL::timestamptz,
            NULL::timestamptz;

        RETURN;

    END IF;

    v_now := clock_timestamp();

    IF v_session.credential_refresh_id IS NOT NULL THEN

        IF v_session.credential_refresh_started_at
           <= v_now - interval '30 seconds'
        THEN

            PERFORM mby_admin.api_revoke_admin_session(
                v_session.admin_user_id,
                v_session.auth_session_id,
                'security_policy'
            );

            RETURN QUERY SELECT
                'restart_required'::text,
                NULL::uuid,
                NULL::uuid,
                NULL::uuid,
                NULL::text,
                NULL::bigint,
                NULL::timestamptz,
                NULL::timestamptz;

        ELSE

            RETURN QUERY SELECT
                'busy'::text,
                NULL::uuid,
                NULL::uuid,
                NULL::uuid,
                NULL::text,
                NULL::bigint,
                NULL::timestamptz,
                NULL::timestamptz;

        END IF;

        RETURN;

    END IF;

    RETURN QUERY SELECT

        'available'::text,

        v_session.admin_user_id,
        v_session.auth_session_id,
        v_session.id,

        v_session.credential_ciphertext,
        v_session.credential_version,

        v_session.expires_at,

        least(
            v_session.expires_at,
            v_session.last_activity_at
                + interval '15 minutes'
        );

END;

$_$;


REVOKE ALL ON FUNCTION mby_admin.api_get_admin_credentials(p_handle_hash text) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.api_get_admin_credentials(p_handle_hash text) OWNER TO mby_admin_owner;

--

-- Name: api_get_admin_history(uuid, uuid, text, text, text, timestamp with time zone, timestamp with time zone, integer, integer); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.api_get_admin_history(p_admin_user_id uuid, p_auth_session_id uuid, p_module text DEFAULT 'all'::text, p_outcome text DEFAULT 'all'::text, p_event_code text DEFAULT 'all'::text, p_from timestamp with time zone DEFAULT NULL::timestamp with time zone, p_to timestamp with time zone DEFAULT NULL::timestamp with time zone, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    SET "TimeZone" TO 'UTC'
    AS $_$

DECLARE

    v_result jsonb;

BEGIN

    -- Administrative session and RBAC authorization.

    IF mby_admin.api_authorize_admin_session(
        p_admin_user_id,
        p_auth_session_id,
        'history.read'
    ) IS DISTINCT FROM true THEN

        RAISE EXCEPTION 'Administrative access denied'
            USING ERRCODE = '42501';

    END IF;


    -- Validate the bounded read contract.

    IF p_module IS NULL

       OR p_module NOT IN (
           'all',
           'recommendations',
           'security',
           'administration',
           'contacts',
           'infrastructure',
           'retention',
           'notifications',
           'other'
       )

       OR p_outcome IS NULL

       OR p_outcome NOT IN (
           'all',
           'success',
           'denied',
           'failure'
       )

       OR p_event_code IS NULL

       OR char_length(p_event_code) > 100

       OR p_event_code !~ '^[a-zA-Z0-9_.:-]+$'

       OR (
           p_from IS NOT NULL
           AND NOT isfinite(p_from)
       )

       OR (
           p_to IS NOT NULL
           AND NOT isfinite(p_to)
       )

       OR (
           p_from IS NOT NULL
           AND p_to IS NOT NULL
           AND p_from >= p_to
       )

       OR p_limit IS NULL
       OR p_limit NOT BETWEEN 1 AND 100

       OR p_offset IS NULL
       OR p_offset NOT BETWEEN 0 AND 100000

    THEN

        RAISE EXCEPTION 'Invalid history filters'
            USING ERRCODE = '22023';

    END IF;


    -- Explicit event classification.
    -- Never expose complete database rows.

    WITH classified AS (

        SELECT

            a.id,

            a.actor_id,

            a.event_code,

            a.object_type,

            a.object_id,

            a.outcome,

            a.reason_code,

            a.created_at,

            CASE

                WHEN a.event_code LIKE 'recommendation.%'
                    THEN 'recommendations'

                WHEN a.event_code LIKE 'mfa.%'
                  OR a.event_code LIKE 'admin.session.%'
                  OR a.event_code LIKE 'admin.credentials.%'
                  OR a.event_code LIKE 'admin.login.%'
                    THEN 'security'

                WHEN a.event_code LIKE 'admin.user.%'
                  OR a.event_code LIKE 'administrator.%'
                  OR a.event_code LIKE 'admin.preferences.%'
                    THEN 'administration'

                WHEN a.event_code LIKE 'contact.%'
                    THEN 'contacts'

                WHEN a.event_code LIKE 'infrastructure.%'
                  OR a.event_code LIKE 'budget.%'
                    THEN 'infrastructure'

                WHEN a.event_code LIKE 'retention.%'
                    THEN 'retention'

                WHEN a.event_code LIKE 'notification.%'
                    THEN 'notifications'

                ELSE 'other'

            END AS module

        FROM mby_admin.admin_audit_events a

    ),

    filtered AS (

        SELECT *

        FROM classified c

        WHERE (
            p_module = 'all'
            OR c.module = p_module
        )

        AND (
            p_outcome = 'all'
            OR c.outcome = p_outcome
        )

        AND (
            p_event_code = 'all'
            OR c.event_code = p_event_code
        )

        AND (
            p_from IS NULL
            OR c.created_at >= p_from
        )

        AND (
            p_to IS NULL
            OR c.created_at < p_to
        )

    ),

    page AS (

        SELECT *

        FROM filtered f

        ORDER BY f.created_at DESC, f.id DESC

        LIMIT p_limit

        OFFSET p_offset

    )

    SELECT jsonb_build_object(

        'summary',

        (
            SELECT jsonb_build_object(

                'total', count(*),

                'success', count(*) FILTER (
                    WHERE outcome = 'success'
                ),

                'denied', count(*) FILTER (
                    WHERE outcome = 'denied'
                ),

                'failure', count(*) FILTER (
                    WHERE outcome = 'failure'
                ),

                'moderationSuccess', count(*) FILTER (
                    WHERE module = 'recommendations'
                      AND outcome = 'success'
                )

            )

            FROM classified
        ),

        'totalMatches',

        (
            SELECT count(*)
            FROM filtered
        ),

        'limit', p_limit,

        'offset', p_offset,

        'items',

        (
            SELECT coalesce(

                jsonb_agg(

                    jsonb_build_object(

                        'id', p.id,

                        'actorId', p.actor_id,

                        'eventCode', p.event_code,

                        'module', p.module,

                        'objectType', p.object_type,

                        'objectId', p.object_id,

                        'outcome', p.outcome,

                        'reasonCode', p.reason_code,

                        'createdAt', p.created_at

                    )

                    ORDER BY p.created_at DESC, p.id DESC

                ),

                '[]'::jsonb

            )

            FROM page p
        )

    )

    INTO v_result;


    -- Recheck authorization before returning results.

    IF mby_admin.api_authorize_admin_session(
        p_admin_user_id,
        p_auth_session_id,
        'history.read'
    ) IS DISTINCT FROM true THEN

        RAISE EXCEPTION 'Administrative access denied'
            USING ERRCODE = '42501';

    END IF;

    RETURN v_result;

END;

$_$;


REVOKE ALL ON FUNCTION mby_admin.api_get_admin_history(p_admin_user_id uuid, p_auth_session_id uuid, p_module text, p_outcome text, p_event_code text, p_from timestamp with time zone, p_to timestamp with time zone, p_limit integer, p_offset integer) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.api_get_admin_history(p_admin_user_id uuid, p_auth_session_id uuid, p_module text, p_outcome text, p_event_code text, p_from timestamp with time zone, p_to timestamp with time zone, p_limit integer, p_offset integer) OWNER TO mby_admin_owner;

--

-- Name: api_get_admin_hold_summary(uuid, uuid); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.api_get_admin_hold_summary(p_admin_user_id uuid, p_auth_session_id uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    SET "TimeZone" TO 'UTC'
    AS $$
DECLARE
 v_now timestamptz := statement_timestamp();
 v_result jsonb;
BEGIN
 IF mby_admin.api_authorize_admin_session(p_admin_user_id,p_auth_session_id,'retention.read') IS DISTINCT FROM true THEN
   RAISE EXCEPTION 'Access denied' USING ERRCODE='42501';
 END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint c
   WHERE c.conrelid='mby_private.recommendation_submissions'::regclass
   AND c.conname='recommendation_submissions_production_only_check' AND c.contype='c' AND c.convalidated
   AND lower(regexp_replace(pg_get_expr(c.conbin,c.conrelid),'[[:space:]()]','','g'))='is_testisfalse') THEN
   RAISE EXCEPTION 'Production isolation unavailable' USING ERRCODE='42501';
 END IF;
 WITH holds AS (
   SELECT d.hold_review_due_at AS due_at
   FROM mby_private.recommendation_submissions s
   LEFT JOIN LATERAL (
     SELECT r.action,r.hold_review_due_at
     FROM mby_admin.admin_retention_decisions r
     WHERE r.submission_id=s.id AND r.action IN ('hold_activate','hold_review','hold_release')
     ORDER BY r.created_at DESC,r.id DESC LIMIT 1
   ) d ON true
   WHERE s.is_test IS FALSE AND s.legal_hold IS TRUE
 )
 SELECT jsonb_build_object('environment','production','asOf',v_now,
   'active',count(*),
   'overdue',count(*) FILTER (WHERE due_at<=v_now),
   'dueSoon',count(*) FILTER (WHERE due_at>v_now AND due_at<=v_now+interval '30 days'),
   'later',count(*) FILTER (WHERE due_at>v_now+interval '30 days'),
   'missing',count(*) FILTER (WHERE due_at IS NULL))
 INTO v_result FROM holds;
 IF mby_admin.api_authorize_admin_session(p_admin_user_id,p_auth_session_id,'retention.read') IS DISTINCT FROM true THEN
   RAISE EXCEPTION 'Access denied' USING ERRCODE='42501';
 END IF;
 RETURN v_result;
END;
$$;


REVOKE ALL ON FUNCTION mby_admin.api_get_admin_hold_summary(p_admin_user_id uuid, p_auth_session_id uuid) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.api_get_admin_hold_summary(p_admin_user_id uuid, p_auth_session_id uuid) OWNER TO mby_admin_owner;

--

-- Name: api_get_admin_infrastructure(uuid, uuid, text, text, text, integer, integer); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.api_get_admin_infrastructure(p_admin_id uuid, p_auth_session_id uuid, p_search text DEFAULT ''::text, p_category text DEFAULT 'all'::text, p_status text DEFAULT 'all'::text, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    SET "TimeZone" TO 'UTC'
    AS $$
DECLARE

    v_result jsonb;
    v_search text;
    v_as_of timestamptz;

BEGIN

    PERFORM mby_admin.assert_infrastructure_access(
        p_admin_id,
        p_auth_session_id,
        false
    );

    IF p_search IS NULL
       OR char_length(p_search) > 150
       OR p_category IS NULL
       OR p_status IS NULL
       OR p_limit IS NULL
       OR p_limit NOT BETWEEN 1 AND 100
       OR p_offset IS NULL
       OR p_offset NOT BETWEEN 0 AND 100000
    THEN
        RAISE EXCEPTION 'Invalid request'
            USING ERRCODE = '22023';
    END IF;

    IF p_category NOT IN (
        'all',
        'database',
        'hosting',
        'domain',
        'software',
        'artificial_intelligence',
        'security',
        'insurance',
        'accounting',
        'legal',
        'marketing',
        'hardware',
        'other'
    ) OR p_status NOT IN (
        'all',
        'active',
        'inactive',
        'planned',
        'completed'
    ) THEN
        RAISE EXCEPTION 'Invalid filter'
            USING ERRCODE = '22023';
    END IF;

    v_search := lower(btrim(p_search));
    v_as_of := clock_timestamp();

    WITH registry AS (

        SELECT

            s.id,
            s.name,
            s.category,
            s.provider,
            s.environment,
            s.subscription_status,
            s.technical_status,
            s.technical_verified_at,
            s.management_url,
            s.notes,
            s.started_on,
            s.created_at,
            s.updated_at,

            c.id AS cost_id,
            c.amount,
            c.currency,
            c.billing_frequency,
            c.cost_nature,
            c.effective_from,
            c.renewal_on,
            c.source_type

        FROM mby_admin.admin_infrastructure_services s

        LEFT JOIN mby_admin.admin_infrastructure_costs c
            ON c.service_id = s.id
           AND c.effective_until IS NULL
           AND c.effective_from <= v_as_of

    ),

    filtered AS (

        SELECT *
        FROM registry r

        WHERE (
            v_search = ''
            OR strpos(lower(r.name), v_search) > 0
            OR strpos(
                lower(COALESCE(r.provider, '')),
                v_search
            ) > 0
            OR strpos(r.id::text, v_search) > 0
        )

        AND (
            p_category = 'all'
            OR r.category = p_category
        )

        AND (
            p_status = 'all'
            OR r.subscription_status = p_status
        )

    ),

    page AS (

        SELECT *
        FROM filtered
        ORDER BY lower(name), id
        LIMIT p_limit
        OFFSET p_offset

    ),

    metrics AS (

        SELECT

            COUNT(*) AS total,

            COUNT(*) FILTER (
                WHERE subscription_status = 'active'
            ) AS active,

            COUNT(*) FILTER (
                WHERE subscription_status = 'inactive'
            ) AS inactive,

            COUNT(*) FILTER (
                WHERE subscription_status = 'planned'
            ) AS planned,

            COUNT(*) FILTER (
                WHERE subscription_status = 'active'
                  AND amount IS NULL
            ) AS unknown_costs,

            COALESCE(
                SUM(amount) FILTER (
                    WHERE subscription_status = 'active'
                      AND billing_frequency = 'monthly'
                ),
                0
            ) AS monthly,

            COALESCE(
                SUM(amount) FILTER (
                    WHERE subscription_status = 'active'
                      AND billing_frequency = 'annual'
                ),
                0
            ) AS annual,

            COALESCE(
                SUM(amount) FILTER (
                    WHERE subscription_status = 'active'
                      AND billing_frequency = 'one_time'
                ),
                0
            ) AS one_time,

            COUNT(*) FILTER (
                WHERE subscription_status = 'active'
                  AND renewal_on BETWEEN
                      current_date AND current_date + 30
            ) AS renewals_due_soon

        FROM registry

    )

    SELECT jsonb_build_object(

        'environment', 'production',

        'asOf', v_as_of,

        'summary', jsonb_build_object(

            'totalServices', m.total,
            'activeServices', m.active,
            'inactiveServices', m.inactive,
            'plannedServices', m.planned,
            'unknownCosts', m.unknown_costs,
            'monthlyRecurringCad', m.monthly,
            'annualRecurringCad', m.annual,

            'normalizedMonthlyCad',
                round(
                    m.monthly + m.annual / 12,
                    2
                ),

            'annualForecastCad',
                m.monthly * 12 + m.annual,

            'oneTimeChargesCad', m.one_time,

            'renewalsDueSoon', m.renewals_due_soon,

            'recordedExpensesCad',
                (
                    SELECT COALESCE(SUM(e.amount), 0)
                    FROM
                        mby_admin.admin_infrastructure_expenses e
                ),

            'currentYearExpensesCad',
                (
                    SELECT COALESCE(SUM(e.amount), 0)
                    FROM
                        mby_admin.admin_infrastructure_expenses e
                    WHERE e.paid_on >=
                        date_trunc(
                            'year',
                            current_date::timestamp
                        )::date
                      AND e.paid_on <= current_date
                )

        ),

        'totalMatches',
            (SELECT COUNT(*) FROM filtered),

        'limit', p_limit,

        'offset', p_offset,

        'items',
            (
                SELECT COALESCE(
                    jsonb_agg(
                        to_jsonb(p)
                        ORDER BY lower(p.name), p.id
                    ),
                    '[]'::jsonb
                )
                FROM page p
            )

    )

    INTO v_result
    FROM metrics m;

    PERFORM mby_admin.assert_infrastructure_access(
        p_admin_id,
        p_auth_session_id,
        false
    );

    RETURN v_result;

END;
$$;


REVOKE ALL ON FUNCTION mby_admin.api_get_admin_infrastructure(p_admin_id uuid, p_auth_session_id uuid, p_search text, p_category text, p_status text, p_limit integer, p_offset integer) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.api_get_admin_infrastructure(p_admin_id uuid, p_auth_session_id uuid, p_search text, p_category text, p_status text, p_limit integer, p_offset integer) OWNER TO mby_admin_owner;

--

-- Name: api_get_admin_infrastructure_detail(uuid, uuid, uuid); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.api_get_admin_infrastructure_detail(p_admin_id uuid, p_auth_session_id uuid, p_service_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    SET "TimeZone" TO 'UTC'
    AS $$
DECLARE
    v_result jsonb;
BEGIN

    PERFORM mby_admin.assert_infrastructure_access(
        p_admin_id,
        p_auth_session_id,
        false
    );

    SELECT jsonb_build_object(

        'environment', 'production',

        'service', to_jsonb(s),

        'currentCost',
            (
                SELECT to_jsonb(c)
                FROM mby_admin.admin_infrastructure_costs c
                WHERE c.service_id = s.id
                  AND c.effective_until IS NULL
            ),

        'costHistory',
            (
                SELECT COALESCE(
                    jsonb_agg(
                        to_jsonb(h)
                        ORDER BY h.effective_from DESC, h.id
                    ),
                    '[]'::jsonb
                )
                FROM (
                    SELECT *
                    FROM
                        mby_admin.admin_infrastructure_costs c
                    WHERE c.service_id = s.id
                    ORDER BY c.effective_from DESC, c.id
                    LIMIT 100
                ) h
            ),

        'expenseHistory',
            (
                SELECT COALESCE(
                    jsonb_agg(
                        to_jsonb(h)
                        ORDER BY h.paid_on DESC, h.id
                    ),
                    '[]'::jsonb
                )
                FROM (
                    SELECT *
                    FROM
                        mby_admin.admin_infrastructure_expenses e
                    WHERE e.service_id = s.id
                    ORDER BY e.paid_on DESC, e.id
                    LIMIT 100
                ) h
            ),

        'costVersionCount',
            (
                SELECT COUNT(*)
                FROM mby_admin.admin_infrastructure_costs c
                WHERE c.service_id = s.id
            ),

        'expenseCount',
            (
                SELECT COUNT(*)
                FROM mby_admin.admin_infrastructure_expenses e
                WHERE e.service_id = s.id
            ),

        'totalPaidCad',
            (
                SELECT COALESCE(SUM(e.amount), 0)
                FROM mby_admin.admin_infrastructure_expenses e
                WHERE e.service_id = s.id
            )

    )

    INTO v_result

    FROM mby_admin.admin_infrastructure_services s
    WHERE s.id = p_service_id;

    PERFORM mby_admin.assert_infrastructure_access(
        p_admin_id,
        p_auth_session_id,
        false
    );

    RETURN v_result;

END;
$$;


REVOKE ALL ON FUNCTION mby_admin.api_get_admin_infrastructure_detail(p_admin_id uuid, p_auth_session_id uuid, p_service_id uuid) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.api_get_admin_infrastructure_detail(p_admin_id uuid, p_auth_session_id uuid, p_service_id uuid) OWNER TO mby_admin_owner;

--

-- Name: api_get_admin_notifications(uuid, uuid, text, text, text, timestamp with time zone, timestamp with time zone, integer, integer); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.api_get_admin_notifications(p_admin_user_id uuid, p_auth_session_id uuid, p_status text DEFAULT 'all'::text, p_event_type text DEFAULT 'all'::text, p_language text DEFAULT 'all'::text, p_from timestamp with time zone DEFAULT NULL::timestamp with time zone, p_to timestamp with time zone DEFAULT NULL::timestamp with time zone, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    SET "TimeZone" TO 'UTC'
    AS $$

DECLARE

    v_result jsonb;

BEGIN

    IF mby_admin.api_authorize_admin_session(
        p_admin_user_id,
        p_auth_session_id,
        'history.read'
    ) IS DISTINCT FROM true THEN

        RAISE EXCEPTION 'Administrative access denied'
            USING ERRCODE = '42501';

    END IF;


    -- Validate status, event, language and pagination.

    IF p_status IS NULL

       OR p_status NOT IN (
           'all',
           'pending',
           'processing',
           'sent',
           'failed',
           'cancelled'
       )

       OR p_event_type IS NULL

       OR p_event_type NOT IN (
           'all',
           'submission_received',
           'recommendation_published',
           'recommendation_withdrawn'
       )

       OR p_language IS NULL

       OR p_language NOT IN (
           'all', 'fr', 'en'
       )

       OR (
           p_from IS NOT NULL
           AND NOT isfinite(p_from)
       )

       OR (
           p_to IS NOT NULL
           AND NOT isfinite(p_to)
       )

       OR (
           p_from IS NOT NULL
           AND p_to IS NOT NULL
           AND p_from >= p_to
       )

       OR p_limit IS NULL
       OR p_limit NOT BETWEEN 1 AND 100

       OR p_offset IS NULL
       OR p_offset NOT BETWEEN 0 AND 100000

    THEN

        RAISE EXCEPTION 'Invalid notification filters'
            USING ERRCODE = '22023';

    END IF;


    -- Explicit projection.
    -- Excludes processing tokens and provider message IDs.

    WITH inventory AS (

        SELECT

            n.id,

            n.submission_id,

            n.event_type,

            n.locale,

            n.status,

            n.attempt_count,

            n.created_at,

            n.updated_at,

            n.next_attempt_at,

            n.processing_started_at,

            n.sent_at,

            n.last_error_code

        FROM
            mby_private.recommendation_notification_outbox n

        JOIN mby_private.recommendation_submissions s

          ON s.id = n.submission_id

         AND s.is_test IS FALSE

    ),

    filtered AS (

        SELECT *

        FROM inventory n

        WHERE (
            p_status = 'all'
            OR n.status = p_status
        )

        AND (
            p_event_type = 'all'
            OR n.event_type = p_event_type
        )

        AND (
            p_language = 'all'
            OR n.locale = p_language
        )

        AND (
            p_from IS NULL
            OR n.created_at >= p_from
        )

        AND (
            p_to IS NULL
            OR n.created_at < p_to
        )

    ),

    page AS (

        SELECT *

        FROM filtered f

        ORDER BY f.created_at DESC, f.id DESC

        LIMIT p_limit

        OFFSET p_offset

    )

    SELECT jsonb_build_object(

        'summary',

        (
            SELECT jsonb_build_object(

                'total', count(*),

                'pending', count(*) FILTER (
                    WHERE status = 'pending'
                ),

                'processing', count(*) FILTER (
                    WHERE status = 'processing'
                ),

                'sent', count(*) FILTER (
                    WHERE status = 'sent'
                ),

                'failed', count(*) FILTER (
                    WHERE status = 'failed'
                ),

                'cancelled', count(*) FILTER (
                    WHERE status = 'cancelled'
                ),

                'expired', count(*) FILTER (
                    WHERE status = 'failed'
                      AND last_error_code =
                          'notification_expired'
                )

            )

            FROM inventory
        ),

        'totalMatches',

        (
            SELECT count(*)
            FROM filtered
        ),

        'limit', p_limit,

        'offset', p_offset,

        'items',

        (
            SELECT coalesce(

                jsonb_agg(

                    jsonb_build_object(

                        'id', p.id,

                        'submissionId', p.submission_id,

                        'eventType', p.event_type,

                        'language', p.locale,

                        'status', p.status,

                        'attemptCount', p.attempt_count,

                        'createdAt', p.created_at,

                        'updatedAt', p.updated_at,

                        'nextAttemptAt', p.next_attempt_at,

                        'processingStartedAt',
                            p.processing_started_at,

                        'sentAt', p.sent_at,

                        'errorCode', p.last_error_code

                    )

                    ORDER BY p.created_at DESC, p.id DESC

                ),

                '[]'::jsonb

            )

            FROM page p
        )

    )

    INTO v_result;


    IF mby_admin.api_authorize_admin_session(
        p_admin_user_id,
        p_auth_session_id,
        'history.read'
    ) IS DISTINCT FROM true THEN

        RAISE EXCEPTION 'Administrative access denied'
            USING ERRCODE = '42501';

    END IF;

    RETURN v_result;

END;

$$;


REVOKE ALL ON FUNCTION mby_admin.api_get_admin_notifications(p_admin_user_id uuid, p_auth_session_id uuid, p_status text, p_event_type text, p_language text, p_from timestamp with time zone, p_to timestamp with time zone, p_limit integer, p_offset integer) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.api_get_admin_notifications(p_admin_user_id uuid, p_auth_session_id uuid, p_status text, p_event_type text, p_language text, p_from timestamp with time zone, p_to timestamp with time zone, p_limit integer, p_offset integer) OWNER TO mby_admin_owner;

--

-- Name: api_get_admin_retention(uuid, uuid, text, integer, integer); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.api_get_admin_retention(p_admin_user_id uuid, p_auth_session_id uuid, p_filter text DEFAULT 'all'::text, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    SET "TimeZone" TO 'UTC'
    AS $$

DECLARE

    v_now timestamptz := CURRENT_TIMESTAMP;
    v_result jsonb;

BEGIN

    -- --------------------------------------------------------
    -- Authorization
    -- --------------------------------------------------------

    IF mby_admin.api_authorize_admin_session(
        p_admin_user_id,
        p_auth_session_id,
        'retention.read'
    ) IS DISTINCT FROM true THEN

        RAISE EXCEPTION 'Access denied'
            USING ERRCODE = '42501';

    END IF;

    -- --------------------------------------------------------
    -- Strict parameter validation
    -- --------------------------------------------------------

    IF p_filter IS NULL
       OR p_filter NOT IN (
           'all',
           'scheduled',
           'due_soon',
           'purge_eligible',
           'legal_hold',
           'publication_protected',
           'review_due',
           'review_overdue'
       )
       OR p_limit IS NULL
       OR p_limit NOT BETWEEN 1 AND 100
       OR p_offset IS NULL
       OR p_offset NOT BETWEEN 0 AND 100000
    THEN

        RAISE EXCEPTION
            'Invalid retention filter or pagination'
            USING ERRCODE = '22023';

    END IF;

    -- --------------------------------------------------------
    -- Runtime Production environment protection
    -- --------------------------------------------------------

    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        WHERE c.conrelid =
            'mby_private.recommendation_submissions'::regclass
          AND c.conname = 'recommendation_submissions_production_only_check'
          AND c.contype = 'c'
          AND c.convalidated IS TRUE
          AND lower(
              regexp_replace(
                  pg_get_expr(c.conbin, c.conrelid),
                  '[[:space:]()]',
                  '',
                  'g'
              )
          ) = 'is_testisfalse'
    ) THEN

        RAISE EXCEPTION
            'Retention environment unavailable'
            USING ERRCODE = '42501';

    END IF;

    WITH

    -- --------------------------------------------------------
    -- Recommendation lifecycle metadata
    -- --------------------------------------------------------

    base AS (

        SELECT

            s.id,
            s.submission_status::text AS submission_status,
            s.retention_due_at,
            s.review_due_at,
            s.legal_hold,
            s.created_at,
            s.updated_at,

            (
                s.submission_status = 'published'

                OR EXISTS (
                    SELECT 1
                    FROM mby_private.published_recommendations p
                    WHERE p.submission_id = s.id
                      AND p.publication_status = 'published'
                )

            ) AS publication_protected

        FROM mby_private.recommendation_submissions s

        WHERE s.is_test IS FALSE

    ),

    -- --------------------------------------------------------
    -- Eligibility matching the existing purge engine
    -- --------------------------------------------------------

    classified AS (

        SELECT

            b.*,

            (
                NOT b.legal_hold
                AND NOT b.publication_protected
                AND b.retention_due_at <= v_now
            ) AS purge_eligible,

            (
                NOT b.legal_hold
                AND NOT b.publication_protected
                AND b.retention_due_at > v_now
                AND b.retention_due_at <=
                    v_now + interval '30 days'
            ) AS due_soon,

            (
                b.submission_status = 'published'
                AND b.review_due_at IS NOT NULL
                AND b.review_due_at <=
                    v_now + interval '30 days'
            ) AS review_due,

            (
                b.submission_status = 'published'
                AND b.review_due_at IS NOT NULL
                AND b.review_due_at <= v_now
            ) AS review_overdue

        FROM base b

    ),

    -- --------------------------------------------------------
    -- Global indicators
    -- --------------------------------------------------------

    summary AS (

        SELECT

            COUNT(*) AS total,

            COUNT(*) FILTER (
                WHERE due_soon
            ) AS due_soon,

            COUNT(*) FILTER (
                WHERE retention_due_at <= v_now
            ) AS deadlines_reached,

            COUNT(*) FILTER (
                WHERE purge_eligible
            ) AS purge_eligible,

            COUNT(*) FILTER (
                WHERE legal_hold
            ) AS legal_hold,

            COUNT(*) FILTER (
                WHERE publication_protected
            ) AS publication_protected,

            COUNT(*) FILTER (
                WHERE legal_hold
                   OR publication_protected
            ) AS protected_total,

            COUNT(*) FILTER (
                WHERE review_due
            ) AS review_due,

            COUNT(*) FILTER (
                WHERE review_overdue
            ) AS review_overdue

        FROM classified

    ),

    -- --------------------------------------------------------
    -- Filtered register
    -- --------------------------------------------------------

    filtered AS (

        SELECT *

        FROM classified c

        WHERE CASE p_filter

            WHEN 'all'
                THEN true

            WHEN 'scheduled'
                THEN NOT c.legal_hold
                     AND NOT c.publication_protected
                     AND c.retention_due_at > v_now

            WHEN 'due_soon'
                THEN c.due_soon

            WHEN 'purge_eligible'
                THEN c.purge_eligible

            WHEN 'legal_hold'
                THEN c.legal_hold

            WHEN 'publication_protected'
                THEN c.publication_protected

            WHEN 'review_due'
                THEN c.review_due

            WHEN 'review_overdue'
                THEN c.review_overdue

            ELSE false

        END

    ),

    page AS (

        SELECT *

        FROM filtered

        ORDER BY retention_due_at, id

        LIMIT p_limit
        OFFSET p_offset

    ),

    -- --------------------------------------------------------
    -- Configured retention policy
    -- --------------------------------------------------------

    policy AS (

        SELECT jsonb_build_object(

            'initialRetentionDays',
            retention_days,

            'consentVersion',
            consent_version

        ) AS data

        FROM mby_private.collection_policy

        WHERE singleton IS TRUE

    ),

    -- --------------------------------------------------------
    -- Actual recorded purges
    -- --------------------------------------------------------

    purge_summary AS (

        SELECT

            COUNT(*) AS recorded_events,

            COALESCE(
                SUM(deleted_count),
                0
            ) AS recorded_deleted,

            COALESCE(
                SUM(deleted_count) FILTER (
                    WHERE event_at >=
                        v_now - interval '30 days'
                ),
                0
            ) AS recorded_deleted_30_days,

            MAX(event_at) AS last_event_at

        FROM mby_private.retention_audit

    ),

    recent_purges AS (

        SELECT

            id,
            event_at,
            event_type,
            deleted_count

        FROM mby_private.retention_audit

        ORDER BY event_at DESC, id DESC

        LIMIT 20

    )

    -- --------------------------------------------------------
    -- JSON response contract
    -- --------------------------------------------------------

    SELECT jsonb_build_object(

        'environment',
        'production',

        'asOf',
        v_now,

        'summary',
        (
            SELECT jsonb_build_object(

                'total', total,
                'dueSoon', due_soon,
                'deadlinesReached', deadlines_reached,
                'purgeEligible', purge_eligible,
                'legalHold', legal_hold,
                'publicationProtected',
                    publication_protected,
                'protectedTotal', protected_total,
                'reviewDue', review_due,
                'reviewOverdue', review_overdue

            )
            FROM summary
        ),

        'policy',
        (
            SELECT data
            FROM policy
        ),

        'purgeSummary',
        (
            SELECT jsonb_build_object(

                'recordedEvents',
                    recorded_events,

                'recordedDeleted',
                    recorded_deleted,

                'recordedDeleted30Days',
                    recorded_deleted_30_days,

                'lastEventAt',
                    last_event_at

            )
            FROM purge_summary
        ),

        'recentPurges',
        COALESCE(
            (
                SELECT jsonb_agg(

                    jsonb_build_object(

                        'id', r.id,
                        'eventAt', r.event_at,
                        'eventType', r.event_type,
                        'deletedCount', r.deleted_count

                    )

                    ORDER BY r.event_at DESC, r.id DESC

                )

                FROM recent_purges r
            ),
            '[]'::jsonb
        ),

        'totalMatches',
        (
            SELECT COUNT(*)
            FROM filtered
        ),

        'limit',
        p_limit,

        'offset',
        p_offset,

        'items',
        COALESCE(
            (
                SELECT jsonb_agg(

                    jsonb_build_object(

                        'id', p.id,
                        'submissionStatus',
                            p.submission_status,
                        'retentionDueAt',
                            p.retention_due_at,
                        'reviewDueAt',
                            p.review_due_at,
                        'legalHold',
                            p.legal_hold,
                        'publicationProtected',
                            p.publication_protected,
                        'purgeEligible',
                            p.purge_eligible,
                        'dueSoon',
                            p.due_soon,
                        'reviewDue',
                            p.review_due,
                        'reviewOverdue',
                            p.review_overdue,
                        'createdAt',
                            p.created_at,
                        'updatedAt',
                            p.updated_at

                    )

                    ORDER BY p.retention_due_at, p.id

                )

                FROM page p
            ),
            '[]'::jsonb
        )

    )
    INTO v_result;

    -- --------------------------------------------------------
    -- Policy must be available
    -- --------------------------------------------------------

    IF v_result->'policy' IS NULL
       OR v_result->'policy' = 'null'::jsonb
    THEN

        RAISE EXCEPTION
            'Retention policy unavailable'
            USING ERRCODE = '55000';

    END IF;

    -- --------------------------------------------------------
    -- Final authorization check
    -- --------------------------------------------------------

    IF mby_admin.api_authorize_admin_session(
        p_admin_user_id,
        p_auth_session_id,
        'retention.read'
    ) IS DISTINCT FROM true THEN

        RAISE EXCEPTION 'Access denied'
            USING ERRCODE = '42501';

    END IF;

    RETURN v_result;

END;
$$;


REVOKE ALL ON FUNCTION mby_admin.api_get_admin_retention(p_admin_user_id uuid, p_auth_session_id uuid, p_filter text, p_limit integer, p_offset integer) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.api_get_admin_retention(p_admin_user_id uuid, p_auth_session_id uuid, p_filter text, p_limit integer, p_offset integer) OWNER TO mby_admin_owner;

--

-- Name: api_get_admin_retention_detail(uuid, uuid, uuid); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.api_get_admin_retention_detail(p_admin_user_id uuid, p_auth_session_id uuid, p_submission_id uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    SET "TimeZone" TO 'UTC'
    AS $$

DECLARE

    v_result jsonb;

BEGIN

    IF mby_admin.api_authorize_admin_session(
        p_admin_user_id,
        p_auth_session_id,
        'retention.read'
    ) IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'Access denied'
            USING ERRCODE = '42501';
    END IF;

    IF p_submission_id IS NULL THEN
        RAISE EXCEPTION 'Invalid submission identifier'
            USING ERRCODE = '22023';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        WHERE c.conrelid =
            'mby_private.recommendation_submissions'::regclass
          AND c.conname = 'recommendation_submissions_production_only_check'
          AND c.contype = 'c'
          AND c.convalidated
          AND lower(
              regexp_replace(
                  pg_get_expr(c.conbin, c.conrelid),
                  '[[:space:]()]',
                  '',
                  'g'
              )
          ) = 'is_testisfalse'
    ) THEN
        RAISE EXCEPTION 'Production isolation unavailable'
            USING ERRCODE = '42501';
    END IF;

    SELECT jsonb_build_object(

        'environment', 'production',

        'asOf', CURRENT_TIMESTAMP,

        'submissionId', s.id,

        'submissionStatus', s.submission_status,

        'legalHold', s.legal_hold,

        'retentionDueAt', s.retention_due_at,

        'reviewDueAt', s.review_due_at,

        'updatedAt', s.updated_at,

        'publicationProtected', (
            s.submission_status = 'published'
            OR EXISTS (
                SELECT 1
                FROM mby_private.published_recommendations p
                WHERE p.submission_id = s.id
                  AND p.publication_status = 'published'
            )
        ),

        'holdReviewDueAt',

        CASE
            WHEN s.legal_hold THEN (
                SELECT d.hold_review_due_at
                FROM mby_admin.admin_retention_decisions d
                WHERE d.submission_id = s.id
                  AND d.action IN (
                      'hold_activate',
                      'hold_review',
                      'hold_release'
                  )
                ORDER BY d.created_at DESC, d.id DESC
                LIMIT 1
            )
            ELSE NULL
        END,

        'decisionCount', (
            SELECT COUNT(*)
            FROM mby_admin.admin_retention_decisions d
            WHERE d.submission_id = s.id
        ),

        'recentDecisions', COALESCE(
            (
                SELECT jsonb_agg(
                    to_jsonb(d)
                    ORDER BY d.created_at DESC, d.id DESC
                )
                FROM (
                    SELECT
                        id,
                        actor_id,
                        action,
                        reason_code,
                        justification,
                        previous_legal_hold,
                        new_legal_hold,
                        retention_due_at,
                        previous_review_due_at,
                        new_review_due_at,
                        hold_review_due_at,
                        purge_risk_confirmed,
                        review_checks,
                        created_at
                    FROM mby_admin.admin_retention_decisions
                    WHERE submission_id = s.id
                    ORDER BY created_at DESC, id DESC
                    LIMIT 50
                ) d
            ),
            '[]'::jsonb
        )

    )
    INTO v_result

    FROM mby_private.recommendation_submissions s

    WHERE s.id = p_submission_id
      AND s.is_test IS FALSE;

    IF mby_admin.api_authorize_admin_session(
        p_admin_user_id,
        p_auth_session_id,
        'retention.read'
    ) IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'Access denied'
            USING ERRCODE = '42501';
    END IF;

    RETURN v_result;

END;
$$;


REVOKE ALL ON FUNCTION mby_admin.api_get_admin_retention_detail(p_admin_user_id uuid, p_auth_session_id uuid, p_submission_id uuid) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.api_get_admin_retention_detail(p_admin_user_id uuid, p_auth_session_id uuid, p_submission_id uuid) OWNER TO mby_admin_owner;

--

-- Name: api_get_admin_retention_jobs(uuid, uuid); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.api_get_admin_retention_jobs(p_admin_user_id uuid, p_auth_session_id uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    SET "TimeZone" TO 'UTC'
    AS $$

DECLARE
    v_result jsonb;

BEGIN

    IF mby_admin.api_authorize_admin_session(
        p_admin_user_id,
        p_auth_session_id,
        'retention.read'
    ) IS DISTINCT FROM true THEN

        RAISE EXCEPTION 'Access denied'
            USING ERRCODE = '42501';

    END IF;

    SELECT mby_private.read_retention_job_metrics()
    INTO v_result;

    IF v_result IS NULL
       OR v_result->>'environment'
           IS DISTINCT FROM 'production'
    THEN

        RAISE EXCEPTION
            'Retention monitoring unavailable'
            USING ERRCODE = '55000';

    END IF;

    IF mby_admin.api_authorize_admin_session(
        p_admin_user_id,
        p_auth_session_id,
        'retention.read'
    ) IS DISTINCT FROM true THEN

        RAISE EXCEPTION 'Access denied'
            USING ERRCODE = '42501';

    END IF;

    RETURN v_result;

END;
$$;


REVOKE ALL ON FUNCTION mby_admin.api_get_admin_retention_jobs(p_admin_user_id uuid, p_auth_session_id uuid) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.api_get_admin_retention_jobs(p_admin_user_id uuid, p_auth_session_id uuid) OWNER TO mby_admin_owner;

--

-- Name: api_get_admin_session(uuid, uuid); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.api_get_admin_session(p_admin_user_id uuid, p_auth_session_id uuid) RETURNS TABLE(session_id uuid, created_at timestamp with time zone, expires_at timestamp with time zone, idle_expires_at timestamp with time zone, last_mfa_at timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$

    SELECT
        s.id,
        s.created_at,
        s.expires_at,

        least(
            s.expires_at,
            s.last_activity_at + interval '15 minutes'
        ),

        s.last_mfa_at

    FROM mby_admin.admin_sessions s

    WHERE s.admin_user_id = p_admin_user_id
      AND s.auth_session_id = p_auth_session_id

      AND mby_admin.is_session_valid(
          p_admin_user_id,
          p_auth_session_id
      );

$$;


REVOKE ALL ON FUNCTION mby_admin.api_get_admin_session(p_admin_user_id uuid, p_auth_session_id uuid) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.api_get_admin_session(p_admin_user_id uuid, p_auth_session_id uuid) OWNER TO mby_admin_owner;

--

-- Name: api_get_expected_mfa_factor(uuid, uuid); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.api_get_expected_mfa_factor(p_admin_user_id uuid, p_auth_session_id uuid) RETURNS uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$

    SELECT f.factor_id

    FROM mby_admin.admin_mfa_sessions s

    JOIN mby_admin.admin_mfa_approved_factors f
      ON f.admin_user_id = s.admin_user_id

    CROSS JOIN LATERAL
        mby_admin.api_get_mfa_session(
            p_admin_user_id,
            p_auth_session_id
        ) state

    WHERE s.admin_user_id = p_admin_user_id
      AND s.auth_session_id = p_auth_session_id
      AND state.session_status = 'open'

      AND (

          (
              s.purpose = 'initial_enrollment'

              AND f.approval_status = 'pending'

              AND f.enrollment_session_id = s.id

              AND mby_admin.verify_auth_totp_factor(
                  p_admin_user_id,
                  f.factor_id,
                  'unverified',
                  s.created_at
              )
          )

          OR

          (
              s.purpose = 'authentication'

              AND f.approval_status = 'approved'

              AND mby_admin.verify_auth_totp_factor(
                  p_admin_user_id,
                  f.factor_id,
                  'verified',
                  f.created_at - interval '5 minutes'
              )
          )

      );

$$;


REVOKE ALL ON FUNCTION mby_admin.api_get_expected_mfa_factor(p_admin_user_id uuid, p_auth_session_id uuid) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.api_get_expected_mfa_factor(p_admin_user_id uuid, p_auth_session_id uuid) OWNER TO mby_admin_owner;

--

-- Name: api_get_mfa_session(uuid, uuid); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.api_get_mfa_session(p_admin_user_id uuid, p_auth_session_id uuid) RETURNS TABLE(purpose text, session_status text, attempts_remaining integer, expires_at timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
    SELECT
        s.purpose,
        s.session_status,
        CASE
            WHEN s.session_status = 'open'
            THEN s.attempts_remaining
            ELSE 0
        END,
        s.expires_at

    FROM mby_admin.get_mfa_session_state(
        p_admin_user_id,
        p_auth_session_id
    ) s

    WHERE mby_admin.verify_native_auth_session(
        p_admin_user_id,
        p_auth_session_id,
        'aal1'
    )

    AND (
        s.purpose = 'authentication'

        OR EXISTS (
            SELECT 1
            FROM mby_admin.admin_mfa_enrollment_authorizations a
            WHERE a.admin_user_id = p_admin_user_id
              AND a.consumed_by_session_id = s.session_id
              AND a.consumed_at IS NOT NULL
              AND a.revoked_at IS NULL
        )
    );
$$;


REVOKE ALL ON FUNCTION mby_admin.api_get_mfa_session(p_admin_user_id uuid, p_auth_session_id uuid) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.api_get_mfa_session(p_admin_user_id uuid, p_auth_session_id uuid) OWNER TO mby_admin_owner;

--

-- Name: api_get_recommendation_detail(uuid, uuid, uuid); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.api_get_recommendation_detail(p_admin_user_id uuid, p_auth_session_id uuid, p_submission_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$

DECLARE

    v_result jsonb;

BEGIN

    -- Verify current administrative session.

    IF mby_admin.api_authorize_admin_session(

        p_admin_user_id,
        p_auth_session_id,
        'recommendations.read'

    ) IS DISTINCT FROM true THEN

        RAISE EXCEPTION
            'Administrative access denied'

            USING ERRCODE = '42501';

    END IF;

    IF p_submission_id IS NULL THEN

        RAISE EXCEPTION
            'Invalid submission identifier'

            USING ERRCODE = '22023';

    END IF;

    -- Read all related information using one SQL statement.
    -- Explicit fields only: never serialize complete rows.

    SELECT jsonb_build_object(

        'submission',

        jsonb_build_object(

            'id', s.id,
            'authorName', s.author_full_name,
            'professionalRole', s.professional_role,
            'organizationName', s.organization_name,
            'industrySector', s.industry_sector,
            'professionalRelationship',
                s.professional_relationship,
            'linkedinUrl', s.linkedin_url,
            'language', s.original_language,
            'status', s.submission_status,
            'createdAt', s.created_at,
            'updatedAt', s.updated_at,
            'isTest', s.is_test

        ),

        'retention',

        jsonb_build_object(

            'retentionDueAt', s.retention_due_at,
            'reviewDueAt', s.review_due_at,
            'legalHold', s.legal_hold,
            'rejectedAt', s.rejected_at,
            'withdrawnAt', s.withdrawn_at

        ),

        'versions',

        (

            SELECT coalesce(

                jsonb_agg(

                    jsonb_build_object(

                        'id', v.id,
                        'versionNumber', v.version_number,
                        'versionType', v.version_type,
                        'language', v.language,
                        'content', v.content,
                        'sourceVersionId', v.source_version_id,
                        'createdAt', v.created_at

                    )

                    ORDER BY v.version_number, v.id

                ),

                '[]'::jsonb

            )

            FROM mby_private.recommendation_versions v

            WHERE v.submission_id = s.id

        ),

        'consents',

        (

            SELECT coalesce(

                jsonb_agg(

                    jsonb_build_object(

                        'id', c.id,
                        'type', c.consent_type,
                        'versionId', c.version_id,
                        'consentVersion', c.consent_version,
                        'notice', c.consent_notice,
                        'granted', c.is_granted,
                        'approvedValue', c.approved_value,
                        'evidenceSource', c.evidence_source,
                        'recordedAt', c.recorded_at

                    )

                    ORDER BY c.consent_type,
                             c.recorded_at,
                             c.id

                ),

                '[]'::jsonb

            )

            FROM mby_private.recommendation_consents c

            WHERE c.submission_id = s.id

        ),

        'reviews',

        (

            SELECT coalesce(

                jsonb_agg(

                    jsonb_build_object(

                        'id', r.id,
                        'action', r.action,
                        'previousStatus', r.previous_status,
                        'newStatus', r.new_status,
                        'reviewedBy', r.reviewed_by,
                        'reviewedAt', r.reviewed_at,
                        'reasonCode', r.reason_code

                    )

                    ORDER BY r.reviewed_at DESC, r.id DESC

                ),

                '[]'::jsonb

            )

            FROM mby_private.recommendation_reviews r

            WHERE r.submission_id = s.id

        ),

        'publications',

        (

            SELECT coalesce(

                jsonb_agg(

                    jsonb_build_object(

                        'id', p.id,
                        'originalVersionId',
                            p.original_version_id,
                        'translationVersionId',
                            p.translation_version_id,
                        'displayName', p.display_name,
                        'displayRole', p.display_role,
                        'displayOrganization',
                            p.display_organization,
                        'displayIndustrySector',
                            p.display_industry_sector,
                        'displayRelationshipFr',
                            p.display_relationship_fr,
                        'displayRelationshipEn',
                            p.display_relationship_en,
                        'language', p.original_language,
                        'linkedinUrl', p.linkedin_url,
                        'status', p.publication_status,
                        'publishedAt', p.published_at,
                        'unpublishedAt', p.unpublished_at

                    )

                    ORDER BY p.id

                ),

                '[]'::jsonb

            )

            FROM mby_private.published_recommendations p

            WHERE p.submission_id = s.id

        )

    )

    INTO v_result

    FROM mby_private.recommendation_submissions s

    WHERE s.id = p_submission_id
      AND s.is_test IS FALSE;

    -- Recheck authorization before returning private data.

    IF mby_admin.api_authorize_admin_session(

        p_admin_user_id,
        p_auth_session_id,
        'recommendations.read'

    ) IS DISTINCT FROM true THEN

        RAISE EXCEPTION
            'Administrative access denied'

            USING ERRCODE = '42501';

    END IF;

    -- NULL represents a missing submission.

    RETURN v_result;

END;

$$;


REVOKE ALL ON FUNCTION mby_admin.api_get_recommendation_detail(p_admin_user_id uuid, p_auth_session_id uuid, p_submission_id uuid) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.api_get_recommendation_detail(p_admin_user_id uuid, p_auth_session_id uuid, p_submission_id uuid) OWNER TO mby_admin_owner;

--

-- Name: api_list_recommendations(uuid, uuid, text, text, text, integer, integer); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.api_list_recommendations(p_admin_user_id uuid, p_auth_session_id uuid, p_search text DEFAULT ''::text, p_status text DEFAULT 'all'::text, p_language text DEFAULT 'all'::text, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0) RETURNS TABLE(submission_id uuid, author_name text, professional_role text, organization_name text, industry_sector text, original_language text, submission_status text, created_at timestamp with time zone, updated_at timestamp with time zone, is_published boolean, published_at timestamp with time zone, total_matches bigint)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$

DECLARE

    v_search text;

BEGIN

    -- Authorize before processing business filters.

    IF mby_admin.api_authorize_admin_session(

        p_admin_user_id,
        p_auth_session_id,
        'recommendations.read'

    ) IS DISTINCT FROM true THEN

        RAISE EXCEPTION
            'Administrative access denied'

            USING ERRCODE = '42501';

    END IF;

    -- Bounded and explicit input contract.

    IF p_search IS NULL

       OR char_length(p_search) > 120

       OR p_status IS NULL

       OR p_status NOT IN (

           'all',
           'pending',
           'under_review',
           'approved',
           'published',
           'rejected',
           'withdrawn'

       )

       OR p_language IS NULL

       OR p_language NOT IN (
           'all', 'fr', 'en'
       )

       OR p_limit IS NULL
       OR p_limit < 1
       OR p_limit > 100

       OR p_offset IS NULL
       OR p_offset < 0
       OR p_offset > 100000

    THEN

        RAISE EXCEPTION
            'Invalid recommendation list parameters'

            USING ERRCODE = '22023';

    END IF;

    v_search := lower(btrim(p_search));

    RETURN QUERY

    SELECT

        s.id,

        s.author_full_name,

        s.professional_role,

        s.organization_name,

        s.industry_sector,

        s.original_language,

        s.submission_status,

        s.created_at,

        s.updated_at,

        (
            s.submission_status = 'published'

            AND p.publication_status
                IS NOT DISTINCT FROM 'published'

            AND p.published_at IS NOT NULL

            AND p.unpublished_at IS NULL

        ) AS is_published,

        CASE

            WHEN s.submission_status = 'published'
             AND p.publication_status = 'published'
             AND p.unpublished_at IS NULL

            THEN p.published_at

            ELSE NULL

        END,

        count(*) OVER ()

    FROM mby_private.recommendation_submissions s

    LEFT JOIN mby_private.published_recommendations p
      ON p.submission_id = s.id

    WHERE s.is_test IS FALSE

      AND (

          p_status = 'all'
          OR s.submission_status = p_status

      )

      AND (

          p_language = 'all'
          OR s.original_language = p_language

      )

      AND (

          v_search = ''

          OR strpos(
              lower(s.author_full_name),
              v_search
          ) > 0

          OR strpos(
              lower(s.professional_role),
              v_search
          ) > 0

          OR strpos(
              lower(coalesce(s.organization_name, '')),
              v_search
          ) > 0

          OR strpos(
              lower(coalesce(s.industry_sector, '')),
              v_search
          ) > 0

      )

    ORDER BY

        s.created_at DESC,
        s.id DESC

    LIMIT p_limit

    OFFSET p_offset;

END;

$$;


REVOKE ALL ON FUNCTION mby_admin.api_list_recommendations(p_admin_user_id uuid, p_auth_session_id uuid, p_search text, p_status text, p_language text, p_limit integer, p_offset integer) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.api_list_recommendations(p_admin_user_id uuid, p_auth_session_id uuid, p_search text, p_status text, p_language text, p_limit integer, p_offset integer) OWNER TO mby_admin_owner;

--

-- Name: api_moderate_recommendation(uuid, uuid, uuid, text, text, timestamp with time zone, boolean, jsonb, text, text); Type: FUNCTION; Schema: mby_admin; Owner: postgres
--

CREATE FUNCTION mby_admin.api_moderate_recommendation(p_admin_user_id uuid, p_auth_session_id uuid, p_submission_id uuid, p_action text, p_expected_status text, p_expected_updated_at timestamp with time zone, p_confirmed boolean, p_checks jsonb DEFAULT '{}'::jsonb, p_reason text DEFAULT NULL::text, p_preview_fingerprint text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    SET "TimeZone" TO 'UTC'
    SET lock_timeout TO '3s'
    AS $_$

DECLARE

    v_permission text;

    v_submission
        mby_private.recommendation_submissions%ROWTYPE;

    v_session
        mby_admin.admin_sessions%ROWTYPE;

    v_preview jsonb;

    v_reviewer text;

    v_result_id uuid;

    v_new_status text;

    v_now timestamptz;

BEGIN

    -- A. Strict action contract.

    IF p_admin_user_id IS NULL

       OR p_auth_session_id IS NULL

       OR p_submission_id IS NULL

       OR p_action IS NULL

       OR p_action NOT IN (

           'start_review',
           'approve',
           'reject',
           'publish',
           'withdraw'

       )

       OR p_expected_status IS NULL

       OR p_expected_status NOT IN (

           'pending',
           'under_review',
           'approved',
           'published',
           'rejected',
           'withdrawn'

       )

       OR p_expected_updated_at IS NULL

       OR p_confirmed IS DISTINCT FROM true

       OR p_checks IS NULL

       OR jsonb_typeof(p_checks) <> 'object'

       OR octet_length(p_checks::text) > 1024

    THEN

        RAISE EXCEPTION 'Invalid moderation request'

            USING ERRCODE = '22023';

    END IF;

    v_permission := CASE p_action

        WHEN 'start_review'
            THEN 'recommendations.review'

        WHEN 'approve'
            THEN 'recommendations.approve'

        WHEN 'reject'
            THEN 'recommendations.reject'

        WHEN 'publish'
            THEN 'recommendations.publish'

        WHEN 'withdraw'
            THEN 'recommendations.withdraw'

    END;

    -- Initial authorization before acquiring business locks.

    IF mby_admin.api_authorize_admin_session(

        p_admin_user_id,

        p_auth_session_id,

        v_permission

    ) IS DISTINCT FROM true THEN

        RAISE EXCEPTION 'Administrative access denied'

            USING ERRCODE = '42501';

    END IF;

    -- B. Action-specific parameter validation.

    IF p_action = 'approve' THEN

        IF p_checks IS DISTINCT FROM

            '{
                "identityVerified": true,
                "linkedinVerified": true,
                "contentReviewed": true
            }'::jsonb

        THEN

            RAISE EXCEPTION
                'Manual verification incomplete'

                USING ERRCODE = '22023';

        END IF;

    ELSIF p_checks <> '{}'::jsonb THEN

        RAISE EXCEPTION
            'Unexpected manual verification parameters'

            USING ERRCODE = '22023';

    END IF;

    IF p_action = 'reject' THEN

        IF p_reason IS NULL

        OR p_reason NOT IN (

            'identity_not_verified',

            'linkedin_not_verified',

            'relationship_not_verified',

            'content_not_accepted',

            'publication_consent_missing',

            'duplicate_submission',

            'other'

        ) THEN

            RAISE EXCEPTION 'Invalid rejection reason'

                USING ERRCODE = '22023';

        END IF;

    ELSIF p_reason IS NOT NULL THEN

        RAISE EXCEPTION 'Unexpected rejection reason'

            USING ERRCODE = '22023';

    END IF;

    IF p_action = 'publish' THEN

        IF p_preview_fingerprint IS NULL

        OR p_preview_fingerprint !~
            '^[0-9a-f]{64}$'

        THEN

            RAISE EXCEPTION
                'Publication preview required'

                USING ERRCODE = '22023';

        END IF;

    ELSIF p_preview_fingerprint IS NOT NULL THEN

        RAISE EXCEPTION
            'Unexpected publication fingerprint'

            USING ERRCODE = '22023';

    END IF;

    -- C. Serialize administrative session changes.

    PERFORM 1

    FROM mby_admin.admin_users u

    WHERE u.id = p_admin_user_id

      AND u.is_active

      AND u.disabled_at IS NULL

    FOR UPDATE;

    IF NOT FOUND THEN

        RAISE EXCEPTION 'Administrative access denied'

            USING ERRCODE = '42501';

    END IF;

    SELECT *

    INTO v_session

    FROM mby_admin.admin_sessions s

    WHERE s.admin_user_id = p_admin_user_id

      AND s.auth_session_id = p_auth_session_id

      AND s.revoked_at IS NULL

    FOR UPDATE;

    IF NOT FOUND THEN

        RAISE EXCEPTION 'Administrative access denied'

            USING ERRCODE = '42501';

    END IF;

    -- D. Preserve business lock order.

    IF p_action IN (

        'publish',
        'reject',
        'withdraw'

    ) THEN

        LOCK TABLE
            mby_private.recommendation_submissions

        IN SHARE ROW EXCLUSIVE MODE;

        LOCK TABLE
            mby_private.published_recommendations

        IN SHARE ROW EXCLUSIVE MODE;

    END IF;

    IF p_action = 'publish' THEN

        LOCK TABLE

            mby_private.recommendation_versions,

            mby_private.recommendation_consents,

            mby_private.recommendation_reviews,

            mby_private.consent_catalog

        IN SHARE MODE;

    END IF;

    SELECT *

    INTO v_submission

    FROM mby_private.recommendation_submissions s

    WHERE s.id = p_submission_id

      AND s.is_test IS FALSE

    FOR UPDATE;

    IF NOT FOUND THEN

        RAISE EXCEPTION 'Submission not found'

            USING ERRCODE = 'P0002';

    END IF;

    -- E. Optimistic concurrency protection.

    IF v_submission.submission_status

        IS DISTINCT FROM p_expected_status

    OR v_submission.updated_at

        IS DISTINCT FROM p_expected_updated_at

    THEN

        RETURN jsonb_build_object(

            'result', 'conflict',

            'submissionId', p_submission_id

        );

    END IF;

    -- F. Revalidate security after lock acquisition.
    -- Wall-clock checks prevent lock waits from extending MFA.

    v_now := clock_timestamp();

    IF mby_admin.api_authorize_admin_session(

        p_admin_user_id,

        p_auth_session_id,

        v_permission

    ) IS DISTINCT FROM true

    OR v_session.expires_at <= v_now

    OR v_session.last_activity_at <=

        v_now - interval '15 minutes'

    OR v_session.last_activity_at > v_now

    OR v_session.last_mfa_at <=

        v_now - interval '5 minutes'

    OR v_session.last_mfa_at > v_now

    THEN

        RAISE EXCEPTION
            'Administrative authorization expired'

            USING ERRCODE = '42501';

    END IF;

    -- Reviewer identity is derived from the session.
    -- It is never supplied by the browser.

    v_reviewer :=

        'admin:' || p_admin_user_id::text;

    -- G. Execute the existing business operation.

    CASE p_action

        WHEN 'start_review' THEN

            v_result_id :=

                mby_private.start_recommendation_review(

                    p_submission_id,

                    v_reviewer

                );

            v_new_status := 'under_review';

        WHEN 'approve' THEN

            v_result_id :=

                mby_private.approve_recommendation(

                    p_submission_id,

                    v_reviewer,

                    true,

                    true,

                    true

                );

            v_new_status := 'approved';

        WHEN 'reject' THEN

            v_result_id :=

                mby_private.reject_recommendation(

                    p_submission_id,

                    v_reviewer,

                    p_reason

                );

            v_new_status := 'rejected';

        WHEN 'publish' THEN

            -- Rebuild preview while business evidence is locked.

            v_preview :=

                mby_admin.build_recommendation_preview(

                    p_submission_id

                );

            IF v_preview->>'previewFingerprint'

                IS DISTINCT FROM p_preview_fingerprint

            THEN

                RETURN jsonb_build_object(

                    'result', 'preview_changed',

                    'submissionId', p_submission_id

                );

            END IF;

            -- Never start publication after recent MFA expires.

            IF v_session.last_mfa_at <=

                clock_timestamp() - interval '5 minutes'

            OR v_session.expires_at <= clock_timestamp()

            OR v_session.last_activity_at <=

                clock_timestamp() - interval '15 minutes'

            THEN

                RAISE EXCEPTION
                    'Administrative authorization expired'

                    USING ERRCODE = '42501';

            END IF;

            IF v_submission.retention_due_at <=
                clock_timestamp()
            THEN

                RAISE EXCEPTION 'Submission retention expired';

            END IF;

            v_result_id :=

                mby_private.publish_recommendation(

                    p_submission_id,

                    v_reviewer

                );

            v_new_status := 'published';

        WHEN 'withdraw' THEN

            v_result_id :=

                mby_private.withdraw_recommendation(

                    p_submission_id,

                    v_reviewer

                );

            v_new_status := 'withdrawn';

    END CASE;

    IF v_result_id IS NULL THEN

        RAISE EXCEPTION
            'Unexpected moderation operation result';

    END IF;

    -- H. Verify resulting business state.

    SELECT *

    INTO v_submission

    FROM mby_private.recommendation_submissions s

    WHERE s.id = p_submission_id;

    IF NOT FOUND

    OR v_submission.submission_status

        IS DISTINCT FROM v_new_status

    THEN

        RAISE EXCEPTION 'Moderation state mismatch';

    END IF;

    -- Verify publication values match the approved preview.

    IF p_action = 'publish' THEN

        IF NOT EXISTS (

            SELECT 1

            FROM mby_private.published_recommendations p

            WHERE p.id = v_result_id

              AND p.submission_id = p_submission_id

              AND p.publication_status = 'published'

              AND p.original_version_id =
                  (v_preview->>'originalVersionId')::uuid

              AND p.display_name

                  IS NOT DISTINCT FROM
                  v_preview->>'displayName'

              AND p.display_role

                  IS NOT DISTINCT FROM
                  v_preview->>'displayRole'

              AND p.display_organization

                  IS NOT DISTINCT FROM
                  v_preview->>'displayOrganization'

              AND p.display_industry_sector

                  IS NOT DISTINCT FROM
                  v_preview->>'displayIndustrySector'

              AND p.display_relationship_fr

                  IS NOT DISTINCT FROM
                  v_preview->>'displayRelationshipFr'

              AND p.display_relationship_en

                  IS NOT DISTINCT FROM
                  v_preview->>'displayRelationshipEn'

              AND p.original_language

                  IS NOT DISTINCT FROM
                  v_preview->>'language'

              AND p.linkedin_url

                  IS NOT DISTINCT FROM
                  v_preview->>'linkedinUrl'

              AND p.translation_version_id IS NULL

        ) THEN

            RAISE EXCEPTION
                'Publication does not match approved preview';

        END IF;

    END IF;

    -- I. Administrative security audit.
    -- No recommendation text or personal data in audit reason.

    PERFORM mby_admin.write_audit_event(

        p_admin_user_id,

        'recommendation.' || p_action,

        'success',

        'recommendation',

        p_submission_id,

        NULL

    );

    -- All writes belong to the same transaction.

    RETURN jsonb_build_object(

        'result', 'success',

        'submissionId', p_submission_id,

        'action', p_action,

        'status', v_new_status,

        'updatedAt', v_submission.updated_at,

        'publicationId',

            CASE

                WHEN p_action = 'publish'
                    THEN v_result_id

                ELSE NULL

            END

    );

END;

$_$;


REVOKE ALL ON FUNCTION mby_admin.api_moderate_recommendation(p_admin_user_id uuid, p_auth_session_id uuid, p_submission_id uuid, p_action text, p_expected_status text, p_expected_updated_at timestamp with time zone, p_confirmed boolean, p_checks jsonb, p_reason text, p_preview_fingerprint text) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.api_moderate_recommendation(p_admin_user_id uuid, p_auth_session_id uuid, p_submission_id uuid, p_action text, p_expected_status text, p_expected_updated_at timestamp with time zone, p_confirmed boolean, p_checks jsonb, p_reason text, p_preview_fingerprint text) OWNER TO postgres;

--

-- Name: api_preview_recommendation(uuid, uuid, uuid); Type: FUNCTION; Schema: mby_admin; Owner: postgres
--

CREATE FUNCTION mby_admin.api_preview_recommendation(p_admin_user_id uuid, p_auth_session_id uuid, p_submission_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    SET "TimeZone" TO 'UTC'
    AS $$

DECLARE

    v_preview jsonb;

BEGIN

    IF mby_admin.api_authorize_admin_session(

        p_admin_user_id,

        p_auth_session_id,

        'recommendations.read'

    ) IS DISTINCT FROM true THEN

        RAISE EXCEPTION 'Administrative access denied'

            USING ERRCODE = '42501';

    END IF;

    IF p_submission_id IS NULL THEN

        RAISE EXCEPTION 'Invalid submission identifier'

            USING ERRCODE = '22023';

    END IF;

    v_preview :=

        mby_admin.build_recommendation_preview(

            p_submission_id

        );

    IF mby_admin.api_authorize_admin_session(

        p_admin_user_id,

        p_auth_session_id,

        'recommendations.read'

    ) IS DISTINCT FROM true THEN

        RAISE EXCEPTION 'Administrative access denied'

            USING ERRCODE = '42501';

    END IF;

    RETURN v_preview;

END;

$$;


REVOKE ALL ON FUNCTION mby_admin.api_preview_recommendation(p_admin_user_id uuid, p_auth_session_id uuid, p_submission_id uuid) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.api_preview_recommendation(p_admin_user_id uuid, p_auth_session_id uuid, p_submission_id uuid) OWNER TO postgres;

--

-- Name: api_purge_admin_credentials(); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.api_purge_admin_credentials() RETURNS bigint
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$

DECLARE

    v_candidate record;
    v_session mby_admin.admin_sessions%ROWTYPE;
    v_now timestamptz;
    v_reason text;
    v_count bigint := 0;

BEGIN

    FOR v_candidate IN

        SELECT
            s.id,
            s.admin_user_id

        FROM mby_admin.admin_sessions s

        WHERE s.revoked_at IS NULL

        ORDER BY s.admin_user_id, s.id

    LOOP

        -- Preserve the global administrator/session
        -- locking order.

        PERFORM 1
        FROM mby_admin.admin_users
        WHERE id = v_candidate.admin_user_id
        FOR UPDATE;

        SELECT s.*
        INTO v_session
        FROM mby_admin.admin_sessions s
        WHERE s.id = v_candidate.id
          AND s.revoked_at IS NULL
        FOR UPDATE;

        IF NOT FOUND THEN
            CONTINUE;
        END IF;

        v_now := clock_timestamp();
        v_reason := NULL;

        IF v_session.expires_at <= v_now THEN

            v_reason := 'expired';

        ELSIF v_session.last_activity_at
              <= v_now - interval '15 minutes'
        THEN

            v_reason := 'idle_timeout';

        ELSIF v_session.credential_refresh_id IS NOT NULL
          AND v_session.credential_refresh_started_at
              <= v_now - interval '30 seconds'
        THEN

            v_reason := 'security_policy';

        ELSIF v_session.credential_handle_hash IS NULL
          AND v_session.created_at
              <= v_now - interval '2 minutes'
        THEN

            v_reason := 'security_policy';

        ELSIF NOT mby_admin.credential_session_is_live(
            v_session.admin_user_id,
            v_session.auth_session_id
        ) THEN

            v_reason := 'auth_session_invalid';

        END IF;

        IF v_reason IS NOT NULL THEN

            IF mby_admin.api_revoke_admin_session(
                v_session.admin_user_id,
                v_session.auth_session_id,
                v_reason
            ) THEN

                v_count := v_count + 1;

            END IF;

        END IF;

    END LOOP;

    RETURN v_count;

END;

$$;


REVOKE ALL ON FUNCTION mby_admin.api_purge_admin_credentials() FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.api_purge_admin_credentials() OWNER TO mby_admin_owner;

--

-- Name: api_recommendation_summary(uuid, uuid); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.api_recommendation_summary(p_admin_user_id uuid, p_auth_session_id uuid) RETURNS TABLE(total_count bigint, pending_count bigint, under_review_count bigint, approved_count bigint, published_count bigint, rejected_count bigint, withdrawn_count bigint)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$

BEGIN

    IF mby_admin.api_authorize_admin_session(

        p_admin_user_id,
        p_auth_session_id,
        'recommendations.read'

    ) IS DISTINCT FROM true THEN

        RAISE EXCEPTION
            'Administrative access denied'

            USING ERRCODE = '42501';

    END IF;

    RETURN QUERY

    SELECT

        count(*),

        count(*) FILTER (
            WHERE s.submission_status = 'pending'
        ),

        count(*) FILTER (
            WHERE s.submission_status = 'under_review'
        ),

        count(*) FILTER (
            WHERE s.submission_status = 'approved'
        ),

        count(*) FILTER (

            WHERE s.submission_status = 'published'

              AND EXISTS (

                  SELECT 1

                  FROM mby_private.published_recommendations p

                  WHERE p.submission_id = s.id
                    AND p.publication_status = 'published'
                    AND p.published_at IS NOT NULL
                    AND p.unpublished_at IS NULL

              )

        ),

        count(*) FILTER (
            WHERE s.submission_status = 'rejected'
        ),

        count(*) FILTER (
            WHERE s.submission_status = 'withdrawn'
        )

    FROM mby_private.recommendation_submissions s

    WHERE s.is_test IS FALSE;

END;

$$;


REVOKE ALL ON FUNCTION mby_admin.api_recommendation_summary(p_admin_user_id uuid, p_auth_session_id uuid) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.api_recommendation_summary(p_admin_user_id uuid, p_auth_session_id uuid) OWNER TO mby_admin_owner;

--

-- Name: api_record_admin_infrastructure_expense(uuid, uuid, uuid, timestamp with time zone, uuid, numeric, date, date, date, text, text); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.api_record_admin_infrastructure_expense(p_admin_id uuid, p_auth_session_id uuid, p_service_id uuid, p_expected_updated_at timestamp with time zone, p_expense_id uuid, p_amount numeric, p_paid_on date, p_period_start date, p_period_end date, p_invoice_reference text, p_notes text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    SET "TimeZone" TO 'UTC'
    AS $$
DECLARE

    v_service
        mby_admin.admin_infrastructure_services%ROWTYPE;

    v_frequency text;
    v_audit_id uuid;
    v_now timestamptz;
    v_status text;

BEGIN

    PERFORM mby_admin.assert_infrastructure_access(
        p_admin_id,
        p_auth_session_id,
        true
    );

    IF p_expense_id IS NULL
       OR p_amount IS NULL
       OR p_amount NOT BETWEEN 0.01 AND 100000000
       OR p_amount <> round(p_amount, 2)
       OR p_paid_on IS NULL
       OR NOT isfinite(p_paid_on)
       OR p_paid_on > current_date
       OR char_length(
           COALESCE(p_invoice_reference, '')
       ) > 150
       OR char_length(COALESCE(p_notes, '')) > 1000
    THEN
        RAISE EXCEPTION 'Invalid expense'
            USING ERRCODE = '22023';
    END IF;

    IF (
        p_period_start IS NULL
    ) <> (
        p_period_end IS NULL
    ) THEN
        RAISE EXCEPTION 'Incomplete payment period'
            USING ERRCODE = '22023';
    END IF;

    IF p_period_start IS NOT NULL
       AND (
           NOT isfinite(p_period_start)
           OR NOT isfinite(p_period_end)
           OR p_period_end < p_period_start
       )
    THEN
        RAISE EXCEPTION 'Invalid payment period'
            USING ERRCODE = '22023';
    END IF;

    SELECT *
    INTO v_service
    FROM mby_admin.admin_infrastructure_services
    WHERE id = p_service_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Charge not found'
            USING ERRCODE = '22023';
    END IF;

    IF p_expected_updated_at IS NULL
       OR v_service.updated_at
          IS DISTINCT FROM p_expected_updated_at
    THEN
        RAISE EXCEPTION 'Stale charge version'
            USING ERRCODE = '40001';
    END IF;

    IF v_service.subscription_status
       IN ('planned', 'completed')
    THEN
        RAISE EXCEPTION 'Expense not allowed for current status'
            USING ERRCODE = '22023';
    END IF;

    SELECT billing_frequency
    INTO v_frequency
    FROM mby_admin.admin_infrastructure_costs
    WHERE service_id = p_service_id
      AND effective_until IS NULL;

    IF v_frequency IS NULL THEN
        RAISE EXCEPTION 'Financial conditions unavailable'
            USING ERRCODE = '22023';
    END IF;

    IF v_frequency = 'one_time'
       AND EXISTS (
           SELECT 1
           FROM mby_admin.admin_infrastructure_expenses
           WHERE service_id = p_service_id
       )
    THEN
        RAISE EXCEPTION 'One-time payment already recorded'
            USING ERRCODE = '22023';
    END IF;

    PERFORM mby_admin.assert_infrastructure_access(
        p_admin_id,
        p_auth_session_id,
        true
    );

    INSERT INTO
        mby_admin.admin_infrastructure_expenses (

            id,
            service_id,
            amount,
            currency,
            paid_on,
            period_start,
            period_end,
            invoice_reference,
            notes,
            created_by

        )
    VALUES (

        p_expense_id,
        p_service_id,
        p_amount,
        'CAD',
        p_paid_on,
        p_period_start,
        p_period_end,
        NULLIF(btrim(p_invoice_reference), ''),
        NULLIF(btrim(p_notes), ''),
        p_admin_id

    );

    v_now := greatest(
        clock_timestamp(),
        v_service.updated_at + interval '1 microsecond'
    );

    v_status := CASE

        WHEN v_frequency = 'one_time'
            THEN 'completed'

        ELSE v_service.subscription_status

    END;

    UPDATE mby_admin.admin_infrastructure_services

    SET

        subscription_status = v_status,
        updated_at = v_now

    WHERE id = p_service_id;

    v_audit_id := mby_admin.write_audit_event(

        p_admin_id,
        'budget.expense_recorded',
        'success',
        'infrastructure_expense',
        p_expense_id,
        'manual_payment_recorded'

    );

    RETURN jsonb_build_object(

        'environment', 'production',
        'ok', true,
        'serviceId', p_service_id,
        'expenseId', p_expense_id,
        'status', v_status,
        'updatedAt', v_now,
        'auditId', v_audit_id

    );

END;
$$;


REVOKE ALL ON FUNCTION mby_admin.api_record_admin_infrastructure_expense(p_admin_id uuid, p_auth_session_id uuid, p_service_id uuid, p_expected_updated_at timestamp with time zone, p_expense_id uuid, p_amount numeric, p_paid_on date, p_period_start date, p_period_end date, p_invoice_reference text, p_notes text) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.api_record_admin_infrastructure_expense(p_admin_id uuid, p_auth_session_id uuid, p_service_id uuid, p_expected_updated_at timestamp with time zone, p_expense_id uuid, p_amount numeric, p_paid_on date, p_period_start date, p_period_end date, p_invoice_reference text, p_notes text) OWNER TO mby_admin_owner;

--

-- Name: api_register_mfa_factor(uuid, uuid, uuid); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.api_register_mfa_factor(p_admin_user_id uuid, p_auth_session_id uuid, p_factor_id uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE
    v_session mby_admin.admin_mfa_sessions%ROWTYPE;
BEGIN

    IF p_admin_user_id IS NULL
       OR p_auth_session_id IS NULL
       OR p_factor_id IS NULL
    THEN
        RETURN false;
    END IF;

    PERFORM 1
    FROM mby_admin.admin_users
    WHERE id = p_admin_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    SELECT *
    INTO v_session
    FROM mby_admin.admin_mfa_sessions
    WHERE admin_user_id = p_admin_user_id
      AND auth_session_id = p_auth_session_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    IF v_session.purpose <> 'initial_enrollment'
       OR v_session.enrollment_reserved_at IS NULL
       OR v_session.revoked_at IS NOT NULL
       OR v_session.completed_at IS NOT NULL
       OR v_session.expires_at <= clock_timestamp()
       OR v_session.attempt_count <> 0
    THEN
        RETURN false;
    END IF;

    IF NOT mby_admin.verify_native_auth_session(
        p_admin_user_id,
        p_auth_session_id,
        'aal1'
    ) THEN
        RETURN false;
    END IF;

    -- Require a native unverified factor created
    -- after the application enrollment reservation.

    IF NOT mby_admin.verify_auth_totp_factor(
        p_admin_user_id,
        p_factor_id,
        'unverified',
        v_session.enrollment_reserved_at
    ) THEN
        RETURN false;
    END IF;

    IF v_session.expires_at <= clock_timestamp() THEN
        RETURN false;
    END IF;

    RETURN mby_admin.register_pending_mfa_factor(
        p_admin_user_id,
        p_auth_session_id,
        p_factor_id
    );

END;
$$;


REVOKE ALL ON FUNCTION mby_admin.api_register_mfa_factor(p_admin_user_id uuid, p_auth_session_id uuid, p_factor_id uuid) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.api_register_mfa_factor(p_admin_user_id uuid, p_auth_session_id uuid, p_factor_id uuid) OWNER TO mby_admin_owner;

--

-- Name: api_reserve_admin_refresh(text, bigint); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.api_reserve_admin_refresh(p_handle_hash text, p_expected_version bigint) RETURNS TABLE(result_code text, refresh_id uuid)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$

DECLARE

    v_admin_id uuid;
    v_session mby_admin.admin_sessions%ROWTYPE;
    v_refresh_id uuid;
    v_now timestamptz;

BEGIN

    IF p_handle_hash IS NULL
       OR p_handle_hash !~ '^[0-9a-f]{64}$'
       OR p_expected_version IS NULL
       OR p_expected_version < 1
       OR p_expected_version >= 2147483647
    THEN
        RETURN QUERY SELECT 'denied'::text, NULL::uuid;
        RETURN;
    END IF;

    SELECT s.admin_user_id
    INTO v_admin_id
    FROM mby_admin.admin_sessions s
    WHERE s.credential_handle_hash = p_handle_hash;

    IF NOT FOUND THEN
        RETURN QUERY SELECT 'denied'::text, NULL::uuid;
        RETURN;
    END IF;

    PERFORM 1
    FROM mby_admin.admin_users
    WHERE id = v_admin_id
    FOR UPDATE;

    SELECT s.*
    INTO v_session
    FROM mby_admin.admin_sessions s
    WHERE s.admin_user_id = v_admin_id
      AND s.credential_handle_hash = p_handle_hash
      AND s.revoked_at IS NULL
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN QUERY SELECT 'denied'::text, NULL::uuid;
        RETURN;
    END IF;

    IF NOT mby_admin.credential_session_is_live(
        v_session.admin_user_id,
        v_session.auth_session_id
    ) THEN

        PERFORM mby_admin.api_revoke_admin_session(
            v_session.admin_user_id,
            v_session.auth_session_id,
            'auth_session_invalid'
        );

        RETURN QUERY SELECT 'denied'::text, NULL::uuid;
        RETURN;

    END IF;

    v_now := clock_timestamp();

    IF v_session.credential_refresh_id IS NOT NULL THEN

        IF v_session.credential_refresh_started_at
           <= v_now - interval '30 seconds'
        THEN

            PERFORM mby_admin.api_revoke_admin_session(
                v_session.admin_user_id,
                v_session.auth_session_id,
                'security_policy'
            );

            RETURN QUERY SELECT
                'restart_required'::text,
                NULL::uuid;

        ELSE

            RETURN QUERY SELECT
                'busy'::text,
                NULL::uuid;

        END IF;

        RETURN;

    END IF;

    IF v_session.credential_version
       IS DISTINCT FROM p_expected_version
    THEN
        RETURN QUERY SELECT 'stale'::text, NULL::uuid;
        RETURN;
    END IF;

    v_refresh_id := gen_random_uuid();

    UPDATE mby_admin.admin_sessions

    SET
        credential_refresh_id = v_refresh_id,
        credential_refresh_started_at = v_now

    WHERE id = v_session.id
      AND revoked_at IS NULL
      AND credential_version = p_expected_version
      AND credential_refresh_id IS NULL
      AND expires_at > v_now
      AND last_activity_at >
          v_now - interval '15 minutes';

    IF NOT FOUND THEN
        RETURN QUERY SELECT 'denied'::text, NULL::uuid;
        RETURN;
    END IF;

    RETURN QUERY SELECT
        'reserved'::text,
        v_refresh_id;

END;

$_$;


REVOKE ALL ON FUNCTION mby_admin.api_reserve_admin_refresh(p_handle_hash text, p_expected_version bigint) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.api_reserve_admin_refresh(p_handle_hash text, p_expected_version bigint) OWNER TO mby_admin_owner;

--

-- Name: api_reserve_mfa_enrollment(uuid, uuid); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.api_reserve_mfa_enrollment(p_admin_user_id uuid, p_auth_session_id uuid) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE
    v_session mby_admin.admin_mfa_sessions%ROWTYPE;
    v_now timestamptz;
BEGIN

    IF p_admin_user_id IS NULL
       OR p_auth_session_id IS NULL
    THEN
        RETURN 'denied';
    END IF;

    -- Lock administrator first.

    PERFORM 1
    FROM mby_admin.admin_users
    WHERE id = p_admin_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN 'denied';
    END IF;

    -- Require initial enrollment eligibility.

    IF mby_admin.get_identity_eligibility(
        p_admin_user_id
    ) IS DISTINCT FROM 'pending_mfa' THEN

        RETURN 'denied';

    END IF;

    -- Require the exact intermediate session.

    SELECT *
    INTO v_session
    FROM mby_admin.admin_mfa_sessions
    WHERE admin_user_id = p_admin_user_id
      AND auth_session_id = p_auth_session_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN 'denied';
    END IF;

    v_now := clock_timestamp();

    IF v_session.purpose <> 'initial_enrollment'
       OR v_session.revoked_at IS NOT NULL
       OR v_session.completed_at IS NOT NULL
       OR v_session.attempt_count <> 0
    THEN
        RETURN 'denied';
    END IF;

    IF v_session.expires_at <= v_now THEN
        RETURN 'expired';
    END IF;

    IF NOT mby_admin.verify_native_auth_session(
        p_admin_user_id,
        p_auth_session_id,
        'aal1'
    ) THEN
        RETURN 'denied';
    END IF;

    -- Enrollment requires a consumed authorization
    -- bound to this exact intermediate session.

    IF NOT EXISTS (
        SELECT 1
        FROM mby_admin.admin_mfa_enrollment_authorizations a
        WHERE a.admin_user_id = p_admin_user_id
          AND a.consumed_by_session_id = v_session.id
          AND a.consumed_at IS NOT NULL
          AND a.revoked_at IS NULL
    ) THEN
        RETURN 'denied';
    END IF;

    -- Do not issue a second native factor.

    IF v_session.enrollment_reserved_at IS NOT NULL THEN
        RETURN 'already_reserved';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM mby_admin.admin_mfa_approved_factors
        WHERE admin_user_id = p_admin_user_id
          AND approval_status IN (
              'pending',
              'approved'
          )
    ) THEN
        RETURN 'denied';
    END IF;

    v_now := clock_timestamp();

    IF v_session.expires_at <= v_now THEN
        RETURN 'expired';
    END IF;

    IF mby_admin.has_native_mfa_factor(
        p_admin_user_id
    ) THEN

        PERFORM mby_admin.write_audit_event(
            p_admin_user_id,
            'mfa.enrollment.recovery_required',
            'denied',
            'admin_user',
            p_admin_user_id,
            'native_factor_exists'
        );

        RETURN 'denied';

    END IF;

    v_now := clock_timestamp();

    IF v_session.expires_at <= v_now THEN
        RETURN 'expired';
    END IF;

    UPDATE mby_admin.admin_mfa_sessions
    SET enrollment_reserved_at = v_now
    WHERE id = v_session.id
      AND enrollment_reserved_at IS NULL;

    IF NOT FOUND THEN
        RETURN 'already_reserved';
    END IF;

    PERFORM mby_admin.write_audit_event(
        p_admin_user_id,
        'mfa.enrollment.reserved',
        'success',
        'mfa_session',
        v_session.id,
        NULL
    );

    RETURN 'allowed';

END;
$$;


REVOKE ALL ON FUNCTION mby_admin.api_reserve_mfa_enrollment(p_admin_user_id uuid, p_auth_session_id uuid) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.api_reserve_mfa_enrollment(p_admin_user_id uuid, p_auth_session_id uuid) OWNER TO mby_admin_owner;

--

-- Name: api_reserve_mfa_verification(uuid, uuid); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.api_reserve_mfa_verification(p_admin_user_id uuid, p_auth_session_id uuid) RETURNS TABLE(result_code text, operation_id uuid, expected_factor_id uuid)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE
    v_session mby_admin.admin_mfa_sessions%ROWTYPE;
    v_open mby_admin.admin_mfa_verification_attempts%ROWTYPE;
    v_factor_id uuid;
    v_operation_id uuid;
    v_result text;
    v_now timestamptz;
    v_expires_at timestamptz;
    v_attempt_number integer;
BEGIN

    IF p_admin_user_id IS NULL
       OR p_auth_session_id IS NULL
    THEN
        RETURN QUERY
        SELECT 'denied'::text, NULL::uuid, NULL::uuid;
        RETURN;
    END IF;

    -- Consistent locking order:
    -- administrator, session, verification operation.

    PERFORM 1
    FROM mby_admin.admin_users
    WHERE id = p_admin_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN QUERY
        SELECT 'denied'::text, NULL::uuid, NULL::uuid;
        RETURN;
    END IF;

    SELECT *
    INTO v_session
    FROM mby_admin.admin_mfa_sessions
    WHERE admin_user_id = p_admin_user_id
      AND auth_session_id = p_auth_session_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN QUERY
        SELECT 'denied'::text, NULL::uuid, NULL::uuid;
        RETURN;
    END IF;

    v_now := clock_timestamp();

    IF v_session.revocation_reason = 'attempt_limit' THEN
        RETURN QUERY
        SELECT 'rate_limited'::text, NULL::uuid, NULL::uuid;
        RETURN;
    END IF;

    IF v_session.revoked_at IS NOT NULL
       OR v_session.completed_at IS NOT NULL
    THEN
        RETURN QUERY
        SELECT 'denied'::text, NULL::uuid, NULL::uuid;
        RETURN;
    END IF;

    IF v_session.expires_at <= v_now THEN

        UPDATE mby_admin.admin_mfa_verification_attempts
        SET status = 'cancelled',
            finished_at = v_now
        WHERE mfa_session_id = v_session.id
          AND status IN ('reserved', 'challenge_bound');

        PERFORM mby_admin.revoke_mfa_session(
            p_admin_user_id,
            p_auth_session_id,
            'expired'
        );

        RETURN QUERY
        SELECT 'expired'::text, NULL::uuid, NULL::uuid;
        RETURN;

    END IF;

    IF NOT mby_admin.verify_native_auth_session(
        p_admin_user_id,
        p_auth_session_id,
        'aal1'
    ) THEN
        RETURN QUERY
        SELECT 'denied'::text, NULL::uuid, NULL::uuid;
        RETURN;
    END IF;

    -- Check an existing verification operation.

    SELECT *
    INTO v_open
    FROM mby_admin.admin_mfa_verification_attempts
    WHERE mfa_session_id = v_session.id
      AND status IN ('reserved', 'challenge_bound')
    FOR UPDATE;

    IF FOUND THEN

        IF v_open.expires_at <= v_now THEN

            -- An abandoned operation may have reached Auth.
            -- Fail closed instead of silently retrying.

            UPDATE mby_admin.admin_mfa_verification_attempts
            SET status = 'cancelled',
                finished_at = v_now
            WHERE id = v_open.id;

            PERFORM mby_admin.revoke_mfa_session(
                p_admin_user_id,
                p_auth_session_id,
                'security_policy'
            );

            RETURN QUERY
            SELECT 'restart_required'::text,
                   NULL::uuid,
                   NULL::uuid;
            RETURN;

        END IF;

        RETURN QUERY
        SELECT 'busy'::text, NULL::uuid, NULL::uuid;
        RETURN;

    END IF;

    v_factor_id :=
        mby_admin.api_get_expected_mfa_factor(
            p_admin_user_id,
            p_auth_session_id
        );

    IF v_factor_id IS NULL THEN
        RETURN QUERY
        SELECT 'denied'::text, NULL::uuid, NULL::uuid;
        RETURN;
    END IF;

    -- Atomically consume one verification attempt.

    v_result :=
        mby_admin.consume_mfa_attempt(
            p_admin_user_id,
            p_auth_session_id
        );

    IF v_result IS DISTINCT FROM 'allowed' THEN
        RETURN QUERY
        SELECT v_result, NULL::uuid, NULL::uuid;
        RETURN;
    END IF;

    SELECT s.attempt_count
    INTO STRICT v_attempt_number
    FROM mby_admin.admin_mfa_sessions s
    WHERE s.id = v_session.id;

    v_now := clock_timestamp();

    v_expires_at := least(
        v_session.expires_at,
        v_now + interval '60 seconds'
    );

    IF v_expires_at <= v_now THEN

        PERFORM mby_admin.revoke_mfa_session(
            p_admin_user_id,
            p_auth_session_id,
            'expired'
        );

        RETURN QUERY
        SELECT 'expired'::text, NULL::uuid, NULL::uuid;
        RETURN;

    END IF;

    INSERT INTO mby_admin.admin_mfa_verification_attempts (
        mfa_session_id,
        factor_id,
        attempt_number,
        status,
        created_at,
        expires_at
    )
    VALUES (
        v_session.id,
        v_factor_id,
        v_attempt_number,
        'reserved',
        v_now,
        v_expires_at
    )
    RETURNING id INTO v_operation_id;

    PERFORM mby_admin.write_audit_event(
        p_admin_user_id,
        'mfa.verification.reserved',
        'success',
        'mfa_verification',
        v_operation_id,
        NULL
    );

    RETURN QUERY
    SELECT
        'allowed'::text,
        v_operation_id,
        v_factor_id;

END;
$$;


REVOKE ALL ON FUNCTION mby_admin.api_reserve_mfa_verification(p_admin_user_id uuid, p_auth_session_id uuid) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.api_reserve_mfa_verification(p_admin_user_id uuid, p_auth_session_id uuid) OWNER TO mby_admin_owner;

--

-- Name: api_revoke_admin_session(uuid, uuid, text); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.api_revoke_admin_session(p_admin_user_id uuid, p_auth_session_id uuid, p_reason text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$

DECLARE

    v_session_id uuid;
    v_revoked_at timestamptz;

BEGIN

    IF p_admin_user_id IS NULL
       OR p_auth_session_id IS NULL
       OR p_reason IS NULL
       OR p_reason NOT IN (
           'logout',
           'expired',
           'idle_timeout',
           'auth_session_invalid',
           'security_policy'
       )
    THEN
        RETURN false;
    END IF;

    PERFORM 1
    FROM mby_admin.admin_users
    WHERE id = p_admin_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    SELECT
        id,
        revoked_at
    INTO
        v_session_id,
        v_revoked_at
    FROM mby_admin.admin_sessions
    WHERE admin_user_id = p_admin_user_id
      AND auth_session_id = p_auth_session_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    -- Revocation is idempotent.

    IF v_revoked_at IS NOT NULL THEN
        RETURN true;
    END IF;

    UPDATE mby_admin.admin_sessions

    SET
        revoked_at = clock_timestamp(),
        revocation_reason = p_reason

    WHERE id = v_session_id
      AND revoked_at IS NULL;

    PERFORM mby_admin.write_audit_event(
        p_admin_user_id,
        'admin.session.revoked',
        'success',
        'admin_session',
        v_session_id,
        p_reason
    );

    RETURN true;

END;

$$;


REVOKE ALL ON FUNCTION mby_admin.api_revoke_admin_session(p_admin_user_id uuid, p_auth_session_id uuid, p_reason text) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.api_revoke_admin_session(p_admin_user_id uuid, p_auth_session_id uuid, p_reason text) OWNER TO mby_admin_owner;

--

-- Name: api_revoke_admin_session_by_handle(text); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.api_revoke_admin_session_by_handle(p_handle_hash text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$

DECLARE

    v_admin_id uuid;
    v_auth_session_id uuid;

BEGIN

    IF p_handle_hash IS NULL
       OR p_handle_hash !~ '^[0-9a-f]{64}$'
    THEN
        RETURN false;
    END IF;

    -- Resolve the administrator without exposing metadata.

    SELECT s.admin_user_id
    INTO v_admin_id

    FROM mby_admin.admin_sessions s

    WHERE s.credential_handle_hash = p_handle_hash
      AND s.revoked_at IS NULL;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    -- Lock administrator first.
    --
    -- Do not require an active administrator:
    -- disabled accounts must also be revocable.

    PERFORM 1

    FROM mby_admin.admin_users u

    WHERE u.id = v_admin_id

    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    -- Lock and re-resolve the exact session.
    --
    -- This also serializes the operation against
    -- credential rotation and refresh reservation.

    SELECT s.auth_session_id
    INTO v_auth_session_id

    FROM mby_admin.admin_sessions s

    WHERE s.admin_user_id = v_admin_id
      AND s.credential_handle_hash = p_handle_hash
      AND s.revoked_at IS NULL

    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    -- The existing API handles audit logging.
    -- The existing trigger removes all credential data.
    --
    -- This operation does not require a valid JWT,
    -- unexpired native session or recent MFA.

    RETURN mby_admin.api_revoke_admin_session(
        v_admin_id,
        v_auth_session_id,
        'logout'
    );

END;

$_$;


REVOKE ALL ON FUNCTION mby_admin.api_revoke_admin_session_by_handle(p_handle_hash text) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.api_revoke_admin_session_by_handle(p_handle_hash text) OWNER TO mby_admin_owner;

--

-- Name: api_save_admin_infrastructure_charge(uuid, uuid, uuid, timestamp with time zone, text, text, text, text, numeric, text, text, date, date, text); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.api_save_admin_infrastructure_charge(p_admin_id uuid, p_auth_session_id uuid, p_service_id uuid, p_expected_updated_at timestamp with time zone, p_name text, p_category text, p_provider text, p_environment text, p_amount numeric, p_frequency text, p_nature text, p_started_on date, p_renewal_on date, p_notes text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    SET "TimeZone" TO 'UTC'
    AS $$
DECLARE

    v_service
        mby_admin.admin_infrastructure_services%ROWTYPE;

    v_cost
        mby_admin.admin_infrastructure_costs%ROWTYPE;

    v_id uuid;
    v_now timestamptz;
    v_action text;
    v_audit_id uuid;
    v_cost_changed boolean;

BEGIN

    PERFORM mby_admin.assert_infrastructure_access(
        p_admin_id,
        p_auth_session_id,
        true
    );

    IF p_name IS NULL
       OR char_length(btrim(p_name)) NOT BETWEEN 1 AND 150
       OR p_category IS NULL
       OR p_environment IS NULL
       OR p_frequency IS NULL
       OR p_nature IS NULL
       OR p_amount IS NULL
       OR p_amount NOT BETWEEN 0 AND 100000000
       OR p_amount <> round(p_amount, 2)
       OR p_started_on IS NULL
       OR NOT isfinite(p_started_on)
       OR p_started_on > current_date
       OR (
           p_renewal_on IS NOT NULL
           AND (
               NOT isfinite(p_renewal_on)
               OR p_frequency = 'one_time'
               OR p_renewal_on < p_started_on
           )
       )
    THEN
        RAISE EXCEPTION 'Invalid charge input'
            USING ERRCODE = '22023';
    END IF;

    IF p_category NOT IN (
        'database',
        'hosting',
        'domain',
        'software',
        'artificial_intelligence',
        'security',
        'insurance',
        'accounting',
        'legal',
        'marketing',
        'hardware',
        'other'
    ) OR p_environment NOT IN (
        'test',
        'preview',
        'production',
        'shared',
        'not_applicable'
    ) OR p_frequency NOT IN (
        'monthly',
        'annual',
        'one_time'
    ) OR p_nature NOT IN (
        'fixed',
        'variable'
    ) THEN
        RAISE EXCEPTION 'Invalid charge classification'
            USING ERRCODE = '22023';
    END IF;

    IF char_length(COALESCE(p_provider, '')) > 150
       OR char_length(COALESCE(p_notes, '')) > 1000
    THEN
        RAISE EXCEPTION 'Invalid optional input'
            USING ERRCODE = '22023';
    END IF;

    IF p_service_id IS NULL THEN

        IF p_expected_updated_at IS NOT NULL THEN
            RAISE EXCEPTION 'Invalid create request'
                USING ERRCODE = '22023';
        END IF;

        PERFORM mby_admin.assert_infrastructure_access(
            p_admin_id,
            p_auth_session_id,
            true
        );

        v_now := clock_timestamp();

        INSERT INTO
            mby_admin.admin_infrastructure_services (

                name,
                category,
                provider,
                environment,
                subscription_status,
                started_on,
                notes,
                created_at,
                updated_at

            )
        VALUES (

            btrim(p_name),
            p_category,
            NULLIF(btrim(p_provider), ''),
            p_environment,
            'active',
            p_started_on,
            NULLIF(btrim(p_notes), ''),
            v_now,
            v_now

        )
        RETURNING id INTO v_id;

        v_action := 'budget.charge_created';
        v_cost_changed := true;

    ELSE

        SELECT *
        INTO v_service
        FROM mby_admin.admin_infrastructure_services
        WHERE id = p_service_id
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Charge not found'
                USING ERRCODE = '22023';
        END IF;

        IF p_expected_updated_at IS NULL
           OR v_service.updated_at
              IS DISTINCT FROM p_expected_updated_at
        THEN
            RAISE EXCEPTION 'Stale charge version'
                USING ERRCODE = '40001';
        END IF;

        IF v_service.subscription_status = 'completed' THEN
            RAISE EXCEPTION 'Completed charge is immutable'
                USING ERRCODE = '22023';
        END IF;

        SELECT *
        INTO v_cost
        FROM mby_admin.admin_infrastructure_costs
        WHERE service_id = p_service_id
          AND effective_until IS NULL
        FOR UPDATE;

        IF v_cost.billing_frequency = 'one_time'
           AND EXISTS (
               SELECT 1
               FROM
                   mby_admin.admin_infrastructure_expenses e
               WHERE e.service_id = p_service_id
           )
        THEN
            RAISE EXCEPTION 'Paid one-time charge is immutable'
                USING ERRCODE = '22023';
        END IF;

        PERFORM mby_admin.assert_infrastructure_access(
            p_admin_id,
            p_auth_session_id,
            true
        );

        v_now := greatest(
            clock_timestamp(),
            v_service.updated_at + interval '1 microsecond',
            COALESCE(
                v_cost.effective_from + interval '1 microsecond',
                clock_timestamp()
            )
        );

        v_id := p_service_id;

        v_cost_changed := (
            v_cost.id IS NULL
            OR v_cost.amount IS DISTINCT FROM p_amount
            OR v_cost.billing_frequency
                IS DISTINCT FROM p_frequency
            OR v_cost.cost_nature
                IS DISTINCT FROM p_nature
            OR v_cost.renewal_on
                IS DISTINCT FROM p_renewal_on
        );

        -- ADM-14-DEF-001: Pricing API separation
        -- Existing pricing must be changed through pricing API.

        IF v_cost.id IS NOT NULL AND v_cost_changed THEN
            RAISE EXCEPTION
                'Existing pricing must be updated through pricing API'
                USING ERRCODE = '22023';
        END IF;

        UPDATE mby_admin.admin_infrastructure_services

        SET

            name = btrim(p_name),
            category = p_category,
            provider = NULLIF(btrim(p_provider), ''),
            environment = p_environment,
            started_on = p_started_on,
            notes = NULLIF(btrim(p_notes), ''),
            updated_at = v_now

        WHERE id = v_id;

        v_action := 'budget.charge_updated';

    END IF;

    -- Create a new immutable financial version only
    -- when financial conditions actually change.

    IF v_cost_changed THEN

        UPDATE mby_admin.admin_infrastructure_costs

        SET effective_until = v_now

        WHERE service_id = v_id
          AND effective_until IS NULL;

        INSERT INTO mby_admin.admin_infrastructure_costs (

            service_id,
            amount,
            currency,
            billing_frequency,
            cost_nature,
            effective_from,
            renewal_on,
            source_type,
            created_by

        )
        VALUES (

            v_id,
            p_amount,
            'CAD',
            p_frequency,
            p_nature,
            v_now,
            p_renewal_on,
            'manual',
            p_admin_id

        );

    END IF;

    PERFORM mby_admin.assert_infrastructure_access(
        p_admin_id,
        p_auth_session_id,
        true
    );

    v_audit_id := mby_admin.write_audit_event(

        p_admin_id,
        v_action,
        'success',
        'infrastructure_service',
        v_id,
        CASE
            WHEN v_cost_changed THEN 'cost_version_saved'
            ELSE 'service_metadata_updated'
        END

    );

    RETURN jsonb_build_object(

        'environment', 'production',
        'ok', true,
        'serviceId', v_id,
        'updatedAt', v_now,
        'costVersionCreated', v_cost_changed,
        'auditId', v_audit_id

    );

END;
$$;


REVOKE ALL ON FUNCTION mby_admin.api_save_admin_infrastructure_charge(p_admin_id uuid, p_auth_session_id uuid, p_service_id uuid, p_expected_updated_at timestamp with time zone, p_name text, p_category text, p_provider text, p_environment text, p_amount numeric, p_frequency text, p_nature text, p_started_on date, p_renewal_on date, p_notes text) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.api_save_admin_infrastructure_charge(p_admin_id uuid, p_auth_session_id uuid, p_service_id uuid, p_expected_updated_at timestamp with time zone, p_name text, p_category text, p_provider text, p_environment text, p_amount numeric, p_frequency text, p_nature text, p_started_on date, p_renewal_on date, p_notes text) OWNER TO mby_admin_owner;

--

-- Name: api_search_admin_retention(uuid, uuid, text, integer, integer, text); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.api_search_admin_retention(p_admin_user_id uuid, p_auth_session_id uuid, p_filter text, p_limit integer, p_offset integer, p_search text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    SET "TimeZone" TO 'UTC'
    AS $$
DECLARE
 v_search text;
 v_base jsonb;
 v_page jsonb;
 v_item jsonb;
 v_items jsonb := '[]'::jsonb;
 v_name text;
 v_total integer;
 v_found integer := 0;
 v_scan integer := 0;
BEGIN
 IF mby_admin.api_authorize_admin_session(p_admin_user_id,p_auth_session_id,'retention.read') IS DISTINCT FROM true THEN
   RAISE EXCEPTION 'Access denied' USING ERRCODE='42501';
 END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint c
   WHERE c.conrelid='mby_private.recommendation_submissions'::regclass
   AND c.conname='recommendation_submissions_production_only_check' AND c.contype='c' AND c.convalidated
   AND lower(regexp_replace(pg_get_expr(c.conbin,c.conrelid),'[[:space:]()]','','g'))='is_testisfalse') THEN
   RAISE EXCEPTION 'Production isolation unavailable' USING ERRCODE='42501';
 END IF;
 IF p_filter IS NULL OR p_filter NOT IN ('all','scheduled','due_soon','purge_eligible','legal_hold','publication_protected','review_due','review_overdue')
 OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100
 OR p_offset IS NULL OR p_offset NOT BETWEEN 0 AND 100000
 OR p_search IS NULL OR char_length(p_search)>240 THEN
   RAISE EXCEPTION 'Invalid retention search input' USING ERRCODE='22023';
 END IF;
 v_search := lower(btrim(p_search));
 IF v_search = '' THEN
   v_base := mby_admin.api_get_admin_retention(p_admin_user_id,p_auth_session_id,p_filter,p_limit,p_offset);
   v_total := (v_base->>'totalMatches')::integer;
   v_page := v_base;
 ELSE
   v_base := mby_admin.api_get_admin_retention(p_admin_user_id,p_auth_session_id,p_filter,100,0);
   v_total := (v_base->>'totalMatches')::integer;
   v_page := v_base;
   -- The original API accepts offsets only through 100000. Fail explicitly
   -- rather than returning an incomplete search when that boundary is exceeded.
   IF v_total > 100100 THEN
     RAISE EXCEPTION 'Retention search capacity exceeded' USING ERRCODE='54000';
   END IF;
 END IF;
 IF v_total IS NULL OR v_total<0 OR v_base->>'environment' IS DISTINCT FROM 'production' THEN
   RAISE EXCEPTION 'Invalid original retention response';
 END IF;
 LOOP
   IF jsonb_typeof(v_page->'items') IS DISTINCT FROM 'array'
      OR (v_page->>'totalMatches')::integer IS DISTINCT FROM v_total
      OR v_page->>'environment' IS DISTINCT FROM 'production'
      OR (v_page->>'offset')::integer IS DISTINCT FROM (CASE WHEN v_search='' THEN p_offset ELSE v_scan END)
      OR (v_page->>'limit')::integer IS DISTINCT FROM (CASE WHEN v_search='' THEN p_limit ELSE 100 END)
      OR jsonb_array_length(v_page->'items') <> (CASE WHEN v_search='' THEN least(p_limit,greatest(0,v_total-p_offset)) ELSE least(100,greatest(0,v_total-v_scan)) END) THEN
     RAISE EXCEPTION 'Invalid retention page';
   END IF;
   FOR v_item IN SELECT e.value FROM jsonb_array_elements(v_page->'items') WITH ORDINALITY AS e(value,ord) ORDER BY e.ord LOOP
     SELECT s.author_full_name INTO STRICT v_name
     FROM mby_private.recommendation_submissions s
     WHERE s.id=(v_item->>'id')::uuid AND s.is_test IS FALSE;
     IF v_name IS NULL OR char_length(btrim(v_name)) NOT BETWEEN 2 AND 120 THEN
       RAISE EXCEPTION 'Invalid record name';
     END IF;
     IF v_search='' OR strpos(lower(v_name),v_search)>0 OR strpos(lower(v_item->>'id'),v_search)>0 THEN
       IF v_search='' OR (v_found>=p_offset AND v_found<p_offset+p_limit) THEN
         v_items := v_items || jsonb_build_array(v_item || jsonb_build_object('authorName',v_name));
       END IF;
       v_found := v_found+1;
     END IF;
   END LOOP;
   EXIT WHEN v_search='' OR v_scan+100>=v_total;
   v_scan := v_scan+100;
   v_page := mby_admin.api_get_admin_retention(p_admin_user_id,p_auth_session_id,p_filter,100,v_scan);
 END LOOP;
 IF mby_admin.api_authorize_admin_session(p_admin_user_id,p_auth_session_id,'retention.read') IS DISTINCT FROM true THEN
   RAISE EXCEPTION 'Access denied' USING ERRCODE='42501';
 END IF;
 RETURN v_base || jsonb_build_object('items',v_items,'totalMatches',CASE WHEN v_search='' THEN v_total ELSE v_found END,'limit',p_limit,'offset',p_offset);
END;
$$;


REVOKE ALL ON FUNCTION mby_admin.api_search_admin_retention(p_admin_user_id uuid, p_auth_session_id uuid, p_filter text, p_limit integer, p_offset integer, p_search text) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.api_search_admin_retention(p_admin_user_id uuid, p_auth_session_id uuid, p_filter text, p_limit integer, p_offset integer, p_search text) OWNER TO mby_admin_owner;

--

-- Name: api_set_admin_infrastructure_status(uuid, uuid, uuid, timestamp with time zone, text); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.api_set_admin_infrastructure_status(p_admin_id uuid, p_auth_session_id uuid, p_service_id uuid, p_expected_updated_at timestamp with time zone, p_status text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    SET "TimeZone" TO 'UTC'
    AS $$
DECLARE

    v_service
        mby_admin.admin_infrastructure_services%ROWTYPE;

    v_now timestamptz;
    v_audit_id uuid;

BEGIN

    PERFORM mby_admin.assert_infrastructure_access(
        p_admin_id,
        p_auth_session_id,
        true
    );

    IF p_status IS NULL
       OR p_status NOT IN ('active', 'inactive')
    THEN
        RAISE EXCEPTION 'Invalid target status'
            USING ERRCODE = '22023';
    END IF;

    SELECT *
    INTO v_service
    FROM mby_admin.admin_infrastructure_services
    WHERE id = p_service_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Charge not found'
            USING ERRCODE = '22023';
    END IF;

    IF p_expected_updated_at IS NULL
       OR v_service.updated_at
          IS DISTINCT FROM p_expected_updated_at
    THEN
        RAISE EXCEPTION 'Stale charge version'
            USING ERRCODE = '40001';
    END IF;

    IF v_service.subscription_status = 'completed'
       OR v_service.subscription_status = p_status
    THEN
        RAISE EXCEPTION 'Invalid status transition'
            USING ERRCODE = '22023';
    END IF;

    IF p_status = 'active'
       AND NOT EXISTS (
           SELECT 1
           FROM mby_admin.admin_infrastructure_costs
           WHERE service_id = p_service_id
             AND effective_until IS NULL
             AND amount IS NOT NULL
       )
    THEN
        RAISE EXCEPTION 'Financial conditions required'
            USING ERRCODE = '22023';
    END IF;

    PERFORM mby_admin.assert_infrastructure_access(
        p_admin_id,
        p_auth_session_id,
        true
    );

    v_now := greatest(
        clock_timestamp(),
        v_service.updated_at + interval '1 microsecond'
    );

    UPDATE mby_admin.admin_infrastructure_services

    SET

        subscription_status = p_status,
        updated_at = v_now

    WHERE id = p_service_id;

    v_audit_id := mby_admin.write_audit_event(

        p_admin_id,

        CASE
            WHEN p_status = 'active'
                THEN 'budget.charge_activated'
            ELSE 'budget.charge_deactivated'
        END,

        'success',
        'infrastructure_service',
        p_service_id,
        p_status

    );

    RETURN jsonb_build_object(

        'environment', 'production',
        'ok', true,
        'serviceId', p_service_id,
        'previousStatus', v_service.subscription_status,
        'status', p_status,
        'updatedAt', v_now,
        'auditId', v_audit_id

    );

END;
$$;


REVOKE ALL ON FUNCTION mby_admin.api_set_admin_infrastructure_status(p_admin_id uuid, p_auth_session_id uuid, p_service_id uuid, p_expected_updated_at timestamp with time zone, p_status text) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.api_set_admin_infrastructure_status(p_admin_id uuid, p_auth_session_id uuid, p_service_id uuid, p_expected_updated_at timestamp with time zone, p_status text) OWNER TO mby_admin_owner;

--

-- Name: api_store_admin_credentials(uuid, uuid, text, text); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.api_store_admin_credentials(p_admin_user_id uuid, p_auth_session_id uuid, p_handle_hash text, p_ciphertext text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$

DECLARE

    v_session_id uuid;
    v_now timestamptz;

BEGIN

    IF p_admin_user_id IS NULL
       OR p_auth_session_id IS NULL
       OR p_handle_hash IS NULL
       OR p_handle_hash !~ '^[0-9a-f]{64}$'
       OR p_ciphertext IS NULL
       OR octet_length(p_ciphertext)
          NOT BETWEEN 45 AND 65536
       OR p_ciphertext !~
          '^v1[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]+$'
    THEN
        RETURN false;
    END IF;

    -- Administrator lock first.

    PERFORM 1
    FROM mby_admin.admin_users
    WHERE id = p_admin_user_id
      AND is_active
      AND disabled_at IS NULL
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    -- Session lock second.

    SELECT s.id
    INTO v_session_id
    FROM mby_admin.admin_sessions s
    WHERE s.admin_user_id = p_admin_user_id
      AND s.auth_session_id = p_auth_session_id
      AND s.revoked_at IS NULL
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    IF NOT mby_admin.credential_session_is_live(
        p_admin_user_id,
        p_auth_session_id
    ) THEN
        RETURN false;
    END IF;

    v_now := clock_timestamp();

    UPDATE mby_admin.admin_sessions

    SET
        credential_handle_hash = p_handle_hash,
        credential_ciphertext = p_ciphertext,
        credential_version = 1

    WHERE id = v_session_id
      AND revoked_at IS NULL

      AND credential_handle_hash IS NULL
      AND credential_ciphertext IS NULL
      AND credential_version IS NULL

      AND credential_refresh_id IS NULL
      AND credential_refresh_started_at IS NULL

      AND expires_at > v_now
      AND last_activity_at >
          v_now - interval '15 minutes'

      -- Initial persistence must immediately follow
      -- a recently completed regular MFA operation.

      AND EXISTS (

          SELECT 1

          FROM mby_admin.admin_mfa_sessions m

          JOIN mby_admin.admin_mfa_verification_attempts v
            ON v.mfa_session_id = m.id

          WHERE m.admin_user_id = p_admin_user_id
            AND m.auth_session_id = p_auth_session_id
            AND m.purpose = 'authentication'
            AND m.completed_at IS NOT NULL
            AND m.revoked_at IS NULL

            AND v.status = 'succeeded'
            AND v.attempt_number = m.attempt_count
            AND v.finished_at <= v_now
            AND v.finished_at >
                v_now - interval '60 seconds'

      );

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    PERFORM mby_admin.write_audit_event(
        p_admin_user_id,
        'admin.credentials.initialized',
        'success',
        'admin_session',
        v_session_id,
        NULL
    );

    RETURN true;

END;

$_$;


REVOKE ALL ON FUNCTION mby_admin.api_store_admin_credentials(p_admin_user_id uuid, p_auth_session_id uuid, p_handle_hash text, p_ciphertext text) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.api_store_admin_credentials(p_admin_user_id uuid, p_auth_session_id uuid, p_handle_hash text, p_ciphertext text) OWNER TO mby_admin_owner;

--

-- Name: api_touch_admin_session(uuid, uuid); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.api_touch_admin_session(p_admin_user_id uuid, p_auth_session_id uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$

DECLARE

    v_now timestamptz;

BEGIN

    IF p_admin_user_id IS NULL
       OR p_auth_session_id IS NULL
    THEN
        RETURN false;
    END IF;

    PERFORM 1
    FROM mby_admin.admin_users
    WHERE id = p_admin_user_id
      AND is_active
      AND disabled_at IS NULL
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    IF NOT mby_admin.is_session_valid(
        p_admin_user_id,
        p_auth_session_id
    ) THEN
        RETURN false;
    END IF;

    v_now := clock_timestamp();

    UPDATE mby_admin.admin_sessions
    SET last_activity_at = v_now

    WHERE admin_user_id = p_admin_user_id
      AND auth_session_id = p_auth_session_id
      AND revoked_at IS NULL

      AND expires_at > v_now
      AND last_activity_at <= v_now
      AND last_activity_at >
          v_now - interval '15 minutes';

    RETURN FOUND;

END;

$$;


REVOKE ALL ON FUNCTION mby_admin.api_touch_admin_session(p_admin_user_id uuid, p_auth_session_id uuid) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.api_touch_admin_session(p_admin_user_id uuid, p_auth_session_id uuid) OWNER TO mby_admin_owner;

--

-- Name: api_update_admin_infrastructure_pricing(uuid, uuid, uuid, timestamp with time zone, numeric, text, text, date, text, text); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.api_update_admin_infrastructure_pricing(p_admin_id uuid, p_auth_session_id uuid, p_service_id uuid, p_expected_updated_at timestamp with time zone, p_amount numeric, p_frequency text, p_nature text, p_renewal_on date, p_reason text, p_comment text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    SET "TimeZone" TO 'UTC'
    AS $$
DECLARE

    v_service
        mby_admin.admin_infrastructure_services%ROWTYPE;

    v_cost
        mby_admin.admin_infrastructure_costs%ROWTYPE;

    v_now timestamptz;

    v_new_cost_id uuid;

    v_audit_id uuid;

    v_comment text;

    v_previous_annual numeric;

    v_new_annual numeric;

    v_annual_delta numeric;

    v_monthly_delta numeric;

BEGIN

    -- --------------------------------------------------------
    -- Authorization
    -- --------------------------------------------------------

    PERFORM mby_admin.assert_infrastructure_access(
        p_admin_id,
        p_auth_session_id,
        true
    );

    -- --------------------------------------------------------
    -- Validate financial inputs
    -- --------------------------------------------------------

    IF p_service_id IS NULL
       OR p_expected_updated_at IS NULL
       OR NOT isfinite(p_expected_updated_at)
       OR p_amount IS NULL
       OR p_amount NOT BETWEEN 0 AND 100000000
       OR p_amount <> round(p_amount, 2)
       OR p_frequency IS NULL
       OR p_frequency NOT IN (
           'monthly',
           'annual',
           'one_time'
       )
       OR p_nature IS NULL
       OR p_nature NOT IN (
           'fixed',
           'variable'
       )
       OR p_reason IS NULL
       OR p_reason NOT IN (
           'discount',
           'upgrade',
           'downgrade',
           'provider_increase',
           'promotion_ended',
           'correction',
           'other'
       )
       OR char_length(
           COALESCE(p_comment, '')
       ) > 1000
    THEN
        RAISE EXCEPTION 'Invalid pricing request'
            USING ERRCODE = '22023';
    END IF;

    v_comment := NULLIF(
        btrim(p_comment),
        ''
    );

    IF p_reason = 'other'
       AND (
           v_comment IS NULL
           OR char_length(v_comment) < 10
       )
    THEN
        RAISE EXCEPTION 'Change explanation required'
            USING ERRCODE = '22023';
    END IF;

    IF p_renewal_on IS NOT NULL
       AND (
           NOT isfinite(p_renewal_on)
           OR p_frequency = 'one_time'
       )
    THEN
        RAISE EXCEPTION 'Invalid renewal date'
            USING ERRCODE = '22023';
    END IF;

    -- --------------------------------------------------------
    -- Lock service and validate concurrency
    -- --------------------------------------------------------

    SELECT *
    INTO v_service

    FROM mby_admin.admin_infrastructure_services

    WHERE id = p_service_id

    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Charge not found'
            USING ERRCODE = '22023';
    END IF;

    IF v_service.updated_at
       IS DISTINCT FROM p_expected_updated_at
    THEN
        RAISE EXCEPTION 'Stale charge version'
            USING ERRCODE = '40001';
    END IF;

    IF v_service.subscription_status = 'completed' THEN
        RAISE EXCEPTION 'Completed charge is immutable'
            USING ERRCODE = '22023';
    END IF;

    IF p_renewal_on IS NOT NULL
       AND v_service.started_on IS NOT NULL
       AND p_renewal_on < v_service.started_on
    THEN
        RAISE EXCEPTION 'Invalid renewal date'
            USING ERRCODE = '22023';
    END IF;

    -- --------------------------------------------------------
    -- Read current financial version
    -- --------------------------------------------------------

    SELECT *
    INTO v_cost

    FROM mby_admin.admin_infrastructure_costs

    WHERE service_id = p_service_id
      AND effective_until IS NULL

    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Current pricing unavailable'
            USING ERRCODE = '22023';
    END IF;

    IF v_cost.billing_frequency = 'one_time'
       AND EXISTS (
           SELECT 1
           FROM mby_admin.admin_infrastructure_expenses e
           WHERE e.service_id = p_service_id
       )
    THEN
        RAISE EXCEPTION 'Paid one-time charge is immutable'
            USING ERRCODE = '22023';
    END IF;

    -- Prevent converting an already paid recurring service
    -- into a one-time charge.

    IF p_frequency = 'one_time'
       AND v_cost.billing_frequency <> 'one_time'
       AND EXISTS (
           SELECT 1
           FROM mby_admin.admin_infrastructure_expenses e
           WHERE e.service_id = p_service_id
       )
    THEN
        RAISE EXCEPTION 'Incompatible frequency transition'
            USING ERRCODE = '22023';
    END IF;

    IF v_cost.amount IS NOT DISTINCT FROM p_amount
       AND v_cost.billing_frequency = p_frequency
       AND v_cost.cost_nature = p_nature
       AND v_cost.renewal_on
           IS NOT DISTINCT FROM p_renewal_on
    THEN
        RAISE EXCEPTION 'No pricing change detected'
            USING ERRCODE = '22023';
    END IF;

    -- --------------------------------------------------------
    -- Calculate recurring budget impact
    -- --------------------------------------------------------

    v_previous_annual := CASE

        WHEN v_cost.billing_frequency = 'monthly'
            THEN v_cost.amount * 12

        WHEN v_cost.billing_frequency = 'annual'
            THEN v_cost.amount

        ELSE 0

    END;

    v_new_annual := CASE

        WHEN p_frequency = 'monthly'
            THEN p_amount * 12

        WHEN p_frequency = 'annual'
            THEN p_amount

        ELSE 0

    END;

    IF v_service.subscription_status = 'active' THEN

        v_annual_delta :=
            v_new_annual - v_previous_annual;

        v_monthly_delta :=
            round(v_annual_delta / 12, 2);

    ELSE

        v_annual_delta := 0;
        v_monthly_delta := 0;

    END IF;

    -- Unknown previous prices remain unknown.
    -- A NULL delta is not interpreted as zero.

    -- --------------------------------------------------------
    -- Revalidate authorization before mutation
    -- --------------------------------------------------------

    PERFORM mby_admin.assert_infrastructure_access(
        p_admin_id,
        p_auth_session_id,
        true
    );

    v_now := greatest(

        clock_timestamp(),

        v_service.updated_at
            + interval '1 microsecond',

        v_cost.effective_from
            + interval '1 microsecond'

    );

    -- --------------------------------------------------------
    -- Close previous financial version
    -- --------------------------------------------------------

    UPDATE mby_admin.admin_infrastructure_costs

    SET effective_until = v_now

    WHERE id = v_cost.id
      AND effective_until IS NULL;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Stale pricing version'
            USING ERRCODE = '40001';
    END IF;

    -- --------------------------------------------------------
    -- Insert new financial version
    -- --------------------------------------------------------

    INSERT INTO
        mby_admin.admin_infrastructure_costs (

            service_id,

            amount,

            currency,

            billing_frequency,

            cost_nature,

            effective_from,

            renewal_on,

            source_type,

            created_by,

            change_reason,

            change_comment

        )
    VALUES (

        p_service_id,

        p_amount,

        'CAD',

        p_frequency,

        p_nature,

        v_now,

        p_renewal_on,

        'manual',

        p_admin_id,

        p_reason,

        v_comment

    )
    RETURNING id INTO v_new_cost_id;

    -- --------------------------------------------------------
    -- Update service version
    -- --------------------------------------------------------

    UPDATE mby_admin.admin_infrastructure_services

    SET updated_at = v_now

    WHERE id = p_service_id;

    -- --------------------------------------------------------
    -- Final authorization and audit
    -- --------------------------------------------------------

    PERFORM mby_admin.assert_infrastructure_access(
        p_admin_id,
        p_auth_session_id,
        true
    );

    v_audit_id := mby_admin.write_audit_event(

        p_admin_id,

        'budget.pricing_updated',

        'success',

        'infrastructure_service',

        p_service_id,

        p_reason

    );

    -- --------------------------------------------------------
    -- Controlled response
    -- --------------------------------------------------------

    RETURN jsonb_build_object(

        'environment', 'production',

        'ok', true,

        'serviceId', p_service_id,

        'previousCostId', v_cost.id,

        'newCostId', v_new_cost_id,

        'previousAmountCad', v_cost.amount,

        'newAmountCad', p_amount,

        'previousFrequency', v_cost.billing_frequency,

        'newFrequency', p_frequency,

        'previousNature', v_cost.cost_nature,

        'newNature', p_nature,

        'changeReason', p_reason,

        'annualRecurringDeltaCad', v_annual_delta,

        'normalizedMonthlyDeltaCad', v_monthly_delta,

        'updatedAt', v_now,

        'auditId', v_audit_id

    );

END;
$$;


REVOKE ALL ON FUNCTION mby_admin.api_update_admin_infrastructure_pricing(p_admin_id uuid, p_auth_session_id uuid, p_service_id uuid, p_expected_updated_at timestamp with time zone, p_amount numeric, p_frequency text, p_nature text, p_renewal_on date, p_reason text, p_comment text) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.api_update_admin_infrastructure_pricing(p_admin_id uuid, p_auth_session_id uuid, p_service_id uuid, p_expected_updated_at timestamp with time zone, p_amount numeric, p_frequency text, p_nature text, p_renewal_on date, p_reason text, p_comment text) OWNER TO mby_admin_owner;

--

-- Name: approve_mfa_factor(uuid, uuid); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.approve_mfa_factor(p_admin_user_id uuid, p_factor_id uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
BEGIN

    IF p_admin_user_id IS NULL
       OR p_factor_id IS NULL
    THEN
        RETURN false;
    END IF;

    PERFORM 1
    FROM mby_admin.admin_users
    WHERE id = p_admin_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    IF mby_admin.get_identity_eligibility(
        p_admin_user_id
    ) IS DISTINCT FROM 'pending_mfa' THEN

        RETURN false;

    END IF;

    -- Require successful verification through
    -- the administrative MFA orchestration flow.

    IF NOT EXISTS (

        SELECT 1

        FROM mby_admin.admin_mfa_approved_factors f

        JOIN mby_admin.admin_mfa_sessions s
          ON s.id = f.enrollment_session_id
         AND s.admin_user_id = f.admin_user_id

        JOIN mby_admin.admin_mfa_verification_attempts v
          ON v.mfa_session_id = s.id
         AND v.factor_id = f.factor_id

        WHERE f.admin_user_id = p_admin_user_id
          AND f.factor_id = p_factor_id
          AND f.approval_status = 'pending'

          AND s.purpose = 'initial_enrollment'
          AND s.completed_at IS NOT NULL
          AND s.revoked_at IS NULL

          AND v.status = 'succeeded'
          AND v.challenge_id IS NOT NULL
          AND v.finished_at IS NOT NULL

          AND v.attempt_number = s.attempt_count

    ) THEN

        RETURN false;

    END IF;

    -- Existing native factor and enrollment checks
    -- remain mandatory.

    RETURN mby_admin.approve_mfa_factor_internal(
        p_admin_user_id,
        p_factor_id
    );

END;
$$;


REVOKE ALL ON FUNCTION mby_admin.approve_mfa_factor(p_admin_user_id uuid, p_factor_id uuid) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.approve_mfa_factor(p_admin_user_id uuid, p_factor_id uuid) OWNER TO mby_admin_owner;

--

-- Name: approve_mfa_factor_internal(uuid, uuid); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.approve_mfa_factor_internal(p_admin_user_id uuid, p_factor_id uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE
    v_factor mby_admin.admin_mfa_approved_factors%ROWTYPE;
    v_session mby_admin.admin_mfa_sessions%ROWTYPE;
BEGIN

    IF p_admin_user_id IS NULL
       OR p_factor_id IS NULL
    THEN
        RAISE EXCEPTION
            'Invalid MFA factor approval input'
            USING ERRCODE = '22023';
    END IF;

    PERFORM 1
    FROM mby_admin.admin_users
    WHERE id = p_admin_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    IF mby_admin.get_identity_eligibility(
        p_admin_user_id
    ) IS DISTINCT FROM 'pending_mfa'
    THEN
        RETURN false;
    END IF;

    SELECT *
    INTO v_factor
    FROM mby_admin.admin_mfa_approved_factors
    WHERE factor_id = p_factor_id
      AND admin_user_id = p_admin_user_id
      AND approval_status = 'pending';

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    SELECT *
    INTO v_session
    FROM mby_admin.admin_mfa_sessions
    WHERE id = v_factor.enrollment_session_id
      AND admin_user_id = p_admin_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    IF v_session.purpose <> 'initial_enrollment'
       OR v_session.completed_at IS NULL
       OR v_session.revoked_at IS NOT NULL
       OR v_session.attempt_count NOT BETWEEN 1 AND 5
    THEN
        RETURN false;
    END IF;

    IF NOT EXISTS (

        SELECT 1
        FROM mby_admin.admin_mfa_enrollment_authorizations
        WHERE admin_user_id = p_admin_user_id
          AND consumed_by_session_id = v_session.id
          AND consumed_at IS NOT NULL
          AND revoked_at IS NULL

    ) THEN
        RETURN false;
    END IF;

    IF EXISTS (

        SELECT 1
        FROM mby_admin.admin_mfa_approved_factors
        WHERE admin_user_id = p_admin_user_id
          AND approval_status = 'approved'

    ) THEN
        RETURN false;
    END IF;

    -- Verify the exact native factor still exists
    -- and remains verified.

    IF NOT mby_admin.verify_auth_totp_factor(
        p_admin_user_id,
        p_factor_id,
        'verified',
        v_session.created_at
    ) THEN
        RETURN false;
    END IF;

    UPDATE mby_admin.admin_mfa_approved_factors
    SET
        approval_status = 'approved',
        approved_at = clock_timestamp()
    WHERE factor_id = p_factor_id
      AND admin_user_id = p_admin_user_id
      AND approval_status = 'pending';

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    PERFORM mby_admin.write_audit_event(
        NULL,
        'mfa.factor.approved',
        'success',
        'mfa_factor',
        p_factor_id,
        NULL
    );

    RETURN true;

END;
$$;


REVOKE ALL ON FUNCTION mby_admin.approve_mfa_factor_internal(p_admin_user_id uuid, p_factor_id uuid) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.approve_mfa_factor_internal(p_admin_user_id uuid, p_factor_id uuid) OWNER TO mby_admin_owner;

--

-- Name: assert_infrastructure_access(uuid, uuid, boolean); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.assert_infrastructure_access(p_admin_id uuid, p_auth_session_id uuid, p_write boolean) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
BEGIN

    IF p_write IS NULL THEN
        RAISE EXCEPTION 'Access denied'
            USING ERRCODE = '42501';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        WHERE c.conrelid =
            'mby_private.recommendation_submissions'::regclass
          AND c.conname = 'recommendation_submissions_production_only_check'
          AND c.contype = 'c'
          AND c.convalidated IS TRUE
          AND lower(
              regexp_replace(
                  pg_get_expr(c.conbin, c.conrelid),
                  '[[:space:]()]',
                  '',
                  'g'
              )
          ) = 'is_testisfalse'
    ) THEN
        RAISE EXCEPTION 'Access denied'
            USING ERRCODE = '42501';
    END IF;

    IF mby_admin.api_authorize_admin_session(
        p_admin_id,
        p_auth_session_id,
        'infrastructure.read'
    ) IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'Access denied'
            USING ERRCODE = '42501';
    END IF;

    IF p_write THEN

        IF mby_admin.api_authorize_admin_session(
            p_admin_id,
            p_auth_session_id,
            'budget.manage'
        ) IS DISTINCT FROM true THEN
            RAISE EXCEPTION 'Access denied'
                USING ERRCODE = '42501';
        END IF;

        -- Recheck actual session deadlines using wall clock.

        IF NOT EXISTS (
            SELECT 1
            FROM mby_admin.admin_sessions s
            WHERE s.admin_user_id = p_admin_id
              AND s.auth_session_id = p_auth_session_id
              AND s.revoked_at IS NULL
              AND s.expires_at > clock_timestamp()
              AND s.last_activity_at >
                  clock_timestamp() - interval '15 minutes'
              AND s.last_mfa_at >
                  clock_timestamp() - interval '5 minutes'
        ) THEN
            RAISE EXCEPTION 'Access denied'
                USING ERRCODE = '42501';
        END IF;

    END IF;

END;
$$;


REVOKE ALL ON FUNCTION mby_admin.assert_infrastructure_access(p_admin_id uuid, p_auth_session_id uuid, p_write boolean) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.assert_infrastructure_access(p_admin_id uuid, p_auth_session_id uuid, p_write boolean) OWNER TO mby_admin_owner;

--

-- Name: begin_mfa_session_internal(uuid, uuid, text); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.begin_mfa_session_internal(p_admin_user_id uuid, p_auth_session_id uuid, p_authorization_hash text DEFAULT NULL::text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
DECLARE
    v_eligibility text;
    v_purpose text;
    v_session_id uuid;
    v_now timestamptz;
BEGIN

    IF p_admin_user_id IS NULL
       OR p_auth_session_id IS NULL
    THEN
        RETURN 'denied';
    END IF;

    -- Serialize all operations for this administrator.

    PERFORM 1
    FROM mby_admin.admin_users
    WHERE id = p_admin_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN 'denied';
    END IF;

    -- Require a real native AAL1 session.

    IF NOT mby_admin.verify_native_auth_session(
        p_admin_user_id,
        p_auth_session_id,
        'aal1'
    ) THEN
        RETURN 'denied';
    END IF;

    v_eligibility :=
        mby_admin.get_identity_eligibility(
            p_admin_user_id
        );

    v_now := clock_timestamp();

    -- ========================================================
    -- Initial Owner enrollment
    -- ========================================================

    IF v_eligibility = 'pending_mfa' THEN

        v_purpose := 'initial_enrollment';

        IF p_authorization_hash IS NULL
           OR p_authorization_hash !~ '^[0-9a-f]{64}$'
        THEN
            RETURN 'denied';
        END IF;

        IF EXISTS (
            SELECT 1
            FROM mby_admin.admin_mfa_approved_factors
            WHERE admin_user_id = p_admin_user_id
              AND approval_status IN (
                  'pending',
                  'approved'
              )
        ) THEN
            RETURN 'denied';
        END IF;

        -- Refuse enrollment if an existing native factor
        -- requires maintenance review.

        IF mby_admin.has_native_mfa_factor(
            p_admin_user_id
        ) THEN

            PERFORM mby_admin.write_audit_event(
                p_admin_user_id,
                'mfa.enrollment.recovery_required',
                'denied',
                'admin_user',
                p_admin_user_id,
                'native_factor_exists'
            );

            RETURN 'denied';

        END IF;

        -- Validate authorization before opening a session.

        PERFORM 1
        FROM mby_admin.admin_mfa_enrollment_authorizations
        WHERE admin_user_id = p_admin_user_id
          AND authorization_hash = p_authorization_hash
          AND consumed_at IS NULL
          AND revoked_at IS NULL
          AND created_at <= v_now
          AND expires_at > v_now
        FOR UPDATE;

        IF NOT FOUND THEN
            RETURN 'denied';
        END IF;

    -- ========================================================
    -- Regular administrator authentication
    -- ========================================================

    ELSIF v_eligibility = 'active' THEN

        v_purpose := 'authentication';

        IF p_authorization_hash IS NOT NULL THEN
            RETURN 'denied';
        END IF;

        IF NOT EXISTS (
            SELECT 1
            FROM mby_admin.admin_mfa_approved_factors f
            WHERE f.admin_user_id = p_admin_user_id
              AND f.approval_status = 'approved'
              AND mby_admin.verify_auth_totp_factor(
                  p_admin_user_id,
                  f.factor_id,
                  'verified',
                  f.created_at - interval '5 minutes'
              )
        ) THEN
            RETURN 'denied';
        END IF;

    ELSE
        RETURN 'denied';
    END IF;

    -- ========================================================
    -- Create session and consume initial authorization
    -- in the same transaction.
    -- ========================================================

    v_session_id :=
        mby_admin.create_mfa_session(
            p_admin_user_id,
            p_auth_session_id,
            v_purpose
        );

    IF v_session_id IS NULL THEN
        RETURN 'denied';
    END IF;

    IF v_purpose = 'initial_enrollment' THEN

        IF mby_admin.consume_mfa_enrollment_authorization(
            p_admin_user_id,
            p_auth_session_id,
            p_authorization_hash
        ) IS DISTINCT FROM true THEN

            -- Roll back session creation if authorization
            -- consumption fails.

            RAISE EXCEPTION
                'MFA enrollment initialization failed'
                USING ERRCODE = 'P0001';

        END IF;

    END IF;

    RETURN v_purpose;

END;
$_$;


REVOKE ALL ON FUNCTION mby_admin.begin_mfa_session_internal(p_admin_user_id uuid, p_auth_session_id uuid, p_authorization_hash text) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.begin_mfa_session_internal(p_admin_user_id uuid, p_auth_session_id uuid, p_authorization_hash text) OWNER TO mby_admin_owner;

--

-- Name: build_recommendation_preview(uuid); Type: FUNCTION; Schema: mby_admin; Owner: postgres
--

CREATE FUNCTION mby_admin.build_recommendation_preview(p_submission_id uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$

DECLARE

    v_submission
        mby_private.recommendation_submissions%ROWTYPE;

    v_original
        mby_private.recommendation_versions%ROWTYPE;

    v_consent
        mby_private.recommendation_consents%ROWTYPE;

    v_expected_notice text;

    v_initials text;

    v_seen text[] := ARRAY[]::text[];

    v_required_types constant text[] := ARRAY[

        'authenticity',
        'private_processing',
        'publish_quote',
        'publish_identity',
        'publish_role',
        'publish_organization',
        'publish_industry_sector',
        'publish_relationship_fr',
        'publish_relationship_en',
        'publish_linkedin'

    ];

    v_values jsonb := '{}'::jsonb;

    v_evidence jsonb := '[]'::jsonb;

    v_preview jsonb;

    v_fingerprint text;

BEGIN

    IF current_user <> 'postgres' THEN

        RAISE EXCEPTION 'Access denied'

            USING ERRCODE = '42501';

    END IF;

    SELECT *

    INTO v_submission

    FROM mby_private.recommendation_submissions s

    WHERE s.id = p_submission_id
      AND s.is_test IS FALSE;

    IF NOT FOUND THEN

        RAISE EXCEPTION 'Submission not found'

            USING ERRCODE = 'P0002';

    END IF;

    IF v_submission.submission_status <> 'approved' THEN

        RAISE EXCEPTION 'Approved submission required';

    END IF;

    IF v_submission.retention_due_at <= statement_timestamp()
    THEN

        RAISE EXCEPTION 'Submission retention expired';

    END IF;

    IF EXISTS (

        SELECT 1
        FROM mby_private.published_recommendations p

        WHERE p.submission_id = p_submission_id

    ) THEN

        RAISE EXCEPTION 'Publication already exists';

    END IF;

    -- Existing manual approval evidence.

    IF NOT EXISTS (

        SELECT 1
        FROM mby_private.recommendation_reviews r

        WHERE r.submission_id = p_submission_id

          AND r.action = 'identity_verified'

          AND r.reason_code =
              'manual_identity_linkedin_check'

    ) THEN

        RAISE EXCEPTION 'Identity verification missing';

    END IF;

    IF NOT EXISTS (

        SELECT 1
        FROM mby_private.recommendation_reviews r

        WHERE r.submission_id = p_submission_id

          AND r.action = 'approve'

          AND r.previous_status = 'under_review'

          AND r.new_status = 'approved'

          AND r.reason_code =
              'manual_review_completed'

    ) THEN

        RAISE EXCEPTION 'Manual approval evidence missing';

    END IF;

    -- Preserve the existing single original version rule.

    IF (

        SELECT count(*)
        FROM mby_private.recommendation_versions v

        WHERE v.submission_id = p_submission_id

    ) <> 1 THEN

        RAISE EXCEPTION 'Unsupported version history';

    END IF;

    SELECT *

    INTO v_original

    FROM mby_private.recommendation_versions v

    WHERE v.submission_id = p_submission_id

      AND v.version_number = 1

      AND v.version_type = 'original'

      AND v.language =
          v_submission.original_language;

    IF NOT FOUND THEN

        RAISE EXCEPTION 'Original version missing';

    END IF;

    -- Authorized full name or initials.

    SELECT string_agg(

        upper(left(part, 1)),

        '.' ORDER BY ord

    )

    INTO v_initials

    FROM regexp_split_to_table(

        v_submission.author_full_name,

        '[[:space:]]+'

    ) WITH ORDINALITY AS x(part, ord);

    -- Exactly ten consent records.

    IF (

        SELECT count(*)
        FROM mby_private.recommendation_consents c

        WHERE c.submission_id = p_submission_id

    ) <> 10 THEN

        RAISE EXCEPTION 'Unexpected consent count';

    END IF;

    FOR v_consent IN

        SELECT *

        FROM mby_private.recommendation_consents c

        WHERE c.submission_id = p_submission_id

        ORDER BY c.consent_type, c.id

    LOOP

        IF NOT (
            v_consent.consent_type = ANY(v_required_types)
        )

        OR v_consent.consent_type = ANY(v_seen)

        THEN

            RAISE EXCEPTION
                'Unsupported or duplicate consent';

        END IF;

        v_seen := array_append(

            v_seen,
            v_consent.consent_type

        );

        SELECT c.notice

        INTO v_expected_notice

        FROM mby_private.consent_catalog c

        WHERE c.locale =
            v_submission.original_language

          AND c.consent_type =
            v_consent.consent_type;

        IF v_expected_notice IS NULL

        OR v_expected_notice
            IS DISTINCT FROM v_consent.consent_notice

        OR v_consent.consent_version
            IS DISTINCT FROM 'R10.7-CANDIDATE-02'

        THEN

            RAISE EXCEPTION 'Consent catalog mismatch';

        END IF;

        -- Required publication permissions.

        IF v_consent.consent_type IN (

            'authenticity',
            'private_processing',
            'publish_quote',
            'publish_identity',
            'publish_role',
            'publish_linkedin'

        )

        AND v_consent.is_granted IS DISTINCT FROM true

        THEN

            RAISE EXCEPTION 'Required consent missing';

        END IF;

        -- Exact recommendation version binding.

        IF v_consent.consent_type = 'publish_quote' THEN

            IF v_consent.version_id
                IS DISTINCT FROM v_original.id
            THEN

                RAISE EXCEPTION 'Quote version mismatch';

            END IF;

        ELSIF v_consent.version_id IS NOT NULL THEN

            RAISE EXCEPTION 'Unexpected consent version';

        END IF;

        -- Evidence participates in the preview fingerprint.

        v_evidence := v_evidence || jsonb_build_array(

            jsonb_build_object(

                'id', v_consent.id,

                'type', v_consent.consent_type,

                'versionId', v_consent.version_id,

                'version', v_consent.consent_version,

                'notice', v_consent.consent_notice,

                'granted', v_consent.is_granted,

                'value', v_consent.approved_value,

                'source', v_consent.evidence_source,

                'recordedAt', v_consent.recorded_at

            )

        );

        -- Refused permissions never appear in publication.

        IF v_consent.is_granted IS DISTINCT FROM true THEN

            IF v_consent.approved_value IS NOT NULL THEN

                RAISE EXCEPTION 'Unapproved value detected';

            END IF;

            CONTINUE;

        END IF;

        CASE v_consent.consent_type

            WHEN 'authenticity',
                 'private_processing',
                 'publish_quote'

            THEN

                IF v_consent.approved_value IS NOT NULL THEN

                    RAISE EXCEPTION 'Unexpected consent value';

                END IF;

            WHEN 'publish_identity' THEN

                IF v_consent.approved_value IS NULL

                OR (

                    normalize(
                        v_consent.approved_value,
                        NFC
                    )

                    IS DISTINCT FROM

                    normalize(
                        v_submission.author_full_name,
                        NFC
                    )

                    AND

                    normalize(
                        v_consent.approved_value,
                        NFC
                    )

                    IS DISTINCT FROM

                    normalize(v_initials, NFC)

                ) THEN

                    RAISE EXCEPTION 'Identity approval mismatch';

                END IF;

            WHEN 'publish_role' THEN

                IF v_consent.approved_value IS NULL

                OR v_consent.approved_value
                    IS DISTINCT FROM
                    v_submission.professional_role

                THEN

                    RAISE EXCEPTION 'Role approval mismatch';

                END IF;

            WHEN 'publish_organization' THEN

                IF v_consent.approved_value IS NULL

                OR v_consent.approved_value
                    IS DISTINCT FROM
                    v_submission.organization_name

                THEN

                    RAISE EXCEPTION
                        'Organization approval mismatch';

                END IF;

            WHEN 'publish_industry_sector' THEN

                IF v_consent.approved_value IS NULL

                OR v_consent.approved_value
                    IS DISTINCT FROM
                    v_submission.industry_sector

                THEN

                    RAISE EXCEPTION
                        'Sector approval mismatch';

                END IF;

            WHEN 'publish_relationship_fr' THEN

                IF v_submission.original_language <> 'fr'

                OR v_consent.approved_value IS NULL

                OR v_consent.approved_value
                    IS DISTINCT FROM
                    v_submission.professional_relationship

                THEN

                    RAISE EXCEPTION
                        'French relationship mismatch';

                END IF;

            WHEN 'publish_relationship_en' THEN

                IF v_submission.original_language <> 'en'

                OR v_consent.approved_value IS NULL

                OR v_consent.approved_value
                    IS DISTINCT FROM
                    v_submission.professional_relationship

                THEN

                    RAISE EXCEPTION
                        'English relationship mismatch';

                END IF;

            WHEN 'publish_linkedin' THEN

                IF v_consent.approved_value IS NULL

                OR v_consent.approved_value
                    IS DISTINCT FROM
                    v_submission.linkedin_url

                OR v_consent.approved_value !~
                    '^https://www[.]linkedin[.]com/in/[A-Za-z0-9][A-Za-z0-9._-]{1,99}$'

                THEN

                    RAISE EXCEPTION
                        'LinkedIn approval mismatch';

                END IF;

            ELSE

                RAISE EXCEPTION 'Unsupported consent type';

        END CASE;

        v_values := v_values || jsonb_build_object(

            v_consent.consent_type,

            v_consent.approved_value

        );

    END LOOP;

    IF NOT (v_required_types <@ v_seen) THEN

        RAISE EXCEPTION 'Incomplete consent set';

    END IF;

    IF v_values->>'publish_identity' IS NULL

       OR v_values->>'publish_role' IS NULL

       OR v_values->>'publish_linkedin' IS NULL

    THEN

        RAISE EXCEPTION
            'Required publication values missing';

    END IF;

    -- Build the exact proposed public representation.
    -- No private email or unauthorized information.

    v_preview := jsonb_build_object(

        'submissionId', v_submission.id,

        'updatedAt', v_submission.updated_at,

        'originalVersionId', v_original.id,

        'language', v_original.language,

        'displayName',

            v_values->>'publish_identity',

        'displayRole',

            v_values->>'publish_role',

        'displayOrganization',

            v_values->>'publish_organization',

        'displayIndustrySector',

            v_values->>'publish_industry_sector',

        'displayRelationshipFr',

            v_values->>'publish_relationship_fr',

        'displayRelationshipEn',

            v_values->>'publish_relationship_en',

        'linkedinUrl',

            v_values->>'publish_linkedin',

        'quote',

            v_original.content

    );

    v_fingerprint := encode(

        sha256(

            convert_to(

                jsonb_build_object(

                    'preview', v_preview,

                    'evidence', v_evidence

                )::text,

                'UTF8'

            )

        ),

        'hex'

    );

    RETURN v_preview || jsonb_build_object(

        'previewFingerprint',

        v_fingerprint

    );

END;

$_$;


REVOKE ALL ON FUNCTION mby_admin.build_recommendation_preview(p_submission_id uuid) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.build_recommendation_preview(p_submission_id uuid) OWNER TO postgres;

--

-- Name: check_login_attempt(text, text); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.check_login_attempt(p_identity_hash text, p_network_hash text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
BEGIN

    -- Validate both inputs before updating any counter.

    IF p_identity_hash IS NULL
       OR p_identity_hash !~ '^[0-9a-f]{64}$'
       OR p_network_hash IS NULL
       OR p_network_hash !~ '^[0-9a-f]{64}$'
    THEN
        RAISE EXCEPTION
            'Invalid login attempt input'
            USING ERRCODE = '22023';
    END IF;

    -- Always acquire network counter first.
    -- This preserves a consistent locking order.

    IF NOT mby_admin.consume_login_counter(
        'network',
        p_network_hash
    ) THEN
        RETURN 'denied';
    END IF;

    -- Network limit passed.
    -- Evaluate the independent identity limit.

    IF NOT mby_admin.consume_login_counter(
        'identity',
        p_identity_hash
    ) THEN
        RETURN 'denied';
    END IF;

    RETURN 'allowed';

END;
$_$;


REVOKE ALL ON FUNCTION mby_admin.check_login_attempt(p_identity_hash text, p_network_hash text) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.check_login_attempt(p_identity_hash text, p_network_hash text) OWNER TO mby_admin_owner;

--

-- Name: clear_revoked_session_credentials(); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.clear_revoked_session_credentials() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$

BEGIN

    IF NEW.revoked_at IS NOT NULL THEN

        NEW.credential_handle_hash := NULL;

        NEW.credential_ciphertext := NULL;

        NEW.credential_version := NULL;

        NEW.credential_refresh_id := NULL;

        NEW.credential_refresh_started_at := NULL;

    END IF;

    RETURN NEW;

END;

$$;


REVOKE ALL ON FUNCTION mby_admin.clear_revoked_session_credentials() FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.clear_revoked_session_credentials() OWNER TO mby_admin_owner;

--

-- Name: complete_mfa_session(uuid, uuid, uuid); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.complete_mfa_session(p_admin_user_id uuid, p_auth_session_id uuid, p_factor_id uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE
    v_now timestamptz;
    v_session mby_admin.admin_mfa_sessions%ROWTYPE;
    v_eligibility text;
BEGIN

    IF p_admin_user_id IS NULL
       OR p_auth_session_id IS NULL
       OR p_factor_id IS NULL
    THEN
        RAISE EXCEPTION
            'Invalid MFA completion input'
            USING ERRCODE = '22023';
    END IF;

    PERFORM 1
    FROM mby_admin.admin_users
    WHERE id = p_admin_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    SELECT *
    INTO v_session
    FROM mby_admin.admin_mfa_sessions
    WHERE admin_user_id = p_admin_user_id
      AND auth_session_id = p_auth_session_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    v_now := clock_timestamp();

    IF v_session.revoked_at IS NOT NULL
       OR v_session.completed_at IS NOT NULL
       OR v_session.expires_at <= v_now
       OR v_session.attempt_count NOT BETWEEN 1 AND 5
    THEN
        RETURN false;
    END IF;

    v_eligibility :=
        mby_admin.get_identity_eligibility(
            p_admin_user_id
        );

    IF v_session.purpose = 'initial_enrollment' THEN

        IF v_eligibility IS DISTINCT FROM 'pending_mfa'
        THEN
            RETURN false;
        END IF;

        IF NOT EXISTS (

            SELECT 1
            FROM
                mby_admin.admin_mfa_enrollment_authorizations
            WHERE admin_user_id = p_admin_user_id
              AND consumed_by_session_id = v_session.id
              AND consumed_at IS NOT NULL
              AND revoked_at IS NULL

        ) THEN
            RETURN false;
        END IF;

        IF NOT EXISTS (

            SELECT 1
            FROM mby_admin.admin_mfa_approved_factors
            WHERE factor_id = p_factor_id
              AND admin_user_id = p_admin_user_id
              AND enrollment_session_id = v_session.id
              AND approval_status = 'pending'

        ) THEN
            RETURN false;
        END IF;

    ELSIF v_session.purpose = 'authentication' THEN

        IF v_eligibility IS DISTINCT FROM 'active'
        THEN
            RETURN false;
        END IF;

        IF NOT EXISTS (

            SELECT 1
            FROM mby_admin.admin_mfa_approved_factors
            WHERE factor_id = p_factor_id
              AND admin_user_id = p_admin_user_id
              AND approval_status = 'approved'

        ) THEN
            RETURN false;
        END IF;

    ELSE
        RETURN false;
    END IF;

    -- Independently verify native AAL2 and exact factor.

    IF NOT mby_admin.verify_auth_mfa_binding(
        p_admin_user_id,
        p_auth_session_id,
        p_factor_id
    ) THEN

        PERFORM mby_admin.write_audit_event(
            p_admin_user_id,
            'mfa.session.completion.denied',
            'denied',
            'mfa_session',
            v_session.id,
            'auth_factor_binding_invalid'
        );

        RETURN false;

    END IF;

    -- Recheck expiration before completing.

    v_now := clock_timestamp();

    IF v_session.expires_at <= v_now THEN
        RETURN false;
    END IF;

    UPDATE mby_admin.admin_mfa_sessions
    SET completed_at = v_now
    WHERE id = v_session.id;

    PERFORM mby_admin.write_audit_event(
        p_admin_user_id,
        'mfa.session.completed',
        'success',
        'mfa_session',
        v_session.id,
        NULL
    );

    RETURN true;

END;
$$;


REVOKE ALL ON FUNCTION mby_admin.complete_mfa_session(p_admin_user_id uuid, p_auth_session_id uuid, p_factor_id uuid) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.complete_mfa_session(p_admin_user_id uuid, p_auth_session_id uuid, p_factor_id uuid) OWNER TO mby_admin_owner;

--

-- Name: consume_login_counter(text, text); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.consume_login_counter(p_scope text, p_subject_hash text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
DECLARE
    v_limit integer;
    v_now timestamptz := clock_timestamp();
    v_count integer;
BEGIN

    IF p_scope IS NULL
       OR p_scope NOT IN ('identity', 'network')
       OR p_subject_hash IS NULL
       OR p_subject_hash !~ '^[0-9a-f]{64}$'
    THEN
        RAISE EXCEPTION
            'Invalid rate limit input'
            USING ERRCODE = '22023';
    END IF;

    v_limit := CASE
        WHEN p_scope = 'identity' THEN 5
        ELSE 10
    END;

    INSERT INTO mby_admin.admin_login_attempts AS counters (
        scope,
        subject_hash,
        attempt_count,
        window_started_at,
        expires_at
    )
    VALUES (
        p_scope,
        p_subject_hash,
        1,
        v_now,
        v_now + interval '15 minutes'
    )
    ON CONFLICT (scope, subject_hash)
    DO UPDATE SET

        attempt_count = CASE
            WHEN counters.expires_at <= v_now
                THEN 1
            ELSE counters.attempt_count + 1
        END,

        window_started_at = CASE
            WHEN counters.expires_at <= v_now
                THEN v_now
            ELSE counters.window_started_at
        END,

        expires_at = CASE
            WHEN counters.expires_at <= v_now
                THEN v_now + interval '15 minutes'
            ELSE counters.expires_at
        END

    WHERE
        counters.expires_at <= v_now
        OR counters.attempt_count < v_limit

    RETURNING counters.attempt_count
    INTO v_count;

    RETURN v_count IS NOT NULL;

END;
$_$;


REVOKE ALL ON FUNCTION mby_admin.consume_login_counter(p_scope text, p_subject_hash text) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.consume_login_counter(p_scope text, p_subject_hash text) OWNER TO mby_admin_owner;

--

-- Name: consume_mfa_attempt(uuid, uuid); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.consume_mfa_attempt(p_admin_user_id uuid, p_auth_session_id uuid) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE
    v_now timestamptz;
    v_session mby_admin.admin_mfa_sessions%ROWTYPE;
    v_eligibility text;
    v_counter_hash text;
BEGIN

    -- Validate input.

    IF p_admin_user_id IS NULL
       OR p_auth_session_id IS NULL
    THEN
        RAISE EXCEPTION
            'Invalid MFA attempt input'
            USING ERRCODE = '22023';
    END IF;

    -- Consistent locking order:
    -- administrator, then MFA session.

    PERFORM 1
    FROM mby_admin.admin_users
    WHERE id = p_admin_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN 'denied';
    END IF;

    SELECT *
    INTO v_session
    FROM mby_admin.admin_mfa_sessions
    WHERE admin_user_id = p_admin_user_id
      AND auth_session_id = p_auth_session_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN 'denied';
    END IF;

    v_now := clock_timestamp();

    -- Reject terminal sessions.

    IF v_session.completed_at IS NOT NULL THEN
        RETURN 'denied';
    END IF;

    IF v_session.revoked_at IS NOT NULL THEN

        IF v_session.revocation_reason = 'attempt_limit' THEN
            RETURN 'rate_limited';
        END IF;

        IF v_session.revocation_reason = 'expired' THEN
            RETURN 'expired';
        END IF;

        RETURN 'denied';

    END IF;

    -- Expire the intermediate session.

    IF v_session.expires_at <= v_now THEN

        UPDATE mby_admin.admin_mfa_sessions
        SET
            revoked_at = v_now,
            revocation_reason = 'expired'
        WHERE id = v_session.id;

        PERFORM mby_admin.write_audit_event(
            p_admin_user_id,
            'mfa.session.expired',
            'success',
            'mfa_session',
            v_session.id,
            'expired'
        );

        RETURN 'expired';

    END IF;

    -- Revalidate administrative eligibility.

    v_eligibility :=
        mby_admin.get_identity_eligibility(
            p_admin_user_id
        );

    IF (
        v_session.purpose = 'initial_enrollment'
        AND v_eligibility IS DISTINCT FROM 'pending_mfa'
    ) OR (
        v_session.purpose = 'authentication'
        AND v_eligibility IS DISTINCT FROM 'active'
    ) THEN

        UPDATE mby_admin.admin_mfa_sessions
        SET
            revoked_at = v_now,
            revocation_reason = 'security_policy'
        WHERE id = v_session.id;

        PERFORM mby_admin.write_audit_event(
            p_admin_user_id,
            'mfa.attempt.denied',
            'denied',
            'mfa_session',
            v_session.id,
            'security_policy'
        );

        RETURN 'denied';

    END IF;

    -- Initial enrollment requires a consumed
    -- maintenance-issued authorization.

    IF v_session.purpose = 'initial_enrollment'
       AND NOT EXISTS (
           SELECT 1
           FROM mby_admin.admin_mfa_enrollment_authorizations
           WHERE admin_user_id = p_admin_user_id
             AND consumed_by_session_id = v_session.id
             AND consumed_at IS NOT NULL
             AND consumed_at <= v_now
             AND revoked_at IS NULL
       )
    THEN

        PERFORM mby_admin.write_audit_event(
            p_admin_user_id,
            'mfa.attempt.denied',
            'denied',
            'mfa_session',
            v_session.id,
            'authorization_required'
        );

        RETURN 'denied';

    END IF;

    -- Regular authentication requires an
    -- explicitly approved administrative factor.

    IF v_session.purpose = 'authentication'
       AND NOT EXISTS (
           SELECT 1
           FROM mby_admin.admin_mfa_approved_factors
           WHERE admin_user_id = p_admin_user_id
             AND approval_status = 'approved'
       )
    THEN

        UPDATE mby_admin.admin_mfa_sessions
        SET
            revoked_at = v_now,
            revocation_reason = 'security_policy'
        WHERE id = v_session.id;

        PERFORM mby_admin.write_audit_event(
            p_admin_user_id,
            'mfa.attempt.denied',
            'denied',
            'mfa_session',
            v_session.id,
            'approved_factor_required'
        );

        RETURN 'denied';

    END IF;

    -- Sixth request:
    -- preserve the counter at five and revoke.

    IF v_session.attempt_count >= 5 THEN

        UPDATE mby_admin.admin_mfa_sessions
        SET
            revoked_at = v_now,
            revocation_reason = 'attempt_limit'
        WHERE id = v_session.id;

        PERFORM mby_admin.write_audit_event(
            p_admin_user_id,
            'mfa.attempt.rate_limited',
            'denied',
            'mfa_session',
            v_session.id,
            'attempt_limit'
        );

        RETURN 'rate_limited';

    END IF;

    -- Consume exactly one verification attempt.
    -- This transaction must commit before the
    -- external Supabase MFA verification request.

    -- Require a currently valid native AAL1 session.

    IF NOT mby_admin.verify_native_auth_session(
        p_admin_user_id,
        p_auth_session_id,
        'aal1'
    ) THEN

        PERFORM mby_admin.revoke_mfa_session(
            p_admin_user_id,
            p_auth_session_id,
            'auth_session_invalid'
        );

        RETURN 'denied';

    END IF;

    -- Independent counter across native Auth sessions.
    -- Maximum five reserved TOTP attempts per fifteen
    -- minute fixed window.

    v_counter_hash := encode(
        sha256(
            convert_to(
                'mby:admin:mfa:totp:v1:'
                || p_admin_user_id::text,
                'UTF8'
            )
        ),
        'hex'
    );

    IF mby_admin.consume_login_counter(
        'identity',
        v_counter_hash
    ) IS DISTINCT FROM true THEN

        PERFORM mby_admin.revoke_mfa_session(
            p_admin_user_id,
            p_auth_session_id,
            'attempt_limit'
        );

        PERFORM mby_admin.write_audit_event(
            p_admin_user_id,
            'mfa.attempt.global_rate_limited',
            'denied',
            'admin_user',
            p_admin_user_id,
            'attempt_limit'
        );

        RETURN 'rate_limited';

    END IF;

    -- Recheck expiration after rate counter acquisition.

    IF v_session.expires_at <= clock_timestamp() THEN

        PERFORM mby_admin.revoke_mfa_session(
            p_admin_user_id,
            p_auth_session_id,
            'expired'
        );

        RETURN 'expired';

    END IF;

    UPDATE mby_admin.admin_mfa_sessions
    SET attempt_count = attempt_count + 1
    WHERE id = v_session.id;

    PERFORM mby_admin.write_audit_event(
        p_admin_user_id,
        'mfa.attempt.consumed',
        'success',
        'mfa_session',
        v_session.id,
        NULL
    );

    RETURN 'allowed';

END;
$$;


REVOKE ALL ON FUNCTION mby_admin.consume_mfa_attempt(p_admin_user_id uuid, p_auth_session_id uuid) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.consume_mfa_attempt(p_admin_user_id uuid, p_auth_session_id uuid) OWNER TO mby_admin_owner;

--

-- Name: consume_mfa_enrollment_authorization(uuid, uuid, text); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.consume_mfa_enrollment_authorization(p_admin_user_id uuid, p_auth_session_id uuid, p_authorization_hash text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
DECLARE
    v_now timestamptz;
    v_session_id uuid;
    v_authorization_id uuid;
BEGIN

    IF p_admin_user_id IS NULL
       OR p_auth_session_id IS NULL
       OR p_authorization_hash IS NULL
       OR p_authorization_hash !~ '^[0-9a-f]{64}$'
    THEN
        RAISE EXCEPTION
            'Invalid authorization consumption input'
            USING ERRCODE = '22023';
    END IF;

    -- Consistent locking order:
    -- administrator, session, authorization.

    PERFORM 1
    FROM mby_admin.admin_users
    WHERE id = p_admin_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    v_now := clock_timestamp();

    IF mby_admin.get_identity_eligibility(
        p_admin_user_id
    ) IS DISTINCT FROM 'pending_mfa'
    THEN
        RETURN false;
    END IF;

    -- Existing pending or approved factors require
    -- an explicit maintenance review.

    IF EXISTS (
        SELECT 1
        FROM mby_admin.admin_mfa_approved_factors
        WHERE admin_user_id = p_admin_user_id
          AND approval_status IN (
              'pending',
              'approved'
          )
    ) THEN
        RETURN false;
    END IF;

    -- Identify and lock the exact intermediate session.

    SELECT id
    INTO v_session_id
    FROM mby_admin.admin_mfa_sessions
    WHERE admin_user_id = p_admin_user_id
      AND auth_session_id = p_auth_session_id
      AND purpose = 'initial_enrollment'
      AND completed_at IS NULL
      AND revoked_at IS NULL
      AND expires_at > v_now
      AND attempt_count < 5
    FOR UPDATE;

    IF v_session_id IS NULL THEN
        RETURN false;
    END IF;

    -- A session may consume only one authorization.

    IF EXISTS (
        SELECT 1
        FROM mby_admin.admin_mfa_enrollment_authorizations
        WHERE consumed_by_session_id = v_session_id
    ) THEN
        RETURN false;
    END IF;

    -- Atomically consume the authorization.
    -- An expired, revoked or previously consumed
    -- authorization cannot be used.

    UPDATE
        mby_admin.admin_mfa_enrollment_authorizations
    SET
        consumed_at = v_now,
        consumed_by_session_id = v_session_id
    WHERE admin_user_id = p_admin_user_id
      AND authorization_hash = p_authorization_hash
      AND consumed_at IS NULL
      AND revoked_at IS NULL
      AND created_at <= v_now
      AND expires_at > v_now

    RETURNING id INTO v_authorization_id;

    IF v_authorization_id IS NULL THEN

        PERFORM mby_admin.write_audit_event(
            p_admin_user_id,
            'mfa.enrollment.authorization.denied',
            'denied',
            'mfa_session',
            v_session_id,
            'authorization_invalid'
        );

        RETURN false;

    END IF;

    PERFORM mby_admin.write_audit_event(
        p_admin_user_id,
        'mfa.enrollment.authorization.consumed',
        'success',
        'mfa_authorization',
        v_authorization_id,
        NULL
    );

    RETURN true;

END;
$_$;


REVOKE ALL ON FUNCTION mby_admin.consume_mfa_enrollment_authorization(p_admin_user_id uuid, p_auth_session_id uuid, p_authorization_hash text) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.consume_mfa_enrollment_authorization(p_admin_user_id uuid, p_auth_session_id uuid, p_authorization_hash text) OWNER TO mby_admin_owner;

--

-- Name: create_mfa_session(uuid, uuid, text); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.create_mfa_session(p_admin_user_id uuid, p_auth_session_id uuid, p_purpose text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE
    v_now timestamptz;
    v_eligibility text;
    v_session_id uuid;
    v_native_deadline timestamptz;
BEGIN

    IF p_admin_user_id IS NULL
       OR p_auth_session_id IS NULL
       OR p_purpose IS NULL
       OR p_purpose NOT IN (
           'initial_enrollment',
           'authentication'
       )
    THEN
        RAISE EXCEPTION
            'Invalid MFA session input'
            USING ERRCODE = '22023';
    END IF;

    -- Serialize session creation per administrator.

    PERFORM 1
    FROM mby_admin.admin_users
    WHERE id = p_admin_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN NULL;
    END IF;

    v_now := clock_timestamp();

    v_eligibility :=
        mby_admin.get_identity_eligibility(
            p_admin_user_id
        );

    -- Initial enrollment is restricted to pending Owners.

    IF p_purpose = 'initial_enrollment'
       AND v_eligibility IS DISTINCT FROM 'pending_mfa'
    THEN
        RETURN NULL;
    END IF;

    -- Regular authentication requires an active identity.

    IF p_purpose = 'authentication'
       AND v_eligibility IS DISTINCT FROM 'active'
    THEN
        RETURN NULL;
    END IF;

    -- Regular authentication additionally requires
    -- an explicitly approved administrative factor.

    IF p_purpose = 'authentication'
       AND NOT EXISTS (
           SELECT 1
           FROM mby_admin.admin_mfa_approved_factors
           WHERE admin_user_id = p_admin_user_id
             AND approval_status = 'approved'
       )
    THEN
        RETURN NULL;
    END IF;

    -- Never allow an existing Auth session ID to create
    -- another MFA session or reset its attempt counter.

    IF EXISTS (
        SELECT 1
        FROM mby_admin.admin_mfa_sessions
        WHERE auth_session_id = p_auth_session_id
    ) THEN
        RETURN NULL;
    END IF;

    -- Close expired intermediate sessions.

    UPDATE mby_admin.admin_mfa_sessions
    SET
        revoked_at = v_now,
        revocation_reason = 'expired'
    WHERE admin_user_id = p_admin_user_id
      AND completed_at IS NULL
      AND revoked_at IS NULL
      AND expires_at <= v_now;

    -- Do not silently replace a valid open session.

    IF EXISTS (
        SELECT 1
        FROM mby_admin.admin_mfa_sessions
        WHERE admin_user_id = p_admin_user_id
          AND completed_at IS NULL
          AND revoked_at IS NULL
    ) THEN
        RETURN NULL;
    END IF;

    v_native_deadline :=
        mby_admin.get_native_aal1_deadline(
            p_admin_user_id,
            p_auth_session_id
        );

    v_now := clock_timestamp();

    IF v_native_deadline IS NULL
       OR v_native_deadline <= v_now
    THEN
        RETURN NULL;
    END IF;

    INSERT INTO mby_admin.admin_mfa_sessions (
        admin_user_id,
        auth_session_id,
        purpose,
        attempt_count,
        created_at,
        expires_at
    )
    VALUES (
        p_admin_user_id,
        p_auth_session_id,
        p_purpose,
        0,
        v_now,
        least(
            v_native_deadline,
            v_now + interval '5 minutes'
        )
    )
    RETURNING id INTO v_session_id;

    PERFORM mby_admin.write_audit_event(
        p_admin_user_id,
        'mfa.session.created',
        'success',
        'mfa_session',
        v_session_id,
        NULL
    );

    RETURN v_session_id;

END;
$$;


REVOKE ALL ON FUNCTION mby_admin.create_mfa_session(p_admin_user_id uuid, p_auth_session_id uuid, p_purpose text) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.create_mfa_session(p_admin_user_id uuid, p_auth_session_id uuid, p_purpose text) OWNER TO mby_admin_owner;

--

-- Name: credential_session_is_live(uuid, uuid); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.credential_session_is_live(p_admin_user_id uuid, p_auth_session_id uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$

DECLARE

    v_now timestamptz := clock_timestamp();

BEGIN

    IF NOT mby_admin.is_session_valid(
        p_admin_user_id,
        p_auth_session_id
    ) THEN
        RETURN false;
    END IF;

    RETURN EXISTS (

        SELECT 1
        FROM mby_admin.admin_sessions s

        WHERE s.admin_user_id = p_admin_user_id
          AND s.auth_session_id = p_auth_session_id
          AND s.revoked_at IS NULL

          AND s.created_at <= v_now
          AND s.expires_at > v_now

          AND s.last_activity_at <= v_now
          AND s.last_activity_at >
              v_now - interval '15 minutes'

          AND s.last_mfa_at <= v_now

    );

END;

$$;


REVOKE ALL ON FUNCTION mby_admin.credential_session_is_live(p_admin_user_id uuid, p_auth_session_id uuid) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.credential_session_is_live(p_admin_user_id uuid, p_auth_session_id uuid) OWNER TO mby_admin_owner;

--

-- Name: enforce_infrastructure_cost_history(); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.enforce_infrastructure_cost_history() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
BEGIN

    IF TG_OP = 'INSERT' THEN

        IF EXISTS (
            SELECT 1
            FROM mby_admin.admin_infrastructure_costs c
            WHERE c.service_id = NEW.service_id
        ) THEN

            IF NEW.change_reason IS NULL THEN
                RAISE EXCEPTION
                    'Pricing change reason required'
                    USING ERRCODE = '22023';
            END IF;

            IF NEW.created_by IS NULL THEN
                RAISE EXCEPTION
                    'Pricing change administrator required'
                    USING ERRCODE = '22023';
            END IF;

        END IF;

        RETURN NEW;

    ELSIF TG_OP = 'UPDATE' THEN

        -- Only close an open financial version.
        -- All other historical attributes are immutable.

        IF OLD.effective_until IS NOT NULL
           OR NEW.effective_until IS NULL
           OR (
               to_jsonb(OLD) - 'effective_until'
           ) IS DISTINCT FROM (
               to_jsonb(NEW) - 'effective_until'
           )
        THEN
            RAISE EXCEPTION
                'Historical pricing version is immutable'
                USING ERRCODE = '22023';
        END IF;

        RETURN NEW;

    END IF;

    RAISE EXCEPTION 'Unsupported cost history operation';

END;
$$;


REVOKE ALL ON FUNCTION mby_admin.enforce_infrastructure_cost_history() FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.enforce_infrastructure_cost_history() OWNER TO mby_admin_owner;

--

-- Name: get_identity_eligibility(uuid); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.get_identity_eligibility(p_user_id uuid) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
    SELECT COALESCE(
        (
            SELECT CASE
                WHEN u.disabled_at IS NOT NULL
                    THEN 'denied'

                WHEN NOT EXISTS (
                    SELECT 1
                    FROM mby_admin.admin_user_roles ur
                    WHERE ur.admin_user_id = u.id
                )
                    THEN 'denied'

                WHEN u.is_active
                    THEN 'active'

                WHEN EXISTS (
                    SELECT 1
                    FROM mby_admin.admin_user_roles ur
                    WHERE ur.admin_user_id = u.id
                      AND ur.role_code = 'owner'
                )
                    THEN 'pending_mfa'

                ELSE 'denied'
            END
            FROM mby_admin.admin_users u
            WHERE u.id = p_user_id
        ),
        'denied'
    );
$$;


REVOKE ALL ON FUNCTION mby_admin.get_identity_eligibility(p_user_id uuid) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.get_identity_eligibility(p_user_id uuid) OWNER TO mby_admin_owner;

--

-- Name: get_mfa_session_state(uuid, uuid); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.get_mfa_session_state(p_admin_user_id uuid, p_auth_session_id uuid) RETURNS TABLE(session_id uuid, purpose text, session_status text, attempts_remaining integer, expires_at timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
    SELECT
        s.id,
        s.purpose,

        CASE
            WHEN s.revoked_at IS NOT NULL
                THEN 'revoked'

            WHEN s.completed_at IS NOT NULL
                THEN 'completed'

            WHEN s.expires_at <= statement_timestamp()
                THEN 'expired'

            WHEN (
                s.purpose = 'initial_enrollment'
                AND mby_admin.get_identity_eligibility(
                    s.admin_user_id
                ) <> 'pending_mfa'
            )
                THEN 'denied'

            WHEN (
                s.purpose = 'authentication'
                AND (
                    mby_admin.get_identity_eligibility(
                        s.admin_user_id
                    ) <> 'active'

                    OR NOT EXISTS (
                        SELECT 1
                        FROM
                            mby_admin.admin_mfa_approved_factors f
                        WHERE
                            f.admin_user_id = s.admin_user_id
                            AND f.approval_status = 'approved'
                    )
                )
            )
                THEN 'denied'

            ELSE 'open'
        END,

        CASE
            WHEN s.revoked_at IS NOT NULL
              OR s.completed_at IS NOT NULL
              OR s.expires_at <= statement_timestamp()
                THEN 0
            ELSE greatest(0, 5 - s.attempt_count)
        END,

        s.expires_at

    FROM mby_admin.admin_mfa_sessions s

    WHERE s.admin_user_id = p_admin_user_id
      AND s.auth_session_id = p_auth_session_id;
$$;


REVOKE ALL ON FUNCTION mby_admin.get_mfa_session_state(p_admin_user_id uuid, p_auth_session_id uuid) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.get_mfa_session_state(p_admin_user_id uuid, p_auth_session_id uuid) OWNER TO mby_admin_owner;

--

-- Name: get_native_aal1_deadline(uuid, uuid); Type: FUNCTION; Schema: mby_admin; Owner: postgres
--

CREATE FUNCTION mby_admin.get_native_aal1_deadline(p_admin_user_id uuid, p_auth_session_id uuid) RETURNS timestamp with time zone
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$

    SELECT least(
        s.created_at + interval '5 minutes',

        COALESCE(
            s.not_after,
            s.created_at + interval '5 minutes'
        )
    )

    FROM auth.sessions s

    WHERE s.id = p_auth_session_id

      AND s.user_id = p_admin_user_id

      AND s.aal::text = 'aal1'

      AND s.created_at <= statement_timestamp()

      AND s.created_at + interval '5 minutes'
          > statement_timestamp()

      AND (
          s.not_after IS NULL
          OR s.not_after > statement_timestamp()
      );

$$;


REVOKE ALL ON FUNCTION mby_admin.get_native_aal1_deadline(p_admin_user_id uuid, p_auth_session_id uuid) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.get_native_aal1_deadline(p_admin_user_id uuid, p_auth_session_id uuid) OWNER TO postgres;

--

-- Name: get_preferences(uuid, uuid); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.get_preferences(p_admin_user_id uuid, p_auth_session_id uuid) RETURNS TABLE(language text, timezone text)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
BEGIN
    IF NOT mby_admin.is_session_valid(
        p_admin_user_id,
        p_auth_session_id
    ) OR NOT mby_admin.has_permission(
        p_admin_user_id,
        'preferences.manage_self'
    ) THEN
        RAISE EXCEPTION 'Administrative access denied'
            USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT
        COALESCE(p.language, 'fr'),
        COALESCE(p.timezone, 'America/Toronto')
    FROM mby_admin.admin_users u
    LEFT JOIN mby_admin.admin_preferences p
      ON p.admin_user_id = u.id
    WHERE u.id = p_admin_user_id;
END;
$$;


REVOKE ALL ON FUNCTION mby_admin.get_preferences(p_admin_user_id uuid, p_auth_session_id uuid) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.get_preferences(p_admin_user_id uuid, p_auth_session_id uuid) OWNER TO mby_admin_owner;

--

-- Name: has_native_mfa_factor(uuid); Type: FUNCTION; Schema: mby_admin; Owner: postgres
--

CREATE FUNCTION mby_admin.has_native_mfa_factor(p_admin_user_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$

    SELECT EXISTS (

        SELECT 1
        FROM auth.mfa_factors f
        WHERE f.user_id = p_admin_user_id

    );

$$;


REVOKE ALL ON FUNCTION mby_admin.has_native_mfa_factor(p_admin_user_id uuid) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.has_native_mfa_factor(p_admin_user_id uuid) OWNER TO postgres;

--

-- Name: has_permission(uuid, text); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.has_permission(p_admin_user_id uuid, p_permission text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
    SELECT EXISTS (
        SELECT 1
        FROM mby_admin.admin_users u
        JOIN mby_admin.admin_user_roles ur
          ON ur.admin_user_id = u.id
        JOIN mby_admin.admin_role_permissions rp
          ON rp.role_code = ur.role_code
        WHERE u.id = p_admin_user_id
          AND u.is_active
          AND u.disabled_at IS NULL
          AND rp.permission_code = p_permission
    );
$$;


REVOKE ALL ON FUNCTION mby_admin.has_permission(p_admin_user_id uuid, p_permission text) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.has_permission(p_admin_user_id uuid, p_permission text) OWNER TO mby_admin_owner;

--

-- Name: has_recent_mfa(uuid, uuid); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.has_recent_mfa(p_admin_user_id uuid, p_auth_session_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
    SELECT
        mby_admin.is_session_valid(
            p_admin_user_id,
            p_auth_session_id
        )
        AND EXISTS (
            SELECT 1
            FROM mby_admin.admin_sessions s
            WHERE s.admin_user_id = p_admin_user_id
              AND s.auth_session_id = p_auth_session_id
              AND s.last_mfa_at <= statement_timestamp()
              AND s.last_mfa_at >
                  statement_timestamp() - interval '5 minutes'
        );
$$;


REVOKE ALL ON FUNCTION mby_admin.has_recent_mfa(p_admin_user_id uuid, p_auth_session_id uuid) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.has_recent_mfa(p_admin_user_id uuid, p_auth_session_id uuid) OWNER TO mby_admin_owner;

--

-- Name: inspect_mfa_recovery_state(uuid); Type: FUNCTION; Schema: mby_admin; Owner: postgres
--

CREATE FUNCTION mby_admin.inspect_mfa_recovery_state(p_admin_user_id uuid) RETURNS TABLE(administrator_exists boolean, administrator_active boolean, native_sessions bigint, native_factors bigint, native_verified_factors bigint, native_unverified_factors bigint, registered_pending_factors bigint, registered_approved_factors bigint, orphan_native_factors bigint, missing_native_factors bigint, open_mfa_sessions bigint, expired_mfa_sessions bigint, open_enrollment_authorizations bigint, open_verification_operations bigint, administrative_sessions bigint, recovery_state text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$

    WITH snapshot AS (

        SELECT

            EXISTS (
                SELECT 1
                FROM mby_admin.admin_users u
                WHERE u.id = p_admin_user_id
            ) AS administrator_exists,

            EXISTS (
                SELECT 1
                FROM mby_admin.admin_users u
                WHERE u.id = p_admin_user_id
                  AND u.is_active
            ) AS administrator_active,

            (
                SELECT count(*)
                FROM auth.sessions s
                WHERE s.user_id = p_admin_user_id
            ) AS native_sessions,

            (
                SELECT count(*)
                FROM auth.mfa_factors f
                WHERE f.user_id = p_admin_user_id
            ) AS native_factors,

            (
                SELECT count(*)
                FROM auth.mfa_factors f
                WHERE f.user_id = p_admin_user_id
                  AND f.status::text = 'verified'
            ) AS native_verified_factors,

            (
                SELECT count(*)
                FROM auth.mfa_factors f
                WHERE f.user_id = p_admin_user_id
                  AND f.status::text = 'unverified'
            ) AS native_unverified_factors,

            (
                SELECT count(*)
                FROM mby_admin.admin_mfa_approved_factors f
                WHERE f.admin_user_id = p_admin_user_id
                  AND f.approval_status = 'pending'
            ) AS registered_pending_factors,

            (
                SELECT count(*)
                FROM mby_admin.admin_mfa_approved_factors f
                WHERE f.admin_user_id = p_admin_user_id
                  AND f.approval_status = 'approved'
            ) AS registered_approved_factors,

            (
                SELECT count(*)
                FROM auth.mfa_factors f
                WHERE f.user_id = p_admin_user_id

                  AND NOT EXISTS (
                      SELECT 1
                      FROM mby_admin.admin_mfa_approved_factors r
                      WHERE r.factor_id = f.id
                        AND r.admin_user_id = p_admin_user_id
                        AND r.approval_status IN (
                            'pending',
                            'approved'
                        )
                  )
            ) AS orphan_native_factors,

            (
                SELECT count(*)
                FROM mby_admin.admin_mfa_approved_factors r
                WHERE r.admin_user_id = p_admin_user_id
                  AND r.approval_status IN (
                      'pending',
                      'approved'
                  )

                  AND NOT EXISTS (
                      SELECT 1
                      FROM auth.mfa_factors f
                      WHERE f.id = r.factor_id
                        AND f.user_id = p_admin_user_id
                  )
            ) AS missing_native_factors,

            (
                SELECT count(*)
                FROM mby_admin.admin_mfa_sessions s
                WHERE s.admin_user_id = p_admin_user_id
                  AND s.completed_at IS NULL
                  AND s.revoked_at IS NULL
                  AND s.expires_at > statement_timestamp()
            ) AS open_mfa_sessions,

            (
                SELECT count(*)
                FROM mby_admin.admin_mfa_sessions s
                WHERE s.admin_user_id = p_admin_user_id
                  AND s.completed_at IS NULL
                  AND s.revoked_at IS NULL
                  AND s.expires_at <= statement_timestamp()
            ) AS expired_mfa_sessions,

            (
                SELECT count(*)
                FROM
                    mby_admin.admin_mfa_enrollment_authorizations a
                WHERE a.admin_user_id = p_admin_user_id
                  AND a.consumed_at IS NULL
                  AND a.revoked_at IS NULL
                  AND a.expires_at > statement_timestamp()
            ) AS open_enrollment_authorizations,

            (
                SELECT count(*)
                FROM mby_admin.admin_mfa_verification_attempts v
                JOIN mby_admin.admin_mfa_sessions s
                  ON s.id = v.mfa_session_id
                WHERE s.admin_user_id = p_admin_user_id
                  AND v.status IN (
                      'reserved',
                      'challenge_bound'
                  )
            ) AS open_verification_operations,

            (
                SELECT count(*)
                FROM mby_admin.admin_sessions s
                WHERE s.admin_user_id = p_admin_user_id
                  AND s.revoked_at IS NULL
            ) AS administrative_sessions

    )

    SELECT

        d.*,

        CASE

            WHEN NOT d.administrator_exists
                THEN 'UNKNOWN_ADMINISTRATOR'

            WHEN d.orphan_native_factors > 0
              OR d.missing_native_factors > 0
              OR d.native_factors > 1
                THEN 'FACTOR_INCONSISTENCY'

            WHEN d.administrator_active
                THEN 'ACTIVE_ADMINISTRATOR_REVIEW'

            WHEN d.open_mfa_sessions > 0
                THEN 'ENROLLMENT_IN_PROGRESS'

            WHEN d.open_verification_operations > 0
              OR d.expired_mfa_sessions > 0
                THEN 'STALE_OPERATION_REVIEW'

            WHEN d.registered_approved_factors > 0
                THEN 'APPROVED_FACTOR_REVIEW'

            WHEN d.registered_pending_factors > 0
             AND d.native_verified_factors > 0
                THEN 'VERIFIED_FACTOR_REVIEW'

            WHEN d.registered_pending_factors > 0
                THEN 'ABANDONED_ENROLLMENT_REVIEW'

            WHEN d.native_sessions > 0
              OR d.administrative_sessions > 0
                THEN 'SESSION_REVIEW_REQUIRED'

            WHEN d.open_enrollment_authorizations > 0
                THEN 'AUTHORIZATION_ALREADY_ISSUED'

            WHEN d.native_factors = 0
             AND d.registered_pending_factors = 0
             AND d.registered_approved_factors = 0
                THEN 'READY_FOR_INITIAL_ENROLLMENT'

            ELSE 'MAINTENANCE_REVIEW_REQUIRED'

        END

    FROM snapshot d;

$$;


REVOKE ALL ON FUNCTION mby_admin.inspect_mfa_recovery_state(p_admin_user_id uuid) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.inspect_mfa_recovery_state(p_admin_user_id uuid) OWNER TO postgres;

--

-- Name: is_session_valid(uuid, uuid); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.is_session_valid(p_admin_user_id uuid, p_auth_session_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$

    SELECT EXISTS (

        SELECT 1

        FROM mby_admin.admin_sessions s

        JOIN mby_admin.admin_users u
          ON u.id = s.admin_user_id

        JOIN mby_admin.admin_mfa_approved_factors f
          ON f.admin_user_id = u.id
         AND f.approval_status = 'approved'
         AND f.factor_type = 'totp'
         AND f.revoked_at IS NULL

        WHERE s.admin_user_id = p_admin_user_id
          AND s.auth_session_id = p_auth_session_id

          AND s.revoked_at IS NULL

          AND u.is_active
          AND u.disabled_at IS NULL

          AND s.created_at <= statement_timestamp()

          AND s.expires_at > statement_timestamp()

          AND s.last_activity_at <= statement_timestamp()

          AND s.last_activity_at >
              statement_timestamp() - interval '15 minutes'

          AND s.last_mfa_at <= statement_timestamp()

          AND EXISTS (
              SELECT 1
              FROM mby_admin.admin_user_roles r
              WHERE r.admin_user_id = u.id
          )

          AND mby_admin.verify_native_auth_session(
              p_admin_user_id,
              p_auth_session_id,
              'aal2'
          )

          AND mby_admin.verify_auth_mfa_binding(
              p_admin_user_id,
              p_auth_session_id,
              f.factor_id
          )

    );

$$;


REVOKE ALL ON FUNCTION mby_admin.is_session_valid(p_admin_user_id uuid, p_auth_session_id uuid) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.is_session_valid(p_admin_user_id uuid, p_auth_session_id uuid) OWNER TO mby_admin_owner;

--

-- Name: issue_mfa_enrollment_authorization(uuid, text); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.issue_mfa_enrollment_authorization(p_admin_user_id uuid, p_authorization_hash text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
DECLARE
    v_now timestamptz;
    v_authorization_id uuid;
BEGIN

    -- Validate input without storing plaintext credentials.

    IF p_admin_user_id IS NULL
       OR p_authorization_hash IS NULL
       OR p_authorization_hash !~ '^[0-9a-f]{64}$'
    THEN
        RAISE EXCEPTION
            'Invalid enrollment authorization input'
            USING ERRCODE = '22023';
    END IF;

    -- Serialize operations for this administrator.

    PERFORM 1
    FROM mby_admin.admin_users
    WHERE id = p_admin_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN NULL;
    END IF;

    v_now := clock_timestamp();

    -- Restrict initial enrollment to pending Owners.

    IF mby_admin.get_identity_eligibility(
        p_admin_user_id
    ) IS DISTINCT FROM 'pending_mfa'
    THEN
        RETURN NULL;
    END IF;

    -- Do not issue an initial authorization when
    -- a pending or approved factor already exists.

    IF EXISTS (
        SELECT 1
        FROM mby_admin.admin_mfa_approved_factors
        WHERE admin_user_id = p_admin_user_id
          AND approval_status IN (
              'pending',
              'approved'
          )
    ) THEN
        RETURN NULL;
    END IF;

    -- Native factors may exist even if application
    -- enrollment did not finish successfully.

    IF mby_admin.has_native_mfa_factor(
        p_admin_user_id
    ) THEN

        PERFORM mby_admin.write_audit_event(
            NULL,
            'mfa.enrollment.recovery_required',
            'denied',
            'admin_user',
            p_admin_user_id,
            'native_factor_exists'
        );

        RETURN NULL;

    END IF;

    -- Prevent reuse of an authorization hash.

    IF EXISTS (
        SELECT 1
        FROM mby_admin.admin_mfa_enrollment_authorizations
        WHERE authorization_hash =
              p_authorization_hash
    ) THEN
        RETURN NULL;
    END IF;

    -- Close expired authorizations.

    UPDATE
        mby_admin.admin_mfa_enrollment_authorizations
    SET revoked_at = v_now
    WHERE admin_user_id = p_admin_user_id
      AND consumed_at IS NULL
      AND revoked_at IS NULL
      AND expires_at <= v_now;

    -- Never silently replace an unexpired authorization.

    IF EXISTS (
        SELECT 1
        FROM mby_admin.admin_mfa_enrollment_authorizations
        WHERE admin_user_id = p_admin_user_id
          AND consumed_at IS NULL
          AND revoked_at IS NULL
    ) THEN
        RETURN NULL;
    END IF;

    -- An existing open MFA session must be completed
    -- or revoked before issuing another authorization.

    IF EXISTS (
        SELECT 1
        FROM mby_admin.admin_mfa_sessions
        WHERE admin_user_id = p_admin_user_id
          AND completed_at IS NULL
          AND revoked_at IS NULL
          AND expires_at > v_now
    ) THEN
        RETURN NULL;
    END IF;

    -- Create the single-use authorization.

    INSERT INTO
        mby_admin.admin_mfa_enrollment_authorizations (
            admin_user_id,
            authorization_hash,
            created_at,
            expires_at
        )
    VALUES (
        p_admin_user_id,
        p_authorization_hash,
        v_now,
        v_now + interval '10 minutes'
    )
    RETURNING id INTO v_authorization_id;

    -- Record metadata only.

    PERFORM mby_admin.write_audit_event(
        NULL,
        'mfa.enrollment.authorization.issued',
        'success',
        'mfa_authorization',
        v_authorization_id,
        NULL
    );

    RETURN v_authorization_id;

END;
$_$;


REVOKE ALL ON FUNCTION mby_admin.issue_mfa_enrollment_authorization(p_admin_user_id uuid, p_authorization_hash text) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.issue_mfa_enrollment_authorization(p_admin_user_id uuid, p_authorization_hash text) OWNER TO mby_admin_owner;

--

-- Name: purge_expired_login_attempts(); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.purge_expired_login_attempts() RETURNS bigint
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE
    v_deleted bigint;
BEGIN

    DELETE FROM mby_admin.admin_login_attempts
    WHERE expires_at <= clock_timestamp();

    GET DIAGNOSTICS v_deleted = ROW_COUNT;

    RETURN v_deleted;

END;
$$;


REVOKE ALL ON FUNCTION mby_admin.purge_expired_login_attempts() FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.purge_expired_login_attempts() OWNER TO mby_admin_owner;

--

-- Name: register_pending_mfa_factor(uuid, uuid, uuid); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.register_pending_mfa_factor(p_admin_user_id uuid, p_auth_session_id uuid, p_factor_id uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE
    v_now timestamptz;
    v_session mby_admin.admin_mfa_sessions%ROWTYPE;
    v_authorized_at timestamptz;
BEGIN

    IF p_admin_user_id IS NULL
       OR p_auth_session_id IS NULL
       OR p_factor_id IS NULL
    THEN
        RAISE EXCEPTION
            'Invalid MFA factor registration input'
            USING ERRCODE = '22023';
    END IF;

    -- Serialize operations per administrative identity.

    PERFORM 1
    FROM mby_admin.admin_users
    WHERE id = p_admin_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    IF mby_admin.get_identity_eligibility(
        p_admin_user_id
    ) IS DISTINCT FROM 'pending_mfa'
    THEN
        RETURN false;
    END IF;

    SELECT *
    INTO v_session
    FROM mby_admin.admin_mfa_sessions
    WHERE admin_user_id = p_admin_user_id
      AND auth_session_id = p_auth_session_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    v_now := clock_timestamp();

    IF v_session.purpose <> 'initial_enrollment'
       OR v_session.revoked_at IS NOT NULL
       OR v_session.completed_at IS NOT NULL
       OR v_session.expires_at <= v_now
       OR v_session.attempt_count <> 0
    THEN
        RETURN false;
    END IF;

    -- Enrollment authorization must already be consumed.

    SELECT consumed_at
    INTO v_authorized_at
    FROM mby_admin.admin_mfa_enrollment_authorizations
    WHERE admin_user_id = p_admin_user_id
      AND consumed_by_session_id = v_session.id
      AND consumed_at IS NOT NULL
      AND revoked_at IS NULL;

    IF v_authorized_at IS NULL THEN
        RETURN false;
    END IF;

    -- Reject replacement or reuse of registered factors.

    IF EXISTS (

        SELECT 1
        FROM mby_admin.admin_mfa_approved_factors
        WHERE factor_id = p_factor_id

           OR (
               admin_user_id = p_admin_user_id
               AND approval_status IN (
                   'pending', 'approved'
               )
           )

    ) THEN
        RETURN false;
    END IF;

    -- Require an unverified native TOTP factor created
    -- after the enrollment authorization was consumed.

    IF NOT mby_admin.verify_auth_totp_factor(
        p_admin_user_id,
        p_factor_id,
        'unverified',
        v_authorized_at
    ) THEN
        RETURN false;
    END IF;

    INSERT INTO mby_admin.admin_mfa_approved_factors (
        factor_id,
        admin_user_id,
        enrollment_session_id,
        factor_type,
        approval_status,
        created_at
    )
    VALUES (
        p_factor_id,
        p_admin_user_id,
        v_session.id,
        'totp',
        'pending',
        clock_timestamp()
    );

    PERFORM mby_admin.write_audit_event(
        p_admin_user_id,
        'mfa.factor.registered',
        'success',
        'mfa_factor',
        p_factor_id,
        NULL
    );

    RETURN true;

END;
$$;


REVOKE ALL ON FUNCTION mby_admin.register_pending_mfa_factor(p_admin_user_id uuid, p_auth_session_id uuid, p_factor_id uuid) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.register_pending_mfa_factor(p_admin_user_id uuid, p_auth_session_id uuid, p_factor_id uuid) OWNER TO mby_admin_owner;

--

-- Name: revoke_mfa_session(uuid, uuid, text); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.revoke_mfa_session(p_admin_user_id uuid, p_auth_session_id uuid, p_reason text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE
    v_session_id uuid;
BEGIN

    IF p_admin_user_id IS NULL
       OR p_auth_session_id IS NULL
       OR p_reason IS NULL
       OR p_reason NOT IN (
           'attempt_limit',
           'expired',
           'cancelled',
           'superseded',
           'auth_session_invalid',
           'security_policy',
           'maintenance'
       )
    THEN
        RAISE EXCEPTION
            'Invalid MFA revocation input'
            USING ERRCODE = '22023';
    END IF;

    -- Consistent locking order:
    -- administrative user before session.

    PERFORM 1
    FROM mby_admin.admin_users
    WHERE id = p_admin_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    UPDATE mby_admin.admin_mfa_sessions
    SET
        revoked_at = clock_timestamp(),
        revocation_reason = p_reason
    WHERE admin_user_id = p_admin_user_id
      AND auth_session_id = p_auth_session_id
      AND completed_at IS NULL
      AND revoked_at IS NULL

    RETURNING id INTO v_session_id;

    IF v_session_id IS NULL THEN
        RETURN false;
    END IF;

    PERFORM mby_admin.write_audit_event(
        p_admin_user_id,
        'mfa.session.revoked',
        'success',
        'mfa_session',
        v_session_id,
        p_reason
    );

    RETURN true;

END;
$$;


REVOKE ALL ON FUNCTION mby_admin.revoke_mfa_session(p_admin_user_id uuid, p_auth_session_id uuid, p_reason text) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.revoke_mfa_session(p_admin_user_id uuid, p_auth_session_id uuid, p_reason text) OWNER TO mby_admin_owner;

--

-- Name: save_preferences(uuid, uuid, text, text); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.save_preferences(p_admin_user_id uuid, p_auth_session_id uuid, p_language text, p_timezone text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
BEGIN
    IF NOT mby_admin.is_session_valid(
        p_admin_user_id,
        p_auth_session_id
    ) OR NOT mby_admin.has_permission(
        p_admin_user_id,
        'preferences.manage_self'
    ) THEN
        RAISE EXCEPTION 'Administrative access denied'
            USING ERRCODE = '42501';
    END IF;

    INSERT INTO mby_admin.admin_preferences (
        admin_user_id,
        language,
        timezone,
        updated_at
    )
    VALUES (
        p_admin_user_id,
        p_language,
        p_timezone,
        clock_timestamp()
    )
    ON CONFLICT (admin_user_id)
    DO UPDATE SET
        language = EXCLUDED.language,
        timezone = EXCLUDED.timezone,
        updated_at = EXCLUDED.updated_at;

    PERFORM mby_admin.write_audit_event(
        p_admin_user_id,
        'preferences.updated',
        'success',
        'admin_preferences',
        p_admin_user_id,
        NULL
    );
END;
$$;


REVOKE ALL ON FUNCTION mby_admin.save_preferences(p_admin_user_id uuid, p_auth_session_id uuid, p_language text, p_timezone text) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.save_preferences(p_admin_user_id uuid, p_auth_session_id uuid, p_language text, p_timezone text) OWNER TO mby_admin_owner;

--

-- Name: verify_auth_mfa_binding(uuid, uuid, uuid); Type: FUNCTION; Schema: mby_admin; Owner: postgres
--

CREATE FUNCTION mby_admin.verify_auth_mfa_binding(p_admin_user_id uuid, p_auth_session_id uuid, p_factor_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
    SELECT EXISTS (

        SELECT 1
        FROM auth.sessions s

        JOIN auth.mfa_factors f
            ON f.id = s.factor_id
           AND f.user_id = s.user_id

        WHERE s.id = p_auth_session_id
          AND s.user_id = p_admin_user_id
          AND s.factor_id = p_factor_id
          AND s.aal::text = 'aal2'
          AND f.factor_type::text = 'totp'
          AND f.status::text = 'verified'
          AND s.created_at <= statement_timestamp()
          AND (
              s.not_after IS NULL
              OR s.not_after > statement_timestamp()
          )

    );
$$;


REVOKE ALL ON FUNCTION mby_admin.verify_auth_mfa_binding(p_admin_user_id uuid, p_auth_session_id uuid, p_factor_id uuid) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.verify_auth_mfa_binding(p_admin_user_id uuid, p_auth_session_id uuid, p_factor_id uuid) OWNER TO postgres;

--

-- Name: verify_auth_totp_factor(uuid, uuid, text, timestamp with time zone); Type: FUNCTION; Schema: mby_admin; Owner: postgres
--

CREATE FUNCTION mby_admin.verify_auth_totp_factor(p_admin_user_id uuid, p_factor_id uuid, p_expected_status text, p_created_not_before timestamp with time zone) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
    SELECT EXISTS (

        SELECT 1
        FROM auth.mfa_factors f

        WHERE f.id = p_factor_id
          AND f.user_id = p_admin_user_id
          AND f.factor_type::text = 'totp'
          AND p_expected_status IN (
              'unverified',
              'verified'
          )
          AND f.status::text = p_expected_status
          AND f.created_at >= p_created_not_before
          AND f.created_at <= statement_timestamp()

    );
$$;


REVOKE ALL ON FUNCTION mby_admin.verify_auth_totp_factor(p_admin_user_id uuid, p_factor_id uuid, p_expected_status text, p_created_not_before timestamp with time zone) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.verify_auth_totp_factor(p_admin_user_id uuid, p_factor_id uuid, p_expected_status text, p_created_not_before timestamp with time zone) OWNER TO postgres;

--

-- Name: verify_native_auth_session(uuid, uuid, text); Type: FUNCTION; Schema: mby_admin; Owner: postgres
--

CREATE FUNCTION mby_admin.verify_native_auth_session(p_admin_user_id uuid, p_auth_session_id uuid, p_expected_aal text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
    SELECT EXISTS (

        SELECT 1
        FROM auth.sessions s

        WHERE s.id = p_auth_session_id
          AND s.user_id = p_admin_user_id

          AND p_expected_aal IN (
              'aal1',
              'aal2'
          )

          AND s.aal::text = p_expected_aal

          AND (
              p_expected_aal <> 'aal1'

              OR s.created_at + interval '5 minutes'
                 > statement_timestamp()
          )

          AND s.created_at <= statement_timestamp()

          AND (
              s.not_after IS NULL
              OR s.not_after > statement_timestamp()
          )

    );
$$;


REVOKE ALL ON FUNCTION mby_admin.verify_native_auth_session(p_admin_user_id uuid, p_auth_session_id uuid, p_expected_aal text) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.verify_native_auth_session(p_admin_user_id uuid, p_auth_session_id uuid, p_expected_aal text) OWNER TO postgres;

--

-- Name: verify_native_mfa_challenge(uuid, uuid, uuid, boolean, timestamp with time zone, timestamp with time zone, timestamp with time zone); Type: FUNCTION; Schema: mby_admin; Owner: postgres
--

CREATE FUNCTION mby_admin.verify_native_mfa_challenge(p_admin_user_id uuid, p_factor_id uuid, p_challenge_id uuid, p_expected_verified boolean, p_created_not_before timestamp with time zone, p_verified_not_before timestamp with time zone, p_valid_until timestamp with time zone) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$

    SELECT EXISTS (

        SELECT 1
        FROM auth.mfa_challenges c

        JOIN auth.mfa_factors f
          ON f.id = c.factor_id

        WHERE c.id = p_challenge_id
          AND c.factor_id = p_factor_id
          AND f.user_id = p_admin_user_id
          AND f.factor_type::text = 'totp'

          AND p_valid_until >
              statement_timestamp()

          AND c.created_at >=
              p_created_not_before

          AND c.created_at <=
              statement_timestamp()

          AND c.created_at <
              p_valid_until

          AND (

              (
                  p_expected_verified IS FALSE
                  AND c.verified_at IS NULL
              )

              OR

              (
                  p_expected_verified IS TRUE
                  AND f.status::text = 'verified'

                  AND p_verified_not_before IS NOT NULL

                  AND c.verified_at IS NOT NULL

                  AND c.verified_at >= c.created_at

                  AND c.verified_at >=
                      p_verified_not_before

                  AND c.verified_at <=
                      statement_timestamp()

                  AND c.verified_at <
                      p_valid_until
              )

          )

    );

$$;


REVOKE ALL ON FUNCTION mby_admin.verify_native_mfa_challenge(p_admin_user_id uuid, p_factor_id uuid, p_challenge_id uuid, p_expected_verified boolean, p_created_not_before timestamp with time zone, p_verified_not_before timestamp with time zone, p_valid_until timestamp with time zone) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.verify_native_mfa_challenge(p_admin_user_id uuid, p_factor_id uuid, p_challenge_id uuid, p_expected_verified boolean, p_created_not_before timestamp with time zone, p_verified_not_before timestamp with time zone, p_valid_until timestamp with time zone) OWNER TO postgres;

--

-- Name: write_audit_event(uuid, text, text, text, uuid, text); Type: FUNCTION; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE FUNCTION mby_admin.write_audit_event(p_actor_id uuid, p_event_code text, p_outcome text, p_object_type text DEFAULT NULL::text, p_object_id uuid DEFAULT NULL::uuid, p_reason_code text DEFAULT NULL::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE
    v_event_id uuid;
BEGIN
    INSERT INTO mby_admin.admin_audit_events (
        actor_id,
        event_code,
        outcome,
        object_type,
        object_id,
        reason_code
    )
    VALUES (
        p_actor_id,
        p_event_code,
        p_outcome,
        p_object_type,
        p_object_id,
        p_reason_code
    )
    RETURNING id INTO v_event_id;

    RETURN v_event_id;
END;
$$;


REVOKE ALL ON FUNCTION mby_admin.write_audit_event(p_actor_id uuid, p_event_code text, p_outcome text, p_object_type text, p_object_id uuid, p_reason_code text) FROM PUBLIC, anon, authenticated, service_role, mby_admin_app, mby_admin_login;
ALTER FUNCTION mby_admin.write_audit_event(p_actor_id uuid, p_event_code text, p_outcome text, p_object_type text, p_object_id uuid, p_reason_code text) OWNER TO mby_admin_owner;

--

-- Name: FUNCTION api_abort_admin_refresh(p_handle_hash text, p_refresh_id uuid, p_expected_version bigint); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.api_abort_admin_refresh(p_handle_hash text, p_refresh_id uuid, p_expected_version bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.api_abort_admin_refresh(p_handle_hash text, p_refresh_id uuid, p_expected_version bigint) TO mby_admin_app;


--

-- Name: FUNCTION api_apply_admin_retention_decision(p_admin_user_id uuid, p_auth_session_id uuid, p_submission_id uuid, p_expected_updated_at timestamp with time zone, p_action text, p_reason_code text, p_justification text, p_hold_review_due_at timestamp with time zone, p_purge_risk_confirmed boolean, p_review_checks jsonb); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.api_apply_admin_retention_decision(p_admin_user_id uuid, p_auth_session_id uuid, p_submission_id uuid, p_expected_updated_at timestamp with time zone, p_action text, p_reason_code text, p_justification text, p_hold_review_due_at timestamp with time zone, p_purge_risk_confirmed boolean, p_review_checks jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.api_apply_admin_retention_decision(p_admin_user_id uuid, p_auth_session_id uuid, p_submission_id uuid, p_expected_updated_at timestamp with time zone, p_action text, p_reason_code text, p_justification text, p_hold_review_due_at timestamp with time zone, p_purge_risk_confirmed boolean, p_review_checks jsonb) TO mby_admin_app;


--

-- Name: FUNCTION api_authorize_admin_session(p_admin_user_id uuid, p_auth_session_id uuid, p_permission text); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.api_authorize_admin_session(p_admin_user_id uuid, p_auth_session_id uuid, p_permission text) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.api_authorize_admin_session(p_admin_user_id uuid, p_auth_session_id uuid, p_permission text) TO mby_admin_app;


--

-- Name: FUNCTION api_begin_mfa_session(p_admin_user_id uuid, p_auth_session_id uuid, p_authorization_hash text); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.api_begin_mfa_session(p_admin_user_id uuid, p_auth_session_id uuid, p_authorization_hash text) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.api_begin_mfa_session(p_admin_user_id uuid, p_auth_session_id uuid, p_authorization_hash text) TO mby_admin_app;


--

-- Name: FUNCTION api_bind_mfa_challenge(p_admin_user_id uuid, p_auth_session_id uuid, p_operation_id uuid, p_challenge_id uuid); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.api_bind_mfa_challenge(p_admin_user_id uuid, p_auth_session_id uuid, p_operation_id uuid, p_challenge_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.api_bind_mfa_challenge(p_admin_user_id uuid, p_auth_session_id uuid, p_operation_id uuid, p_challenge_id uuid) TO mby_admin_app;


--

-- Name: FUNCTION api_cancel_mfa_session(p_admin_user_id uuid, p_auth_session_id uuid); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.api_cancel_mfa_session(p_admin_user_id uuid, p_auth_session_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.api_cancel_mfa_session(p_admin_user_id uuid, p_auth_session_id uuid) TO mby_admin_app;


--

-- Name: FUNCTION api_complete_admin_refresh(p_handle_hash text, p_refresh_id uuid, p_expected_version bigint, p_ciphertext text); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.api_complete_admin_refresh(p_handle_hash text, p_refresh_id uuid, p_expected_version bigint, p_ciphertext text) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.api_complete_admin_refresh(p_handle_hash text, p_refresh_id uuid, p_expected_version bigint, p_ciphertext text) TO mby_admin_app;


--

-- Name: FUNCTION api_complete_mfa_verification(p_admin_user_id uuid, p_auth_session_id uuid, p_operation_id uuid); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.api_complete_mfa_verification(p_admin_user_id uuid, p_auth_session_id uuid, p_operation_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.api_complete_mfa_verification(p_admin_user_id uuid, p_auth_session_id uuid, p_operation_id uuid) TO mby_admin_app;


--

-- Name: FUNCTION api_create_admin_session(p_admin_user_id uuid, p_auth_session_id uuid, p_operation_id uuid); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.api_create_admin_session(p_admin_user_id uuid, p_auth_session_id uuid, p_operation_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.api_create_admin_session(p_admin_user_id uuid, p_auth_session_id uuid, p_operation_id uuid) TO mby_admin_app;


--

-- Name: FUNCTION api_fail_mfa_verification(p_admin_user_id uuid, p_auth_session_id uuid, p_operation_id uuid, p_uncertain boolean); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.api_fail_mfa_verification(p_admin_user_id uuid, p_auth_session_id uuid, p_operation_id uuid, p_uncertain boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.api_fail_mfa_verification(p_admin_user_id uuid, p_auth_session_id uuid, p_operation_id uuid, p_uncertain boolean) TO mby_admin_app;


--

-- Name: FUNCTION api_get_admin_credentials(p_handle_hash text); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.api_get_admin_credentials(p_handle_hash text) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.api_get_admin_credentials(p_handle_hash text) TO mby_admin_app;


--

-- Name: FUNCTION api_get_admin_history(p_admin_user_id uuid, p_auth_session_id uuid, p_module text, p_outcome text, p_event_code text, p_from timestamp with time zone, p_to timestamp with time zone, p_limit integer, p_offset integer); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.api_get_admin_history(p_admin_user_id uuid, p_auth_session_id uuid, p_module text, p_outcome text, p_event_code text, p_from timestamp with time zone, p_to timestamp with time zone, p_limit integer, p_offset integer) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.api_get_admin_history(p_admin_user_id uuid, p_auth_session_id uuid, p_module text, p_outcome text, p_event_code text, p_from timestamp with time zone, p_to timestamp with time zone, p_limit integer, p_offset integer) TO mby_admin_app;


--

-- Name: FUNCTION api_get_admin_hold_summary(p_admin_user_id uuid, p_auth_session_id uuid); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.api_get_admin_hold_summary(p_admin_user_id uuid, p_auth_session_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.api_get_admin_hold_summary(p_admin_user_id uuid, p_auth_session_id uuid) TO mby_admin_app;


--

-- Name: FUNCTION api_get_admin_infrastructure(p_admin_id uuid, p_auth_session_id uuid, p_search text, p_category text, p_status text, p_limit integer, p_offset integer); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.api_get_admin_infrastructure(p_admin_id uuid, p_auth_session_id uuid, p_search text, p_category text, p_status text, p_limit integer, p_offset integer) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.api_get_admin_infrastructure(p_admin_id uuid, p_auth_session_id uuid, p_search text, p_category text, p_status text, p_limit integer, p_offset integer) TO mby_admin_app;


--

-- Name: FUNCTION api_get_admin_infrastructure_detail(p_admin_id uuid, p_auth_session_id uuid, p_service_id uuid); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.api_get_admin_infrastructure_detail(p_admin_id uuid, p_auth_session_id uuid, p_service_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.api_get_admin_infrastructure_detail(p_admin_id uuid, p_auth_session_id uuid, p_service_id uuid) TO mby_admin_app;


--

-- Name: FUNCTION api_get_admin_notifications(p_admin_user_id uuid, p_auth_session_id uuid, p_status text, p_event_type text, p_language text, p_from timestamp with time zone, p_to timestamp with time zone, p_limit integer, p_offset integer); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.api_get_admin_notifications(p_admin_user_id uuid, p_auth_session_id uuid, p_status text, p_event_type text, p_language text, p_from timestamp with time zone, p_to timestamp with time zone, p_limit integer, p_offset integer) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.api_get_admin_notifications(p_admin_user_id uuid, p_auth_session_id uuid, p_status text, p_event_type text, p_language text, p_from timestamp with time zone, p_to timestamp with time zone, p_limit integer, p_offset integer) TO mby_admin_app;


--

-- Name: FUNCTION api_get_admin_retention(p_admin_user_id uuid, p_auth_session_id uuid, p_filter text, p_limit integer, p_offset integer); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.api_get_admin_retention(p_admin_user_id uuid, p_auth_session_id uuid, p_filter text, p_limit integer, p_offset integer) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.api_get_admin_retention(p_admin_user_id uuid, p_auth_session_id uuid, p_filter text, p_limit integer, p_offset integer) TO mby_admin_app;


--

-- Name: FUNCTION api_get_admin_retention_detail(p_admin_user_id uuid, p_auth_session_id uuid, p_submission_id uuid); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.api_get_admin_retention_detail(p_admin_user_id uuid, p_auth_session_id uuid, p_submission_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.api_get_admin_retention_detail(p_admin_user_id uuid, p_auth_session_id uuid, p_submission_id uuid) TO mby_admin_app;


--

-- Name: FUNCTION api_get_admin_retention_jobs(p_admin_user_id uuid, p_auth_session_id uuid); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.api_get_admin_retention_jobs(p_admin_user_id uuid, p_auth_session_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.api_get_admin_retention_jobs(p_admin_user_id uuid, p_auth_session_id uuid) TO mby_admin_app;


--

-- Name: FUNCTION api_get_admin_session(p_admin_user_id uuid, p_auth_session_id uuid); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.api_get_admin_session(p_admin_user_id uuid, p_auth_session_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.api_get_admin_session(p_admin_user_id uuid, p_auth_session_id uuid) TO mby_admin_app;


--

-- Name: FUNCTION api_get_expected_mfa_factor(p_admin_user_id uuid, p_auth_session_id uuid); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.api_get_expected_mfa_factor(p_admin_user_id uuid, p_auth_session_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.api_get_expected_mfa_factor(p_admin_user_id uuid, p_auth_session_id uuid) TO mby_admin_app;


--

-- Name: FUNCTION api_get_mfa_session(p_admin_user_id uuid, p_auth_session_id uuid); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.api_get_mfa_session(p_admin_user_id uuid, p_auth_session_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.api_get_mfa_session(p_admin_user_id uuid, p_auth_session_id uuid) TO mby_admin_app;


--

-- Name: FUNCTION api_get_recommendation_detail(p_admin_user_id uuid, p_auth_session_id uuid, p_submission_id uuid); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.api_get_recommendation_detail(p_admin_user_id uuid, p_auth_session_id uuid, p_submission_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.api_get_recommendation_detail(p_admin_user_id uuid, p_auth_session_id uuid, p_submission_id uuid) TO mby_admin_app;


--

-- Name: FUNCTION api_list_recommendations(p_admin_user_id uuid, p_auth_session_id uuid, p_search text, p_status text, p_language text, p_limit integer, p_offset integer); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.api_list_recommendations(p_admin_user_id uuid, p_auth_session_id uuid, p_search text, p_status text, p_language text, p_limit integer, p_offset integer) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.api_list_recommendations(p_admin_user_id uuid, p_auth_session_id uuid, p_search text, p_status text, p_language text, p_limit integer, p_offset integer) TO mby_admin_app;


--

-- Name: FUNCTION api_moderate_recommendation(p_admin_user_id uuid, p_auth_session_id uuid, p_submission_id uuid, p_action text, p_expected_status text, p_expected_updated_at timestamp with time zone, p_confirmed boolean, p_checks jsonb, p_reason text, p_preview_fingerprint text); Type: ACL; Schema: mby_admin; Owner: postgres
--

REVOKE ALL ON FUNCTION mby_admin.api_moderate_recommendation(p_admin_user_id uuid, p_auth_session_id uuid, p_submission_id uuid, p_action text, p_expected_status text, p_expected_updated_at timestamp with time zone, p_confirmed boolean, p_checks jsonb, p_reason text, p_preview_fingerprint text) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.api_moderate_recommendation(p_admin_user_id uuid, p_auth_session_id uuid, p_submission_id uuid, p_action text, p_expected_status text, p_expected_updated_at timestamp with time zone, p_confirmed boolean, p_checks jsonb, p_reason text, p_preview_fingerprint text) TO mby_admin_app;


--

-- Name: FUNCTION api_preview_recommendation(p_admin_user_id uuid, p_auth_session_id uuid, p_submission_id uuid); Type: ACL; Schema: mby_admin; Owner: postgres
--

REVOKE ALL ON FUNCTION mby_admin.api_preview_recommendation(p_admin_user_id uuid, p_auth_session_id uuid, p_submission_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.api_preview_recommendation(p_admin_user_id uuid, p_auth_session_id uuid, p_submission_id uuid) TO mby_admin_app;


--

-- Name: FUNCTION api_purge_admin_credentials(); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.api_purge_admin_credentials() FROM PUBLIC;


--

-- Name: FUNCTION api_recommendation_summary(p_admin_user_id uuid, p_auth_session_id uuid); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.api_recommendation_summary(p_admin_user_id uuid, p_auth_session_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.api_recommendation_summary(p_admin_user_id uuid, p_auth_session_id uuid) TO mby_admin_app;


--

-- Name: FUNCTION api_record_admin_infrastructure_expense(p_admin_id uuid, p_auth_session_id uuid, p_service_id uuid, p_expected_updated_at timestamp with time zone, p_expense_id uuid, p_amount numeric, p_paid_on date, p_period_start date, p_period_end date, p_invoice_reference text, p_notes text); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.api_record_admin_infrastructure_expense(p_admin_id uuid, p_auth_session_id uuid, p_service_id uuid, p_expected_updated_at timestamp with time zone, p_expense_id uuid, p_amount numeric, p_paid_on date, p_period_start date, p_period_end date, p_invoice_reference text, p_notes text) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.api_record_admin_infrastructure_expense(p_admin_id uuid, p_auth_session_id uuid, p_service_id uuid, p_expected_updated_at timestamp with time zone, p_expense_id uuid, p_amount numeric, p_paid_on date, p_period_start date, p_period_end date, p_invoice_reference text, p_notes text) TO mby_admin_app;


--

-- Name: FUNCTION api_register_mfa_factor(p_admin_user_id uuid, p_auth_session_id uuid, p_factor_id uuid); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.api_register_mfa_factor(p_admin_user_id uuid, p_auth_session_id uuid, p_factor_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.api_register_mfa_factor(p_admin_user_id uuid, p_auth_session_id uuid, p_factor_id uuid) TO mby_admin_app;


--

-- Name: FUNCTION api_reserve_admin_refresh(p_handle_hash text, p_expected_version bigint); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.api_reserve_admin_refresh(p_handle_hash text, p_expected_version bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.api_reserve_admin_refresh(p_handle_hash text, p_expected_version bigint) TO mby_admin_app;


--

-- Name: FUNCTION api_reserve_mfa_enrollment(p_admin_user_id uuid, p_auth_session_id uuid); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.api_reserve_mfa_enrollment(p_admin_user_id uuid, p_auth_session_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.api_reserve_mfa_enrollment(p_admin_user_id uuid, p_auth_session_id uuid) TO mby_admin_app;


--

-- Name: FUNCTION api_reserve_mfa_verification(p_admin_user_id uuid, p_auth_session_id uuid); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.api_reserve_mfa_verification(p_admin_user_id uuid, p_auth_session_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.api_reserve_mfa_verification(p_admin_user_id uuid, p_auth_session_id uuid) TO mby_admin_app;


--

-- Name: FUNCTION api_revoke_admin_session(p_admin_user_id uuid, p_auth_session_id uuid, p_reason text); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.api_revoke_admin_session(p_admin_user_id uuid, p_auth_session_id uuid, p_reason text) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.api_revoke_admin_session(p_admin_user_id uuid, p_auth_session_id uuid, p_reason text) TO mby_admin_app;


--

-- Name: FUNCTION api_revoke_admin_session_by_handle(p_handle_hash text); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.api_revoke_admin_session_by_handle(p_handle_hash text) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.api_revoke_admin_session_by_handle(p_handle_hash text) TO mby_admin_app;


--

-- Name: FUNCTION api_save_admin_infrastructure_charge(p_admin_id uuid, p_auth_session_id uuid, p_service_id uuid, p_expected_updated_at timestamp with time zone, p_name text, p_category text, p_provider text, p_environment text, p_amount numeric, p_frequency text, p_nature text, p_started_on date, p_renewal_on date, p_notes text); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.api_save_admin_infrastructure_charge(p_admin_id uuid, p_auth_session_id uuid, p_service_id uuid, p_expected_updated_at timestamp with time zone, p_name text, p_category text, p_provider text, p_environment text, p_amount numeric, p_frequency text, p_nature text, p_started_on date, p_renewal_on date, p_notes text) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.api_save_admin_infrastructure_charge(p_admin_id uuid, p_auth_session_id uuid, p_service_id uuid, p_expected_updated_at timestamp with time zone, p_name text, p_category text, p_provider text, p_environment text, p_amount numeric, p_frequency text, p_nature text, p_started_on date, p_renewal_on date, p_notes text) TO mby_admin_app;


--

-- Name: FUNCTION api_search_admin_retention(p_admin_user_id uuid, p_auth_session_id uuid, p_filter text, p_limit integer, p_offset integer, p_search text); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.api_search_admin_retention(p_admin_user_id uuid, p_auth_session_id uuid, p_filter text, p_limit integer, p_offset integer, p_search text) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.api_search_admin_retention(p_admin_user_id uuid, p_auth_session_id uuid, p_filter text, p_limit integer, p_offset integer, p_search text) TO mby_admin_app;


--

-- Name: FUNCTION api_set_admin_infrastructure_status(p_admin_id uuid, p_auth_session_id uuid, p_service_id uuid, p_expected_updated_at timestamp with time zone, p_status text); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.api_set_admin_infrastructure_status(p_admin_id uuid, p_auth_session_id uuid, p_service_id uuid, p_expected_updated_at timestamp with time zone, p_status text) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.api_set_admin_infrastructure_status(p_admin_id uuid, p_auth_session_id uuid, p_service_id uuid, p_expected_updated_at timestamp with time zone, p_status text) TO mby_admin_app;


--

-- Name: FUNCTION api_store_admin_credentials(p_admin_user_id uuid, p_auth_session_id uuid, p_handle_hash text, p_ciphertext text); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.api_store_admin_credentials(p_admin_user_id uuid, p_auth_session_id uuid, p_handle_hash text, p_ciphertext text) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.api_store_admin_credentials(p_admin_user_id uuid, p_auth_session_id uuid, p_handle_hash text, p_ciphertext text) TO mby_admin_app;


--

-- Name: FUNCTION api_touch_admin_session(p_admin_user_id uuid, p_auth_session_id uuid); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.api_touch_admin_session(p_admin_user_id uuid, p_auth_session_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.api_touch_admin_session(p_admin_user_id uuid, p_auth_session_id uuid) TO mby_admin_app;


--

-- Name: FUNCTION api_update_admin_infrastructure_pricing(p_admin_id uuid, p_auth_session_id uuid, p_service_id uuid, p_expected_updated_at timestamp with time zone, p_amount numeric, p_frequency text, p_nature text, p_renewal_on date, p_reason text, p_comment text); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.api_update_admin_infrastructure_pricing(p_admin_id uuid, p_auth_session_id uuid, p_service_id uuid, p_expected_updated_at timestamp with time zone, p_amount numeric, p_frequency text, p_nature text, p_renewal_on date, p_reason text, p_comment text) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.api_update_admin_infrastructure_pricing(p_admin_id uuid, p_auth_session_id uuid, p_service_id uuid, p_expected_updated_at timestamp with time zone, p_amount numeric, p_frequency text, p_nature text, p_renewal_on date, p_reason text, p_comment text) TO mby_admin_app;


--

-- Name: FUNCTION approve_mfa_factor(p_admin_user_id uuid, p_factor_id uuid); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.approve_mfa_factor(p_admin_user_id uuid, p_factor_id uuid) FROM PUBLIC;


--

-- Name: FUNCTION approve_mfa_factor_internal(p_admin_user_id uuid, p_factor_id uuid); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.approve_mfa_factor_internal(p_admin_user_id uuid, p_factor_id uuid) FROM PUBLIC;


--

-- Name: FUNCTION assert_infrastructure_access(p_admin_id uuid, p_auth_session_id uuid, p_write boolean); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.assert_infrastructure_access(p_admin_id uuid, p_auth_session_id uuid, p_write boolean) FROM PUBLIC;


--

-- Name: FUNCTION begin_mfa_session_internal(p_admin_user_id uuid, p_auth_session_id uuid, p_authorization_hash text); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.begin_mfa_session_internal(p_admin_user_id uuid, p_auth_session_id uuid, p_authorization_hash text) FROM PUBLIC;


--

-- Name: FUNCTION build_recommendation_preview(p_submission_id uuid); Type: ACL; Schema: mby_admin; Owner: postgres
--

REVOKE ALL ON FUNCTION mby_admin.build_recommendation_preview(p_submission_id uuid) FROM PUBLIC;


--

-- Name: FUNCTION check_login_attempt(p_identity_hash text, p_network_hash text); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.check_login_attempt(p_identity_hash text, p_network_hash text) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.check_login_attempt(p_identity_hash text, p_network_hash text) TO mby_admin_app;


--

-- Name: FUNCTION clear_revoked_session_credentials(); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.clear_revoked_session_credentials() FROM PUBLIC;


--

-- Name: FUNCTION complete_mfa_session(p_admin_user_id uuid, p_auth_session_id uuid, p_factor_id uuid); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.complete_mfa_session(p_admin_user_id uuid, p_auth_session_id uuid, p_factor_id uuid) FROM PUBLIC;


--

-- Name: FUNCTION consume_login_counter(p_scope text, p_subject_hash text); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.consume_login_counter(p_scope text, p_subject_hash text) FROM PUBLIC;


--

-- Name: FUNCTION consume_mfa_attempt(p_admin_user_id uuid, p_auth_session_id uuid); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.consume_mfa_attempt(p_admin_user_id uuid, p_auth_session_id uuid) FROM PUBLIC;


--

-- Name: FUNCTION consume_mfa_enrollment_authorization(p_admin_user_id uuid, p_auth_session_id uuid, p_authorization_hash text); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.consume_mfa_enrollment_authorization(p_admin_user_id uuid, p_auth_session_id uuid, p_authorization_hash text) FROM PUBLIC;


--

-- Name: FUNCTION create_mfa_session(p_admin_user_id uuid, p_auth_session_id uuid, p_purpose text); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.create_mfa_session(p_admin_user_id uuid, p_auth_session_id uuid, p_purpose text) FROM PUBLIC;


--

-- Name: FUNCTION credential_session_is_live(p_admin_user_id uuid, p_auth_session_id uuid); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.credential_session_is_live(p_admin_user_id uuid, p_auth_session_id uuid) FROM PUBLIC;


--

-- Name: FUNCTION enforce_infrastructure_cost_history(); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.enforce_infrastructure_cost_history() FROM PUBLIC;


--

-- Name: FUNCTION get_identity_eligibility(p_user_id uuid); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.get_identity_eligibility(p_user_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.get_identity_eligibility(p_user_id uuid) TO mby_admin_app;


--

-- Name: FUNCTION get_mfa_session_state(p_admin_user_id uuid, p_auth_session_id uuid); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.get_mfa_session_state(p_admin_user_id uuid, p_auth_session_id uuid) FROM PUBLIC;


--

-- Name: FUNCTION get_native_aal1_deadline(p_admin_user_id uuid, p_auth_session_id uuid); Type: ACL; Schema: mby_admin; Owner: postgres
--

REVOKE ALL ON FUNCTION mby_admin.get_native_aal1_deadline(p_admin_user_id uuid, p_auth_session_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.get_native_aal1_deadline(p_admin_user_id uuid, p_auth_session_id uuid) TO mby_admin_owner;


--

-- Name: FUNCTION get_preferences(p_admin_user_id uuid, p_auth_session_id uuid); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.get_preferences(p_admin_user_id uuid, p_auth_session_id uuid) FROM PUBLIC;


--

-- Name: FUNCTION has_native_mfa_factor(p_admin_user_id uuid); Type: ACL; Schema: mby_admin; Owner: postgres
--

REVOKE ALL ON FUNCTION mby_admin.has_native_mfa_factor(p_admin_user_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.has_native_mfa_factor(p_admin_user_id uuid) TO mby_admin_owner;


--

-- Name: FUNCTION has_permission(p_admin_user_id uuid, p_permission text); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.has_permission(p_admin_user_id uuid, p_permission text) FROM PUBLIC;


--

-- Name: FUNCTION has_recent_mfa(p_admin_user_id uuid, p_auth_session_id uuid); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.has_recent_mfa(p_admin_user_id uuid, p_auth_session_id uuid) FROM PUBLIC;


--

-- Name: FUNCTION inspect_mfa_recovery_state(p_admin_user_id uuid); Type: ACL; Schema: mby_admin; Owner: postgres
--

REVOKE ALL ON FUNCTION mby_admin.inspect_mfa_recovery_state(p_admin_user_id uuid) FROM PUBLIC;


--

-- Name: FUNCTION is_session_valid(p_admin_user_id uuid, p_auth_session_id uuid); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.is_session_valid(p_admin_user_id uuid, p_auth_session_id uuid) FROM PUBLIC;


--

-- Name: FUNCTION issue_mfa_enrollment_authorization(p_admin_user_id uuid, p_authorization_hash text); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.issue_mfa_enrollment_authorization(p_admin_user_id uuid, p_authorization_hash text) FROM PUBLIC;


--

-- Name: FUNCTION purge_expired_login_attempts(); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.purge_expired_login_attempts() FROM PUBLIC;


--

-- Name: FUNCTION register_pending_mfa_factor(p_admin_user_id uuid, p_auth_session_id uuid, p_factor_id uuid); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.register_pending_mfa_factor(p_admin_user_id uuid, p_auth_session_id uuid, p_factor_id uuid) FROM PUBLIC;


--

-- Name: FUNCTION revoke_mfa_session(p_admin_user_id uuid, p_auth_session_id uuid, p_reason text); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.revoke_mfa_session(p_admin_user_id uuid, p_auth_session_id uuid, p_reason text) FROM PUBLIC;


--

-- Name: FUNCTION save_preferences(p_admin_user_id uuid, p_auth_session_id uuid, p_language text, p_timezone text); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.save_preferences(p_admin_user_id uuid, p_auth_session_id uuid, p_language text, p_timezone text) FROM PUBLIC;


--

-- Name: FUNCTION verify_auth_mfa_binding(p_admin_user_id uuid, p_auth_session_id uuid, p_factor_id uuid); Type: ACL; Schema: mby_admin; Owner: postgres
--

REVOKE ALL ON FUNCTION mby_admin.verify_auth_mfa_binding(p_admin_user_id uuid, p_auth_session_id uuid, p_factor_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.verify_auth_mfa_binding(p_admin_user_id uuid, p_auth_session_id uuid, p_factor_id uuid) TO mby_admin_owner;


--

-- Name: FUNCTION verify_auth_totp_factor(p_admin_user_id uuid, p_factor_id uuid, p_expected_status text, p_created_not_before timestamp with time zone); Type: ACL; Schema: mby_admin; Owner: postgres
--

REVOKE ALL ON FUNCTION mby_admin.verify_auth_totp_factor(p_admin_user_id uuid, p_factor_id uuid, p_expected_status text, p_created_not_before timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.verify_auth_totp_factor(p_admin_user_id uuid, p_factor_id uuid, p_expected_status text, p_created_not_before timestamp with time zone) TO mby_admin_owner;


--

-- Name: FUNCTION verify_native_auth_session(p_admin_user_id uuid, p_auth_session_id uuid, p_expected_aal text); Type: ACL; Schema: mby_admin; Owner: postgres
--

REVOKE ALL ON FUNCTION mby_admin.verify_native_auth_session(p_admin_user_id uuid, p_auth_session_id uuid, p_expected_aal text) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.verify_native_auth_session(p_admin_user_id uuid, p_auth_session_id uuid, p_expected_aal text) TO mby_admin_owner;


--

-- Name: FUNCTION verify_native_mfa_challenge(p_admin_user_id uuid, p_factor_id uuid, p_challenge_id uuid, p_expected_verified boolean, p_created_not_before timestamp with time zone, p_verified_not_before timestamp with time zone, p_valid_until timestamp with time zone); Type: ACL; Schema: mby_admin; Owner: postgres
--

REVOKE ALL ON FUNCTION mby_admin.verify_native_mfa_challenge(p_admin_user_id uuid, p_factor_id uuid, p_challenge_id uuid, p_expected_verified boolean, p_created_not_before timestamp with time zone, p_verified_not_before timestamp with time zone, p_valid_until timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION mby_admin.verify_native_mfa_challenge(p_admin_user_id uuid, p_factor_id uuid, p_challenge_id uuid, p_expected_verified boolean, p_created_not_before timestamp with time zone, p_verified_not_before timestamp with time zone, p_valid_until timestamp with time zone) TO mby_admin_owner;


--

-- Name: FUNCTION write_audit_event(p_actor_id uuid, p_event_code text, p_outcome text, p_object_type text, p_object_id uuid, p_reason_code text); Type: ACL; Schema: mby_admin; Owner: mby_admin_owner
--

REVOKE ALL ON FUNCTION mby_admin.write_audit_event(p_actor_id uuid, p_event_code text, p_outcome text, p_object_type text, p_object_id uuid, p_reason_code text) FROM PUBLIC;


--
ROLLBACK;
