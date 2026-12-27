-- An area can have many sources and many destinations. A donor or charity person belongs to one of them, and sees only its offers.

ALTER TABLE parties
  ADD COLUMN place_type text, ADD COLUMN accepts text[] NOT NULL DEFAULT '{}', ADD COLUMN opens_local time, ADD COLUMN closed_at timestamptz,
  ADD CHECK (place_type IS NULL OR place_type = ANY (CASE kind WHEN 'donor' THEN ARRAY['restaurant', 'bakery', 'shop', 'hotel', 'caterer', 'event_kitchen', 'other'] ELSE ARRAY['charity', 'community_kitchen', 'public_fridge', 'distributor'] END)),
  -- An empty list means every kind of food.
  ADD CHECK (accepts <@ ARRAY['dry_bakery', 'prepared', 'produce', 'dairy_eggs', 'meat_fish', 'packaged', 'drinks', 'frozen', 'other']),
  ADD CHECK (opens_local IS NULL OR closes_local IS NULL OR opens_local < closes_local);
CREATE INDEX parties_org ON parties (org_path);
GRANT INSERT (place_type, accepts, opens_local) ON parties TO frd_app;
GRANT UPDATE (place_type, accepts, opens_local, closed_at) ON parties TO frd_app;

-- People from before get the one place of their kind in their branch. Where there is not exactly one, they see no offers until an admin chooses.
ALTER TABLE people ADD COLUMN place_id uuid REFERENCES parties;
UPDATE people p SET place_id = (SELECT x.id FROM parties x WHERE x.org_path = p.org_path AND (x.tenant_id, x.region_id, x.country_code) = (p.tenant_id, p.region_id, p.country_code) AND x.kind = CASE p.role WHEN 'donor' THEN 'donor' ELSE 'receiver' END)
  WHERE p.role IN ('donor', 'charity') AND 1 = (SELECT count(*) FROM parties x WHERE x.org_path = p.org_path AND (x.tenant_id, x.region_id, x.country_code) = (p.tenant_id, p.region_id, p.country_code) AND x.kind = CASE p.role WHEN 'donor' THEN 'donor' ELSE 'receiver' END);
GRANT INSERT (place_id), UPDATE (place_id) ON people TO frd_app;

-- Only a donor or charity person has a place, and it is one of their branch and their side.
CREATE FUNCTION place_person() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE side text := CASE NEW.role WHEN 'donor' THEN 'donor' WHEN 'charity' THEN 'receiver' END; chosen boolean := TG_OP = 'INSERT'; moved boolean := TG_OP = 'INSERT'; found_one uuid[];
BEGIN
  IF TG_OP = 'UPDATE' THEN
    chosen := NEW.place_id IS DISTINCT FROM OLD.place_id; moved := (NEW.role, NEW.org_path) IS DISTINCT FROM (OLD.role, OLD.org_path);
    IF chosen AND is_self(OLD.id) THEN RAISE EXCEPTION 'nobody changes their own role, branch or place' USING ERRCODE = 'check_violation'; END IF;
    IF NOT chosen AND NOT moved THEN RETURN NEW; END IF;
  END IF;
  IF side IS NULL THEN NEW.place_id := NULL;
  ELSIF NEW.place_id IS NULL OR NOT EXISTS (SELECT 1 FROM parties x WHERE x.id = NEW.place_id AND x.kind = side AND x.org_path = NEW.org_path AND (x.tenant_id, x.region_id, x.country_code) = (NEW.tenant_id, NEW.region_id, NEW.country_code)) THEN
    IF chosen AND NEW.place_id IS NOT NULL THEN RAISE EXCEPTION 'this is not a place of this branch for this role' USING ERRCODE = 'check_violation'; END IF;
    -- Nobody chose, so the only place there is wins. With several, or none, the person has none until an admin chooses.
    SELECT array_agg(x.id) INTO found_one FROM parties x WHERE x.kind = side AND x.closed_at IS NULL AND x.org_path = NEW.org_path AND (x.tenant_id, x.region_id, x.country_code) = (NEW.tenant_id, NEW.region_id, NEW.country_code);
    NEW.place_id := CASE WHEN cardinality(found_one) = 1 THEN found_one[1] END;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.place_id IS DISTINCT FROM OLD.place_id THEN NEW.session_no := greatest(NEW.session_no, OLD.session_no + 1); END IF; -- what the old session shows belongs to the old place
  RETURN NEW;
