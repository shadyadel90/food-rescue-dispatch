-- An admin manages the people and branches below their own place in the tree. The database checks it again.
ALTER TABLE people ADD COLUMN closed_at timestamptz, ADD COLUMN must_change boolean NOT NULL DEFAULT false, ADD COLUMN session_no integer NOT NULL DEFAULT 1;

-- Is the person signed in an admin, and do they work at least as high in the tree as this transaction claims?
CREATE FUNCTION acts_as_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM people p WHERE p.id = nullif(current_setting('app.user_id', true), '')::uuid AND p.role = 'admin' AND p.closed_at IS NULL AND p.anonymized_at IS NULL
    AND in_scope(p.tenant_id, p.region_id, p.country_code) AND p.org_path @> nullif(current_setting('app.org_path', true), '')::ltree)
$$;
CREATE FUNCTION is_self(p uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT p = nullif(current_setting('app.user_id', true), '')::uuid $$;

CREATE POLICY admin_adds ON people AS RESTRICTIVE FOR INSERT TO frd_app WITH CHECK (acts_as_admin());
CREATE POLICY admin_or_self ON people AS RESTRICTIVE FOR UPDATE TO frd_app USING (acts_as_admin() OR is_self(id)) WITH CHECK (acts_as_admin() OR is_self(id));
CREATE POLICY admin_adds ON org_nodes AS RESTRICTIVE FOR INSERT TO frd_app WITH CHECK (acts_as_admin() AND in_org(path));
CREATE POLICY admin_adds ON parties AS RESTRICTIVE FOR INSERT TO frd_app WITH CHECK (acts_as_admin());
CREATE POLICY admin_changes ON parties AS RESTRICTIVE FOR UPDATE TO frd_app USING (acts_as_admin()) WITH CHECK (acts_as_admin());

GRANT INSERT (id, tenant_id, region_id, country_code, org_path, role, login, display_name, password_hash, must_change) ON people TO frd_app;
GRANT UPDATE (role, org_path, closed_at, must_change, session_no) ON people TO frd_app;
GRANT INSERT (tenant_id, region_id, country_code, path, name, code) ON org_nodes TO frd_app;
GRANT INSERT (id, tenant_id, region_id, country_code, org_path, kind, name, lat, lng, cell, nonprofit, closes_local, currency) ON parties TO frd_app;
GRANT UPDATE (name, lat, lng, nonprofit, closes_local) ON parties TO frd_app;

CREATE FUNCTION guard_people() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF (NEW.role, NEW.org_path, NEW.closed_at) IS DISTINCT FROM (OLD.role, OLD.org_path, OLD.closed_at) AND is_self(OLD.id) THEN
    RAISE EXCEPTION 'nobody changes their own role, branch or access' USING ERRCODE = 'check_violation'; END IF;
  IF NEW.role <> OLD.role OR NEW.org_path <> OLD.org_path OR NEW.closed_at IS DISTINCT FROM OLD.closed_at OR NEW.password_hash IS DISTINCT FROM OLD.password_hash OR NEW.anonymized_at IS DISTINCT FROM OLD.anonymized_at THEN
    NEW.session_no := OLD.session_no + 1; END IF; -- every session from before the change ends
  IF OLD.role = 'admin' AND OLD.closed_at IS NULL AND OLD.anonymized_at IS NULL AND (NEW.role <> 'admin' OR NEW.closed_at IS NOT NULL OR NEW.anonymized_at IS NOT NULL OR NOT NEW.org_path @> OLD.org_path) THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('admins ' || OLD.tenant_id, 0)); -- two admins who close each other take turns
    IF NOT EXISTS (SELECT 1 FROM people p WHERE p.id <> OLD.id AND p.tenant_id = OLD.tenant_id AND p.region_id = OLD.region_id AND p.role = 'admin' AND p.closed_at IS NULL AND p.anonymized_at IS NULL AND p.org_path @> OLD.org_path) THEN
      RAISE EXCEPTION 'someone has to be left who can manage this' USING ERRCODE = 'check_violation'; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_people BEFORE UPDATE ON people FOR EACH ROW EXECUTE FUNCTION guard_people();

