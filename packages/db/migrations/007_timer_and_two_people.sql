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
