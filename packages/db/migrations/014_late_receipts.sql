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
