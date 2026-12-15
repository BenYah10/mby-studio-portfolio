BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL search_path = pg_catalog, pg_temp;
SET LOCAL statement_timeout = '30s';
SET LOCAL lock_timeout = '3s';
-- Compare aggregate baseline 12; legitimate concurrent writes/purges require reconciliation. Counts alone do not prove row integrity.
SELECT 'mby_private.collection_policy' AS control, jsonb_build_object('count',count(*)) AS result FROM mby_private.collection_policy
UNION ALL SELECT 'mby_private.consent_catalog' AS control, jsonb_build_object('count',count(*)) AS result FROM mby_private.consent_catalog
UNION ALL SELECT 'mby_private.published_recommendations' AS control, jsonb_build_object('count',count(*)) AS result FROM mby_private.published_recommendations
UNION ALL SELECT 'mby_private.recommendation_consents' AS control, jsonb_build_object('count',count(*)) AS result FROM mby_private.recommendation_consents
UNION ALL SELECT 'mby_private.recommendation_notification_control' AS control, jsonb_build_object('count',count(*)) AS result FROM mby_private.recommendation_notification_control
UNION ALL SELECT 'mby_private.recommendation_notification_outbox' AS control, jsonb_build_object('count',count(*)) AS result FROM mby_private.recommendation_notification_outbox
UNION ALL SELECT 'mby_private.recommendation_reviews' AS control, jsonb_build_object('count',count(*)) AS result FROM mby_private.recommendation_reviews
UNION ALL SELECT 'mby_private.recommendation_submissions' AS control, jsonb_build_object('count',count(*)) AS result FROM mby_private.recommendation_submissions
UNION ALL SELECT 'mby_private.recommendation_versions' AS control, jsonb_build_object('count',count(*)) AS result FROM mby_private.recommendation_versions
UNION ALL SELECT 'mby_private.retention_audit' AS control, jsonb_build_object('count',count(*)) AS result FROM mby_private.retention_audit
UNION ALL SELECT 'submission_status',coalesce(jsonb_object_agg(submission_status,n),'{}'::jsonb) FROM (SELECT submission_status,count(*) n FROM mby_private.recommendation_submissions GROUP BY submission_status) q
UNION ALL SELECT 'notification_control',jsonb_agg(jsonb_build_object('singleton',singleton,'enabled',enabled)) FROM mby_private.recommendation_notification_control
UNION ALL SELECT 'invalid_test_rows',jsonb_build_object('count',count(*)) FROM mby_private.recommendation_submissions WHERE is_test IS NOT FALSE;
ROLLBACK;
