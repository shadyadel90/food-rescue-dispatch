-- A practice area, the marks on whoever is made up in it, and what the owner of the database may see when it is an ordinary login.

-- An organisation is all practice or all real, from its first area on. So nobody and nothing in practice shares a scope with real food.
CREATE FUNCTION guard_practice() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE all_practice boolean;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (NEW.practice, NEW.tenant_id) IS DISTINCT FROM (OLD.practice, OLD.tenant_id) THEN RAISE EXCEPTION 'an area stays practice or real' USING ERRCODE = 'check_violation'; END IF;
    RETURN NEW;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('areas ' || NEW.tenant_id, 0)); -- two first areas take turns
  SELECT bool_and(n.practice) INTO all_practice FROM org_nodes n WHERE n.tenant_id = NEW.tenant_id;
  IF NEW.practice AND NOT all_practice THEN RAISE EXCEPTION 'an organisation with real areas has no practice area' USING ERRCODE = 'check_violation'; END IF;
  NEW.practice := coalesce(all_practice, NEW.practice); -- a branch that is added in practice is practice too
  RETURN NEW;
END $$;
CREATE TRIGGER guard_practice BEFORE INSERT OR UPDATE ON org_nodes FOR EACH ROW EXECUTE FUNCTION guard_practice();

-- The partners in a practice area. No login of the API can set the mark, and nobody can sign in as one of them.
ALTER TABLE people ADD COLUMN made_up boolean NOT NULL DEFAULT false, ADD CONSTRAINT made_up_never_signs_in CHECK (NOT made_up OR password_hash IS NULL);
CREATE FUNCTION guard_made_up() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN IF NEW.made_up <> OLD.made_up THEN RAISE EXCEPTION 'a person stays made up or real' USING ERRCODE = 'check_violation'; END IF;
  ELSIF NEW.made_up AND NOT EXISTS (SELECT 1 FROM org_nodes n WHERE n.tenant_id = NEW.tenant_id AND n.practice) THEN RAISE EXCEPTION 'made-up people are only in practice' USING ERRCODE = 'check_violation'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_made_up BEFORE INSERT OR UPDATE ON people FOR EACH ROW EXECUTE FUNCTION guard_made_up();

-- Is this transaction about practice? An applicant may ask too, and learns only that.
CREATE FUNCTION in_practice() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM org_nodes n WHERE n.tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND n.practice)
$$;
-- Where the partners work. For the timer, and it says nothing about a real area.
CREATE FUNCTION practice_areas() RETURNS TABLE (tenant_id uuid, region_id uuid, country_code text, org_path text, code text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT n.tenant_id, n.region_id, n.country_code, n.path::text, n.code FROM org_nodes n WHERE n.practice AND n.code IS NOT NULL ORDER BY n.code
$$;
-- As in 018, and it says which area is practice, so that the form can say so before anybody joins.
DROP FUNCTION join_areas();
CREATE FUNCTION join_areas() RETURNS TABLE (code text, country text, practice boolean) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT n.code, n.country_code, n.practice FROM org_nodes n WHERE n.open_to_join AND n.code IS NOT NULL ORDER BY n.code
$$;
-- Who has the overview, for somebody who has it too. For anybody else there is no row.
CREATE FUNCTION overview_people() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT v.person_id FROM overseers v JOIN people p ON p.id = v.person_id WHERE p.tenant_id = (SELECT overview_org())
$$;
REVOKE ALL ON FUNCTION in_practice, practice_areas, join_areas, overview_people FROM PUBLIC;
GRANT EXECUTE ON FUNCTION in_practice, join_areas, overview_people TO frd_app;
GRANT EXECUTE ON FUNCTION practice_areas TO frd_timer;

-- As in 006, and a step by somebody made up says so. The database adds it, so no code can leave it out.
CREATE OR REPLACE FUNCTION audit_append(t uuid, r uuid, c text, action text, kind text, role text, who uuid, offer uuid, delta jsonb) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE e audit_log;
BEGIN
  INSERT INTO audit_heads VALUES (t, 0, repeat('0', 64)) ON CONFLICT DO NOTHING;
  SELECT h.seq + 1, h.hash INTO e.seq, e.prev_hash FROM audit_heads h WHERE h.tenant_id = t FOR UPDATE; -- entries of one tenant take turns
  e.tenant_id := t; e.region_id := r; e.country_code := c; e.at := clock_timestamp(); e.action := action; e.actor_kind := kind; e.actor_role := role; e.actor_id := who; e.offer_id := offer; e.delta := audit_keep(delta);
  IF EXISTS (SELECT 1 FROM people p WHERE p.id = who AND p.made_up) THEN e.delta := e.delta || '{"practice": true}'; END IF;
  e.hash := audit_hash(e);
  INSERT INTO audit_log SELECT e.*;
  UPDATE audit_heads h SET seq = e.seq, hash = e.hash WHERE h.tenant_id = t;
END $$;

-- The functions and triggers above and in the files before run as the owner. FORCE holds for an owner that is no superuser, so there they would find nothing.
-- This lets the owner, and no login of the services, do what those functions and the first set-up do. Of the food it may only read.
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['tenants', 'regions', 'org_nodes', 'people', 'parties', 'offers', 'rule_results', 'approvals', 'offer_events', 'arrival_results', 'served', 'extractions', 'notifications', 'applications', 'training_passes', 'audit_log', 'audit_heads'] LOOP
    EXECUTE format('CREATE POLICY owner_reads ON %I FOR SELECT TO CURRENT_USER USING (true)', t); END LOOP;
  FOREACH t IN ARRAY ARRAY['tenants', 'regions', 'org_nodes', 'people', 'parties', 'notifications', 'applications', 'audit_log', 'audit_heads'] LOOP
    EXECUTE format('CREATE POLICY owner_adds ON %I FOR INSERT TO CURRENT_USER WITH CHECK (true)', t); END LOOP;
  FOREACH t IN ARRAY ARRAY['org_nodes', 'people', 'notifications', 'applications', 'audit_heads'] LOOP
    EXECUTE format('CREATE POLICY owner_changes ON %I FOR UPDATE TO CURRENT_USER USING (true) WITH CHECK (true)', t); END LOOP;
  FOREACH t IN ARRAY ARRAY['extractions', 'notifications'] LOOP
    EXECUTE format('CREATE POLICY owner_deletes ON %I FOR DELETE TO CURRENT_USER USING (true)', t); END LOOP;
END $$;
-- These four narrow what a scope shows, and held for everybody. They now name the five logins of the services, so for those nothing changes.
ALTER POLICY org ON people TO frd_app, frd_rules, frd_ai, frd_audit, frd_timer;
ALTER POLICY org ON parties TO frd_app, frd_rules, frd_ai, frd_audit, frd_timer;
ALTER POLICY own_offer ON served TO frd_app, frd_rules, frd_ai, frd_audit, frd_timer;
ALTER POLICY destination_counts ON served TO frd_app, frd_rules, frd_ai, frd_audit, frd_timer;
