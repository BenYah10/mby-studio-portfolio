-- R04 - CANDIDAT BLOQUE / NOT AUTHORIZED.
BEGIN;
DO $r04_block$ BEGIN RAISE EXCEPTION 'R04 not authorized; review and isolated recipe required'; END; $r04_block$;
-- No existing Production table or function rewritten.
GRANT USAGE ON SCHEMA mby_private TO mby_admin_owner;
GRANT SELECT(singleton) ON TABLE mby_private.collection_policy TO mby_admin_owner;
GRANT SELECT(consent_version) ON TABLE mby_private.collection_policy TO mby_admin_owner;
GRANT SELECT(retention_days) ON TABLE mby_private.collection_policy TO mby_admin_owner;
GRANT SELECT(id) ON TABLE mby_private.published_recommendations TO mby_admin_owner;
GRANT SELECT(submission_id) ON TABLE mby_private.published_recommendations TO mby_admin_owner;
GRANT SELECT(original_version_id) ON TABLE mby_private.published_recommendations TO mby_admin_owner;
GRANT SELECT(translation_version_id) ON TABLE mby_private.published_recommendations TO mby_admin_owner;
GRANT SELECT(display_name) ON TABLE mby_private.published_recommendations TO mby_admin_owner;
GRANT SELECT(display_role) ON TABLE mby_private.published_recommendations TO mby_admin_owner;
GRANT SELECT(display_organization) ON TABLE mby_private.published_recommendations TO mby_admin_owner;
GRANT SELECT(display_relationship_fr) ON TABLE mby_private.published_recommendations TO mby_admin_owner;
GRANT SELECT(display_relationship_en) ON TABLE mby_private.published_recommendations TO mby_admin_owner;
GRANT SELECT(original_language) ON TABLE mby_private.published_recommendations TO mby_admin_owner;
GRANT SELECT(linkedin_url) ON TABLE mby_private.published_recommendations TO mby_admin_owner;
GRANT SELECT(publication_status) ON TABLE mby_private.published_recommendations TO mby_admin_owner;
GRANT SELECT(published_at) ON TABLE mby_private.published_recommendations TO mby_admin_owner;
GRANT SELECT(unpublished_at) ON TABLE mby_private.published_recommendations TO mby_admin_owner;
GRANT SELECT(display_industry_sector) ON TABLE mby_private.published_recommendations TO mby_admin_owner;
GRANT SELECT(id) ON TABLE mby_private.recommendation_consents TO mby_admin_owner;
GRANT SELECT(submission_id) ON TABLE mby_private.recommendation_consents TO mby_admin_owner;
GRANT SELECT(version_id) ON TABLE mby_private.recommendation_consents TO mby_admin_owner;
GRANT SELECT(consent_type) ON TABLE mby_private.recommendation_consents TO mby_admin_owner;
GRANT SELECT(consent_version) ON TABLE mby_private.recommendation_consents TO mby_admin_owner;
GRANT SELECT(consent_notice) ON TABLE mby_private.recommendation_consents TO mby_admin_owner;
GRANT SELECT(is_granted) ON TABLE mby_private.recommendation_consents TO mby_admin_owner;
GRANT SELECT(approved_value) ON TABLE mby_private.recommendation_consents TO mby_admin_owner;
GRANT SELECT(evidence_source) ON TABLE mby_private.recommendation_consents TO mby_admin_owner;
GRANT SELECT(recorded_at) ON TABLE mby_private.recommendation_consents TO mby_admin_owner;
GRANT SELECT(id) ON TABLE mby_private.recommendation_notification_outbox TO mby_admin_owner;
GRANT SELECT(submission_id) ON TABLE mby_private.recommendation_notification_outbox TO mby_admin_owner;
GRANT SELECT(event_type) ON TABLE mby_private.recommendation_notification_outbox TO mby_admin_owner;
GRANT SELECT(locale) ON TABLE mby_private.recommendation_notification_outbox TO mby_admin_owner;
GRANT SELECT(status) ON TABLE mby_private.recommendation_notification_outbox TO mby_admin_owner;
GRANT SELECT(attempt_count) ON TABLE mby_private.recommendation_notification_outbox TO mby_admin_owner;
GRANT SELECT(created_at) ON TABLE mby_private.recommendation_notification_outbox TO mby_admin_owner;
GRANT SELECT(updated_at) ON TABLE mby_private.recommendation_notification_outbox TO mby_admin_owner;
GRANT SELECT(next_attempt_at) ON TABLE mby_private.recommendation_notification_outbox TO mby_admin_owner;
GRANT SELECT(processing_started_at) ON TABLE mby_private.recommendation_notification_outbox TO mby_admin_owner;
GRANT SELECT(sent_at) ON TABLE mby_private.recommendation_notification_outbox TO mby_admin_owner;
GRANT SELECT(last_error_code) ON TABLE mby_private.recommendation_notification_outbox TO mby_admin_owner;
GRANT SELECT(id) ON TABLE mby_private.recommendation_reviews TO mby_admin_owner;
GRANT SELECT(submission_id) ON TABLE mby_private.recommendation_reviews TO mby_admin_owner;
GRANT SELECT(action) ON TABLE mby_private.recommendation_reviews TO mby_admin_owner;
GRANT SELECT(previous_status) ON TABLE mby_private.recommendation_reviews TO mby_admin_owner;
GRANT SELECT(new_status) ON TABLE mby_private.recommendation_reviews TO mby_admin_owner;
GRANT SELECT(reviewed_by) ON TABLE mby_private.recommendation_reviews TO mby_admin_owner;
GRANT SELECT(reviewed_at) ON TABLE mby_private.recommendation_reviews TO mby_admin_owner;
GRANT SELECT(reason_code) ON TABLE mby_private.recommendation_reviews TO mby_admin_owner;
GRANT SELECT(id),REFERENCES(id) ON TABLE mby_private.recommendation_submissions TO mby_admin_owner;
GRANT SELECT(author_full_name) ON TABLE mby_private.recommendation_submissions TO mby_admin_owner;
GRANT SELECT(professional_role) ON TABLE mby_private.recommendation_submissions TO mby_admin_owner;
GRANT SELECT(organization_name) ON TABLE mby_private.recommendation_submissions TO mby_admin_owner;
GRANT SELECT(professional_relationship) ON TABLE mby_private.recommendation_submissions TO mby_admin_owner;
GRANT SELECT(linkedin_url) ON TABLE mby_private.recommendation_submissions TO mby_admin_owner;
GRANT SELECT(original_language) ON TABLE mby_private.recommendation_submissions TO mby_admin_owner;
GRANT SELECT(submission_status) ON TABLE mby_private.recommendation_submissions TO mby_admin_owner;
GRANT SELECT(is_test) ON TABLE mby_private.recommendation_submissions TO mby_admin_owner;
GRANT SELECT(created_at) ON TABLE mby_private.recommendation_submissions TO mby_admin_owner;
GRANT SELECT(updated_at),UPDATE(updated_at) ON TABLE mby_private.recommendation_submissions TO mby_admin_owner;
GRANT SELECT(rejected_at) ON TABLE mby_private.recommendation_submissions TO mby_admin_owner;
GRANT SELECT(withdrawn_at) ON TABLE mby_private.recommendation_submissions TO mby_admin_owner;
GRANT SELECT(retention_due_at) ON TABLE mby_private.recommendation_submissions TO mby_admin_owner;
GRANT SELECT(industry_sector) ON TABLE mby_private.recommendation_submissions TO mby_admin_owner;
GRANT SELECT(legal_hold),UPDATE(legal_hold) ON TABLE mby_private.recommendation_submissions TO mby_admin_owner;
GRANT SELECT(review_due_at),UPDATE(review_due_at) ON TABLE mby_private.recommendation_submissions TO mby_admin_owner;
GRANT SELECT(id) ON TABLE mby_private.recommendation_versions TO mby_admin_owner;
GRANT SELECT(submission_id) ON TABLE mby_private.recommendation_versions TO mby_admin_owner;
GRANT SELECT(version_number) ON TABLE mby_private.recommendation_versions TO mby_admin_owner;
GRANT SELECT(version_type) ON TABLE mby_private.recommendation_versions TO mby_admin_owner;
GRANT SELECT(language) ON TABLE mby_private.recommendation_versions TO mby_admin_owner;
GRANT SELECT(content) ON TABLE mby_private.recommendation_versions TO mby_admin_owner;
GRANT SELECT(source_version_id) ON TABLE mby_private.recommendation_versions TO mby_admin_owner;
GRANT SELECT(created_at) ON TABLE mby_private.recommendation_versions TO mby_admin_owner;
GRANT SELECT(id) ON TABLE mby_private.retention_audit TO mby_admin_owner;
GRANT SELECT(event_at) ON TABLE mby_private.retention_audit TO mby_admin_owner;
GRANT SELECT(event_type) ON TABLE mby_private.retention_audit TO mby_admin_owner;
GRANT SELECT(deleted_count) ON TABLE mby_private.retention_audit TO mby_admin_owner;

