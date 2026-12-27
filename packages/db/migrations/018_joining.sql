-- People can ask to join. They start as an applicant, a role that sees nothing but its own row, and only an admin of the area gives them a real one.

ALTER TABLE people DROP CONSTRAINT people_role_check, ADD CONSTRAINT people_role_check CHECK (role IN ('donor', 'dispatcher', 'volunteer', 'charity', 'admin', 'applicant'));
-- Closed until an admin opens it, so no area from before takes strangers by surprise.
ALTER TABLE org_nodes ADD COLUMN open_to_join boolean NOT NULL DEFAULT false;
GRANT UPDATE (open_to_join) ON org_nodes TO frd_app;
CREATE POLICY admin_changes ON org_nodes AS RESTRICTIVE FOR UPDATE TO frd_app USING (acts_as_admin() AND in_org(path)) WITH CHECK (acts_as_admin() AND in_org(path));

CREATE FUNCTION is_applicant() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM people p WHERE p.id = nullif(current_setting('app.user_id', true), '')::uuid AND p.role = 'applicant')
$$;
-- Every table that shows something of an area. Offers and what hangs on them ask own_side() below as well.
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['tenants', 'regions', 'org_nodes', 'parties', 'rule_results', 'approvals', 'offer_events', 'extractions', 'llm_costs', 'media_objects', 'notifications', 'served', 'audit_log'] LOOP
    EXECUTE format('CREATE POLICY not_applicant ON %I AS RESTRICTIVE TO frd_app USING (NOT (SELECT is_applicant()))', t);
  END LOOP;
END $$;
CREATE POLICY not_applicant ON people AS RESTRICTIVE TO frd_app USING (NOT (SELECT is_applicant()) OR is_self(id));
-- The API can neither make an applicant nor turn one into something else, not even for an admin. Only the two functions below can.
CREATE POLICY no_applicant ON people AS RESTRICTIVE FOR INSERT TO frd_app WITH CHECK (role <> 'applicant');
CREATE POLICY stays_applicant ON people AS RESTRICTIVE FOR UPDATE TO frd_app USING (role <> 'applicant' OR is_self(id)) WITH CHECK (role <> 'applicant' OR is_self(id));

CREATE OR REPLACE FUNCTION own_side() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT CASE WHEN current_setting('app.user_id', true) = '00000000-0000-0000-0000-000000000000' THEN 'any' ELSE coalesce((
    SELECT CASE p.role WHEN 'donor' THEN 'donor' WHEN 'charity' THEN 'charity' WHEN 'applicant' THEN 'none' ELSE 'any' END FROM people p
    WHERE p.id = nullif(current_setting('app.user_id', true), '')::uuid AND in_scope(p.tenant_id, p.region_id, p.country_code) AND p.closed_at IS NULL AND p.anonymized_at IS NULL), 'none') END
$$;

-- One for each person. What they wrote about a place helps the admin to find it. It is not a place until an admin makes one.
CREATE TABLE applications (
  person_id uuid PRIMARY KEY REFERENCES people, tenant_id uuid NOT NULL, region_id uuid NOT NULL, country_code text NOT NULL, org_path ltree NOT NULL,
  area text NOT NULL, wants text NOT NULL CHECK (wants IN ('volunteer', 'source', 'destination')), place jsonb, at timestamptz NOT NULL,
  state text NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting', 'approved', 'refused')),
  decided_by uuid REFERENCES people, decided_at timestamptz, reason text CHECK (reason IN ('not_needed', 'not_known', 'twice', 'other')),
  CHECK ((wants = 'volunteer') = (place IS NULL)), CHECK ((state = 'waiting') = (decided_at IS NULL)), CHECK ((decided_by IS NULL) = (decided_at IS NULL)), CHECK ((state = 'refused') = (reason IS NOT NULL)),
  FOREIGN KEY (tenant_id, region_id, country_code) REFERENCES regions
);
CREATE INDEX applications_area ON applications (tenant_id, region_id, state, at);
-- Which version of the cards somebody passed, and when. Never which answers were wrong.
CREATE TABLE training_passes (
  person_id uuid NOT NULL REFERENCES people, tenant_id uuid NOT NULL, region_id uuid NOT NULL, country_code text NOT NULL,
  version text NOT NULL CHECK (version ~ '^[0-9.]{1,20}$'), at timestamptz NOT NULL,
  PRIMARY KEY (person_id, version), FOREIGN KEY (tenant_id, region_id, country_code) REFERENCES regions
);
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['applications', 'training_passes'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t); EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY scope ON %I USING (in_scope(tenant_id, region_id, country_code)) WITH CHECK (in_scope(tenant_id, region_id, country_code))', t);
    -- The person, and an admin who can see that person.
    EXECUTE format('CREATE POLICY own_or_admin ON %I AS RESTRICTIVE FOR SELECT TO frd_app USING (is_self(person_id) OR ((SELECT acts_as_admin()) AND EXISTS (SELECT 1 FROM people p WHERE p.id = person_id)))', t);
  END LOOP;
END $$;
CREATE POLICY own_pass ON training_passes AS RESTRICTIVE FOR INSERT TO frd_app WITH CHECK (is_self(person_id) AND EXISTS (SELECT 1 FROM people p WHERE p.id = person_id));
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON training_passes FOR EACH STATEMENT EXECUTE FUNCTION append_only();
REVOKE ALL ON applications, training_passes FROM PUBLIC;
GRANT SELECT ON applications, training_passes TO frd_app;
GRANT INSERT ON training_passes TO frd_app;

