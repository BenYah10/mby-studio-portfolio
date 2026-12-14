-- R04 - CANDIDAT BLOQUE / NOT AUTHORIZED.
BEGIN;
DO $r04_block$ BEGIN RAISE EXCEPTION 'R04 not authorized; review and isolated recipe required'; END; $r04_block$;
--
-- Name: admin_audit_events admin_audit_events_pkey; Type: CONSTRAINT; Schema: mby_admin; Owner: mby_admin_owner
--

ALTER TABLE ONLY mby_admin.admin_audit_events
    ADD CONSTRAINT admin_audit_events_pkey PRIMARY KEY (id);


--
-- Name: admin_infrastructure_costs admin_infrastructure_costs_pkey; Type: CONSTRAINT; Schema: mby_admin; Owner: mby_admin_owner
--

ALTER TABLE ONLY mby_admin.admin_infrastructure_costs
    ADD CONSTRAINT admin_infrastructure_costs_pkey PRIMARY KEY (id);


--
-- Name: admin_infrastructure_expenses admin_infrastructure_expenses_pkey; Type: CONSTRAINT; Schema: mby_admin; Owner: mby_admin_owner
--

ALTER TABLE ONLY mby_admin.admin_infrastructure_expenses
    ADD CONSTRAINT admin_infrastructure_expenses_pkey PRIMARY KEY (id);


--
-- Name: admin_infrastructure_services admin_infrastructure_services_pkey; Type: CONSTRAINT; Schema: mby_admin; Owner: mby_admin_owner
--

ALTER TABLE ONLY mby_admin.admin_infrastructure_services
    ADD CONSTRAINT admin_infrastructure_services_pkey PRIMARY KEY (id);


--
-- Name: admin_login_attempts admin_login_attempts_pk; Type: CONSTRAINT; Schema: mby_admin; Owner: mby_admin_owner
--

ALTER TABLE ONLY mby_admin.admin_login_attempts
    ADD CONSTRAINT admin_login_attempts_pk PRIMARY KEY (scope, subject_hash);


--
-- Name: admin_mfa_approved_factors admin_mfa_approved_factors_pkey; Type: CONSTRAINT; Schema: mby_admin; Owner: mby_admin_owner
--

ALTER TABLE ONLY mby_admin.admin_mfa_approved_factors
    ADD CONSTRAINT admin_mfa_approved_factors_pkey PRIMARY KEY (factor_id);


--
-- Name: admin_mfa_enrollment_authorizations admin_mfa_enrollment_authorizations_authorization_hash_key; Type: CONSTRAINT; Schema: mby_admin; Owner: mby_admin_owner
--

ALTER TABLE ONLY mby_admin.admin_mfa_enrollment_authorizations
    ADD CONSTRAINT admin_mfa_enrollment_authorizations_authorization_hash_key UNIQUE (authorization_hash);


--
-- Name: admin_mfa_enrollment_authorizations admin_mfa_enrollment_authorizations_consumed_by_session_id_key; Type: CONSTRAINT; Schema: mby_admin; Owner: mby_admin_owner
--

ALTER TABLE ONLY mby_admin.admin_mfa_enrollment_authorizations
    ADD CONSTRAINT admin_mfa_enrollment_authorizations_consumed_by_session_id_key UNIQUE (consumed_by_session_id);


--
-- Name: admin_mfa_enrollment_authorizations admin_mfa_enrollment_authorizations_pkey; Type: CONSTRAINT; Schema: mby_admin; Owner: mby_admin_owner
--

ALTER TABLE ONLY mby_admin.admin_mfa_enrollment_authorizations
    ADD CONSTRAINT admin_mfa_enrollment_authorizations_pkey PRIMARY KEY (id);


--
-- Name: admin_mfa_sessions admin_mfa_sessions_auth_session_id_key; Type: CONSTRAINT; Schema: mby_admin; Owner: mby_admin_owner
--

