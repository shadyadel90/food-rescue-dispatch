-- Web push. A device is an address that the browser gave out, with its keys. The sender gets those, the kind of a note and a language, and learns nothing else.

CREATE TABLE push_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), person_id uuid NOT NULL REFERENCES people, tenant_id uuid NOT NULL, region_id uuid NOT NULL, country_code text NOT NULL,
  endpoint text NOT NULL UNIQUE CHECK (endpoint ~ '^https://' AND length(endpoint) <= 1000), p256dh bytea NOT NULL CHECK (length(p256dh) = 65), auth bytea NOT NULL CHECK (length(auth) = 16),
  lang text NOT NULL CHECK (lang IN ('en', 'ar')), at timestamptz NOT NULL,
  FOREIGN KEY (tenant_id, region_id, country_code) REFERENCES regions
);
CREATE INDEX push_devices_person ON push_devices (person_id);
ALTER TABLE push_devices ENABLE ROW LEVEL SECURITY; ALTER TABLE push_devices FORCE ROW LEVEL SECURITY;
CREATE POLICY scope ON push_devices USING (in_scope(tenant_id, region_id, country_code)) WITH CHECK (in_scope(tenant_id, region_id, country_code));
CREATE POLICY own_device ON push_devices AS RESTRICTIVE TO frd_app USING (is_self(person_id));
CREATE POLICY not_applicant ON push_devices AS RESTRICTIVE TO frd_app USING (NOT (SELECT is_applicant()));
CREATE POLICY owner_reads ON push_devices FOR SELECT TO CURRENT_USER USING (true);
CREATE POLICY owner_adds ON push_devices FOR INSERT TO CURRENT_USER WITH CHECK (true);
CREATE POLICY owner_changes ON push_devices FOR UPDATE TO CURRENT_USER USING (true) WITH CHECK (true);
CREATE POLICY owner_deletes ON push_devices FOR DELETE TO CURRENT_USER USING (true);
-- A person may see and remove their own. The keys stay in here, and one is added only by the function below.
REVOKE ALL ON push_devices FROM PUBLIC;
GRANT SELECT (id, person_id, tenant_id, region_id, country_code, endpoint, lang, at), DELETE ON push_devices TO frd_app;

ALTER TABLE notifications ADD COLUMN tries smallint NOT NULL DEFAULT 0 CHECK (tries BETWEEN 0 AND 5), ADD COLUMN next_try_at timestamptz,
  ADD COLUMN pushed uuid[] NOT NULL DEFAULT '{}'; -- the devices that have it, so that a second try goes only to the others
CREATE INDEX notifications_to_push ON notifications (person_id) WHERE state = 'PENDING' AND read_at IS NULL AND tries < 5;

-- For whoever is signed in. An address belongs to the last person who asked on it, because two people can share a browser. The newest five stay.
CREATE FUNCTION save_push_device(new_endpoint text, new_p256dh bytea, new_auth bytea, new_lang text, moment timestamptz) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE p people;
BEGIN
  -- Saves of one person take turns, and a closing of the account comes before or after, not between.
  SELECT * INTO p FROM people x WHERE x.id = nullif(current_setting('app.user_id', true), '')::uuid AND in_scope(x.tenant_id, x.region_id, x.country_code)
    AND x.role <> 'applicant' AND NOT x.made_up AND x.closed_at IS NULL AND x.anonymized_at IS NULL FOR NO KEY UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO push_devices AS d (person_id, tenant_id, region_id, country_code, endpoint, p256dh, auth, lang, at) VALUES (p.id, p.tenant_id, p.region_id, p.country_code, new_endpoint, new_p256dh, new_auth, new_lang, moment)
    ON CONFLICT (endpoint) DO UPDATE SET person_id = EXCLUDED.person_id, tenant_id = EXCLUDED.tenant_id, region_id = EXCLUDED.region_id, country_code = EXCLUDED.country_code, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, lang = EXCLUDED.lang,
      id = CASE WHEN d.person_id = EXCLUDED.person_id THEN d.id ELSE EXCLUDED.id END, at = CASE WHEN d.person_id = EXCLUDED.person_id THEN d.at ELSE EXCLUDED.at END;
  DELETE FROM push_devices d WHERE d.person_id = p.id AND d.id NOT IN (SELECT x.id FROM push_devices x WHERE x.person_id = p.id ORDER BY x.endpoint = new_endpoint DESC, x.at DESC, x.id LIMIT 5);
  RETURN true;
