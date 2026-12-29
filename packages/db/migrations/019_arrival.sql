-- The food is judged again when it arrives, by the real time on the way. The result has a table of its own, so the facts and the approval stay as they were.
CREATE TABLE arrival_results (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  offer_id uuid NOT NULL, tenant_id uuid NOT NULL, region_id uuid NOT NULL, country_code text NOT NULL,
  picked_up_at timestamptz NOT NULL, arrived_at timestamptz NOT NULL, report jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (arrived_at >= picked_up_at),
  FOREIGN KEY (offer_id, tenant_id, region_id, country_code) REFERENCES offers (id, tenant_id, region_id, country_code)
);
CREATE INDEX arrival_results_offer ON arrival_results (offer_id, arrived_at);
ALTER TABLE arrival_results ENABLE ROW LEVEL SECURITY; ALTER TABLE arrival_results FORCE ROW LEVEL SECURITY;
CREATE POLICY scope ON arrival_results USING (in_scope(tenant_id, region_id, country_code)) WITH CHECK (in_scope(tenant_id, region_id, country_code));
CREATE POLICY not_applicant ON arrival_results AS RESTRICTIVE TO frd_app USING (NOT (SELECT is_applicant()));
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON arrival_results FOR EACH STATEMENT EXECUTE FUNCTION append_only();
REVOKE ALL ON arrival_results FROM PUBLIC;
GRANT INSERT ON arrival_results TO frd_rules;
GRANT SELECT ON arrival_results TO frd_app;

/* The official minutes out of the fridge or off the heat, the same few that 015 knows. NULL where this country has none for this food. */
CREATE FUNCTION most_minutes_out(country text, kind text, kept text) RETURNS integer LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN country = 'GB' AND kind IN ('prepared', 'dairy') AND kept = 'chilled' THEN 240
    WHEN country = 'US' AND (kind IN ('prepared', 'dairy', 'raw_animal', 'eggs') AND kept = 'chilled' OR kind = 'prepared' AND kept = 'hot') THEN 60
  END $$;
CREATE FUNCTION guard_arrival_result() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE o offers; l jsonb; k text; most integer; way integer := ceil(extract(epoch FROM NEW.arrived_at - NEW.picked_up_at) / 60);
BEGIN
  SELECT * INTO o FROM offers x WHERE x.id = NEW.offer_id;
  IF o.status IS DISTINCT FROM 'PICKED_UP' OR (o.state -> 'handover' ->> 'at')::timestamptz IS DISTINCT FROM NEW.picked_up_at THEN RAISE EXCEPTION 'an arrival belongs to the pickup of this offer' USING ERRCODE = 'check_violation'; END IF;
  -- The clocks of two computers are never quite the same, so a minute is let through.
  IF NEW.arrived_at > clock_timestamp() + interval '1 minute' THEN RAISE EXCEPTION 'food cannot arrive later than now' USING ERRCODE = 'check_violation'; END IF;
  FOR l IN SELECT f FROM jsonb_array_elements(o.state -> 'lines') f JOIN jsonb_array_elements(NEW.report -> 'lines') r ON r ->> 'lineId' = f ->> 'lineId' WHERE r ->> 'decision' = 'ALLOW' LOOP
    SELECT kind INTO k FROM food_kinds WHERE item = l ->> 'itemCode';
    IF k = 'dry_bakery' AND (l -> 'fillings' = '[]'::jsonb AND l -> 'needsChilling' = 'false'::jsonb) IS NOT TRUE THEN k := 'prepared'; END IF;
    most := most_minutes_out(NEW.country_code, k, l ->> 'keptAs');
    IF most IS NOT NULL AND ((l ->> 'minutesOut')::numeric + way < most) IS NOT TRUE THEN RAISE EXCEPTION 'line % was out for too long on the way', l ->> 'lineId' USING ERRCODE = 'check_violation'; END IF;
    IF l -> 'printedDate' ->> 'kind' = 'use_by' AND (l -> 'printedDate' ->> 'date')::date < (NEW.arrived_at AT TIME ZONE (o.state ->> 'timeZone'))::date THEN RAISE EXCEPTION 'the use by date of line % passed on the way', l ->> 'lineId' USING ERRCODE = 'check_violation'; END IF;
  END LOOP;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_arrival_result BEFORE INSERT ON arrival_results FOR EACH ROW EXECUTE FUNCTION guard_arrival_result();

