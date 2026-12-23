-- The audit trail. The database writes it by itself when a decision is stored, so no code path can forget to.
-- One chain for each tenant: every entry holds the hash of the one before it.
CREATE TABLE audit_heads (tenant_id uuid PRIMARY KEY REFERENCES tenants, seq bigint NOT NULL, hash text NOT NULL);
CREATE TABLE audit_log (
  tenant_id uuid NOT NULL, seq bigint NOT NULL, region_id uuid NOT NULL, country_code text NOT NULL, at timestamptz NOT NULL,
  action text NOT NULL, actor_kind text NOT NULL CHECK (actor_kind IN ('human', 'system', 'model')), actor_role text, actor_id uuid,
  offer_id uuid, delta jsonb NOT NULL, prev_hash text NOT NULL, hash text NOT NULL,
  PRIMARY KEY (tenant_id, seq), FOREIGN KEY (tenant_id, region_id, country_code) REFERENCES regions
);
CREATE INDEX audit_log_offer ON audit_log (offer_id, seq);

CREATE FUNCTION audit_hash(e audit_log) RETURNS text LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT encode(sha256(convert_to(jsonb_build_array(e.prev_hash, e.tenant_id, e.seq, e.region_id, e.country_code, to_char(e.at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US'),
    e.action, e.actor_kind, e.actor_role, e.actor_id, e.offer_id, e.delta)::text, 'UTF8')), 'hex')
$$;
-- A list of what may be kept, not of what must go. A new field stays out until someone adds it here.
CREATE FUNCTION audit_keep(d jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT coalesce(jsonb_object_agg(key, value), '{}') FROM jsonb_each(d)
  WHERE key IN ('factsVersion', 'decision', 'changed', 'added', 'removed', 'lines', 'counts', 'quantities', 'attempts', 'finding', 'warning', 'warnings', 'from', 'to', 'pack', 'command', 'refused', 'draftedBy')
$$;
CREATE FUNCTION audit_append(t uuid, r uuid, c text, action text, kind text, role text, who uuid, offer uuid, delta jsonb) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE e audit_log;
BEGIN
  INSERT INTO audit_heads VALUES (t, 0, repeat('0', 64)) ON CONFLICT DO NOTHING;
  SELECT h.seq + 1, h.hash INTO e.seq, e.prev_hash FROM audit_heads h WHERE h.tenant_id = t FOR UPDATE; -- entries of one tenant take turns
  e.tenant_id := t; e.region_id := r; e.country_code := c; e.at := clock_timestamp(); e.action := action; e.actor_kind := kind; e.actor_role := role; e.actor_id := who; e.offer_id := offer; e.delta := audit_keep(delta);
  e.hash := audit_hash(e);
  INSERT INTO audit_log SELECT e.*;
  UPDATE audit_heads h SET seq = e.seq, hash = e.hash WHERE h.tenant_id = t;
END $$;

CREATE FUNCTION audit_event() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM audit_append(NEW.tenant_id, NEW.region_id, NEW.country_code, NEW.type, NEW.actor_kind, NEW.actor ->> 'role', (NEW.actor ->> 'userId')::uuid, NEW.offer_id,
    NEW.detail || jsonb_strip_nulls(jsonb_build_object('from', nullif(NEW.from_status, NEW.to_status), 'to', CASE WHEN NEW.from_status <> NEW.to_status THEN NEW.to_status END)));
  RETURN NULL;
END $$;
CREATE TRIGGER audit_event AFTER INSERT ON offer_events FOR EACH ROW EXECUTE FUNCTION audit_event();

-- The first result under a new version of the rules says so.
CREATE FUNCTION audit_pack() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE now_used text := NEW.pack_id || ' ' || NEW.pack_version; last_used text;
BEGIN
  SELECT a.delta ->> 'to' INTO last_used FROM audit_log a WHERE a.tenant_id = NEW.tenant_id AND a.region_id = NEW.region_id AND a.action = 'rules_changed' ORDER BY a.seq DESC LIMIT 1;
  IF last_used IS DISTINCT FROM now_used THEN
    PERFORM audit_append(NEW.tenant_id, NEW.region_id, NEW.country_code, 'rules_changed', 'system', NULL, NULL, NULL, jsonb_strip_nulls(jsonb_build_object('from', last_used, 'to', now_used))); END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER audit_pack AFTER INSERT ON rule_results FOR EACH ROW EXECUTE FUNCTION audit_pack();
CREATE INDEX audit_log_rules ON audit_log (tenant_id, region_id, seq) WHERE action = 'rules_changed';

-- A refused attempt changes no offer, so the API reports it. The person and the scope come from the session, not from the caller.
CREATE FUNCTION audit_refusal(offer uuid, role text, command text, reason text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF command !~ '^[a-zA-Z]{1,30}$' OR reason !~ '^[a-z_]{1,40}$' THEN RAISE EXCEPTION 'a refusal is written with codes only' USING ERRCODE = 'check_violation'; END IF;
  PERFORM audit_append(current_setting('app.tenant_id')::uuid, current_setting('app.region_id')::uuid, current_setting('app.country_code'), 'attempt_refused', 'human', role, current_setting('app.user_id')::uuid, offer, jsonb_build_object('command', command, 'refused', reason));
END $$;

CREATE TRIGGER append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON audit_log FOR EACH STATEMENT EXECUTE FUNCTION append_only();

-- Walks the chain of the tenant in scope. Returns the first entry that does not fit, or no row.
CREATE FUNCTION audit_check() RETURNS TABLE (seq bigint, problem text) LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  WITH e AS (SELECT a, a.seq, a.prev_hash, a.hash, lag(a.hash, 1, repeat('0', 64)) OVER w AS before, row_number() OVER w AS n FROM audit_log a WINDOW w AS (ORDER BY a.seq)),
  bad AS (
    SELECT e.seq, CASE WHEN e.seq <> e.n THEN 'an entry before this one is missing' WHEN e.prev_hash <> e.before THEN 'does not follow the entry before it' ELSE 'was changed' END AS problem
      FROM e WHERE e.seq <> e.n OR e.prev_hash <> e.before OR e.hash <> audit_hash(e.a)
    UNION ALL
    SELECT h.seq, 'the newest entry is missing' FROM audit_heads h WHERE NOT EXISTS (SELECT 1 FROM audit_log a WHERE a.seq = h.seq AND a.hash = h.hash))
  SELECT bad.seq, bad.problem FROM bad ORDER BY 1 LIMIT 1
$$;

-- An auditor reads the whole chain of one tenant, across its regions, and can write nothing.
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'frd_audit') THEN CREATE ROLE frd_audit LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE; END IF; END $$;
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY; ALTER TABLE audit_log FORCE ROW LEVEL SECURITY;
CREATE POLICY scope ON audit_log USING (in_scope(tenant_id, region_id, country_code)) WITH CHECK (in_scope(tenant_id, region_id, country_code));
CREATE POLICY auditor ON audit_log FOR SELECT TO frd_audit USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE audit_heads ENABLE ROW LEVEL SECURITY; ALTER TABLE audit_heads FORCE ROW LEVEL SECURITY;
CREATE POLICY scope ON audit_heads USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

REVOKE ALL ON audit_log, audit_heads FROM PUBLIC;
REVOKE ALL ON FUNCTION audit_append, audit_refusal FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO frd_audit;
GRANT SELECT ON audit_log, audit_heads TO frd_audit;
GRANT SELECT ON audit_log TO frd_app;
GRANT EXECUTE ON FUNCTION audit_refusal TO frd_app;
