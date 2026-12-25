-- Stillwarm / food-rescue-dispatch
-- Consolidated read-only schema snapshot of packages/db/migrations/*.sql
-- Do not apply this file as a migration. Run the numbered files in order.
-- Snapshot date: 25 December 2026. Source of truth remains packages/db/migrations/.

-- =====================================================================
-- 001_scope_and_people.sql
-- =====================================================================
CREATE EXTENSION IF NOT EXISTS ltree;

-- Three login roles, none of which owns a table or can bypass row security.
--   frd_app    the API acting for a signed-in person
--   frd_rules  the only role that may record a rule result
--   frd_ai     the model path: it may add an extraction or a cost row, and nothing else
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'frd_app') THEN CREATE ROLE frd_app LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'frd_rules') THEN CREATE ROLE frd_rules LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'frd_ai') THEN CREATE ROLE frd_ai LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE; END IF;
END $$;

-- Who is asking. Set for one transaction. When it is not set, every comparison is NULL and no row is visible.
CREATE FUNCTION in_scope(t uuid, r uuid, c text) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT t = nullif(current_setting('app.tenant_id', true), '')::uuid
     AND r = nullif(current_setting('app.region_id', true), '')::uuid
     AND c = nullif(current_setting('app.country_code', true), '')
$$;
CREATE FUNCTION in_org(p ltree) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('app.org_path', true), '')::ltree @> p
$$;

CREATE TABLE tenants (
  id uuid PRIMARY KEY, name text NOT NULL
);
CREATE TABLE regions (
  id uuid NOT NULL, tenant_id uuid NOT NULL REFERENCES tenants, country_code text NOT NULL CHECK (country_code ~ '^[A-Z]{2}$'),
  name text NOT NULL, time_zone text NOT NULL, locale text NOT NULL,
  residency text NOT NULL CHECK (residency IN ('eu-central', 'me-central', 'us-east')),
  PRIMARY KEY (tenant_id, id, country_code)
);
-- Country, region, city and branch as one path, such as eg.alexandria.sidi_gaber.
CREATE TABLE org_nodes (
  tenant_id uuid NOT NULL, region_id uuid NOT NULL, country_code text NOT NULL, path ltree NOT NULL, name text NOT NULL,
  PRIMARY KEY (tenant_id, path), FOREIGN KEY (tenant_id, region_id, country_code) REFERENCES regions
);
CREATE TABLE people (
  id uuid PRIMARY KEY, tenant_id uuid NOT NULL, region_id uuid NOT NULL, country_code text NOT NULL, org_path ltree NOT NULL,
  role text NOT NULL CHECK (role IN ('donor', 'dispatcher', 'volunteer', 'charity', 'admin')),
  login text, display_name text NOT NULL, phone_e164 text CHECK (phone_e164 ~ '^\+[1-9][0-9]{6,14}$'), password_hash text, anonymized_at timestamptz,
  UNIQUE (tenant_id, login), FOREIGN KEY (tenant_id, region_id, country_code) REFERENCES regions
);
CREATE TABLE parties (
  id uuid PRIMARY KEY, tenant_id uuid NOT NULL, region_id uuid NOT NULL, country_code text NOT NULL, org_path ltree NOT NULL,
  kind text NOT NULL CHECK (kind IN ('donor', 'receiver')), name text NOT NULL,
  lat double precision NOT NULL, lng double precision NOT NULL,
  cell_scheme text NOT NULL DEFAULT 'fixed' CHECK (cell_scheme IN ('fixed', 'h3')), cell text NOT NULL, cell_resolution smallint NOT NULL DEFAULT 0,
  nonprofit boolean, closes_local time, currency text CHECK (currency ~ '^[A-Z]{3}$'),
  FOREIGN KEY (tenant_id, region_id, country_code) REFERENCES regions
);
CREATE INDEX parties_cell ON parties (tenant_id, region_id, cell_scheme, cell);

-- People are anonymised, never deleted, so the food trail still has its events.
CREATE FUNCTION anonymize_person(p uuid) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
  UPDATE people SET login = NULL, display_name = 'Removed person', phone_e164 = NULL, password_hash = NULL, anonymized_at = now() WHERE id = p AND anonymized_at IS NULL;
  RETURN FOUND;
END $$;

-- =====================================================================
-- 002_offers.sql
-- =====================================================================
CREATE TABLE offers (
  id uuid PRIMARY KEY, tenant_id uuid NOT NULL, region_id uuid NOT NULL, country_code text NOT NULL, org_path ltree NOT NULL,
  client_key text NOT NULL, status text NOT NULL, facts_version integer NOT NULL DEFAULT 0, row_version integer NOT NULL DEFAULT 1,
  state jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, client_key), UNIQUE (id, tenant_id, region_id, country_code),
  FOREIGN KEY (tenant_id, region_id, country_code) REFERENCES regions
);
CREATE INDEX offers_queue ON offers (tenant_id, region_id, status, updated_at);

CREATE TABLE rule_results (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  offer_id uuid NOT NULL, tenant_id uuid NOT NULL, region_id uuid NOT NULL, country_code text NOT NULL,
  facts_version integer NOT NULL, facts jsonb NOT NULL, decision text NOT NULL CHECK (decision IN ('ALLOW', 'HOLD', 'BLOCK')),
  report jsonb NOT NULL, pack_id text NOT NULL, pack_version text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (offer_id, facts_version), FOREIGN KEY (offer_id, tenant_id, region_id, country_code) REFERENCES offers (id, tenant_id, region_id, country_code)
);
CREATE TABLE approvals (
  offer_id uuid NOT NULL, tenant_id uuid NOT NULL, region_id uuid NOT NULL, country_code text NOT NULL,
  facts_version integer NOT NULL, dispatcher_id uuid NOT NULL REFERENCES people, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (offer_id, facts_version), FOREIGN KEY (offer_id, tenant_id, region_id, country_code) REFERENCES offers (id, tenant_id, region_id, country_code)
);
CREATE TABLE offer_events (
  offer_id uuid NOT NULL, seq integer NOT NULL, tenant_id uuid NOT NULL, region_id uuid NOT NULL, country_code text NOT NULL,
  at timestamptz NOT NULL, type text NOT NULL, from_status text NOT NULL, to_status text NOT NULL,
  actor_kind text NOT NULL CHECK (actor_kind IN ('human', 'system', 'model')), actor jsonb NOT NULL,
  attribution text NOT NULL CHECK (attribution IN ('HUMAN', 'SYSTEM', 'AI_AGENT', 'AI_AGENT_ASSISTED')), detail jsonb NOT NULL,
  PRIMARY KEY (offer_id, seq), FOREIGN KEY (offer_id, tenant_id, region_id, country_code) REFERENCES offers (id, tenant_id, region_id, country_code),
  -- A model can appear in the history only as a reader.
  CHECK (actor_kind <> 'model' OR type IN ('extraction_recorded', 'warning_raised'))
);
CREATE TABLE extractions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  offer_id uuid NOT NULL, tenant_id uuid NOT NULL, region_id uuid NOT NULL, country_code text NOT NULL,
  mode text NOT NULL CHECK (mode IN ('mock', 'live', 'mixed', 'none')), prompt_version text NOT NULL, extraction jsonb, trace jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (offer_id, tenant_id, region_id, country_code) REFERENCES offers (id, tenant_id, region_id, country_code)
);
CREATE TABLE llm_costs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id uuid NOT NULL, region_id uuid NOT NULL, country_code text NOT NULL, day date NOT NULL,
  micro_usd bigint NOT NULL CHECK (micro_usd >= 0), simulated boolean NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, region_id, country_code) REFERENCES regions
);
CREATE INDEX llm_costs_day ON llm_costs (tenant_id, day);
CREATE TABLE media_objects (
  id uuid PRIMARY KEY, tenant_id uuid NOT NULL, region_id uuid NOT NULL, country_code text NOT NULL, offer_id uuid,
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'), bucket text NOT NULL, storage_key text NOT NULL, mime text NOT NULL, bytes integer NOT NULL CHECK (bytes > 0),
  state text NOT NULL DEFAULT 'QUARANTINED' CHECK (state IN ('QUARANTINED', 'CLEAN', 'REJECTED', 'DELETED')), blurhash text, delete_after date NOT NULL,
  UNIQUE (tenant_id, region_id, sha256), FOREIGN KEY (tenant_id, region_id, country_code) REFERENCES regions
);
CREATE TABLE notifications (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, tenant_id uuid NOT NULL, region_id uuid NOT NULL, country_code text NOT NULL,
  queue text NOT NULL, collapse_key text NOT NULL, person_id uuid, body jsonb NOT NULL, state text NOT NULL DEFAULT 'PENDING' CHECK (state IN ('PENDING', 'SENT', 'SUPPRESSED', 'FAILED')),
  FOREIGN KEY (tenant_id, region_id, country_code) REFERENCES regions
);

-- =====================================================================
-- 003_safety_locks.sql
-- =====================================================================
-- The second lock. Code decides, and the database refuses to store a dispatch that the decision does not support.
-- There is no setting, flag or role here that skips these checks.

CREATE TABLE status_moves (from_status text NOT NULL, to_status text NOT NULL, PRIMARY KEY (from_status, to_status));
INSERT INTO status_moves
  SELECT f, t FROM (VALUES
    ('CAPTURED', ARRAY['NEEDS_INFO', 'READ_BACK', 'ON_HOLD', 'IN_REVIEW', 'BLOCKED', 'EXPIRED', 'CANCELLED']),
    ('NEEDS_INFO', ARRAY['READ_BACK', 'ON_HOLD', 'IN_REVIEW', 'BLOCKED', 'EXPIRED', 'CANCELLED']),
    ('READ_BACK', ARRAY['NEEDS_INFO', 'ON_HOLD', 'IN_REVIEW', 'BLOCKED', 'EXPIRED', 'CANCELLED']),
    ('ON_HOLD', ARRAY['IN_REVIEW', 'BLOCKED', 'EXPIRED', 'CANCELLED']),
    ('IN_REVIEW', ARRAY['ON_HOLD', 'BLOCKED', 'OFFERED', 'EXPIRED', 'CANCELLED']),
    ('OFFERED', ARRAY['ACCEPTED', 'DECLINED', 'IN_REVIEW', 'ON_HOLD', 'BLOCKED', 'EXPIRED', 'CANCELLED']),
    ('ACCEPTED', ARRAY['CLAIMED', 'IN_REVIEW', 'ON_HOLD', 'BLOCKED', 'EXPIRED', 'CANCELLED']),
    ('CLAIMED', ARRAY['ACCEPTED', 'PICKED_UP', 'IN_REVIEW', 'ON_HOLD', 'BLOCKED', 'EXPIRED', 'CANCELLED']),
    ('PICKED_UP', ARRAY['RECEIVED', 'REJECTED'])
  ) AS m(f, ts), unnest(ts) AS t;

CREATE FUNCTION guard_offer() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'CAPTURED' OR NEW.facts_version <> 0 OR jsonb_array_length(NEW.state -> 'lines') <> 0 THEN RAISE EXCEPTION 'an offer starts as CAPTURED with no confirmed facts' USING ERRCODE = 'check_violation'; END IF;
    RETURN NEW;
  END IF;
  IF (NEW.id, NEW.tenant_id, NEW.region_id, NEW.country_code, NEW.client_key) IS DISTINCT FROM (OLD.id, OLD.tenant_id, OLD.region_id, OLD.country_code, OLD.client_key) THEN
    RAISE EXCEPTION 'an offer cannot move to another scope' USING ERRCODE = 'check_violation'; END IF;
  IF NEW.facts_version < OLD.facts_version OR (NEW.facts_version = OLD.facts_version AND NEW.state -> 'lines' IS DISTINCT FROM OLD.state -> 'lines') THEN
    RAISE EXCEPTION 'changed facts need a new facts version' USING ERRCODE = 'check_violation'; END IF;
  IF NEW.status <> OLD.status AND NOT EXISTS (SELECT 1 FROM status_moves m WHERE m.from_status = OLD.status AND m.to_status = NEW.status) THEN
    RAISE EXCEPTION 'status cannot move from % to %', OLD.status, NEW.status USING ERRCODE = 'check_violation'; END IF;
  IF NEW.status IN ('OFFERED', 'ACCEPTED', 'CLAIMED', 'PICKED_UP') THEN
    IF NOT EXISTS (SELECT 1 FROM rule_results r WHERE r.offer_id = NEW.id AND r.facts_version = NEW.facts_version AND r.decision = 'ALLOW' AND r.facts = NEW.state -> 'lines') THEN
      RAISE EXCEPTION 'no ALLOW result for these exact facts' USING ERRCODE = 'check_violation'; END IF;
    IF NEW.status = 'OFFERED' AND NOT EXISTS (SELECT 1 FROM approvals a WHERE a.offer_id = NEW.id AND a.facts_version = NEW.facts_version) THEN
      RAISE EXCEPTION 'no dispatcher approval for these facts' USING ERRCODE = 'check_violation'; END IF;
  END IF;
  NEW.row_version := OLD.row_version + 1; NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER guard_offer BEFORE INSERT OR UPDATE ON offers FOR EACH ROW EXECUTE FUNCTION guard_offer();

CREATE FUNCTION guard_approval() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM people p WHERE p.id = NEW.dispatcher_id AND p.role = 'dispatcher' AND p.anonymized_at IS NULL
      AND (p.tenant_id, p.region_id, p.country_code) = (NEW.tenant_id, NEW.region_id, NEW.country_code)) THEN
    RAISE EXCEPTION 'only a dispatcher of this region can approve' USING ERRCODE = 'check_violation'; END IF;
  IF NEW.dispatcher_id IS DISTINCT FROM nullif(current_setting('app.user_id', true), '')::uuid THEN
    RAISE EXCEPTION 'an approval must be signed by the person making it' USING ERRCODE = 'check_violation'; END IF;
  IF NOT EXISTS (SELECT 1 FROM rule_results r WHERE r.offer_id = NEW.offer_id AND r.facts_version = NEW.facts_version AND r.decision = 'ALLOW') THEN
    RAISE EXCEPTION 'no ALLOW result to approve' USING ERRCODE = 'check_violation'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_approval BEFORE INSERT ON approvals FOR EACH ROW EXECUTE FUNCTION guard_approval();

-- A small independent copy of the hardest facts. If the rule code ever had a bug, this still refuses the row.
CREATE FUNCTION guard_rule_result() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE l jsonb;
BEGIN
  IF NEW.decision = 'ALLOW' THEN
    IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(NEW.report -> 'lines') r WHERE r ->> 'decision' = 'ALLOW') THEN RAISE EXCEPTION 'ALLOW without an allowed line' USING ERRCODE = 'check_violation'; END IF;
    FOR l IN SELECT f FROM jsonb_array_elements(NEW.facts) f JOIN jsonb_array_elements(NEW.report -> 'lines') r ON r ->> 'lineId' = f ->> 'lineId' WHERE r ->> 'decision' = 'ALLOW' LOOP
      IF (l -> 'fillings' = '[]'::jsonb AND l -> 'spoilage' = '[]'::jsonb AND jsonb_typeof(l -> 'allergens') = 'array' AND l -> 'needsChilling' = 'false'::jsonb
          AND l -> 'servedBefore' = 'false'::jsonb AND l -> 'homeMade' = 'false'::jsonb AND l -> 'packagingDamaged' = 'false'::jsonb AND l -> 'leftUnattended' = 'false'::jsonb
          AND jsonb_typeof(l -> 'bakedAt') = 'string' AND jsonb_typeof(l -> 'quantity') = 'number' AND (l ->> 'quantity')::numeric > 0) IS NOT TRUE THEN
        RAISE EXCEPTION 'line % does not have the facts an ALLOW needs', l ->> 'lineId' USING ERRCODE = 'check_violation'; END IF;
    END LOOP;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_rule_result BEFORE INSERT ON rule_results FOR EACH ROW EXECUTE FUNCTION guard_rule_result();

CREATE FUNCTION append_only() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION '% is append only', TG_TABLE_NAME USING ERRCODE = 'check_violation'; END $$;
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON rule_results FOR EACH STATEMENT EXECUTE FUNCTION append_only();
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON approvals FOR EACH STATEMENT EXECUTE FUNCTION append_only();
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON offer_events FOR EACH STATEMENT EXECUTE FUNCTION append_only();

-- =====================================================================
-- 004_row_security.sql
-- =====================================================================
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

-- =====================================================================
-- 005_approval_and_quota.sql
-- =====================================================================
-- Every step after the approval now needs an approval for the same facts, not only the first one.
CREATE OR REPLACE FUNCTION guard_offer() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'CAPTURED' OR NEW.facts_version <> 0 OR jsonb_array_length(NEW.state -> 'lines') <> 0 THEN RAISE EXCEPTION 'an offer starts as CAPTURED with no confirmed facts' USING ERRCODE = 'check_violation'; END IF;
    RETURN NEW;
  END IF;
  IF (NEW.id, NEW.tenant_id, NEW.region_id, NEW.country_code, NEW.client_key) IS DISTINCT FROM (OLD.id, OLD.tenant_id, OLD.region_id, OLD.country_code, OLD.client_key) THEN
    RAISE EXCEPTION 'an offer cannot move to another scope' USING ERRCODE = 'check_violation'; END IF;
  IF NEW.facts_version < OLD.facts_version OR (NEW.facts_version = OLD.facts_version AND NEW.state -> 'lines' IS DISTINCT FROM OLD.state -> 'lines') THEN
    RAISE EXCEPTION 'changed facts need a new facts version' USING ERRCODE = 'check_violation'; END IF;
  IF NEW.status <> OLD.status AND NOT EXISTS (SELECT 1 FROM status_moves m WHERE m.from_status = OLD.status AND m.to_status = NEW.status) THEN
    RAISE EXCEPTION 'status cannot move from % to %', OLD.status, NEW.status USING ERRCODE = 'check_violation'; END IF;
  IF NEW.status IN ('OFFERED', 'ACCEPTED', 'CLAIMED', 'PICKED_UP') THEN
    IF NOT EXISTS (SELECT 1 FROM rule_results r WHERE r.offer_id = NEW.id AND r.facts_version = NEW.facts_version AND r.decision = 'ALLOW' AND r.facts = NEW.state -> 'lines') THEN
      RAISE EXCEPTION 'no ALLOW result for these exact facts' USING ERRCODE = 'check_violation'; END IF;
    -- The check at the door adds a facts version. It may go on under the old approval only if the facts came out the same.
    IF NOT EXISTS (SELECT 1 FROM approvals a JOIN rule_results r ON r.offer_id = a.offer_id AND r.facts_version = a.facts_version
        WHERE a.offer_id = NEW.id AND r.facts = NEW.state -> 'lines' AND (a.facts_version = NEW.facts_version OR NEW.status <> 'OFFERED')) THEN
      RAISE EXCEPTION 'no dispatcher approval for these facts' USING ERRCODE = 'check_violation'; END IF;
  END IF;
  NEW.row_version := OLD.row_version + 1; NEW.updated_at := now();
  RETURN NEW;
END $$;

-- A model call is booked at its worst-case cost and then set to the real one, so the reader may change the cost and nothing else.
GRANT UPDATE (micro_usd) ON llm_costs TO frd_ai;

-- =====================================================================
-- 006_audit_trail.sql
-- =====================================================================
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

-- =====================================================================
-- 007_timer_and_two_people.sql
-- =====================================================================
-- When the timer should next look at an offer. The app writes it from the same function that the workflow uses.
ALTER TABLE offers ADD COLUMN due_at timestamptz;
CREATE INDEX offers_due ON offers (due_at) WHERE due_at IS NOT NULL;

-- The timer works across tenants, so it may see where an offer is and when it is due, and nothing about it.
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'frd_timer') THEN CREATE ROLE frd_timer LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE; END IF; END $$;
GRANT USAGE ON SCHEMA public TO frd_timer;
GRANT SELECT (id, tenant_id, region_id, country_code, org_path, due_at) ON offers TO frd_timer;
CREATE POLICY timer ON offers FOR SELECT TO frd_timer USING (due_at IS NOT NULL);
ALTER POLICY org ON offers TO frd_app, frd_rules, frd_ai; -- the timer has no branch of its own

-- Two people: the one who stated the facts, and the one who approves them.
CREATE FUNCTION guard_two_people() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM offers o WHERE o.id = NEW.offer_id AND o.state -> 'confirmedBy' ->> 'userId' = NEW.dispatcher_id::text) THEN
    RAISE EXCEPTION 'whoever stated the facts cannot approve them' USING ERRCODE = 'check_violation'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_two_people BEFORE INSERT ON approvals FOR EACH ROW EXECUTE FUNCTION guard_two_people();

-- =====================================================================
-- 008_readiness.sql
-- =====================================================================
-- The API reads this to know that the database has every migration it was built with.
GRANT SELECT ON schema_migrations TO frd_app;

-- =====================================================================
-- 009_second_review.sql
-- =====================================================================
-- Holes that a review found in 006 and 007.

-- Offers from before the timer existed get a look at once. The timer then writes the right time.
UPDATE offers SET due_at = now() WHERE due_at IS NULL AND status NOT IN ('BLOCKED', 'DECLINED', 'EXPIRED', 'CANCELLED', 'RECEIVED', 'REJECTED', 'PICKED_UP');

-- The facts were stated by someone, and that was someone else. The same holds for a settled warning.
CREATE OR REPLACE FUNCTION guard_two_people() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE s jsonb;
BEGIN
  SELECT o.state INTO s FROM offers o WHERE o.id = NEW.offer_id;
  IF s -> 'confirmedBy' ->> 'userId' IS NULL THEN RAISE EXCEPTION 'nobody has stated these facts' USING ERRCODE = 'check_violation'; END IF;
  IF s -> 'confirmedBy' ->> 'userId' = NEW.dispatcher_id::text OR EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(s -> 'warnings', '[]')) w WHERE w ->> 'resolvedBy' = NEW.dispatcher_id::text) THEN
    RAISE EXCEPTION 'whoever stated the facts cannot approve them' USING ERRCODE = 'check_violation'; END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION guard_actor() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.actor ->> 'kind' IS DISTINCT FROM NEW.actor_kind OR (NEW.actor_kind = 'human' AND NEW.actor ->> 'userId' IS DISTINCT FROM current_setting('app.user_id', true)) THEN
    RAISE EXCEPTION 'an event names the person who is signed in' USING ERRCODE = 'check_violation'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_actor BEFORE INSERT ON offer_events FOR EACH ROW EXECUTE FUNCTION guard_actor();

-- Looked at when the transaction ends, because the event is stored after the offer.
CREATE FUNCTION guard_event_written() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM offer_events e WHERE e.offer_id = NEW.id AND e.to_status = NEW.status AND e.xmin = pg_current_xact_id()::xid) THEN
    RAISE EXCEPTION 'a status cannot change without an event' USING ERRCODE = 'check_violation'; END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER guard_event_written AFTER UPDATE ON offers DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION guard_event_written();

CREATE OR REPLACE FUNCTION audit_keep(d jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT coalesce(jsonb_object_agg(key, value), '{}') FROM jsonb_each(d)
  WHERE key IN ('factsVersion', 'decision', 'changed', 'added', 'removed', 'lines', 'counts', 'quantities', 'attempts', 'finding', 'warning', 'warnings', 'from', 'to', 'pack', 'command', 'refused', 'draftedBy', 'failure')
$$;
-- Also says when a tenant has entries and no head, which is what is left after someone wipes the head to hide a cut.
CREATE OR REPLACE FUNCTION audit_check() RETURNS TABLE (seq bigint, problem text) LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  WITH e AS (SELECT a, a.seq, a.prev_hash, a.hash, lag(a.hash, 1, repeat('0', 64)) OVER w AS before, row_number() OVER w AS n FROM audit_log a WINDOW w AS (ORDER BY a.seq)),
  bad AS (
    SELECT e.seq, CASE WHEN e.seq <> e.n THEN 'an entry before this one is missing' WHEN e.prev_hash <> e.before THEN 'does not follow the entry before it' ELSE 'was changed' END AS problem
      FROM e WHERE e.seq <> e.n OR e.prev_hash <> e.before OR e.hash <> audit_hash(e.a)
    UNION ALL
    SELECT h.seq, 'the newest entry is missing' FROM audit_heads h WHERE NOT EXISTS (SELECT 1 FROM audit_log a WHERE a.seq = h.seq AND a.hash = h.hash)
    UNION ALL
    SELECT max(a.seq), 'the record of the newest entry is missing' FROM audit_log a WHERE NOT EXISTS (SELECT 1 FROM audit_heads) HAVING count(*) > 0)
  SELECT bad.seq, bad.problem FROM bad ORDER BY 1 LIMIT 1
$$;

-- =====================================================================
-- 010_branch_codes.sql
-- =====================================================================
-- A person signs in with the short name of their branch, such as alexandria, not with three ids.
ALTER TABLE org_nodes ADD COLUMN code text UNIQUE CHECK (code ~ '^[a-z0-9-]{2,40}$');

-- Nobody is signed in yet, so row security would show nothing. This answers for one exact name and cannot list them.
CREATE FUNCTION branch_for_sign_in(wanted text) RETURNS TABLE (tenant_id uuid, region_id uuid, country_code text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT n.tenant_id, n.region_id, n.country_code FROM org_nodes n WHERE n.code = wanted
$$;
REVOKE ALL ON FUNCTION branch_for_sign_in FROM PUBLIC;
GRANT EXECUTE ON FUNCTION branch_for_sign_in TO frd_app;

-- =====================================================================
-- 011_admin.sql
-- =====================================================================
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

-- =====================================================================
-- 012_query_speed.sql
-- =====================================================================
-- Lists and totals used to read every offer of an area and open its whole state to filter it.
-- Three facts they filter by now stand in columns that Postgres fills in from the state, so they cannot disagree with it.
ALTER TABLE offers
  -- A message that turned out to be a question is kept as an expired offer with nothing in it. No list or total counts it.
  ADD COLUMN counted boolean NOT NULL GENERATED ALWAYS AS (NOT coalesce(status = 'EXPIRED' AND state -> 'lines' = '[]' AND state -> 'draftLines' = '[]', false)) STORED,
  ADD COLUMN approved boolean NOT NULL GENERATED ALWAYS AS (state ->> 'approval' IS NOT NULL) STORED,
  ADD COLUMN volunteer_id text GENERATED ALWAYS AS (state -> 'claim' ->> 'volunteerId') STORED;

DROP INDEX offers_queue;
-- Newest first, page by page. The included columns are what row security and the totals look at, so totals never touch the table.
CREATE INDEX offers_newest ON offers (tenant_id, region_id, created_at DESC, id DESC) INCLUDE (country_code, org_path, status, counted);
-- The few that still need somebody. The list of closed states is CLOSED in packages/domain. A test compares the two.
CREATE INDEX offers_open ON offers (tenant_id, region_id, created_at DESC, id DESC) WHERE status NOT IN ('BLOCKED', 'DECLINED', 'RECEIVED', 'REJECTED', 'EXPIRED', 'CANCELLED');
CREATE INDEX offers_volunteer ON offers (volunteer_id, created_at DESC, id DESC) WHERE volunteer_id IS NOT NULL;

-- =====================================================================
-- 013_third_review.sql
-- =====================================================================
-- What the third AI review found in the database.
CREATE OR REPLACE FUNCTION audit_admin() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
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
    ELSE act := 'person_changed'; END IF;
    -- One request can close, promote and move someone. The entry says all of it, whatever it is called.
    IF TG_OP = 'UPDATE' THEN d := d || jsonb_build_object('changed', (SELECT coalesce(jsonb_object_agg(k, jsonb_build_array(a -> k, b -> k)), '{}') FROM unnest(ARRAY['role', 'org_path']) k WHERE a -> k <> b -> k), 'fields', (SELECT coalesce(jsonb_agg(k), '[]') FROM unnest(ARRAY['display_name', 'login', 'phone_e164']) k WHERE a -> k <> b -> k)); END IF;
  ELSIF TG_TABLE_NAME = 'org_nodes' THEN act := 'branch_added'; d := jsonb_build_object('branch', b -> 'path');
  ELSE
    act := CASE WHEN TG_OP = 'INSERT' THEN 'party_added' ELSE 'party_changed' END;
    d := jsonb_build_object('party', b -> 'id', 'branch', b -> 'org_path') || CASE WHEN TG_OP = 'UPDATE' THEN jsonb_build_object('changed', (SELECT coalesce(jsonb_object_agg(k, jsonb_build_array(a -> k, b -> k)), '{}') FROM unnest(ARRAY['nonprofit', 'closes_local']) k WHERE a -> k <> b -> k), 'fields', (SELECT coalesce(jsonb_agg(k), '[]') FROM unnest(ARRAY['name', 'lat', 'lng']) k WHERE a -> k <> b -> k)) ELSE '{}' END;
  END IF;
  PERFORM audit_append((b ->> 'tenant_id')::uuid, (b ->> 'region_id')::uuid, b ->> 'country_code', act, 'human', my_role, me, NULL, d);
  RETURN NULL;
END $$;

-- A message whose reader failed used to vanish like one that was never an offer. Now only the second kind is left out.
DROP INDEX offers_newest;
ALTER TABLE offers DROP COLUMN counted;
ALTER TABLE offers ADD COLUMN counted boolean NOT NULL GENERATED ALWAYS AS (state -> 'notOffer' IS NULL) STORED;
CREATE INDEX offers_newest ON offers (tenant_id, region_id, created_at DESC, id DESC) INCLUDE (country_code, org_path, status, counted);

-- =====================================================================
-- 014_late_receipts.sql
-- =====================================================================
-- After the pickup only the charity could end an offer. If nobody there signed, it stayed open for ever.
-- The timer now looks at these too, and a dispatcher can end one with a reason. It ends as CANCELLED and never as RECEIVED.
INSERT INTO status_moves VALUES ('PICKED_UP', 'CANCELLED');
UPDATE offers SET due_at = now() WHERE due_at IS NULL AND status = 'PICKED_UP';

CREATE FUNCTION guard_closure() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE who text := NEW.state -> 'closure' ->> 'userId';
BEGIN
  IF (NEW.state -> 'closure' ->> 'reason' IN ('no_answer', 'not_delivered', 'other')) IS NOT TRUE THEN RAISE EXCEPTION 'a run without a receipt ends with a reason' USING ERRCODE = 'check_violation'; END IF;
  IF who IS DISTINCT FROM current_setting('app.user_id', true) OR NOT EXISTS (SELECT 1 FROM people p WHERE p.id::text = who AND p.role = 'dispatcher' AND p.anonymized_at IS NULL
      AND (p.tenant_id, p.region_id, p.country_code) = (NEW.tenant_id, NEW.region_id, NEW.country_code)) THEN
    RAISE EXCEPTION 'only a dispatcher of this region can end a run without a receipt' USING ERRCODE = 'check_violation'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_closure BEFORE UPDATE ON offers FOR EACH ROW WHEN (OLD.status = 'PICKED_UP' AND NEW.status = 'CANCELLED') EXECUTE FUNCTION guard_closure();

-- =====================================================================
-- 015_every_kind_of_food.sql
-- =====================================================================
-- The service now takes every kind of food. The second lock learns which facts each kind needs.
-- It keeps its own copy of the few official numbers that can clear food with no review. The rule code reads them from the packs, and never from here.

CREATE TABLE food_kinds (item text PRIMARY KEY, kind text NOT NULL);
INSERT INTO food_kinds
  SELECT i, k FROM (VALUES
    ('dry_bakery', ARRAY['fino_roll', 'flatbread', 'loaf', 'bread_roll', 'bagel', 'plain_croissant', 'biscuit', 'plain_pate', 'scone']),
    ('prepared', ARRAY['cream_cake', 'filled_pastry', 'cooked_meal', 'sandwich', 'cut_produce']),
    ('produce', ARRAY['fruit', 'vegetables']), ('dairy', ARRAY['milk', 'dairy']), ('eggs', ARRAY['eggs']),
    ('raw_animal', ARRAY['raw_meat', 'raw_poultry', 'minced_meat', 'raw_fish']),
    ('shelf', ARRAY['packaged_food', 'drinks']), ('frozen', ARRAY['frozen_food']), ('other', ARRAY['other'])
  ) AS m(k, items), unnest(items) AS i;
GRANT SELECT ON food_kinds TO frd_rules;

/* True only where an official number in this country is met. NULL and false both mean that a dispatcher has to have reviewed the food. */
CREATE FUNCTION clears_by_rule(country text, kind text, l jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN country = 'EG' THEN false
    WHEN kind = 'produce' THEN country <> 'US'
    WHEN kind = 'shelf' THEN l -> 'packaged' = 'true'::jsonb AND jsonb_typeof(l -> 'printedDate') = 'object'
    WHEN country = 'GB' AND kind IN ('prepared', 'dairy') THEN l ->> 'keptAs' = 'chilled' AND (l ->> 'tempC')::numeric <= 8 AND (l ->> 'minutesOut')::numeric < 240 AND jsonb_typeof(l -> 'printedDate') = 'object'
    WHEN country = 'US' AND kind IN ('prepared', 'dairy', 'raw_animal') AND l ->> 'keptAs' = 'chilled' THEN (l ->> 'tempC')::numeric <= 5 AND (l ->> 'minutesOut')::numeric < 60 AND jsonb_typeof(l -> 'printedDate') = 'object'
    WHEN country = 'US' AND kind = 'prepared' AND l ->> 'keptAs' = 'hot' THEN (l ->> 'tempC')::numeric >= 57.2 AND (l ->> 'minutesOut')::numeric < 60
    WHEN country = 'US' AND kind = 'eggs' THEN l ->> 'keptAs' = 'chilled' AND (l ->> 'tempC')::numeric <= 7 AND (l ->> 'minutesOut')::numeric < 60 AND jsonb_typeof(l -> 'printedDate') = 'object'
    ELSE false
  END $$;

CREATE OR REPLACE FUNCTION guard_rule_result() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE l jsonb; k text;
BEGIN
  IF NEW.decision = 'ALLOW' THEN
    IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(NEW.report -> 'lines') r WHERE r ->> 'decision' = 'ALLOW') THEN RAISE EXCEPTION 'ALLOW without an allowed line' USING ERRCODE = 'check_violation'; END IF;
    FOR l IN SELECT f FROM jsonb_array_elements(NEW.facts) f JOIN jsonb_array_elements(NEW.report -> 'lines') r ON r ->> 'lineId' = f ->> 'lineId' WHERE r ->> 'decision' = 'ALLOW' LOOP
      IF (l -> 'spoilage' = '[]'::jsonb AND jsonb_typeof(l -> 'allergens') = 'array' AND l -> 'servedBefore' = 'false'::jsonb AND l -> 'homeMade' = 'false'::jsonb
          AND l -> 'packagingDamaged' = 'false'::jsonb AND l -> 'leftUnattended' = 'false'::jsonb AND jsonb_typeof(l -> 'quantity') = 'number' AND (l ->> 'quantity')::numeric > 0) IS NOT TRUE THEN
        RAISE EXCEPTION 'line % does not have the facts an ALLOW needs', l ->> 'lineId' USING ERRCODE = 'check_violation'; END IF;
      SELECT kind INTO k FROM food_kinds WHERE item = l ->> 'itemCode';
      IF k IS NULL THEN RAISE EXCEPTION 'line % is not a food this service knows', l ->> 'lineId' USING ERRCODE = 'check_violation'; END IF;
      -- Bread that is filled or needs a fridge is prepared food. Facts that are missing count as that too.
      IF k = 'dry_bakery' AND (l -> 'fillings' = '[]'::jsonb AND l -> 'needsChilling' = 'false'::jsonb) IS NOT TRUE THEN k := 'prepared'; END IF;
      IF k = 'dry_bakery' THEN
        IF (jsonb_typeof(l -> 'bakedAt') = 'string') IS NOT TRUE THEN RAISE EXCEPTION 'line % does not have the facts an ALLOW needs', l ->> 'lineId' USING ERRCODE = 'check_violation'; END IF;
        CONTINUE;
      END IF;
      IF k NOT IN ('produce', 'shelf') AND (l ->> 'keptAs' IN ('room', 'chilled', 'frozen', 'hot') AND jsonb_typeof(l -> 'tempC') = 'number' AND jsonb_typeof(l -> 'tempAt') = 'string' AND jsonb_typeof(l -> 'minutesOut') = 'number') IS NOT TRUE THEN
        RAISE EXCEPTION 'line % has no temperature', l ->> 'lineId' USING ERRCODE = 'check_violation'; END IF;
      IF clears_by_rule(NEW.country_code, k, l) IS NOT TRUE AND (l -> 'review' -> 'ok' = 'true'::jsonb AND jsonb_typeof(l -> 'review' -> 'by') = 'string') IS NOT TRUE THEN
        RAISE EXCEPTION 'line % needs a review that nobody has made', l ->> 'lineId' USING ERRCODE = 'check_violation'; END IF;
    END LOOP;
  END IF;
  RETURN NEW;
END $$;
