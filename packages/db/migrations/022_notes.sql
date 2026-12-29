-- Notes say whose turn it is. The table was never used, so its free text goes: a note holds a kind and an id, and can hold nothing else.

ALTER TABLE notifications DROP COLUMN queue, DROP COLUMN collapse_key, DROP COLUMN body,
  ALTER COLUMN person_id SET NOT NULL, ADD FOREIGN KEY (person_id) REFERENCES people,
  ADD COLUMN kind text NOT NULL CHECK (kind IN ('look', 'approve', 'receipt', 'answer', 'receive', 'run', 'handover', 'joining')),
  ADD COLUMN offer_id uuid, ADD COLUMN event_seq integer, ADD COLUMN application_id uuid REFERENCES applications,
  ADD COLUMN at timestamptz NOT NULL, ADD COLUMN read_at timestamptz,
  ADD COLUMN delete_after timestamptz NOT NULL DEFAULT now() + interval '30 days',
  ADD FOREIGN KEY (offer_id, tenant_id, region_id, country_code) REFERENCES offers (id, tenant_id, region_id, country_code),
  ADD CONSTRAINT about_one_thing CHECK ((kind = 'joining') = (application_id IS NOT NULL) AND (application_id IS NULL) = (offer_id IS NOT NULL) AND (offer_id IS NULL) = (event_seq IS NULL)),
  -- One note for each person and step, however often it is tried.
  ADD CONSTRAINT one_note_a_step UNIQUE (offer_id, event_seq, person_id), ADD CONSTRAINT one_note_a_request UNIQUE (application_id, person_id);
CREATE INDEX notifications_inbox ON notifications (person_id, id DESC) WHERE state <> 'SUPPRESSED';
CREATE INDEX notifications_delete_after ON notifications (delete_after);

-- The API reads notes and marks them as read. It cannot write one, not even for the person who is signed in.
REVOKE INSERT, UPDATE ON notifications FROM frd_app;
GRANT UPDATE (read_at) ON notifications TO frd_app;
-- A person's own, and only while they can still see what it is about.
CREATE POLICY own_note ON notifications AS RESTRICTIVE TO frd_app USING (is_self(person_id)
  AND CASE WHEN offer_id IS NULL THEN EXISTS (SELECT 1 FROM applications a WHERE a.person_id = application_id) ELSE EXISTS (SELECT 1 FROM offers o WHERE o.id = offer_id) END);

-- Written by the save itself. If the move is not saved, there is no note.
CREATE FUNCTION leave_notes() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE e jsonb; k text; t text; moved boolean; locked boolean;
BEGIN
  FOR e IN SELECT x FROM jsonb_array_elements(NEW.state -> 'events') WITH ORDINALITY AS y (x, n) WHERE n > coalesce(jsonb_array_length(OLD.state -> 'events'), 0) ORDER BY n LOOP
    -- Facts that were stated again are a new step: somebody else may have to approve them now.
    t := e ->> 'type'; moved := (e ->> 'to') IS DISTINCT FROM (e ->> 'from') OR t = 'facts_confirmed';
    locked := t = 'code_rejected' AND (NEW.state #>> '{handover,locked}') = 'true' OR t = 'arrival_code_rejected' AND (NEW.state #>> '{arrivalCode,locked}') = 'true';
    -- What the offer has moved past is nobody's turn any more.
    UPDATE notifications n SET state = 'SUPPRESSED' WHERE n.offer_id = NEW.id AND n.state <> 'SUPPRESSED' AND (moved OR n.kind = 'look' AND t IN ('code_reissued', 'arrival_code_reissued'));
    k := CASE
      WHEN moved THEN CASE e ->> 'to' WHEN 'IN_REVIEW' THEN 'approve' WHEN 'ON_HOLD' THEN 'look' WHEN 'OFFERED' THEN 'answer' WHEN 'ACCEPTED' THEN 'run' WHEN 'CLAIMED' THEN 'handover' WHEN 'PICKED_UP' THEN 'receive' END
      WHEN t = 'receipt_overdue' THEN 'receipt'
      WHEN t = 'answer_overdue' OR locked THEN 'look' END;
    CONTINUE WHEN k IS NULL;
    INSERT INTO notifications (tenant_id, region_id, country_code, person_id, kind, offer_id, event_seq, at)
      SELECT NEW.tenant_id, NEW.region_id, NEW.country_code, p.id, k, NEW.id, (e ->> 'seq')::integer, (e ->> 'at')::timestamptz FROM people p
      WHERE (p.tenant_id, p.region_id, p.country_code) = (NEW.tenant_id, NEW.region_id, NEW.country_code) AND p.org_path @> NEW.org_path AND p.closed_at IS NULL AND p.anonymized_at IS NULL
        AND CASE WHEN k IN ('look', 'approve', 'receipt') THEN p.role = 'dispatcher' WHEN k = 'run' THEN p.role = 'volunteer'
          WHEN k = 'handover' THEN p.role = 'donor' AND p.place_id = NEW.source_id ELSE p.role = 'charity' AND p.place_id = NEW.destination_id END
        AND p.id::text IS DISTINCT FROM e #>> '{actor,userId}' -- whoever did it knows
        -- Whoever stated the facts or settled a doubt may not approve.
        AND (k <> 'approve' OR p.id::text IS DISTINCT FROM NEW.state #>> '{confirmedBy,userId}' AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(NEW.state -> 'warnings') w WHERE w ->> 'resolvedBy' = p.id::text))
      ON CONFLICT DO NOTHING;
  END LOOP;
  RETURN NULL;
END $$;
CREATE TRIGGER leave_notes AFTER UPDATE OF state ON offers FOR EACH ROW EXECUTE FUNCTION leave_notes();

-- The admins who can decide about a request hear of it, until one of them has.
CREATE FUNCTION leave_joining_notes() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.state <> 'waiting' THEN UPDATE notifications n SET state = 'SUPPRESSED' WHERE n.application_id = NEW.person_id; RETURN NULL; END IF;
  INSERT INTO notifications (tenant_id, region_id, country_code, person_id, kind, application_id, at)
    SELECT NEW.tenant_id, NEW.region_id, NEW.country_code, p.id, 'joining', NEW.person_id, NEW.at FROM people p
    WHERE (p.tenant_id, p.region_id, p.country_code) = (NEW.tenant_id, NEW.region_id, NEW.country_code) AND p.org_path @> NEW.org_path AND p.role = 'admin' AND p.closed_at IS NULL AND p.anonymized_at IS NULL
    ON CONFLICT DO NOTHING;
  RETURN NULL;
END $$;
CREATE TRIGGER leave_joining_notes AFTER INSERT OR UPDATE OF state ON applications FOR EACH ROW EXECUTE FUNCTION leave_joining_notes();

-- The one way to delete a note, like the one for readings in 021.
CREATE FUNCTION delete_old_notes() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE n integer;
BEGIN
  DELETE FROM notifications WHERE delete_after <= now();
  GET DIAGNOSTICS n = ROW_COUNT; RETURN n;
END $$;
REVOKE ALL ON FUNCTION leave_notes, leave_joining_notes, delete_old_notes FROM PUBLIC;
GRANT EXECUTE ON FUNCTION delete_old_notes TO frd_timer;