ALTER TABLE ONLY mby_admin.admin_mfa_sessions
    ADD CONSTRAINT admin_mfa_sessions_auth_session_id_key UNIQUE (auth_session_id);


--
-- Name: admin_mfa_sessions admin_mfa_sessions_identity_unique; Type: CONSTRAINT; Schema: mby_admin; Owner: mby_admin_owner
--

ALTER TABLE ONLY mby_admin.admin_mfa_sessions
    ADD CONSTRAINT admin_mfa_sessions_identity_unique UNIQUE (id, admin_user_id);


--
-- Name: admin_mfa_sessions admin_mfa_sessions_pkey; Type: CONSTRAINT; Schema: mby_admin; Owner: mby_admin_owner
--

ALTER TABLE ONLY mby_admin.admin_mfa_sessions
    ADD CONSTRAINT admin_mfa_sessions_pkey PRIMARY KEY (id);


--
-- Name: admin_mfa_verification_attempts admin_mfa_verification_attempts_challenge_id_key; Type: CONSTRAINT; Schema: mby_admin; Owner: mby_admin_owner
--

ALTER TABLE ONLY mby_admin.admin_mfa_verification_attempts
    ADD CONSTRAINT admin_mfa_verification_attempts_challenge_id_key UNIQUE (challenge_id);


--
-- Name: admin_mfa_verification_attempts admin_mfa_verification_attempts_pkey; Type: CONSTRAINT; Schema: mby_admin; Owner: mby_admin_owner
--

ALTER TABLE ONLY mby_admin.admin_mfa_verification_attempts
    ADD CONSTRAINT admin_mfa_verification_attempts_pkey PRIMARY KEY (id);


--
-- Name: admin_mfa_verification_attempts admin_mfa_verification_number_unique; Type: CONSTRAINT; Schema: mby_admin; Owner: mby_admin_owner
--

ALTER TABLE ONLY mby_admin.admin_mfa_verification_attempts
    ADD CONSTRAINT admin_mfa_verification_number_unique UNIQUE (mfa_session_id, attempt_number);


--
-- Name: admin_permissions admin_permissions_pkey; Type: CONSTRAINT; Schema: mby_admin; Owner: mby_admin_owner
--

ALTER TABLE ONLY mby_admin.admin_permissions
    ADD CONSTRAINT admin_permissions_pkey PRIMARY KEY (code);


--
-- Name: admin_preferences admin_preferences_pkey; Type: CONSTRAINT; Schema: mby_admin; Owner: mby_admin_owner
--

ALTER TABLE ONLY mby_admin.admin_preferences
    ADD CONSTRAINT admin_preferences_pkey PRIMARY KEY (admin_user_id);


--
-- Name: admin_retention_decisions admin_retention_decisions_pkey; Type: CONSTRAINT; Schema: mby_admin; Owner: mby_admin_owner
--

ALTER TABLE ONLY mby_admin.admin_retention_decisions
    ADD CONSTRAINT admin_retention_decisions_pkey PRIMARY KEY (id);


--
-- Name: admin_role_permissions admin_role_permissions_pkey; Type: CONSTRAINT; Schema: mby_admin; Owner: mby_admin_owner
--

ALTER TABLE ONLY mby_admin.admin_role_permissions
    ADD CONSTRAINT admin_role_permissions_pkey PRIMARY KEY (role_code, permission_code);


--
-- Name: admin_roles admin_roles_pkey; Type: CONSTRAINT; Schema: mby_admin; Owner: mby_admin_owner
--

ALTER TABLE ONLY mby_admin.admin_roles
    ADD CONSTRAINT admin_roles_pkey PRIMARY KEY (code);


--
-- Name: admin_sessions admin_sessions_auth_session_id_key; Type: CONSTRAINT; Schema: mby_admin; Owner: mby_admin_owner
--

ALTER TABLE ONLY mby_admin.admin_sessions
    ADD CONSTRAINT admin_sessions_auth_session_id_key UNIQUE (auth_session_id);