END $$;
CREATE TRIGGER place_person BEFORE INSERT OR UPDATE ON people FOR EACH ROW EXECUTE FUNCTION place_person();

-- Who is asking, read from their own row and never from the caller. Someone who is not in the table, or was closed, is on no side and sees nothing.
-- The nil id is the service itself: the timer, and handing an offer on to the next destination.
CREATE FUNCTION own_side() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT CASE WHEN current_setting('app.user_id', true) = '00000000-0000-0000-0000-000000000000' THEN 'any' ELSE coalesce((
    SELECT CASE p.role WHEN 'donor' THEN 'donor' WHEN 'charity' THEN 'charity' ELSE 'any' END FROM people p
    WHERE p.id = nullif(current_setting('app.user_id', true), '')::uuid AND in_scope(p.tenant_id, p.region_id, p.country_code) AND p.closed_at IS NULL AND p.anonymized_at IS NULL), 'none') END
$$;
CREATE FUNCTION own_place_id() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT p.place_id FROM people p WHERE p.id = nullif(current_setting('app.user_id', true), '')::uuid AND in_scope(p.tenant_id, p.region_id, p.country_code) AND p.closed_at IS NULL AND p.anonymized_at IS NULL
$$;

ALTER TABLE offers
  ADD COLUMN source_id uuid GENERATED ALWAYS AS ((state ->> 'donorId')::uuid) STORED,
  ADD COLUMN destination_id uuid GENERATED ALWAYS AS ((state ->> 'receiverId')::uuid) STORED;
CREATE INDEX offers_source ON offers (source_id, created_at DESC, id DESC);
CREATE INDEX offers_destination ON offers (destination_id, created_at DESC, id DESC) WHERE approved;
-- The totals look at an index only, so what row security reads has to be in it too.
DROP INDEX offers_newest;
CREATE INDEX offers_newest ON offers (tenant_id, region_id, created_at DESC, id DESC) INCLUDE (country_code, org_path, status, counted, approved, source_id, destination_id);

-- The two functions stand in subqueries, so Postgres asks each once for a query and not once for a row.
CREATE POLICY own_place ON offers AS RESTRICTIVE TO frd_app USING (
  CASE (SELECT own_side()) WHEN 'any' THEN true WHEN 'donor' THEN source_id = (SELECT own_place_id()) WHEN 'charity' THEN approved AND destination_id = (SELECT own_place_id()) ELSE false END);

-- The destination is part of what the rules judged and of what the dispatcher approved. Rows from before this file name none.
ALTER TABLE rule_results ADD COLUMN destination_id uuid;
ALTER TABLE approvals ADD COLUMN destination_id uuid;

CREATE FUNCTION guard_result_destination() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE o offers;
BEGIN
  SELECT * INTO o FROM offers x WHERE x.id = NEW.offer_id;
  -- Code that names none can only mean the destination that the offer has. If it moves the offer elsewhere, guard_offer refuses that.
  NEW.destination_id := coalesce(NEW.destination_id, o.destination_id);
  IF NEW.decision = 'ALLOW' AND NOT EXISTS (SELECT 1 FROM parties p WHERE p.id = NEW.destination_id AND p.kind = 'receiver' AND p.org_path = o.org_path AND (p.tenant_id, p.region_id, p.country_code) = (NEW.tenant_id, NEW.region_id, NEW.country_code)) THEN
    RAISE EXCEPTION 'an ALLOW names a destination of the same area' USING ERRCODE = 'check_violation'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_result_destination BEFORE INSERT ON rule_results FOR EACH ROW EXECUTE FUNCTION guard_result_destination();

