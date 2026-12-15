-- R04 - CANDIDAT BLOQUE / NOT AUTHORIZED.
BEGIN;
DO $r04_block$ BEGIN RAISE EXCEPTION 'R04 not authorized; review and isolated recipe required'; END; $r04_block$;
-- Independent candidate. Financial approval required. New price effective time is the approved initialization time, not copied TEST timestamps.
-- No audit, test service IDs, expenses, or actor identity copied.
DO $budget$ BEGIN IF current_user <> 'postgres' OR to_regnamespace('mby_admin') IS NULL THEN RAISE EXCEPTION 'Invalid context'; END IF; IF EXISTS(SELECT 1 FROM mby_admin.admin_infrastructure_services) OR EXISTS(SELECT 1 FROM mby_admin.admin_infrastructure_costs) OR EXISTS(SELECT 1 FROM mby_admin.admin_infrastructure_expenses) THEN RAISE EXCEPTION 'Infrastructure already initialized; do not overwrite'; END IF; END; $budget$;
INSERT INTO mby_admin.admin_infrastructure_services (name, category, provider, environment, subscription_status, technical_status, started_on) VALUES
('Cloudflare Turnstile', 'security', 'Cloudflare', 'shared', 'active', 'not_verified', NULL),
('mbyconsulting.ca', 'domain', NULL, 'production', 'active', 'not_verified', '2026-11-26'),
('Microsoft 365', 'software', 'Microsoft', 'shared', 'planned', 'not_verified', NULL),
('Resend', 'software', 'Resend', 'shared', 'active', 'not_verified', NULL),
('Supabase Production', 'database', 'Supabase', 'production', 'active', 'not_verified', NULL),
('Supabase Test', 'database', 'Supabase', 'test', 'active', 'not_verified', NULL),
('Upstash Redis', 'database', 'Upstash', 'shared', 'active', 'not_verified', NULL),
('Vercel', 'hosting', 'Vercel', 'shared', 'active', 'not_verified', NULL);
INSERT INTO mby_admin.admin_infrastructure_costs (service_id,amount,currency,billing_frequency,cost_nature,effective_from,renewal_on,source_type)
SELECT s.id,v.amount,v.currency,v.frequency,v.nature,transaction_timestamp(),v.renewal_on,v.source_type FROM (VALUES
('Cloudflare Turnstile', NULL::numeric, 'CAD', 'monthly', 'unconfirmed', NULL::date, 'initial_reference'),
('mbyconsulting.ca', 19::numeric, 'CAD', 'annual', 'fixed', NULL::date, 'initial_reference'),
('Resend', NULL::numeric, 'CAD', 'monthly', 'variable', NULL::date, 'initial_reference'),
('Supabase Production', 42.35::numeric, 'CAD', 'monthly', 'fixed', NULL::date, 'initial_reference'),
('Supabase Test', 0::numeric, 'CAD', 'monthly', 'fixed', NULL::date, 'initial_reference'),
('Upstash Redis', NULL::numeric, 'CAD', 'monthly', 'variable', NULL::date, 'initial_reference'),
('Vercel', 33.9::numeric, 'CAD', 'monthly', 'fixed', NULL::date, 'initial_reference')) v(name,amount,currency,frequency,nature,renewal_on,source_type) JOIN mby_admin.admin_infrastructure_services s ON s.name=v.name;
DO $budget_verify$ BEGIN
IF (SELECT count(*) FROM mby_admin.admin_infrastructure_services)<>8 OR (SELECT count(*) FROM mby_admin.admin_infrastructure_services WHERE subscription_status='active')<>7 OR (SELECT count(*) FROM mby_admin.admin_infrastructure_services WHERE subscription_status='planned')<>1 OR (SELECT count(*) FROM mby_admin.admin_infrastructure_costs)<>7 OR (SELECT count(*) FROM mby_admin.admin_infrastructure_costs WHERE amount IS NULL)<>3 OR (SELECT sum(amount) FROM mby_admin.admin_infrastructure_costs WHERE billing_frequency='monthly') IS DISTINCT FROM 76.25::numeric OR (SELECT sum(amount) FROM mby_admin.admin_infrastructure_costs WHERE billing_frequency='annual') IS DISTINCT FROM 19::numeric THEN RAISE EXCEPTION 'Infrastructure baseline mismatch'; END IF;
END; $budget_verify$;
ROLLBACK;