CREATE POLICY admin_read_collection_policy ON mby_private.collection_policy FOR SELECT TO mby_admin_owner USING ((singleton IS TRUE));

CREATE POLICY admin_read_retention_audit ON mby_private.retention_audit FOR SELECT TO mby_admin_owner USING (true);

CREATE POLICY admin_read_prod_consents ON mby_private.recommendation_consents FOR SELECT TO mby_admin_owner USING ((EXISTS ( SELECT 1
   FROM mby_private.recommendation_submissions s
  WHERE ((s.id = recommendation_consents.submission_id) AND (s.is_test IS FALSE)))));

CREATE POLICY admin_read_prod_notifications ON mby_private.recommendation_notification_outbox FOR SELECT TO mby_admin_owner USING ((EXISTS ( SELECT 1
   FROM mby_private.recommendation_submissions s
  WHERE ((s.id = recommendation_notification_outbox.submission_id) AND (s.is_test IS FALSE)))));

CREATE POLICY admin_read_prod_publications ON mby_private.published_recommendations FOR SELECT TO mby_admin_owner USING ((EXISTS ( SELECT 1
   FROM mby_private.recommendation_submissions s
  WHERE ((s.id = published_recommendations.submission_id) AND (s.is_test IS FALSE)))));

CREATE POLICY admin_read_prod_reviews ON mby_private.recommendation_reviews FOR SELECT TO mby_admin_owner USING ((EXISTS ( SELECT 1
   FROM mby_private.recommendation_submissions s
  WHERE ((s.id = recommendation_reviews.submission_id) AND (s.is_test IS FALSE)))));

CREATE POLICY admin_read_prod_submissions ON mby_private.recommendation_submissions FOR SELECT TO mby_admin_owner USING ((is_test IS FALSE));

CREATE POLICY admin_read_prod_versions ON mby_private.recommendation_versions FOR SELECT TO mby_admin_owner USING ((EXISTS ( SELECT 1
   FROM mby_private.recommendation_submissions s
  WHERE ((s.id = recommendation_versions.submission_id) AND (s.is_test IS FALSE)))));

CREATE POLICY admin_update_prod_retention ON mby_private.recommendation_submissions FOR UPDATE TO mby_admin_owner USING ((is_test IS FALSE)) WITH CHECK ((is_test IS FALSE));
ROLLBACK;