CREATE FUNCTION guard_approval_destination() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE judged uuid := (SELECT r.destination_id FROM rule_results r WHERE r.offer_id = NEW.offer_id AND r.facts_version = NEW.facts_version);
BEGIN
  NEW.destination_id := coalesce(NEW.destination_id, judged);
  IF NEW.destination_id IS DISTINCT FROM judged THEN RAISE EXCEPTION 'the rules judged another destination' USING ERRCODE = 'check_violation'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_approval_destination BEFORE INSERT ON approvals FOR EACH ROW EXECUTE FUNCTION guard_approval_destination();

CREATE OR REPLACE FUNCTION guard_offer() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'CAPTURED' OR NEW.facts_version <> 0 OR jsonb_array_length(NEW.state -> 'lines') <> 0 THEN RAISE EXCEPTION 'an offer starts as CAPTURED with no confirmed facts' USING ERRCODE = 'check_violation'; END IF;
    RETURN NEW;
  END IF;
  IF (NEW.id, NEW.tenant_id, NEW.region_id, NEW.country_code, NEW.client_key, NEW.state -> 'donorId') IS DISTINCT FROM (OLD.id, OLD.tenant_id, OLD.region_id, OLD.country_code, OLD.client_key, OLD.state -> 'donorId') THEN
    RAISE EXCEPTION 'an offer cannot move to another scope' USING ERRCODE = 'check_violation'; END IF;
  IF NEW.facts_version < OLD.facts_version OR (NEW.facts_version = OLD.facts_version AND (NEW.state -> 'lines', NEW.state ->> 'receiverId') IS DISTINCT FROM (OLD.state -> 'lines', OLD.state ->> 'receiverId')) THEN
    RAISE EXCEPTION 'changed facts need a new facts version' USING ERRCODE = 'check_violation'; END IF;
  IF NEW.status <> OLD.status AND NOT EXISTS (SELECT 1 FROM status_moves m WHERE m.from_status = OLD.status AND m.to_status = NEW.status) THEN
    RAISE EXCEPTION 'status cannot move from % to %', OLD.status, NEW.status USING ERRCODE = 'check_violation'; END IF;
  IF NEW.status IN ('OFFERED', 'ACCEPTED', 'CLAIMED', 'PICKED_UP') THEN
    IF NOT EXISTS (SELECT 1 FROM rule_results r WHERE r.offer_id = NEW.id AND r.facts_version = NEW.facts_version AND r.decision = 'ALLOW' AND r.facts = NEW.state -> 'lines'
        AND (r.destination_id IS NULL OR r.destination_id::text = NEW.state ->> 'receiverId')) THEN
      RAISE EXCEPTION 'no ALLOW result for these exact facts' USING ERRCODE = 'check_violation'; END IF;
    -- The check at the door adds a facts version. It may go on under the old approval only if the facts came out the same.
    IF NOT EXISTS (SELECT 1 FROM approvals a JOIN rule_results r ON r.offer_id = a.offer_id AND r.facts_version = a.facts_version
        WHERE a.offer_id = NEW.id AND r.facts = NEW.state -> 'lines' AND (a.destination_id IS NULL OR a.destination_id::text = NEW.state ->> 'receiverId') AND (a.facts_version = NEW.facts_version OR NEW.status <> 'OFFERED')) THEN
      RAISE EXCEPTION 'no dispatcher approval for these facts' USING ERRCODE = 'check_violation'; END IF;
  END IF;
  NEW.row_version := OLD.row_version + 1; NEW.updated_at := now();
  RETURN NEW;
END $$;