--
-- Name: admin_sessions admin_sessions_pkey; Type: CONSTRAINT; Schema: mby_admin; Owner: mby_admin_owner
--

ALTER TABLE ONLY mby_admin.admin_sessions
    ADD CONSTRAINT admin_sessions_pkey PRIMARY KEY (id);


--
-- Name: admin_user_roles admin_user_roles_pkey; Type: CONSTRAINT; Schema: mby_admin; Owner: mby_admin_owner
--

ALTER TABLE ONLY mby_admin.admin_user_roles
    ADD CONSTRAINT admin_user_roles_pkey PRIMARY KEY (admin_user_id, role_code);


--
-- Name: admin_users admin_users_pkey; Type: CONSTRAINT; Schema: mby_admin; Owner: mby_admin_owner
--

ALTER TABLE ONLY mby_admin.admin_users
    ADD CONSTRAINT admin_users_pkey PRIMARY KEY (id);


--
-- Name: admin_audit_created_at_idx; Type: INDEX; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE INDEX admin_audit_created_at_idx ON mby_admin.admin_audit_events USING btree (created_at DESC);


--
-- Name: admin_credential_handle_unique; Type: INDEX; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE UNIQUE INDEX admin_credential_handle_unique ON mby_admin.admin_sessions USING btree (credential_handle_hash) WHERE (credential_handle_hash IS NOT NULL);


--
-- Name: admin_login_attempts_expiration_idx; Type: INDEX; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE INDEX admin_login_attempts_expiration_idx ON mby_admin.admin_login_attempts USING btree (expires_at);


--
-- Name: admin_mfa_enrollment_expiration_idx; Type: INDEX; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE INDEX admin_mfa_enrollment_expiration_idx ON mby_admin.admin_mfa_enrollment_authorizations USING btree (expires_at);


--
-- Name: admin_mfa_factors_user_idx; Type: INDEX; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE INDEX admin_mfa_factors_user_idx ON mby_admin.admin_mfa_approved_factors USING btree (admin_user_id);


--
-- Name: admin_mfa_one_approved_factor_idx; Type: INDEX; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE UNIQUE INDEX admin_mfa_one_approved_factor_idx ON mby_admin.admin_mfa_approved_factors USING btree (admin_user_id) WHERE (approval_status = 'approved'::text);


--
-- Name: admin_mfa_one_open_authorization_idx; Type: INDEX; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE UNIQUE INDEX admin_mfa_one_open_authorization_idx ON mby_admin.admin_mfa_enrollment_authorizations USING btree (admin_user_id) WHERE ((consumed_at IS NULL) AND (revoked_at IS NULL));


--
-- Name: admin_mfa_one_open_session_idx; Type: INDEX; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE UNIQUE INDEX admin_mfa_one_open_session_idx ON mby_admin.admin_mfa_sessions USING btree (admin_user_id) WHERE ((completed_at IS NULL) AND (revoked_at IS NULL));


--
-- Name: admin_mfa_one_open_verification_idx; Type: INDEX; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE UNIQUE INDEX admin_mfa_one_open_verification_idx ON mby_admin.admin_mfa_verification_attempts USING btree (mfa_session_id) WHERE (status = ANY (ARRAY['reserved'::text, 'challenge_bound'::text]));


--
-- Name: admin_mfa_one_successful_verification_idx; Type: INDEX; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE UNIQUE INDEX admin_mfa_one_successful_verification_idx ON mby_admin.admin_mfa_verification_attempts USING btree (mfa_session_id) WHERE (status = 'succeeded'::text);


--
-- Name: admin_mfa_sessions_expiration_idx; Type: INDEX; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE INDEX admin_mfa_sessions_expiration_idx ON mby_admin.admin_mfa_sessions USING btree (expires_at);


--
-- Name: admin_mfa_verification_expiration_idx; Type: INDEX; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE INDEX admin_mfa_verification_expiration_idx ON mby_admin.admin_mfa_verification_attempts USING btree (expires_at);


