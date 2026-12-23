-- Row security on every table with a tenant. FORCE makes it hold for the table owner too.
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['org_nodes', 'people', 'parties', 'offers', 'rule_results', 'approvals', 'offer_events', 'extractions', 'llm_costs', 'media_objects', 'notifications'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY scope ON %I USING (in_scope(tenant_id, region_id, country_code)) WITH CHECK (in_scope(tenant_id, region_id, country_code))', t);
  END LOOP;
  -- Inside a region, a person also sees only their own branch and what is below it.
  FOREACH t IN ARRAY ARRAY['offers', 'parties', 'people'] LOOP
    EXECUTE format('CREATE POLICY org ON %I AS RESTRICTIVE USING (in_org(org_path)) WITH CHECK (in_org(org_path))', t);
  END LOOP;
END $$;
ALTER TABLE tenants ENABLE ROW LEVEL SECURITY; ALTER TABLE tenants FORCE ROW LEVEL SECURITY;
CREATE POLICY scope ON tenants USING (id = nullif(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE regions ENABLE ROW LEVEL SECURITY; ALTER TABLE regions FORCE ROW LEVEL SECURITY;
CREATE POLICY scope ON regions USING (in_scope(tenant_id, id, country_code));

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO frd_app, frd_rules, frd_ai;

GRANT SELECT ON tenants, regions, org_nodes, people, parties, offers, rule_results, approvals, offer_events, extractions, llm_costs, media_objects, notifications TO frd_app;
GRANT INSERT, UPDATE ON offers, media_objects, notifications TO frd_app;
GRANT INSERT ON approvals, offer_events TO frd_app;
GRANT UPDATE (login, display_name, phone_e164, password_hash, anonymized_at) ON people TO frd_app;

GRANT INSERT ON rule_results TO frd_rules;

GRANT INSERT ON extractions, llm_costs TO frd_ai;
GRANT SELECT ON llm_costs TO frd_ai;