-- From the pickup on: what was picked up stays, an arrival has a stored result, and a receipt keeps to both.
CREATE FUNCTION guard_arrival() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE a jsonb := NEW.state -> 'arrival'; h jsonb := OLD.state -> 'handover'; r arrival_results; x record; took numeric := 0;
BEGIN
  IF NEW.state -> 'handover' IS DISTINCT FROM h THEN RAISE EXCEPTION 'what was picked up does not change' USING ERRCODE = 'check_violation'; END IF;
  IF OLD.state ? 'arrival' AND a IS DISTINCT FROM OLD.state -> 'arrival' THEN RAISE EXCEPTION 'an arrival does not change' USING ERRCODE = 'check_violation'; END IF;
  IF a IS NOT NULL OR NEW.status = 'RECEIVED' THEN
    SELECT * INTO r FROM arrival_results s WHERE s.offer_id = NEW.id AND s.arrived_at = (a ->> 'at')::timestamptz AND s.picked_up_at = (h ->> 'at')::timestamptz AND s.report = a -> 'report' LIMIT 1;
    IF NOT FOUND THEN RAISE EXCEPTION 'no arrival result for this time' USING ERRCODE = 'check_violation'; END IF;
  END IF;
  IF NEW.status = 'RECEIVED' THEN
    FOR x IN SELECT key AS line, (value ->> 'received')::numeric AS n FROM jsonb_each(NEW.state -> 'receipt' -> 'lines') LOOP
      IF (x.n >= 0 AND x.n <= (h -> 'counts' ->> x.line)::numeric) IS NOT TRUE THEN RAISE EXCEPTION 'line % is received for more than was picked up', x.line USING ERRCODE = 'check_violation'; END IF;
      IF x.n > 0 AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(r.report -> 'lines') d WHERE d ->> 'lineId' = x.line AND d ->> 'decision' = 'ALLOW') THEN RAISE EXCEPTION 'line % was refused on arrival', x.line USING ERRCODE = 'check_violation'; END IF;
      took := took + x.n;
    END LOOP;
    IF took = 0 THEN RAISE EXCEPTION 'a receipt names what was received' USING ERRCODE = 'check_violation'; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_arrival BEFORE UPDATE ON offers FOR EACH ROW WHEN (OLD.status = 'PICKED_UP') EXECUTE FUNCTION guard_arrival();

-- What hangs on an offer follows the offer: whoever cannot see it finds none of its history, results, approvals, readings or trail, and adds no history to it.
-- For the API only. The triggers and the auditor keep their own view.
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['offer_events', 'rule_results', 'approvals', 'extractions', 'arrival_results'] LOOP
    EXECUTE format('CREATE POLICY own_offer ON %I AS RESTRICTIVE TO frd_app USING (EXISTS (SELECT 1 FROM offers o WHERE o.id = offer_id))', t);
  END LOOP;
END $$;
-- The trail also holds what admins changed and which rules were in use. Those entries name no offer, and are not for a donor or a charity.
CREATE POLICY own_offer ON audit_log AS RESTRICTIVE TO frd_app USING (CASE WHEN offer_id IS NULL THEN (SELECT own_side()) = 'any' ELSE EXISTS (SELECT 1 FROM offers o WHERE o.id = offer_id) END);

-- The trail says when the food arrived, who said so, and what was taken and refused. Numbers, codes and times only.
CREATE OR REPLACE FUNCTION audit_keep(d jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT coalesce(jsonb_object_agg(key, value), '{}') FROM jsonb_each(d)
  WHERE key IN ('factsVersion', 'decision', 'changed', 'added', 'removed', 'lines', 'counts', 'quantities', 'attempts', 'finding', 'warning', 'warnings', 'from', 'to', 'pack', 'command', 'refused', 'draftedBy', 'failure', 'person', 'branch', 'party', 'role', 'fields', 'destination', 'arrivedAt', 'how', 'received', 'refusedLines')
$$;
