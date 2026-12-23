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
