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