--
-- Name: admin_one_unrevoked_session; Type: INDEX; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE UNIQUE INDEX admin_one_unrevoked_session ON mby_admin.admin_sessions USING btree (admin_user_id) WHERE (revoked_at IS NULL);


--
-- Name: admin_retention_decisions_created_idx; Type: INDEX; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE INDEX admin_retention_decisions_created_idx ON mby_admin.admin_retention_decisions USING btree (created_at DESC, id DESC);


--
-- Name: admin_retention_decisions_hold_review_idx; Type: INDEX; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE INDEX admin_retention_decisions_hold_review_idx ON mby_admin.admin_retention_decisions USING btree (hold_review_due_at) WHERE (hold_review_due_at IS NOT NULL);


--
-- Name: admin_retention_decisions_submission_idx; Type: INDEX; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE INDEX admin_retention_decisions_submission_idx ON mby_admin.admin_retention_decisions USING btree (submission_id, created_at DESC, id DESC);


--
-- Name: infrastructure_cost_current_unique; Type: INDEX; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE UNIQUE INDEX infrastructure_cost_current_unique ON mby_admin.admin_infrastructure_costs USING btree (service_id) WHERE (effective_until IS NULL);


--
-- Name: infrastructure_cost_history_idx; Type: INDEX; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE INDEX infrastructure_cost_history_idx ON mby_admin.admin_infrastructure_costs USING btree (service_id, effective_from DESC);


--
-- Name: infrastructure_expense_invoice_unique; Type: INDEX; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE UNIQUE INDEX infrastructure_expense_invoice_unique ON mby_admin.admin_infrastructure_expenses USING btree (service_id, invoice_reference) WHERE (invoice_reference IS NOT NULL);


--
-- Name: infrastructure_expense_payment_date_idx; Type: INDEX; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE INDEX infrastructure_expense_payment_date_idx ON mby_admin.admin_infrastructure_expenses USING btree (paid_on DESC);


--
-- Name: infrastructure_expense_service_date_idx; Type: INDEX; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE INDEX infrastructure_expense_service_date_idx ON mby_admin.admin_infrastructure_expenses USING btree (service_id, paid_on DESC);


--
-- Name: infrastructure_service_name_env_unique; Type: INDEX; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE UNIQUE INDEX infrastructure_service_name_env_unique ON mby_admin.admin_infrastructure_services USING btree (lower(name), environment);


--
-- Name: infrastructure_service_status_idx; Type: INDEX; Schema: mby_admin; Owner: mby_admin_owner
--

CREATE INDEX infrastructure_service_status_idx ON mby_admin.admin_infrastructure_services USING btree (subscription_status, category);


--
-- Name: admin_audit_events admin_audit_events_actor_id_fkey; Type: FK CONSTRAINT; Schema: mby_admin; Owner: mby_admin_owner
--

ALTER TABLE ONLY mby_admin.admin_audit_events
    ADD CONSTRAINT admin_audit_events_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES mby_admin.admin_users(id) ON DELETE RESTRICT;


--
-- Name: admin_infrastructure_costs admin_infrastructure_costs_created_by_fkey; Type: FK CONSTRAINT; Schema: mby_admin; Owner: mby_admin_owner
--

ALTER TABLE ONLY mby_admin.admin_infrastructure_costs
    ADD CONSTRAINT admin_infrastructure_costs_created_by_fkey FOREIGN KEY (created_by) REFERENCES mby_admin.admin_users(id) ON DELETE RESTRICT;


--
-- Name: admin_infrastructure_costs admin_infrastructure_costs_service_id_fkey; Type: FK CONSTRAINT; Schema: mby_admin; Owner: mby_admin_owner
--

ALTER TABLE ONLY mby_admin.admin_infrastructure_costs
    ADD CONSTRAINT admin_infrastructure_costs_service_id_fkey FOREIGN KEY (service_id) REFERENCES mby_admin.admin_infrastructure_services(id) ON DELETE RESTRICT;