-- The audit trail also holds what an admin did. Ids and codes only: a name or a login stays out.
CREATE OR REPLACE FUNCTION audit_keep(d jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT coalesce(jsonb_object_agg(key, value), '{}') FROM jsonb_each(d)
  WHERE key IN ('factsVersion', 'decision', 'changed', 'added', 'removed', 'lines', 'counts', 'quantities', 'attempts', 'finding', 'warning', 'warnings', 'from', 'to', 'pack', 'command', 'refused', 'draftedBy', 'failure', 'person', 'branch', 'party', 'role', 'fields')
$$;
-- Changes with the owner's login, such as the first set-up, have no signed-in person and are not written here.
CREATE FUNCTION audit_admin() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE me uuid := nullif(current_setting('app.user_id', true), '')::uuid; my_role text; act text; d jsonb; a jsonb := CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) END; b jsonb := to_jsonb(NEW);
BEGIN
  SELECT p.role INTO my_role FROM people p WHERE p.id = me;
  IF my_role IS NULL THEN RETURN NULL; END IF;
  IF TG_TABLE_NAME = 'people' THEN
    d := jsonb_build_object('person', NEW.id);
    IF TG_OP = 'INSERT' THEN act := 'person_added'; d := d || jsonb_build_object('role', b -> 'role', 'branch', b -> 'org_path');
    ELSIF a -> 'closed_at' <> b -> 'closed_at' THEN act := CASE WHEN b ->> 'closed_at' IS NULL THEN 'account_opened' ELSE 'account_closed' END;
    ELSIF a -> 'anonymized_at' <> b -> 'anonymized_at' THEN act := 'person_removed';
    ELSIF a -> 'password_hash' <> b -> 'password_hash' THEN act := 'password_set';
    ELSE act := 'person_changed'; d := d || jsonb_build_object('changed', (SELECT coalesce(jsonb_object_agg(k, jsonb_build_array(a -> k, b -> k)), '{}') FROM unnest(ARRAY['role', 'org_path']) k WHERE a -> k <> b -> k), 'fields', (SELECT coalesce(jsonb_agg(k), '[]') FROM unnest(ARRAY['display_name', 'login', 'phone_e164']) k WHERE a -> k <> b -> k)); END IF;
  ELSIF TG_TABLE_NAME = 'org_nodes' THEN act := 'branch_added'; d := jsonb_build_object('branch', b -> 'path');
  ELSE
    act := CASE WHEN TG_OP = 'INSERT' THEN 'party_added' ELSE 'party_changed' END;
    d := jsonb_build_object('party', b -> 'id', 'branch', b -> 'org_path') || CASE WHEN TG_OP = 'UPDATE' THEN jsonb_build_object('changed', (SELECT coalesce(jsonb_object_agg(k, jsonb_build_array(a -> k, b -> k)), '{}') FROM unnest(ARRAY['nonprofit', 'closes_local']) k WHERE a -> k <> b -> k), 'fields', (SELECT coalesce(jsonb_agg(k), '[]') FROM unnest(ARRAY['name', 'lat', 'lng']) k WHERE a -> k <> b -> k)) ELSE '{}' END;
  END IF;
  PERFORM audit_append((b ->> 'tenant_id')::uuid, (b ->> 'region_id')::uuid, b ->> 'country_code', act, 'human', my_role, me, NULL, d);
  RETURN NULL;
END $$;
CREATE TRIGGER audit_admin AFTER INSERT OR UPDATE ON people FOR EACH ROW EXECUTE FUNCTION audit_admin();
CREATE TRIGGER audit_admin AFTER INSERT ON org_nodes FOR EACH ROW EXECUTE FUNCTION audit_admin();
CREATE TRIGGER audit_admin AFTER INSERT OR UPDATE ON parties FOR EACH ROW EXECUTE FUNCTION audit_admin();
CREATE INDEX audit_log_admin ON audit_log (tenant_id, region_id, seq) WHERE offer_id IS NULL;