-- Nobody is signed in yet. This lists the areas that an admin has opened, and nothing about them but the short name and the country.
CREATE FUNCTION join_areas() RETURNS TABLE (code text, country text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT n.code, n.country_code FROM org_nodes n WHERE n.open_to_join AND n.code IS NOT NULL ORDER BY n.code
$$;
-- The only way in without a session. The role is not a parameter. False means that the area is not open.
CREATE FUNCTION apply_to_join(id uuid, area text, wants text, login text, name text, password_hash text, place jsonb, at timestamptz) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE n org_nodes;
BEGIN
  SELECT * INTO n FROM org_nodes x WHERE x.code = apply_to_join.area AND x.open_to_join FOR SHARE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF apply_to_join.password_hash IS NULL OR apply_to_join.login IS NULL THEN RAISE EXCEPTION 'an applicant signs in to see the answer' USING ERRCODE = 'check_violation'; END IF;
  IF apply_to_join.place IS NOT NULL AND NOT (jsonb_typeof(apply_to_join.place) = 'object' AND apply_to_join.place ?& ARRAY['type', 'name', 'where'] AND apply_to_join.place - ARRAY['type', 'name', 'where'] = '{}' AND length(apply_to_join.place::text) <= 2000) THEN
    RAISE EXCEPTION 'a place has a type, a name and where it is' USING ERRCODE = 'check_violation'; END IF;
  INSERT INTO people (id, tenant_id, region_id, country_code, org_path, role, login, display_name, password_hash)
    VALUES (apply_to_join.id, n.tenant_id, n.region_id, n.country_code, n.path, 'applicant', lower(apply_to_join.login), apply_to_join.name, apply_to_join.password_hash);
  INSERT INTO applications (person_id, tenant_id, region_id, country_code, org_path, area, wants, place, at)
    VALUES (apply_to_join.id, n.tenant_id, n.region_id, n.country_code, n.path, n.code, apply_to_join.wants, apply_to_join.place, apply_to_join.at);
  RETURN true;
END $$;
-- Gives the real role, or a reason. False means that there is no such application for this admin. `training` is the version of the cards that counts today.
CREATE FUNCTION decide_application(who uuid, yes boolean, why text, at_place uuid, training text, at timestamptz) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE a applications; me uuid := nullif(current_setting('app.user_id', true), '')::uuid;
BEGIN
  IF NOT acts_as_admin() THEN RAISE EXCEPTION 'only an admin decides who joins' USING ERRCODE = 'insufficient_privilege'; END IF;
  SELECT * INTO a FROM applications x WHERE x.person_id = who AND in_scope(x.tenant_id, x.region_id, x.country_code) AND in_org(x.org_path) FOR UPDATE; -- two admins take turns
  IF NOT FOUND THEN RETURN false; END IF;
  IF a.state <> 'waiting' THEN RAISE EXCEPTION 'this application is already decided' USING ERRCODE = 'check_violation'; END IF;
  IF yes IS TRUE THEN
    IF a.wants = 'volunteer' THEN
      IF NOT EXISTS (SELECT 1 FROM training_passes t WHERE t.person_id = who AND t.version = training) THEN RAISE EXCEPTION 'this volunteer has not passed the training' USING ERRCODE = 'check_violation'; END IF;
    ELSIF NOT EXISTS (SELECT 1 FROM parties x WHERE x.id = at_place AND x.closed_at IS NULL AND x.kind = CASE a.wants WHEN 'source' THEN 'donor' ELSE 'receiver' END
        AND x.org_path = a.org_path AND (x.tenant_id, x.region_id, x.country_code) = (a.tenant_id, a.region_id, a.country_code)) THEN
      RAISE EXCEPTION 'this is not a place of this branch for this application' USING ERRCODE = 'check_violation'; END IF;
    UPDATE people p SET role = CASE a.wants WHEN 'source' THEN 'donor' WHEN 'destination' THEN 'charity' ELSE 'volunteer' END, place_id = CASE WHEN a.wants <> 'volunteer' THEN at_place END
      WHERE p.id = who AND p.role = 'applicant' AND p.org_path = a.org_path AND p.closed_at IS NULL AND p.anonymized_at IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'this person is no longer an applicant' USING ERRCODE = 'check_violation'; END IF; -- the new role is written to the trail by the trigger on people
  ELSE
    PERFORM audit_append(a.tenant_id, a.region_id, a.country_code, 'application_refused', 'human', 'admin', me, NULL, jsonb_build_object('person', who, 'branch', a.org_path));
  END IF;
  UPDATE applications x SET state = CASE WHEN yes IS TRUE THEN 'approved' ELSE 'refused' END, decided_by = me, decided_at = decide_application.at, reason = CASE WHEN yes IS NOT TRUE THEN why END WHERE x.person_id = who;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION join_areas, apply_to_join, decide_application FROM PUBLIC;
GRANT EXECUTE ON FUNCTION join_areas, apply_to_join, decide_application TO frd_app;

CREATE FUNCTION audit_joining() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE me uuid := nullif(current_setting('app.user_id', true), '')::uuid; my_role text;
BEGIN
  SELECT p.role INTO my_role FROM people p WHERE p.id = me;
  IF my_role IS NOT NULL THEN PERFORM audit_append(NEW.tenant_id, NEW.region_id, NEW.country_code, CASE WHEN NEW.open_to_join THEN 'joining_opened' ELSE 'joining_closed' END, 'human', my_role, me, NULL, jsonb_build_object('branch', NEW.path)); END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER audit_joining AFTER UPDATE ON org_nodes FOR EACH ROW WHEN (OLD.open_to_join IS DISTINCT FROM NEW.open_to_join) EXECUTE FUNCTION audit_joining();