--
-- Name: admin_infrastructure_expenses admin_infrastructure_expenses_created_by_fkey; Type: FK CONSTRAINT; Schema: mby_admin; Owner: mby_admin_owner
--

ALTER TABLE ONLY mby_admin.admin_infrastructure_expenses
    ADD CONSTRAINT admin_infrastructure_expenses_created_by_fkey FOREIGN KEY (created_by) REFERENCES mby_admin.admin_users(id) ON DELETE RESTRICT;


--
-- Name: admin_infrastructure_expenses admin_infrastructure_expenses_service_id_fkey; Type: FK CONSTRAINT; Schema: mby_admin; Owner: mby_admin_owner
--

ALTER TABLE ONLY mby_admin.admin_infrastructure_expenses
    ADD CONSTRAINT admin_infrastructure_expenses_service_id_fkey FOREIGN KEY (service_id) REFERENCES mby_admin.admin_infrastructure_services(id) ON DELETE RESTRICT;


--
-- Name: admin_mfa_approved_factors admin_mfa_approved_factors_admin_user_id_fkey; Type: FK CONSTRAINT; Schema: mby_admin; Owner: mby_admin_owner
--

ALTER TABLE ONLY mby_admin.admin_mfa_approved_factors
    ADD CONSTRAINT admin_mfa_approved_factors_admin_user_id_fkey FOREIGN KEY (admin_user_id) REFERENCES mby_admin.admin_users(id) ON DELETE RESTRICT;


--
-- Name: admin_mfa_enrollment_authorizations admin_mfa_enrollment_authorizations_admin_user_id_fkey; Type: FK CONSTRAINT; Schema: mby_admin; Owner: mby_admin_owner
--

ALTER TABLE ONLY mby_admin.admin_mfa_enrollment_authorizations
    ADD CONSTRAINT admin_mfa_enrollment_authorizations_admin_user_id_fkey FOREIGN KEY (admin_user_id) REFERENCES mby_admin.admin_users(id) ON DELETE RESTRICT;


--
-- Name: admin_mfa_enrollment_authorizations admin_mfa_enrollment_session_fk; Type: FK CONSTRAINT; Schema: mby_admin; Owner: mby_admin_owner
--

ALTER TABLE ONLY mby_admin.admin_mfa_enrollment_authorizations
    ADD CONSTRAINT admin_mfa_enrollment_session_fk FOREIGN KEY (consumed_by_session_id, admin_user_id) REFERENCES mby_admin.admin_mfa_sessions(id, admin_user_id) ON DELETE RESTRICT;


--
-- Name: admin_mfa_approved_factors admin_mfa_factors_session_fk; Type: FK CONSTRAINT; Schema: mby_admin; Owner: mby_admin_owner
--

ALTER TABLE ONLY mby_admin.admin_mfa_approved_factors
    ADD CONSTRAINT admin_mfa_factors_session_fk FOREIGN KEY (enrollment_session_id, admin_user_id) REFERENCES mby_admin.admin_mfa_sessions(id, admin_user_id) ON DELETE RESTRICT;


--
-- Name: admin_mfa_sessions admin_mfa_sessions_admin_user_id_fkey; Type: FK CONSTRAINT; Schema: mby_admin; Owner: mby_admin_owner
--

ALTER TABLE ONLY mby_admin.admin_mfa_sessions
    ADD CONSTRAINT admin_mfa_sessions_admin_user_id_fkey FOREIGN KEY (admin_user_id) REFERENCES mby_admin.admin_users(id) ON DELETE RESTRICT;


--
-- Name: admin_mfa_verification_attempts admin_mfa_verification_attempts_mfa_session_id_fkey; Type: FK CONSTRAINT; Schema: mby_admin; Owner: mby_admin_owner
--

ALTER TABLE ONLY mby_admin.admin_mfa_verification_attempts
    ADD CONSTRAINT admin_mfa_verification_attempts_mfa_session_id_fkey FOREIGN KEY (mfa_session_id) REFERENCES mby_admin.admin_mfa_sessions(id) ON DELETE RESTRICT;