END $$;

-- A new password ends every session, and so every device. So does closing or removing the account.
CREATE FUNCTION forget_push_devices() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN DELETE FROM push_devices d WHERE d.person_id = NEW.id; RETURN NULL; END $$;
CREATE TRIGGER forget_push_devices AFTER UPDATE ON people FOR EACH ROW
  WHEN (NEW.session_no <> OLD.session_no OR NEW.closed_at IS NOT NULL AND OLD.closed_at IS NULL OR NEW.anonymized_at IS NOT NULL AND OLD.anonymized_at IS NULL) EXECUTE FUNCTION forget_push_devices();

-- The devices that still have to hear of a note. Never a made-up partner, and never a note from before somebody asked for push.
CREATE FUNCTION push_devices_for(n notifications) RETURNS SETOF push_devices LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT d.* FROM push_devices d JOIN people p ON p.id = d.person_id
  WHERE d.person_id = n.person_id AND d.at <= n.at AND d.id <> ALL (n.pushed) AND NOT p.made_up AND p.role <> 'applicant' AND p.closed_at IS NULL AND p.anonymized_at IS NULL
$$;
-- Takes some notes that are due and counts the try before anything is sent. Until the next try is due nobody else gets them, so two senders never send one note twice.
CREATE FUNCTION take_push(moment timestamptz, most integer) RETURNS TABLE (note bigint, kind text, device uuid, endpoint text, p256dh bytea, auth bytea, lang text) LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  WITH due AS (
    SELECT n.id FROM notifications n WHERE n.state = 'PENDING' AND n.read_at IS NULL AND n.tries < 5 AND coalesce(n.next_try_at, 'epoch') <= moment AND n.delete_after > now()
      AND EXISTS (SELECT 1 FROM push_devices_for(n)) ORDER BY n.id LIMIT least(most, 100) FOR UPDATE OF n SKIP LOCKED
  ), took AS (
    UPDATE notifications n SET tries = n.tries + 1, next_try_at = moment + (ARRAY['1 minute', '5 minutes', '30 minutes', '2 hours', '2 hours']::interval[])[n.tries + 1] FROM due WHERE n.id = due.id RETURNING n AS x
  )
  SELECT (t.x).id, (t.x).kind, d.id, d.endpoint, d.p256dh, d.auth, d.lang FROM took t, LATERAL push_devices_for(t.x) d
$$;
-- What became of a try. A note that was taken back meanwhile stays so. `gone` are devices that the push service no longer knows.
CREATE FUNCTION end_push(which bigint, got uuid[], gone uuid[]) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  DELETE FROM push_devices d USING notifications n WHERE n.id = which AND d.person_id = n.person_id AND d.id = ANY (gone);
  UPDATE notifications n SET pushed = n.pushed || got WHERE n.id = which;
  UPDATE notifications n SET state = CASE WHEN cardinality(n.pushed) > 0 THEN 'SENT' ELSE 'FAILED' END
    WHERE n.id = which AND n.state = 'PENDING' AND (n.tries >= 5 OR NOT EXISTS (SELECT 1 FROM push_devices_for(n)));
END $$;
-- When there is something to send next. Null lets the sender sleep.
CREATE FUNCTION next_push() RETURNS timestamptz LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT min(coalesce(n.next_try_at, 'epoch')) FROM notifications n WHERE n.state = 'PENDING' AND n.read_at IS NULL AND n.tries < 5 AND n.delete_after > now() AND EXISTS (SELECT 1 FROM push_devices_for(n))
$$;
REVOKE ALL ON FUNCTION save_push_device, forget_push_devices, push_devices_for, take_push, end_push, next_push FROM PUBLIC;
GRANT EXECUTE ON FUNCTION save_push_device TO frd_app;
GRANT EXECUTE ON FUNCTION take_push, end_push, next_push TO frd_timer;