-- How many people the food reached. A number and nothing else: no name and no address of a family is ever stored. The newest row counts.
CREATE TABLE served (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  offer_id uuid NOT NULL, tenant_id uuid NOT NULL, region_id uuid NOT NULL, country_code text NOT NULL,
  people integer NOT NULL CHECK (people BETWEEN 0 AND 10000), by uuid NOT NULL REFERENCES people, at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (offer_id, tenant_id, region_id, country_code) REFERENCES offers (id, tenant_id, region_id, country_code)
);
CREATE INDEX served_offer ON served (offer_id, id DESC);
ALTER TABLE served ENABLE ROW LEVEL SECURITY; ALTER TABLE served FORCE ROW LEVEL SECURITY;
CREATE POLICY scope ON served USING (in_scope(tenant_id, region_id, country_code)) WITH CHECK (in_scope(tenant_id, region_id, country_code));
-- Row security of the offer decides here as well: whoever cannot see it finds no number about it.
CREATE POLICY own_offer ON served AS RESTRICTIVE USING (EXISTS (SELECT 1 FROM offers o WHERE o.id = offer_id));
CREATE POLICY destination_counts ON served AS RESTRICTIVE FOR INSERT WITH CHECK (is_self(by) AND own_side() = 'charity' AND EXISTS (SELECT 1 FROM offers o WHERE o.id = offer_id AND o.status = 'RECEIVED'));
REVOKE ALL ON served FROM PUBLIC;
GRANT SELECT ON served TO frd_app;
GRANT INSERT (offer_id, tenant_id, region_id, country_code, people, by, at) ON served TO frd_app;
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON served FOR EACH STATEMENT EXECUTE FUNCTION append_only();

-- The trail also says where the food was sent, and which place a person was given. Ids only.
CREATE OR REPLACE FUNCTION audit_keep(d jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT coalesce(jsonb_object_agg(key, value), '{}') FROM jsonb_each(d)
  WHERE key IN ('factsVersion', 'decision', 'changed', 'added', 'removed', 'lines', 'counts', 'quantities', 'attempts', 'finding', 'warning', 'warnings', 'from', 'to', 'pack', 'command', 'refused', 'draftedBy', 'failure', 'person', 'branch', 'party', 'role', 'fields', 'destination')
$$;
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
    IF TG_OP = 'UPDATE' THEN d := d || jsonb_build_object('changed', (SELECT coalesce(jsonb_object_agg(k, jsonb_build_array(a -> k, b -> k)), '{}') FROM unnest(ARRAY['role', 'org_path', 'place_id']) k WHERE a -> k <> b -> k), 'fields', (SELECT coalesce(jsonb_agg(k), '[]') FROM unnest(ARRAY['display_name', 'login', 'phone_e164']) k WHERE a -> k <> b -> k)); END IF;
  ELSIF TG_TABLE_NAME = 'org_nodes' THEN act := 'branch_added'; d := jsonb_build_object('branch', b -> 'path');
  ELSE
    act := CASE WHEN TG_OP = 'INSERT' THEN 'party_added' ELSE 'party_changed' END;
    d := jsonb_build_object('party', b -> 'id', 'branch', b -> 'org_path') || CASE WHEN TG_OP = 'UPDATE' THEN jsonb_build_object('changed', (SELECT coalesce(jsonb_object_agg(k, jsonb_build_array(a -> k, b -> k)), '{}') FROM unnest(ARRAY['nonprofit', 'place_type', 'opens_local', 'closes_local', 'closed_at']) k WHERE a -> k <> b -> k), 'fields', (SELECT coalesce(jsonb_agg(k), '[]') FROM unnest(ARRAY['name', 'lat', 'lng', 'accepts']) k WHERE a -> k <> b -> k)) ELSE '{}' END;
  END IF;
  PERFORM audit_append((b ->> 'tenant_id')::uuid, (b ->> 'region_id')::uuid, b ->> 'country_code', act, 'human', my_role, me, NULL, d);
  RETURN NULL;
END $$;