--
-- Name: admin_preferences admin_preferences_admin_user_id_fkey; Type: FK CONSTRAINT; Schema: mby_admin; Owner: mby_admin_owner
--

ALTER TABLE ONLY mby_admin.admin_preferences
    ADD CONSTRAINT admin_preferences_admin_user_id_fkey FOREIGN KEY (admin_user_id) REFERENCES mby_admin.admin_users(id) ON DELETE RESTRICT;


--
-- Name: admin_role_permissions admin_role_permissions_permission_code_fkey; Type: FK CONSTRAINT; Schema: mby_admin; Owner: mby_admin_owner
--

ALTER TABLE ONLY mby_admin.admin_role_permissions
    ADD CONSTRAINT admin_role_permissions_permission_code_fkey FOREIGN KEY (permission_code) REFERENCES mby_admin.admin_permissions(code) ON DELETE RESTRICT;


--
-- Name: admin_role_permissions admin_role_permissions_role_code_fkey; Type: FK CONSTRAINT; Schema: mby_admin; Owner: mby_admin_owner
--

ALTER TABLE ONLY mby_admin.admin_role_permissions
    ADD CONSTRAINT admin_role_permissions_role_code_fkey FOREIGN KEY (role_code) REFERENCES mby_admin.admin_roles(code) ON DELETE RESTRICT;


--
-- Name: admin_sessions admin_sessions_admin_user_id_fkey; Type: FK CONSTRAINT; Schema: mby_admin; Owner: mby_admin_owner
--

ALTER TABLE ONLY mby_admin.admin_sessions
    ADD CONSTRAINT admin_sessions_admin_user_id_fkey FOREIGN KEY (admin_user_id) REFERENCES mby_admin.admin_users(id) ON DELETE RESTRICT;


--
-- Name: admin_user_roles admin_user_roles_admin_user_id_fkey; Type: FK CONSTRAINT; Schema: mby_admin; Owner: mby_admin_owner
--

ALTER TABLE ONLY mby_admin.admin_user_roles
    ADD CONSTRAINT admin_user_roles_admin_user_id_fkey FOREIGN KEY (admin_user_id) REFERENCES mby_admin.admin_users(id) ON DELETE RESTRICT;


--
-- Name: admin_user_roles admin_user_roles_role_code_fkey; Type: FK CONSTRAINT; Schema: mby_admin; Owner: mby_admin_owner
--

ALTER TABLE ONLY mby_admin.admin_user_roles
    ADD CONSTRAINT admin_user_roles_role_code_fkey FOREIGN KEY (role_code) REFERENCES mby_admin.admin_roles(code) ON DELETE RESTRICT;


--
-- Name: admin_users admin_users_id_fkey; Type: FK CONSTRAINT; Schema: mby_admin; Owner: mby_admin_owner
--

ALTER TABLE ONLY mby_admin.admin_users
    ADD CONSTRAINT admin_users_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE RESTRICT;


--
-- Name: admin_retention_decisions retention_decisions_actor_fk; Type: FK CONSTRAINT; Schema: mby_admin; Owner: mby_admin_owner
--

ALTER TABLE ONLY mby_admin.admin_retention_decisions
    ADD CONSTRAINT retention_decisions_actor_fk FOREIGN KEY (actor_id) REFERENCES mby_admin.admin_users(id) ON DELETE RESTRICT;


--
-- Name: admin_retention_decisions retention_decisions_submission_fk; Type: FK CONSTRAINT; Schema: mby_admin; Owner: mby_admin_owner
--

ALTER TABLE ONLY mby_admin.admin_retention_decisions
    ADD CONSTRAINT retention_decisions_submission_fk FOREIGN KEY (submission_id) REFERENCES mby_private.recommendation_submissions(id) ON DELETE CASCADE;
ROLLBACK;
