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
    -- The check at the door adds a facts version. It may go on under the old approval only if the facts came out the same.
    IF NOT EXISTS (SELECT 1 FROM approvals a JOIN rule_results r ON r.offer_id = a.offer_id AND r.facts_version = a.facts_version
        WHERE a.offer_id = NEW.id AND r.facts = NEW.state -> 'lines' AND (a.facts_version = NEW.facts_version OR NEW.status <> 'OFFERED')) THEN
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
